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
	canCreate: true,
	importCredit: true,
	giveBack: vi.fn(async () => {}),
	read: vi.fn(async () => ({ basics: { name: "Ada" } })),
}));
vi.mock("./service", () => ({
	entitlementService: {
		hasPaidAccess: async () => mocks.paid,
		reserveAiChat: async () => true,
		getResumeAllowance: async () => ({ canCreate: mocks.canCreate }),
		reserveImport: async () => (mocks.importCredit ? mocks.giveBack : null),
	},
	ATS_SCORE_PAID_MESSAGE: "ats",
	IMPORT_LIMIT_MESSAGE: "import limit",
	RESUME_LIMIT_MESSAGE: "limit",
}));
vi.mock("../ai/service", async (importOriginal) => ({
	...(await importOriginal<typeof import("../ai/service")>()),
	aiService: { parsePdf: mocks.read, parseDocx: mocks.read, parseImage: mocks.read, parseText: mocks.read },
}));
vi.mock("../agent/service", () => ({
	agentService: {
		threads: { create: mocks.work },
		messages: { send: mocks.work },
		attachments: { create: mocks.work },
	},
}));
vi.mock("../ai-providers/service", () => ({
	aiProvidersService: { getDefaultRunnable: async () => ({ provider: "gemini", model: "m", apiKey: "k" }) },
}));
vi.mock("../resume/service", () => ({ resumeService: { getById: mocks.work } }));

const { aiRouter } = await import("../ai/router");
const { agentRouter } = await import("../agent/router");

const context = { locale: "en-US" as const, reqHeaders: new Headers() };

const aiProcedures = [
	["ai.chat", () => call(aiRouter.chat, { resumeId: "r1", messages: [] } as never, { context })],
	[
		"ai.rewriteField",
		() => call(aiRouter.rewriteField, { action: "improve", text: "<p>x</p>", section: "experience" }, { context }),
	],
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
	mocks.canCreate = true;
	mocks.importCredit = true;
	mocks.read.mockResolvedValue({ basics: { name: "Ada" } });
});

const file = { name: "cv", data: "ZmFrZQ==" };
const importProcedures = [
	["ai.parsePdf", () => call(aiRouter.parsePdf, { file }, { context })],
	[
		"ai.parseDocx",
		() =>
			call(
				aiRouter.parseDocx,
				{ file, mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
				{ context },
			),
	],
	["ai.parseImage", () => call(aiRouter.parseImage, { file, mediaType: "image/png" }, { context })],
	["ai.parseText", () => call(aiRouter.parseText, { text: "Ada Lovelace, analyst. ".repeat(4) }, { context })],
] as const;

// Reading an existing resume is the one AI a free user gets: it is how they make their one resume.
describe.each(importProcedures)("%s on the free plan", (_name, run) => {
	it("reads the resume while the free user has room and their import", async () => {
		await expect(run()).resolves.toEqual({ basics: { name: "Ada" } });
		expect(mocks.giveBack).not.toHaveBeenCalled();
	});

	it("refuses once the free resume exists, before taking the import or calling the AI", async () => {
		mocks.canCreate = false;
		await expect(run()).rejects.toMatchObject({ status: 403, data: { reason: "resume-limit" } });
		expect(mocks.read).not.toHaveBeenCalled();
	});

	it("refuses once the free import is used, before calling the AI", async () => {
		mocks.importCredit = false;
		await expect(run()).rejects.toMatchObject({ status: 403, data: { reason: "import-limit" } });
		expect(mocks.read).not.toHaveBeenCalled();
	});

	it("gives the import back when reading fails", async () => {
		mocks.read.mockRejectedValue(new Error("model down"));
		await expect(run()).rejects.toThrow();
		expect(mocks.giveBack).toHaveBeenCalledOnce();
	});
});

describe("import input checks", () => {
	it("refuses an image type it does not read", async () => {
		await expect(
			call(aiRouter.parseImage, { file, mediaType: "image/gif" } as never, { context }),
		).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		expect(mocks.read).not.toHaveBeenCalled();
		expect(mocks.giveBack).toHaveBeenCalledOnce();
	});

	it("refuses pasted text too short to be a resume", async () => {
		await expect(call(aiRouter.parseText, { text: "hi" }, { context })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(mocks.read).not.toHaveBeenCalled();
	});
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
