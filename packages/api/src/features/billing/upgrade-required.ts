import { ORPCError } from "@orpc/client";

/** Why a plan gate refused. The web app opens the matching upgrade prompt for each reason. */
export type UpgradeReason = "resume-limit" | "import-limit" | "ai-pro" | "delete-pro" | "ats-score";

/**
 * A plan gate's refusal. Always 403: without an explicit status oRPC sends an unknown code as a 500, which reads as a
 * server fault in logs and monitoring. The reason travels as data so the client never has to parse the message.
 */
export function upgradeRequired(reason: UpgradeReason, message: string) {
	return new ORPCError("UPGRADE_REQUIRED", { status: 403, message, data: { reason } });
}
