import z from "zod";

export const upgradeReasonSchema = z.enum([
	"badge",
	"ai-pro",
	"resume-limit",
	"import-limit",
	"delete-pro",
	"ats-score",
]);

export const billingDialogSchemas = [
	z.object({ type: z.literal("billing.upgrade"), data: z.object({ reason: upgradeReasonSchema }) }),
] as const;
