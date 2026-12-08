// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from "vitest";
import { ORPCError } from "@orpc/client";
import { useDialogStore } from "@/dialogs/store";
import { openUpgradeOnLimit } from "./client";

describe("openUpgradeOnLimit", () => {
	beforeEach(() => {
		useDialogStore.setState({ open: false, activeDialog: null });
	});

	it("opens the AI upgrade prompt for older AI throwers without a reason", () => {
		openUpgradeOnLimit(new ORPCError("UPGRADE_REQUIRED", { message: "AI chat limit reached. Upgrade your plan." }));

		expect(useDialogStore.getState().activeDialog).toEqual({ type: "billing.upgrade", data: { reason: "ai-pro" } });
	});

	it("opens the upgrade dialog for the free resume limit", () => {
		openUpgradeOnLimit(
			new ORPCError("UPGRADE_REQUIRED", {
				message: "Free plan resume limit reached. Upgrade your plan for unlimited resumes.",
			}),
		);

		expect(useDialogStore.getState().activeDialog).toEqual({
			type: "billing.upgrade",
			data: { reason: "resume-limit" },
		});
	});

	it("opens the upgrade dialog for the Pro-only delete gate via the structured reason", () => {
		openUpgradeOnLimit(
			new ORPCError("UPGRADE_REQUIRED", {
				message: "Deleting resumes is a Pro feature. Upgrade your plan to delete resumes.",
				data: { reason: "delete-pro" },
			}),
		);

		expect(useDialogStore.getState().activeDialog).toEqual({
			type: "billing.upgrade",
			data: { reason: "delete-pro" },
		});
	});

	it("opens the upgrade dialog for the Pro-only ATS score", () => {
		openUpgradeOnLimit(new ORPCError("UPGRADE_REQUIRED", { message: "Pro only.", data: { reason: "ats-score" } }));

		expect(useDialogStore.getState().activeDialog).toEqual({ type: "billing.upgrade", data: { reason: "ats-score" } });
	});

	it("leaves the upgrade to a request that offers it in place, so an open entry editor is not replaced", () => {
		openUpgradeOnLimit(
			new ORPCError("UPGRADE_REQUIRED", { message: "AI is a Pro feature.", data: { reason: "ai-pro" } }),
			["ai", "rewriteField"],
		);

		expect(useDialogStore.getState().activeDialog).toBeNull();
	});

	it("trusts the structured resume-limit reason whatever the message says", () => {
		openUpgradeOnLimit(new ORPCError("UPGRADE_REQUIRED", { message: "Pro only.", data: { reason: "resume-limit" } }));

		expect(useDialogStore.getState().activeDialog).toEqual({
			type: "billing.upgrade",
			data: { reason: "resume-limit" },
		});
	});

	it("falls back to the message when the reason is unknown", () => {
		openUpgradeOnLimit(new ORPCError("UPGRADE_REQUIRED", { message: "AI chat limit reached.", data: { reason: "x" } }));

		expect(useDialogStore.getState().activeDialog).toEqual({ type: "billing.upgrade", data: { reason: "ai-pro" } });
	});

	it("ignores unrelated errors", () => {
		openUpgradeOnLimit(new ORPCError("FORBIDDEN"));
		openUpgradeOnLimit(new Error("UPGRADE_REQUIRED"));

		expect(useDialogStore.getState().open).toBe(false);
	});
});
