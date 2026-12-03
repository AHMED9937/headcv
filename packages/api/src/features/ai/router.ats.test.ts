import type { StoredResumeAnalysis } from "@headcv/schema/resume/analysis";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { call, ORPCError } from "@orpc/server";
import { hashText } from "@headcv/resume/ats";
import { ATS_ANALYSIS_VERSION } from "@headcv/schema/resume/analysis";
import { defaultResumeData } from "@headcv/schema/resume/default";

vi.mock("@headcv/env/server", () => ({ vercelPreviewOrigins: [], env: { APP_URL: "https://app.test" } }));

// The real auth middleware runs; only the session lookup behind it is stubbed.
const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string } | null }));
vi.mock("@headcv/auth/config", () => ({
	auth: { api: { getSession: async () => (session.user ? { user: session.user } : null) } },
	verifyOAuthToken: async () => null,
}));
vi.mock("@headcv/db/client", () => ({ db: {} }));

const mocks = vi.hoisted(() => ({
	paid: true,
	resume: null as unknown,
	saved: null as unknown,
	upsert: vi.fn(),
	getById: vi.fn(),
	provider: vi.fn(),
	analyze: vi.fn(),
	rewrite: vi.fn(),
}));
vi.mock("../billing/service", () => ({
	entitlementService: { hasPaidAccess: async () => mocks.paid, reserveAiChat: async () => true },
	ATS_SCORE_PAID_MESSAGE: "The HeadCV ATS Score is a Pro feature.",
	RESUME_LIMIT_MESSAGE: "limit",
}));
vi.mock("../resume/service", () => ({
	resumeService: {
		getById: mocks.getById,
		analysis: { getById: async () => mocks.saved, upsert: mocks.upsert },
	},
}));
vi.mock("../ai-providers/service", () => ({ aiProvidersService: { getDefaultRunnable: mocks.provider } }));
vi.mock("./ats", async (importOriginal) => ({
	...(await importOriginal<typeof import("./ats")>()),
	analyzeWithAi: mocks.analyze,
	rewriteWithAi: mocks.rewrite,
}));

const { aiRouter } = await import("./router");

const context = { locale: "en-US" as const, reqHeaders: new Headers() };
const website = { url: "", label: "", inlineLink: false };
const LINE = "Worked on reports for the sales team";

const data = structuredClone(defaultResumeData);
data.basics.headline = "Data Analyst";
data.sections.experience.items = [
	{
		id: "job",
		hidden: false,
		company: "Acme",
		position: "Analyst",
		location: "",
		website,
		roles: [],
		description: `<p>${LINE}</p>`,
	},
];

const verdicts = {
	version: ATS_ANALYSIS_VERSION,
	lines: { [hashText(LINE)]: { problems: ["outcome" as const], rewrite: "Built [number] reports" } },
};
const savedAnalysis = (ats: Partial<NonNullable<StoredResumeAnalysis["ats"]>> = {}): StoredResumeAnalysis => ({
	overallScore: 50,
	scorecard: [{ dimension: "Resume Structure", score: 50, rationale: "x" }],
	suggestions: [],
	strengths: [],
	ats: { ...verdicts, keywords: null, jobDescription: "", ...ats },
	updatedAt: new Date(),
	modelMeta: { provider: "openai", model: "gpt-4o-mini" },
});

const analyze = (input: Record<string, unknown> = {}) =>
	call(aiRouter.analyzeResume, { resumeId: "r1", ...input } as never, { context });
const rewrite = (input: Record<string, unknown> = {}) =>
	call(aiRouter.rewriteAtsLine, { resumeId: "r1", hash: hashText(LINE), ...input } as never, { context });

beforeEach(() => {
	vi.clearAllMocks();
	session.user = { id: "user-1", email: "owner@example.com", name: "Owner" };
	mocks.paid = true;
	mocks.saved = null;
	mocks.getById.mockImplementation(async ({ userId }: { userId: string }) => {
		if (userId !== "user-1") throw new ORPCError("NOT_FOUND");
		return { id: "r1", data };
	});
	mocks.upsert.mockImplementation(async ({ analysis }) => analysis);
	mocks.provider.mockResolvedValue({ provider: "openai", model: "gpt-4o-mini", apiKey: "k", baseURL: null });
	mocks.analyze.mockResolvedValue({ ...verdicts, keywords: null, jobDescription: "" });
	mocks.rewrite.mockResolvedValue("Produced [number] reports");
});

