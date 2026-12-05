import { protectedProcedure } from "../../context";
import { entitlementService } from "./service";
import { upgradeRequired } from "./upgrade-required";

export const AI_PAID_MESSAGE = "AI is a Pro feature. Upgrade your plan to use it.";

/**
 * Signed in and on a paid plan. Every AI procedure starts here, so the plan check cannot be forgotten on one of them
 * and a free user can never run the AI, whatever the client shows. The one exception is reading an imported file,
 * which is how a free user gets their one resume (see the import procedures).
 */
export const aiProcedure = protectedProcedure.use(async ({ context, next }) => {
	if (!(await entitlementService.hasPaidAccess(context.user.id))) throw upgradeRequired("ai-pro", AI_PAID_MESSAGE);
	return next();
});
