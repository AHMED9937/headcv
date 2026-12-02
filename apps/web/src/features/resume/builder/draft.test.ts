// @vitest-environment happy-dom

import type { Resume } from "./draft";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultResumeData } from "@headcv/schema/resume/default";

const patch = vi.hoisted(() => vi.fn());
vi.mock("@/libs/orpc/client", () => ({
	orpc: { resume: { patch: { call: patch }, getById: { queryOptions: () => ({ queryKey: ["resume"] }) } } },
	streamClient: {},
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), dismiss: vi.fn() } }));

const { saveResumeNow, useResumeStore } = await import("./draft");

const resume = (): Resume => ({
	id: "r1",
	name: "Resume",
	slug: "resume",
	tags: [],
	data: structuredClone(defaultResumeData),
	isLocked: false,
	updatedAt: new Date(),
});

beforeEach(() => {
	patch.mockReset();
	useResumeStore.getState().initialize(resume());
});
afterEach(() => vi.useRealTimers());

describe("saveResumeNow", () => {
	it("sends pending edits at once and waits until the server has them", async () => {
		let saved = false;
		patch.mockImplementation(async ({ operations }) => {
			await new Promise((resolve) => setTimeout(resolve, 20));
			saved = true;
			const updated = resume();
			updated.data.basics.name = operations[0].value;
			return updated;
		});
		useResumeStore.getState().updateResumeData((draft) => {
			draft.basics.name = "Ada";
		});

		await saveResumeNow("r1");

		expect(saved).toBe(true);
		expect(patch).toHaveBeenCalledOnce();
		expect(patch.mock.calls[0]?.[0].operations).toEqual([{ op: "replace", path: "/basics/name", value: "Ada" }]);
	});

	it("returns right away when nothing is pending", async () => {
		await saveResumeNow("r1");
		await saveResumeNow("unknown");

		expect(patch).not.toHaveBeenCalled();
	});
});
