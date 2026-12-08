// @vitest-environment happy-dom

import type { AtsAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { AtsAi } from "./ats-ai";
import { act, render, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as engine from "@headcv/resume/ats";
import { ATS_ANALYSIS_VERSION } from "@headcv/schema/resume/analysis";
import { defaultResumeData } from "@headcv/schema/resume/default";

const website = { url: "", label: "", inlineLink: false };
const WEAK = "Worked on reports for the sales team";

const mocks = vi.hoisted(() => ({
	resume: null as unknown as { id: string; isLocked: boolean; data: ResumeData },
	analysis: null as unknown,
	analyze: vi.fn(),
	askAI: vi.fn(),
	save: vi.fn(),
	leave: vi.fn(),
	close: vi.fn(),
	toast: vi.fn(),
	providers: [{ enabled: true, testStatus: "success" }] as unknown[],
	fetches: [] as string[],
}));

vi.mock("sonner", () => ({ toast: { error: mocks.toast, success: vi.fn() } }));
vi.mock("@/features/resume/builder/ai-assistant", () => ({ useAiAssistant: () => ({ askAI: mocks.askAI }) }));
vi.mock("./ats-navigation", () => ({ leaveOpenEditor: mocks.leave, closeOpenEditor: mocks.close }));
vi.mock("@/features/resume/builder/draft", () => ({ saveResumeNow: mocks.save }));
vi.mock("@/libs/orpc/client", () => ({
	orpc: {
		resume: {
			analysis: {
				getById: {
					queryOptions: () => ({
						queryKey: ["analysis"],
						queryFn: async () => mocks.fetches.push("analysis") && mocks.analysis,
					}),
				},
			},
		},
		aiProviders: {
			list: {
				queryOptions: () => ({
					queryKey: ["providers"],
					queryFn: async () => mocks.fetches.push("providers") && mocks.providers,
				}),
			},
		},
		ai: {
			analyzeResume: { mutationOptions: () => ({ mutationFn: mocks.analyze }) },
		},
	},
}));

const { useAtsAi } = await import("./ats-ai");

const makeResume = (lines: string[], headline = "Data Analyst") => {
	const data = structuredClone(defaultResumeData);
	data.basics.headline = headline;
	data.sections.experience.items = [
		{
			id: "job",
			hidden: false,
			company: "Acme",
			position: "Analyst",
			location: "",
			website,
			roles: [],
			description: `<ul>${lines.map((line) => `<li><p>${line}</p></li>`).join("")}</ul><p><strong>Kept</strong> as is</p>`,
		},
	];
	return data;
};

const checked = (data: ResumeData, extra: Partial<AtsAnalysis> = {}): AtsAnalysis => ({
	version: ATS_ANALYSIS_VERSION,
	lines: Object.fromEntries(engine.listLines(data).map(({ hash }) => [hash, { problems: [] }])),
	keywords: { source: engine.getKeywordSource(data, ""), fromJob: false, terms: [] },
	jobDescription: "",
	...extra,
});

let current: { ai: AtsAi; ats: AtsAnalysis | null };
function Probe({ data, enabled }: { data: ResumeData; enabled: boolean }) {
	current = useAtsAi({ resumeId: "r1", enabled, engine, data });
	return null;
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const renderAi = async (data: ResumeData, { enabled = true, loaded = true, queryClient = client() } = {}) => {
	const view = render(
		<QueryClientProvider client={queryClient}>
			<Probe data={data} enabled={enabled} />
		</QueryClientProvider>,
	);
	if (loaded) await waitFor(() => expect(current.ai.available).toBe(true));
	return view;
};
const weakIssue = (data: ResumeData) => {
	const issue = engine.scoreResume(data, current.ats).issues.find(({ line }) => line?.text === WEAK);
	if (!issue) throw new Error("expected an issue for the weak line");
	return issue;
};

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

beforeEach(() => {
	vi.clearAllMocks();
	mocks.resume = { id: "r1", isLocked: false, data: makeResume([WEAK]) };
	mocks.analysis = null;
	mocks.providers = [{ enabled: true, testStatus: "success" }];
	mocks.fetches = [];
	mocks.leave.mockResolvedValue(true);
	mocks.save.mockResolvedValue(undefined);
	mocks.analyze.mockImplementation(async () => ({ ats: checked(mocks.resume.data) }));
});

describe("status", () => {
	it("has never been checked", async () => {
		await renderAi(mocks.resume.data);
		expect(current.ai.status).toBe("never");
	});

	it("is current when every line and the role were checked", async () => {
		mocks.analysis = { ats: checked(mocks.resume.data) };
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ai.status).toBe("current"));
	});

	it("counts the lines changed since the last check", async () => {
		mocks.analysis = { ats: checked(mocks.resume.data) };
		await renderAi(makeResume([WEAK, "Shipped 3 dashboards", "Wrote the style guide"]));
		await waitFor(() => expect(current.ai).toMatchObject({ status: "stale", changes: 2 }));
	});

	it("asks for a check again when the saved one answered older questions", async () => {
		mocks.analysis = { ats: { ...checked(mocks.resume.data), version: undefined } };
		await renderAi(mocks.resume.data);
		// Every line is asked again, not only the changed ones.
		const changes = engine.listLines(mocks.resume.data).length;
		await waitFor(() => expect(current.ai).toMatchObject({ status: "stale", outdated: true, changes }));
	});

	it("is stale when the role changed, even with every line checked", async () => {
		mocks.analysis = { ats: checked(mocks.resume.data) };
		await renderAi(makeResume([WEAK], "Data Engineer"));
		await waitFor(() => expect(current.ai).toMatchObject({ status: "stale", changes: 0 }));
	});

	it("is not available without a working AI provider", async () => {
		mocks.providers = [{ enabled: true, testStatus: "failed" }];
		await renderAi(mocks.resume.data, { loaded: false });
		await waitFor(() => expect(current.ats).toBeNull());
		expect(current.ai.available).toBe(false);
	});

	it("asks the server for nothing on a free plan", async () => {
		mocks.analysis = { ats: checked(mocks.resume.data) };
		await renderAi(mocks.resume.data, { enabled: false, loaded: false });
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
		expect(current.ai.available).toBe(false);
		expect(current.ats).toBeNull();
	});
});

describe("analyze", () => {
	it("settles open edits and saves before the server reads the resume", async () => {
		const order: string[] = [];
		const step = (name: string) => order.push(name);
		mocks.leave.mockImplementation(async () => step("leave") > 0);
		mocks.close.mockImplementation(() => step("close"));
		mocks.save.mockImplementation(async () => step("save"));
		mocks.analyze.mockImplementation(async () => ({ step: step("analyze"), ats: checked(mocks.resume.data) }));
		await renderAi(mocks.resume.data);

		act(() => current.ai.analyze());
		await waitFor(() => expect(current.ats).not.toBeNull());
		expect(order).toEqual(["leave", "close", "save", "analyze"]);
		expect(mocks.analyze.mock.calls[0]?.[0]).toEqual({ resumeId: "r1" });
		expect(mocks.save).toHaveBeenCalledWith("r1");
	});

	it("sends a job description only when one is given", async () => {
		await renderAi(mocks.resume.data);
		act(() => current.ai.analyze("We need SQL"));
		await waitFor(() => expect(mocks.analyze).toHaveBeenCalled());

		expect(mocks.analyze.mock.calls[0]?.[0]).toEqual({ resumeId: "r1", jobDescription: "We need SQL" });
	});

	it("stays put when the user keeps editing", async () => {
		mocks.leave.mockResolvedValue(false);
		await renderAi(mocks.resume.data);
		act(() => current.ai.analyze());
		await act(async () => {});

		expect(mocks.analyze).not.toHaveBeenCalled();
		expect(mocks.save).not.toHaveBeenCalled();
	});

	it("says why a check failed", async () => {
		mocks.analyze.mockRejectedValue(new Error("down"));
		await renderAi(mocks.resume.data);
		act(() => current.ai.analyze());

		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith("Your resume could not be checked.", expect.anything()),
		);
	});

	it("asks the user to wait a minute when the AI is too busy", async () => {
		mocks.analyze.mockRejectedValue(new ORPCError("SERVICE_UNAVAILABLE"));
		await renderAi(mocks.resume.data);
		act(() => current.ai.analyze());

		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith("Your resume could not be checked.", {
				description: "The AI is very busy right now. Please try again in a minute.",
			}),
		);
	});
});

