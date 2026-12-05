import { beforeEach, describe, expect, it, vi } from "vitest";
import { call } from "@orpc/server";

/**
 * No AI on the free plan: every AI procedure must refuse a free user with a 403 before its handler runs, whatever the
 * client shows. The real auth middleware runs; only the session lookup, the plan and the AI work behind it are stubbed.
 */

vi.mock("@headcv/env/server", () => ({ vercelPreviewOrigins: [], env: { APP_URL: "https://app.test" } }));

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string } | null }));
vi.mock("@headcv/auth/config", () => ({
	auth: { api: { getSession: async () => (session.user ? { user: session.user } : null) } },
	verifyOAuthToken: async () => null,
}));
vi.mock("@headcv/db/client", () => ({ db: {} }));

const mocks = vi.hoisted(() => ({
	paid: false,
	work: vi.fn(async () => ({ id: "ran" })),
}));
vi.mock("./service", () => ({
	entitlementService: { hasPaidAccess: async () => mocks.paid, reserveAiChat: async () => true },
	ATS_SCORE_PAID_MESSAGE: "ats",
	RESUME_LIMIT_MESSAGE: "limit",
}));
vi.mock("../agent/service", () => ({
	agentService: {
		threads: { create: mocks.work },
		messages: { send: mocks.work },
		attachments: { create: mocks.work },
	},
}));
vi.mock("../ai-providers/service", () => ({ aiProvidersService: { getDefaultRunnable: mocks.work } }));
vi.mock("../resume/service", () => ({ resumeService: { getById: mocks.work } }));

const { aiRouter } = await import("../ai/router");
const { agentRouter } = await import("../agent/router");

const context = { locale: "en-US" as const, reqHeaders: new Headers() };

const aiProcedures = [
	["ai.chat", () => call(aiRouter.chat, { resumeId: "r1", messages: [] } as never, { context })],
	["agent.threads.create", () => call(agentRouter.threads.create, {}, { context })],
	[
		"agent.messages.send",
		() =>
			call(
				agentRouter.messages.send,
				{ threadId: "t1", message: { id: "m1", role: "user", parts: [{ type: "text", text: "hi" }] } } as never,
				{ context },
			),
	],
	[
		"agent.attachments.create",
		() =>
			call(
				agentRouter.attachments.create,
				{ threadId: "t1", file: new File(["x"], "cv.pdf", { type: "application/pdf" }) } as never,
				{ context },
			),
	],
] as const;

beforeEach(() => {
	vi.clearAllMocks();
	session.user = { id: "user-1", email: "owner@example.com", name: "Owner" };
	mocks.paid = false;
});

describe.each(aiProcedures)("%s on the free plan", (_name, run) => {
	it("refuses with a 403 and the ai-pro reason before any AI work runs", async () => {
		await expect(run()).rejects.toMatchObject({ code: "UPGRADE_REQUIRED", status: 403, data: { reason: "ai-pro" } });
		expect(mocks.work).not.toHaveBeenCalled();
	});

	it("still asks a signed-out caller to sign in first", async () => {
		session.user = null;
		await expect(run()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});
});

describe("on a paid plan", () => {
	it("lets the request through to the AI work", async () => {
		mocks.paid = true;
		await expect(call(agentRouter.threads.create, {}, { context })).resolves.toEqual({ id: "ran" });
		expect(mocks.work).toHaveBeenCalledOnce();
	});
});
