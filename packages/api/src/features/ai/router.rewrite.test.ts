import { beforeEach, describe, expect, it, vi } from "vitest";
import { call, ORPCError } from "@orpc/server";
import { APICallError } from "ai";

vi.mock("@headcv/env/server", () => ({ vercelPreviewOrigins: [], env: { APP_URL: "https://app.test" } }));

// The real auth middleware runs; only the session lookup behind it is stubbed.
const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string } | null }));
vi.mock("@headcv/auth/config", () => ({
	auth: { api: { getSession: async () => (session.user ? { user: session.user } : null) } },
	verifyOAuthToken: async () => null,
}));
vi.mock("@headcv/db/client", () => ({ db: {} }));

const mocks = vi.hoisted(() => ({
	limited: false,
	paid: true,
	reserve: vi.fn(),
	provider: vi.fn(),
	rewrite: vi.fn(),
	getModel: vi.fn(),
}));
// Rate limits only run in production, so the limiter is replaced by one that can be switched on.
vi.mock("../../middleware/rate-limit", () => ({
	aiRequestRateLimit: ({ next }: { next: () => unknown }) => {
		if (mocks.limited) throw new ORPCError("TOO_MANY_REQUESTS");
		return next();
	},
}));
vi.mock("../billing/service", () => ({
	entitlementService: { hasPaidAccess: async () => mocks.paid, reserveAiChat: mocks.reserve },
	ATS_SCORE_PAID_MESSAGE: "The HeadCV ATS Score is a Pro feature.",
	IMPORT_LIMIT_MESSAGE: "import limit",
	RESUME_LIMIT_MESSAGE: "limit",
}));
vi.mock("../resume/service", () => ({ resumeService: {} }));
vi.mock("../ai-providers/service", () => ({ aiProvidersService: { getDefaultRunnable: mocks.provider } }));
vi.mock("./rewrite-field", async (importOriginal) => ({
	...(await importOriginal<typeof import("./rewrite-field")>()),
	rewriteField: mocks.rewrite,
}));
vi.mock("./service", async (importOriginal) => ({
	...(await importOriginal<typeof import("./service")>()),
	getModel: mocks.getModel,
}));

const { aiRouter } = await import("./router");
const { EmptyRewriteError } = await import("./rewrite-field");

const context = { locale: "ar-SA" as const, reqHeaders: new Headers() };
const FIELD = { action: "improve", text: "<p>Worked on reports</p>", section: "experience", entry: "Analyst, Acme" };

const rewrite = (input: Record<string, unknown> = FIELD) => call(aiRouter.rewriteField, input as never, { context });

beforeEach(() => {
	vi.clearAllMocks();
	session.user = { id: "user-1", email: "owner@example.com", name: "Owner" };
	mocks.limited = false;
	mocks.paid = true;
	mocks.reserve.mockResolvedValue(true);
	mocks.provider.mockResolvedValue({
		provider: "openai",
		model: "gpt-4o-mini",
		apiKey: "k",
		baseURL: null,
		fallbackModel: "gpt-4o",
	});
	mocks.getModel.mockReturnValue("model");
	mocks.rewrite.mockResolvedValue("<p>Built weekly sales reports</p>");
});

describe("rewriteField", () => {
	it("returns the rewritten field, asked in the user's language with their AI setup", async () => {
		await expect(rewrite()).resolves.toEqual({ text: "<p>Built weekly sales reports</p>" });

		expect(mocks.reserve).toHaveBeenCalledWith("user-1");
		expect(mocks.getModel).toHaveBeenCalledWith(expect.objectContaining({ baseURL: "", fallbackModel: "gpt-4o" }));
		expect(mocks.rewrite).toHaveBeenCalledWith("model", expect.objectContaining({ ...FIELD, role: "" }), "ar-SA");
	});

	it("turns away signed-out visitors before anything is spent", async () => {
		session.user = null;
		await expect(rewrite()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
		expect(mocks.reserve).not.toHaveBeenCalled();
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("refuses the free plan with the ai-pro reason, before a credit is taken or the AI is asked", async () => {
		mocks.paid = false;
		await expect(rewrite()).rejects.toMatchObject({
			code: "UPGRADE_REQUIRED",
			status: 403,
			data: { reason: "ai-pro" },
		});
		expect(mocks.reserve).not.toHaveBeenCalled();
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("is rate limited, before a credit is taken", async () => {
		mocks.limited = true;
		await expect(rewrite()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
		expect(mocks.reserve).not.toHaveBeenCalled();
	});

	it("asks users without AI credits to upgrade, without asking the AI", async () => {
		mocks.reserve.mockResolvedValue(false);
		await expect(rewrite()).rejects.toMatchObject({ code: "UPGRADE_REQUIRED", status: 403 });
		expect(mocks.provider).not.toHaveBeenCalled();
		expect(mocks.rewrite).not.toHaveBeenCalled();
	});

	it("refuses an empty field without spending a credit", async () => {
		await expect(rewrite({ ...FIELD, text: "<p></p>" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(mocks.reserve).not.toHaveBeenCalled();
	});

	it("says when the AI is busy", async () => {
		mocks.rewrite.mockRejectedValue(
			new APICallError({
				message: "overloaded",
				url: "https://ai.test",
				requestBodyValues: {},
				statusCode: 503,
				isRetryable: true,
			}),
		);
		await expect(rewrite()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
	});

	it("asks to try again when the AI returns nothing", async () => {
		mocks.rewrite.mockRejectedValue(new EmptyRewriteError("empty"));
		await expect(rewrite()).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});