describe("ask AI", () => {
	it("opens the AI Assistant with the line, its entry and what to fix", async () => {
		await renderAi(mocks.resume.data);
		current.ai.askAI(weakIssue(mocks.resume.data));

		const prompt = mocks.askAI.mock.calls[0]?.[0] as string;
		expect(prompt).toContain(`"${WEAK}"`);
		expect(prompt).toContain('my "Analyst, Acme" entry');
		expect(prompt).toContain("Show a measurable result");
		expect(prompt).toContain("Ask me for anything you need");
	});

	it("asks about missing job keywords without inventing them", async () => {
		await renderAi(mocks.resume.data);
		current.ai.askAI({
			...weakIssue(mocks.resume.data),
			line: undefined,
			checks: ["job-keywords"],
			details: ["SQL", "Power BI"],
		});

		const prompt = mocks.askAI.mock.calls[0]?.[0] as string;
		expect(prompt).toContain("Details: SQL, Power BI.");
		expect(prompt).toContain("Use only facts from my resume or that I give you.");
	});
});

describe("server calls", () => {
	// The app's query client refetches every active query after a mutation, unless the mutation opts out.
	it("puts AI results straight into the cache, without refetching the builder's data", async () => {
		const { getQueryClient } = await import("@/libs/query/client");
		// Like the server, the analysis is saved, so a refetch would return it.
		mocks.analyze.mockImplementation(async () => {
			mocks.analysis = { ats: checked(mocks.resume.data) };
			return mocks.analysis;
		});
		await renderAi(mocks.resume.data, { queryClient: getQueryClient() });
		await waitFor(() => expect([...mocks.fetches].sort()).toEqual(["analysis", "providers"]));

		act(() => current.ai.analyze());
		await waitFor(() => expect(current.ats).not.toBeNull());
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

		expect([...mocks.fetches].sort()).toEqual(["analysis", "providers"]);
	});
});
