// @vitest-environment happy-dom

import type { AtsAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { AtsAi } from "./ats-ai";
import { act, render, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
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
	rewrite: vi.fn(),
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
vi.mock("@/features/resume/builder/draft", () => ({
	saveResumeNow: mocks.save,
	useResumeStore: { getState: () => ({ resume: mocks.resume }) },
	useUpdateResumeData: () => (change: (draft: ResumeData) => void) => {
		if (mocks.resume.isLocked) return;
		const data = structuredClone(mocks.resume.data);
		change(data);
		mocks.resume = { ...mocks.resume, data };
	},
}));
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
			rewriteAtsLine: { mutationOptions: () => ({ mutationFn: mocks.rewrite }) },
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
	lines: Object.fromEntries(engine.listLines(data).map(({ hash }) => [hash, { problems: [], rewrite: null }])),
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
});

describe("keep and revert", () => {
	const rewrite = "Built 12 weekly sales reports";

	beforeEach(() => {
		const data = mocks.resume.data;
		const [line] = engine.listLines(data);
		mocks.analysis = { ats: checked(data, { lines: { [line?.hash ?? ""]: { problems: ["outcome"], rewrite } } }) };
	});

	it("replaces only that line, and remembers how to undo it", async () => {
		const before = engine.getLineField(mocks.resume.data, { section: "experience", itemId: "job" });
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());
		const issue = weakIssue(mocks.resume.data);

		act(() => current.ai.keep(issue, rewrite));
		await waitFor(() => expect(current.ai.fixes).toHaveLength(1));

		const after = engine.getLineField(mocks.resume.data, issue.target);
		expect(after).toBe(`<ul><li><p>${rewrite}</p></li></ul><p><strong>Kept</strong> as is</p>`);
		expect(current.ai.fixes[0]).toMatchObject({ issueId: issue.id, before, after, text: rewrite });
		expect(current.ai.fixes[0]?.gained).toBeGreaterThan(0);

		act(() => current.ai.revert(current.ai.fixes[0] as never));
		await waitFor(() => expect(current.ai.fixes).toHaveLength(0));
		expect(engine.getLineField(mocks.resume.data, issue.target)).toBe(before);
	});

	it("refuses a line that changed since it was checked", async () => {
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());
		const issue = weakIssue(mocks.resume.data);
		mocks.resume = { ...mocks.resume, data: makeResume(["Worked on reports for finance"]) };

		act(() => current.ai.keep(issue, rewrite));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
		expect(current.ai.fixes).toHaveLength(0);
		expect(engine.listLines(mocks.resume.data)[0]?.text).toBe("Worked on reports for finance");
	});

	it("records nothing on a locked resume", async () => {
		mocks.resume = { ...mocks.resume, isLocked: true };
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());

		act(() => current.ai.keep(weakIssue(mocks.resume.data), rewrite));
		await act(async () => {});
		expect(current.ai.fixes).toHaveLength(0);
	});

	it("does not revert over later edits", async () => {
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());
		act(() => current.ai.keep(weakIssue(mocks.resume.data), rewrite));
		await waitFor(() => expect(current.ai.fixes).toHaveLength(1));
		const edited = makeResume(["Built 12 weekly sales reports for finance"]);
		mocks.resume = { ...mocks.resume, data: edited };

		act(() => current.ai.revert(current.ai.fixes[0] as never));
		await waitFor(() => expect(current.ai.fixes).toHaveLength(0));
		expect(mocks.resume.data).toBe(edited);
		expect(mocks.toast).toHaveBeenCalledWith("This line changed after you kept it, so it cannot be reverted.");
	});
});

