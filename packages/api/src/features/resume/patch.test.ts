import type { ResumeData } from "@headcv/schema/resume/data";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultResumeData } from "@headcv/schema/resume/default";

/**
 * `resumeService.patch` reads the resume with SELECT … FOR UPDATE, applies the patch in memory and writes the
 * result back. The row lock only protects that read-modify-write while a transaction holds it: outside one,
 * Postgres releases it when the SELECT ends. This fake database models exactly that, so two saves at once
 * (two tabs, or the builder and the AI agent) show whether the second save keeps the first one's change.
 */

const store = vi.hoisted(() => ({
	data: undefined as unknown as ResumeData,
	updatedAt: new Date(0),
}));

const publishResumeUpdated = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@headcv/env/server", () => ({ env: { APP_URL: "https://example.com" } }));

vi.mock("@headcv/db/client", () => {
	const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

	// One row, one lock: waiters queue in order, like Postgres row locks.
	let lockTail = Promise.resolve();
	const lockRow = async () => {
		let release!: () => void;
		const previous = lockTail;
		lockTail = new Promise((resolve) => {
			release = resolve;
		});
		await previous;
		return release;
	};

	const client = (heldLocks: (() => void)[] | null) => ({
		select: () => ({
			from: () => ({
				where: () => ({
					for: async () => {
						const release = await lockRow();
						// Outside a transaction the statement commits at once and its lock goes with it.
						if (heldLocks) heldLocks.push(release);
						else release();
						await nextTurn();
						return [{ data: structuredClone(store.data), isLocked: false, updatedAt: store.updatedAt }];
					},
				}),
			}),
		}),
		update: () => ({
			set: (values: { data: ResumeData }) => ({
				where: () => ({
					returning: async () => {
						await nextTurn();
						store.data = values.data;
						store.updatedAt = new Date(store.updatedAt.getTime() + 1);
						return [
							{
								id: "r1",
								name: "Resume",
								slug: "resume",
								tags: [],
								data: store.data,
								isPublic: false,
								isLocked: false,
								updatedAt: store.updatedAt,
								hasPassword: false,
							},
						];
					},
				}),
			}),
		}),
	});

	return {
		db: {
			...client(null),
			transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
				const heldLocks: (() => void)[] = [];
				try {
					return await callback(client(heldLocks));
				} finally {
					for (const release of heldLocks) release();
				}
			},
		},
	};
});

vi.mock("../billing/service", () => ({
	entitlementService: {},
	RESUME_LIMIT_MESSAGE: "limit",
	RESUME_DELETE_PAID_MESSAGE: "paid",
}));

vi.mock("../storage/service", () => ({ getStorageService: () => ({}) }));

vi.mock("./events", () => ({ publishResumeUpdated }));

const { resumeService } = await import("./service");

describe("resumeService.patch", () => {
	beforeEach(() => {
		store.data = structuredClone(defaultResumeData);
		store.updatedAt = new Date(0);
		publishResumeUpdated.mockClear();
	});

	it("keeps both changes when two saves arrive at the same time", async () => {
		await Promise.all([
			resumeService.patch({
				id: "r1",
				userId: "u1",
				operations: [{ op: "replace", path: "/basics/name", value: "Jordan Lee" }],
			}),
			resumeService.patch({
				id: "r1",
				userId: "u1",
				operations: [{ op: "replace", path: "/basics/headline", value: "Product Designer" }],
			}),
		]);

		expect(store.data.basics.name).toBe("Jordan Lee");
		expect(store.data.basics.headline).toBe("Product Designer");
	});

	it("tells open builders about each save once it is stored", async () => {
		const resume = await resumeService.patch({
			id: "r1",
			userId: "u1",
			operations: [{ op: "replace", path: "/basics/name", value: "Jordan Lee" }],
		});

		expect(publishResumeUpdated).toHaveBeenCalledTimes(1);
		expect(publishResumeUpdated).toHaveBeenCalledWith(
			expect.objectContaining({ resumeId: "r1", mutation: "patch", updatedAt: resume.updatedAt.toISOString() }),
		);
	});
});
