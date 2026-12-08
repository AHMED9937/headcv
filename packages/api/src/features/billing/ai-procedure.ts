import { protectedProcedure } from "../../context";
import { entitlementService, IMPORT_LIMIT_MESSAGE, RESUME_LIMIT_MESSAGE } from "./service";
import { upgradeRequired } from "./upgrade-required";

const AI_PAID_MESSAGE = "AI is a Pro feature. Upgrade your plan to use it.";

/**
 * Signed in and on a paid plan. Every AI procedure starts here, so the plan check cannot be forgotten on one of them
 * and a free user can never run the AI, whatever the client shows. The one exception is `importProcedure` below.
 */
export const aiProcedure = protectedProcedure.use(async ({ context, next }) => {
	if (!(await entitlementService.hasPaidAccess(context.user.id))) throw upgradeRequired("ai-pro", AI_PAID_MESSAGE);
	return next();
});

/**
 * Signed in, with room for a resume and an import left. Reading an existing resume is the one AI a free user gets,
 * because it is how they make their one resume. Checked before the AI runs, so a refused request costs nothing; the
 * credit is given back if reading fails, so an AI error never costs the user their import.
 */
export const importProcedure = protectedProcedure.use(async ({ context, next }) => {
	const { canCreate } = await entitlementService.getResumeAllowance(context.user.id);
	if (!canCreate) throw upgradeRequired("resume-limit", RESUME_LIMIT_MESSAGE);

	const giveBack = await entitlementService.reserveImport(context.user.id);
	if (!giveBack) throw upgradeRequired("import-limit", IMPORT_LIMIT_MESSAGE);

	try {
		return await next();
	} catch (error) {
		await giveBack();
		throw error;
	}
});