describe("suggest", () => {
	it("checks a line the AI has not seen, rather than rewriting it blind", async () => {
		mocks.analysis = { ats: checked(mocks.resume.data, { lines: {} }) };
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());

		act(() => current.ai.suggest(weakIssue(mocks.resume.data)));
		await waitFor(() => expect(mocks.analyze).toHaveBeenCalledWith({ resumeId: "r1" }, expect.anything()));
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("checks again when the saved check answered older questions", async () => {
		mocks.analysis = { ats: { ...checked(mocks.resume.data), version: undefined } };
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());

		act(() => current.ai.suggest(weakIssue(mocks.resume.data)));
		await waitFor(() => expect(mocks.analyze).toHaveBeenCalled());
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("asks for a new version of a line the AI has seen", async () => {
		const [line] = engine.listLines(mocks.resume.data);
		mocks.analysis = { ats: checked(mocks.resume.data) };
		mocks.rewrite.mockResolvedValue({ rewrite: "Produced [number] reports" });
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ai.status).toBe("current"));

		act(() => current.ai.suggest(weakIssue(mocks.resume.data)));
		await waitFor(() => expect(current.ats?.lines[line?.hash ?? ""]?.rewrite).toBe("Produced [number] reports"));
		expect(mocks.rewrite.mock.calls[0]?.[0]).toEqual({ resumeId: "r1", hash: line?.hash });
		expect(mocks.analyze).not.toHaveBeenCalled();
	});
});

describe("regenerate and ask AI", () => {
	it("shows the new suggestion as soon as it arrives", async () => {
		const [line] = engine.listLines(mocks.resume.data);
		mocks.analysis = {
			ats: checked(mocks.resume.data, { lines: { [line?.hash ?? ""]: { problems: ["outcome"], rewrite: "Old" } } }),
		};
		mocks.rewrite.mockResolvedValue({ rewrite: "Produced [number] reports" });
		await renderAi(mocks.resume.data);
		await waitFor(() => expect(current.ats).not.toBeNull());

		act(() => current.ai.regenerate(weakIssue(mocks.resume.data)));
		await waitFor(() => expect(current.ats?.lines[line?.hash ?? ""]?.rewrite).toBe("Produced [number] reports"));
		expect(mocks.rewrite.mock.calls[0]?.[0]).toEqual({ resumeId: "r1", hash: line?.hash });
	});

	it("has nothing to regenerate for an issue without a line", async () => {
		await renderAi(mocks.resume.data);
		act(() => current.ai.regenerate({ ...weakIssue(mocks.resume.data), line: undefined }));
		await act(async () => {});

		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("opens the AI Assistant with the line and what to fix", async () => {
		await renderAi(mocks.resume.data);
		current.ai.askAI(weakIssue(mocks.resume.data));

		const prompt = mocks.askAI.mock.calls[0]?.[0] as string;
		expect(prompt).toContain(`"${WEAK}"`);
		expect(prompt).toContain("Show a measurable result");
		expect(prompt).toContain("ask me for any missing numbers");
	});

	it("asks about missing job keywords without inventing them", async () => {
		await renderAi(mocks.resume.data);
		current.ai.askAI({
			...weakIssue(mocks.resume.data),
			line: undefined,
			checks: ["job-keywords"],
			details: ["SQL", "Power BI"],
		});

		expect(mocks.askAI.mock.calls[0]?.[0]).toBe(
			"Help me add these keywords to my resume where they are true for me: SQL, Power BI. Ask me which ones I really have before you change anything.",
		);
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
		mocks.rewrite.mockResolvedValue({ rewrite: "Produced [number] reports" });
		await renderAi(mocks.resume.data, { queryClient: getQueryClient() });
		await waitFor(() => expect([...mocks.fetches].sort()).toEqual(["analysis", "providers"]));

		act(() => current.ai.analyze());
		await waitFor(() => expect(current.ats).not.toBeNull());
		act(() => current.ai.regenerate(weakIssue(mocks.resume.data)));
		await waitFor(() => expect(mocks.rewrite).toHaveBeenCalled());
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

		expect([...mocks.fetches].sort()).toEqual(["analysis", "providers"]);
	});
});
