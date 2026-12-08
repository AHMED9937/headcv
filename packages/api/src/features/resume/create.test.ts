import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The resume plan limit lives in `resumeService.create`: create, import, duplicate, the AI agent and the MCP tools all
 * end there. The billing side (lock, count, limit) is tested in billing/service.test.ts; this proves the service
 * inserts only through it and refuses with a 403 the web app can map to its upgrade prompt.
 */

const state = vi.hoisted(() => ({ fits: true, inserted: [] as unknown[] }));
const publishResumeUpdated = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@headcv/env/server", () => ({ env: { APP_URL: "https://example.com" } }));

vi.mock("@headcv/db/client", () => ({ db: {} }));

vi.mock("../billing/service", () => ({
	entitlementService: {
		createWithinResumeLimit: async (_userId: string, create: (executor: unknown) => Promise<unknown>) => {
			if (!state.fits) return false;
			await create({ insert: () => ({ values: (row: unknown) => state.inserted.push(row) }) });
			return true;
		},
	},
	RESUME_LIMIT_MESSAGE: "Free plan resume limit reached. Upgrade your plan for unlimited resumes.",
	RESUME_DELETE_PAID_MESSAGE: "Deleting resumes is a Pro feature. Upgrade your plan to delete resumes.",
}));

vi.mock("../storage/service", () => ({ getStorageService: () => ({ delete: vi.fn() }) }));

vi.mock("./events", () => ({ publishResumeUpdated }));

const { resumeService } = await import("./service");

const input = { userId: "u1", name: "My resume", slug: "my-resume", tags: [] };

describe("resumeService.create plan limit", () => {
	beforeEach(() => {
		state.fits = true;
		state.inserted = [];
		publishResumeUpdated.mockClear();
	});

	it("creates the resume through the plan limit when it fits", async () => {
		const id = await resumeService.create(input);

		expect(state.inserted).toEqual([expect.objectContaining({ id, userId: "u1", slug: "my-resume" })]);
		expect(publishResumeUpdated).toHaveBeenCalledWith(expect.objectContaining({ resumeId: id, mutation: "create" }));
	});

	it("refuses with a 403 and the resume-limit reason when the plan is full", async () => {
		state.fits = false;

		await expect(resumeService.create(input)).rejects.toMatchObject({
			code: "UPGRADE_REQUIRED",
			status: 403,
			data: { reason: "resume-limit" },
		});
		expect(state.inserted).toEqual([]);
		expect(publishResumeUpdated).not.toHaveBeenCalled();
	});
});