describe.each([
	["analyzeResume", analyze],
	["rewriteAtsLine", rewrite],
])("%s security", (_name, run) => {
	it("turns away signed-out visitors", async () => {
		session.user = null;
		await expect(run()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("does not reveal another user's resume, before checking any plan", async () => {
		session.user = { id: "intruder", email: "i@example.com", name: "Intruder" };
		mocks.paid = false;
		await expect(run()).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("asks free users to upgrade without spending anything on AI", async () => {
		mocks.paid = false;
		mocks.saved = savedAnalysis();
		await expect(run()).rejects.toMatchObject({ code: "UPGRADE_REQUIRED", data: { reason: "ats-score" } });

		expect(mocks.provider).not.toHaveBeenCalled();
		expect(mocks.analyze).not.toHaveBeenCalled();
		expect(mocks.rewrite).not.toHaveBeenCalled();
		expect(mocks.upsert).not.toHaveBeenCalled();
	});

	it("rejects inputs that are not plain ids", async () => {
		await expect(run({ resumeId: 42 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});

describe("analyzeResume", () => {
	it("checks a resume and saves the verdicts with a score made from them", async () => {
		const result = await analyze();

		expect(mocks.analyze).toHaveBeenCalledOnce();
		expect(result.ats?.lines).toEqual(verdicts.lines);
		expect(result.scorecard.map(({ dimension }) => dimension)).toContain("Measurable Results");
		expect(result.modelMeta).toEqual({ provider: "openai", model: "gpt-4o-mini" });
	});

	it("makes no AI call and writes nothing when nothing changed", async () => {
		const { getKeywordSource } = await import("@headcv/resume/ats");
		mocks.saved = savedAnalysis({ keywords: { source: getKeywordSource(data, ""), fromJob: false, terms: [] } });

		await expect(analyze()).resolves.toEqual(mocks.saved);
		expect(mocks.provider).not.toHaveBeenCalled();
		expect(mocks.analyze).not.toHaveBeenCalled();
		expect(mocks.upsert).not.toHaveBeenCalled();
	});

	it("saves the current version even when no AI call is needed", async () => {
		const empty = structuredClone(defaultResumeData);
		mocks.getById.mockResolvedValue({ id: "r1", data: empty });
		mocks.saved = {
			...savedAnalysis({ lines: {}, jobDescription: "Old post" }),
			ats: { lines: {}, keywords: null, jobDescription: "Old post" },
		};

		const result = await analyze({ jobDescription: "" });

		expect(mocks.analyze).not.toHaveBeenCalled();
		expect(result.ats).toMatchObject({ version: ATS_ANALYSIS_VERSION, jobDescription: "" });
	});

	it("keeps the saved job description unless a new one is sent", async () => {
		mocks.saved = savedAnalysis({ jobDescription: "We need SQL" });
		await analyze();
		expect(mocks.analyze.mock.calls[0]?.[2]).toMatchObject({ jobDescription: "We need SQL" });

		await analyze({ jobDescription: "  " });
		expect(mocks.analyze.mock.calls[1]?.[2]).toMatchObject({ jobDescription: "" });
	});

	it("refuses job descriptions longer than the limit", async () => {
		await expect(analyze({ jobDescription: "x".repeat(6001) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(mocks.analyze).not.toHaveBeenCalled();
	});

	it("reports an unreachable AI provider as such", async () => {
		const { APICallError } = await import("ai");
		mocks.analyze.mockRejectedValue(new APICallError({ message: "down", url: "u", requestBodyValues: {} }));
		await expect(analyze()).rejects.toMatchObject({ code: "BAD_GATEWAY" });
	});
});

describe("rewriteAtsLine", () => {
	it("rewrites the line from the saved resume and saves the new suggestion", async () => {
		mocks.saved = savedAnalysis();
		await expect(rewrite()).resolves.toEqual({ rewrite: "Produced [number] reports" });

		const [, , line, problems, avoid] = mocks.rewrite.mock.calls[0] ?? [];
		expect(line).toMatchObject({ text: LINE });
		// The rules found no number, the AI found no outcome: the rewrite fixes both.
		expect(problems).toEqual(["result", "outcome"]);
		expect(avoid).toBe("Built [number] reports");
		expect(mocks.upsert.mock.calls[0]?.[0].analysis.ats.lines[hashText(LINE)].rewrite).toBe(
			"Produced [number] reports",
		);
	});

	it.each([
		["a line that is no longer in the resume", { hash: hashText("Some other line") }, savedAnalysis()],
		[
			"a deleted line whose old verdict is still saved",
			{ hash: hashText("Some other line") },
			savedAnalysis({ lines: { [hashText("Some other line")]: { problems: ["outcome"], rewrite: null } } }),
		],
		["a line that was never checked", {}, savedAnalysis({ lines: {} })],
		["a resume that was never checked", {}, null],
	])("refuses %s", async (_name, input, saved) => {
		mocks.saved = saved;
		await expect(rewrite(input)).rejects.toMatchObject({ code: "CONFLICT" });
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("asks the rewrite to fix what the rules found, even when the AI found nothing", async () => {
		mocks.saved = savedAnalysis({ lines: { [hashText(LINE)]: { problems: [], rewrite: null } } });
		await rewrite();

		expect(mocks.rewrite.mock.calls[0]?.[3]).toEqual(["result"]);
	});

	it("refuses a line with nothing left to fix", async () => {
		const strong = "Cut weekly reporting time 40% for the sales team by automating SQL exports";
		const fixed = structuredClone(data);
		Object.assign(fixed.sections.experience.items[0] ?? {}, { description: `<p>${strong}</p>` });
		mocks.getById.mockResolvedValue({ id: "r1", data: fixed });
		mocks.saved = savedAnalysis({ lines: { [hashText(strong)]: { problems: [], rewrite: null } } });

		await expect(rewrite({ hash: hashText(strong) })).rejects.toMatchObject({ code: "CONFLICT" });
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("reports when no safe suggestion could be written, and saves nothing", async () => {
		mocks.saved = savedAnalysis();
		mocks.rewrite.mockResolvedValue(null);

		await expect(rewrite()).rejects.toMatchObject({ code: "BAD_GATEWAY" });
		expect(mocks.upsert).not.toHaveBeenCalled();
	});
});
