/**
 * Billing & Entitlement service.
 *
 * billingService  — manages subscription rows and webhook processing
 * entitlementService — resume allowance and AI chat quotas
 */

import { count, eq, sql } from "drizzle-orm";
import { db } from "@headcv/db/client";
import { resume, userSubscription, userUsage, webhookEventLog } from "@headcv/db/schema";

// ---------------------------------------------------------------------------
// Plan limits
// ---------------------------------------------------------------------------

/**
 * "trial_pass" is the one-time 7-day trial: Pro until its period ends, with nothing that renews.
 * "trial" is the retired $3 weekly subscription, kept only for subscriptions still winding down.
 */
export type PlanSlug = "free" | "trial" | "trial_pass" | "monthly" | "yearly";

const TRIAL_PASS_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

interface PlanLimits {
	resumes: number; // resumes owned at once; -1 = unlimited
	aiChats: number; // -1 = unlimited
	imports: number; // files or text read by AI into a resume; -1 = unlimited
}

// Free users cannot delete resumes, so "owned at once" is also "ever created" for them: one resume, for good.
// Their one import is the only AI they get: reading their existing resume is how they start.
const PLAN_LIMITS: Record<PlanSlug, PlanLimits> = {
	free: { resumes: 1, aiChats: 0, imports: 1 },
	trial: { resumes: -1, aiChats: -1, imports: -1 },
	trial_pass: { resumes: -1, aiChats: -1, imports: -1 },
	monthly: { resumes: -1, aiChats: -1, imports: -1 },
	yearly: { resumes: -1, aiChats: -1, imports: -1 },
};

/** Shared by every resume-creating path; the web client maps "resume limit" to its upgrade prompt. */
export const RESUME_LIMIT_MESSAGE = "Free plan resume limit reached. Upgrade your plan for unlimited resumes.";

/** The free import is used; the web client maps the reason to its upgrade prompt. */
export const IMPORT_LIMIT_MESSAGE = "Free plan import limit reached. Upgrade your plan for unlimited imports.";

/** The HeadCV ATS Score is a Pro feature; the web client maps the reason to its upgrade prompt. */
export const ATS_SCORE_PAID_MESSAGE = "The HeadCV ATS Score is a Pro feature. Upgrade your plan to use it.";

/** Deleting a resume is a Pro-only capability; the web client maps this to its upgrade prompt. */
export const RESUME_DELETE_PAID_MESSAGE = "Deleting resumes is a Pro feature. Upgrade your plan to delete resumes.";

/** The database, or a transaction on it: what resume counting and creation run against. */
export type ResumeWriter = Pick<typeof db, "select" | "insert">;

export function getPlanLimits(plan: string): PlanLimits {
	return PLAN_LIMITS[plan as PlanSlug] ?? PLAN_LIMITS.free;
}

/** Imports the user can still start (-1 = unlimited). None once the resume slot is taken: an import makes a resume. */
export function getImportsLeft(limits: PlanLimits, importsUsed: number, resumesUsed: number): number {
	if (limits.resumes !== -1 && resumesUsed >= limits.resumes) return 0;
	if (limits.imports === -1) return -1;
	return Math.max(0, limits.imports - importsUsed);
}

/**
 * Determine effective access level for a subscription.
 * Handles edge cases: expired periods, cancelled-but-active, on_hold, etc.
 */
/** Renewal webhooks land after the charge; keep paid access this long past the period end. */
const RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000;

export function getEffectiveAccess(sub: {
	plan: string;
	status: string;
	cancelAtPeriodEnd: boolean;
	currentPeriodEnd: Date | null;
}): "paid" | "free" {
	if (sub.status === "active") {
		// A trial pass ends exactly on time: no renewal is coming, so there is nothing to wait for.
		if (sub.plan === "trial_pass") {
			return sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() > Date.now() ? "paid" : "free";
		}
		// Defensive: if the period ended and no renewal webhook arrived within the grace window, treat as free.
		if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() + RENEWAL_GRACE_MS < Date.now()) return "free";
		return sub.plan !== "free" ? "paid" : "free";
	}

	// Cancelled but still within paid period
	if (sub.status === "cancelled" && sub.cancelAtPeriodEnd) {
		if (sub.currentPeriodEnd && sub.currentPeriodEnd > new Date()) return "paid";
		return "free";
	}

	// on_hold, failed, expired, pending — all get free access
	return "free";
}

/** The trial is once per user: blocked after any recorded or current trial. */
export function hasUsedTrial(sub: { plan: string; trialUsedAt: Date | null }): boolean {
	return sub.trialUsedAt !== null || sub.plan === "trial" || sub.plan === "trial_pass";
}

/**
 * A trial-pass payment other than the one that started the user's trial: two checkouts were opened before
 * paying, so checkout's once-per-user rule couldn't see it. It must not start the trial again.
 */
export function isRepeatTrialPayment(
	sub: { plan: string; trialUsedAt: Date | null; metadata: unknown },
	paymentId: string | null | undefined,
): boolean {
	const startedBy = (sub.metadata as { payment_id?: unknown } | null)?.payment_id;
	return hasUsedTrial(sub) && (!paymentId || startedBy !== paymentId);
}

/** When the user's running trial ends, or null when they aren't on one. */
export function getTrialEnd(sub: Parameters<typeof getEffectiveAccess>[0] & { trialEndsAt: Date | null }): Date | null {
	if (getEffectiveAccess(sub) !== "paid") return null;
	// The pass (and the retired weekly trial) is a plan of its own, ending with its period.
	const end = sub.plan === "trial_pass" || sub.plan === "trial" ? sub.currentPeriodEnd : sub.trialEndsAt;
	return end && end.getTime() > Date.now() ? end : null;
}

// ---------------------------------------------------------------------------
// billingService
// ---------------------------------------------------------------------------

export const billingService = {
	/** Get or create a subscription row for the user (defaults to free). */
	async getSubscription(userId: string) {
		const [existing] = await db.select().from(userSubscription).where(eq(userSubscription.userId, userId)).limit(1);
		if (existing) return existing;

		// Auto-create a free subscription row so every user has one
		const [created] = await db
			.insert(userSubscription)
			.values({ userId, plan: "free", status: "active", provider: "dodo" })
			.onConflictDoNothing({ target: userSubscription.userId })
			.returning();

		// Race: another request already inserted — re-read
		if (!created) {
			const [raced] = await db.select().from(userSubscription).where(eq(userSubscription.userId, userId)).limit(1);
			if (!raced) throw new Error(`Failed to read subscription for user ${userId}`);
			return raced;
		}

		return created;
	},

	/** Upsert subscription state from a verified webhook event. */
	async upsertSubscription(params: {
		userId: string;
		provider: string;
		providerCustomerId: string | null;
		providerSubscriptionId: string;
		plan: PlanSlug;
		status: string;
		currentPeriodStart: Date | null;
		currentPeriodEnd: Date | null;
		cancelAtPeriodEnd: boolean;
		metadata?: Record<string, unknown>;
		/** Set when this subscription opened with the one-time trial; `endsAt` is null until the provider confirms it. */
		trial?: { endsAt: Date | null } | undefined;
	}) {
		const usesTrial = params.trial !== undefined || params.plan === "trial";
		const [row] = await db
			.insert(userSubscription)
			.values({
				userId: params.userId,
				provider: params.provider,
				providerCustomerId: params.providerCustomerId,
				providerSubscriptionId: params.providerSubscriptionId,
				plan: params.plan,
				status: params.status,
				currentPeriodStart: params.currentPeriodStart,
				currentPeriodEnd: params.currentPeriodEnd,
				cancelAtPeriodEnd: params.cancelAtPeriodEnd,
				metadata: params.metadata ?? null,
				trialUsedAt: usesTrial ? new Date() : null,
				trialEndsAt: params.trial?.endsAt ?? null,
			})
			.onConflictDoUpdate({
				target: userSubscription.userId,
				set: {
					provider: params.provider,
					providerCustomerId: params.providerCustomerId,
					providerSubscriptionId: params.providerSubscriptionId,
					plan: params.plan,
					status: params.status,
					currentPeriodStart: params.currentPeriodStart,
					currentPeriodEnd: params.currentPeriodEnd,
					cancelAtPeriodEnd: params.cancelAtPeriodEnd,
					metadata: params.metadata ?? null,
					...(usesTrial && { trialUsedAt: sql`coalesce(${userSubscription.trialUsedAt}, now())` }),
					...(params.trial?.endsAt && { trialEndsAt: params.trial.endsAt }),
				},
			})
			.returning();

		return row;
	},

	/**
	 * Start the one-time 7-day trial pass, paid in a single charge: Pro until it ends, nothing to renew.
	 * Shared by the payment webhook and the success-page fallback; returns when the pass ends.
	 */
	async startTrialPass(params: {
		userId: string;
		provider: string;
		providerCustomerId: string | null;
		startedAt: Date;
		metadata: Record<string, unknown>;
	}): Promise<Date> {
		const endsAt = new Date(params.startedAt.getTime() + TRIAL_PASS_DAYS * DAY_MS);
		await this.upsertSubscription({
			userId: params.userId,
			provider: params.provider,
			providerCustomerId: params.providerCustomerId,
			providerSubscriptionId: "", // a one-time payment, not a subscription
			plan: "trial_pass",
			status: "active",
			currentPeriodStart: params.startedAt,
			currentPeriodEnd: endsAt,
			cancelAtPeriodEnd: false,
			metadata: params.metadata,
			trial: { endsAt: null }, // marks the trial used; the pass's end is its period end
		});
		return endsAt;
	},

	/**
	 * Remember a checkout for a user who still has Pro (a pass holder buying a plan), without touching
	 * their plan or period: the pending-row reset used for everyone else would end the pass early.
	 */
	async addPendingCheckout(userId: string, pending: { sessionId: string; pendingPlan: PlanSlug }) {
		const patch = JSON.stringify({ ...pending, paymentVerified: false });
		await db
			.update(userSubscription)
			.set({ metadata: sql`coalesce(${userSubscription.metadata}, '{}'::jsonb) || ${patch}::jsonb` })
			.where(eq(userSubscription.userId, userId));
	},

	/** Find the local userId that owns a given provider subscription. */
	async findUserByProviderSubscription(providerSubscriptionId: string): Promise<string | null> {
		const [row] = await db
			.select({ userId: userSubscription.userId })
			.from(userSubscription)
			.where(eq(userSubscription.providerSubscriptionId, providerSubscriptionId))
			.limit(1);
		return row?.userId ?? null;
	},

	/** Find the local userId by provider customer ID. */
	async findUserByProviderCustomer(providerCustomerId: string): Promise<string | null> {
		const [row] = await db
			.select({ userId: userSubscription.userId })
			.from(userSubscription)
			.where(eq(userSubscription.providerCustomerId, providerCustomerId))
			.limit(1);
		return row?.userId ?? null;
	},

	/**
	 * Claim a webhook event ID atomically (idempotency).
	 * Returns true if newly claimed, false if already processed.
	 */
	async claimWebhookEvent(webhookId: string, provider: string, eventType: string): Promise<boolean> {
		const result = await db
			.insert(webhookEventLog)
			.values({ webhookId, provider, eventType })
			.onConflictDoNothing({ target: webhookEventLog.webhookId });

		// rowCount === 0 means the unique constraint prevented the insert (duplicate)
		return (result.rowCount ?? 0) > 0;
	},

	/** Undo a claim when processing failed, so Dodo's retry is processed instead of skipped. */
	async releaseWebhookEvent(webhookId: string) {
		await db.delete(webhookEventLog).where(eq(webhookEventLog.webhookId, webhookId));
	},
};

// ---------------------------------------------------------------------------
// entitlementService
// ---------------------------------------------------------------------------

export const entitlementService = {
	/** Ensure a usage row exists for the user. */
	async ensureUsage(userId: string) {
		await db.insert(userUsage).values({ userId }).onConflictDoNothing({ target: userUsage.userId });
	},

	/** Get current usage counters. */
	async getUsage(userId: string) {
		await this.ensureUsage(userId);
		const [row] = await db.select().from(userUsage).where(eq(userUsage.userId, userId)).limit(1);
		if (!row) throw new Error(`Failed to read usage for user ${userId}`);
		return row;
	},

	/** Number of resumes the user currently owns (deleting one frees a slot). */
	async countResumes(userId: string, executor: ResumeWriter = db): Promise<number> {
		const [row] = await executor.select({ count: count() }).from(resume).where(eq(resume.userId, userId));
		return row?.count ?? 0;
	},

	/** How many resumes the user's plan allows right now (-1 = unlimited). */
	async getResumeLimit(userId: string): Promise<number> {
		const sub = await billingService.getSubscription(userId);
		return (getEffectiveAccess(sub) === "paid" ? getPlanLimits(sub.plan) : PLAN_LIMITS.free).resumes;
	},

	/** Returns the user's resume limit (-1 = unlimited) and whether another resume fits. */
	async getResumeAllowance(userId: string) {
		const limit = await this.getResumeLimit(userId);
		const used = await this.countResumes(userId);
		return { used, limit, canCreate: limit === -1 || used < limit };
	},

	/**
	 * Runs `create` only while another resume fits the user's plan, and reports whether it ran. On a limited plan the
	 * count and the insert share one transaction behind a per-user lock, so two requests sent at the same moment cannot
	 * both take the last slot.
	 */
	async createWithinResumeLimit(
		userId: string,
		create: (executor: ResumeWriter) => Promise<unknown>,
	): Promise<boolean> {
		const limit = await this.getResumeLimit(userId);
		if (limit === -1) {
			await create(db);
			return true;
		}

		return db.transaction(async (tx) => {
			// Held until commit: a second create for this user waits here, then counts the first one's resume.
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext('resume-slot'), hashtext(${userId}))`);
			if ((await this.countResumes(userId, tx)) >= limit) return false;
			await create(tx);
			return true;
		});
	},

	/**
	 * Whether the user may delete a resume. Deletion is a paid-only capability:
	 * free (or lapsed-to-free) users keep their resumes but cannot remove them individually.
	 * Account deletion (which erases all data) stays available to everyone — see auth service.
	 */
	async canDeleteResume(userId: string): Promise<boolean> {
		return this.hasPaidAccess(userId);
	},

	/** Whether the user's plan is paid right now. The HeadCV ATS Score and resume deletion are paid-only. */
	async hasPaidAccess(userId: string): Promise<boolean> {
		const sub = await billingService.getSubscription(userId);
		return getEffectiveAccess(sub) === "paid";
	},

	/** Check if the user can start an AI chat. */
	async canUseAiChat(userId: string): Promise<boolean> {
		const sub = await billingService.getSubscription(userId);
		const access = getEffectiveAccess(sub);
		const limits = access === "paid" ? getPlanLimits(sub.plan) : PLAN_LIMITS.free;
		if (limits.aiChats === -1) return true;

		const usage = await this.getUsage(userId);
		return usage.aiChatsUsed < limits.aiChats;
	},

	/**
	 * Atomically reserve one AI chat credit.
	 * Uses a SQL WHERE guard so concurrent requests cannot exceed the limit.
	 */
	async reserveAiChat(userId: string): Promise<boolean> {
		const sub = await billingService.getSubscription(userId);
		const access = getEffectiveAccess(sub);
		const limits = access === "paid" ? getPlanLimits(sub.plan) : PLAN_LIMITS.free;
		if (limits.aiChats === -1) return true;

		await this.ensureUsage(userId);

		const result = await db
			.update(userUsage)
			.set({ aiChatsUsed: sql`${userUsage.aiChatsUsed} + 1` })
			.where(sql`${userUsage.userId} = ${userId} AND ${userUsage.aiChatsUsed} < ${limits.aiChats}`);

		return (result.rowCount ?? 0) > 0;
	},

	/**
	 * Takes one import credit before the AI reads a file or pasted text. A SQL guard keeps two requests sent at the same
	 * moment from both getting the last one. Returns null when none is left, otherwise a function that gives the credit
	 * back, so a failed read never costs the user their import (a no-op on unlimited plans, which take nothing).
	 */
	async reserveImport(userId: string): Promise<(() => Promise<void>) | null> {
		const sub = await billingService.getSubscription(userId);
		const { imports } = getEffectiveAccess(sub) === "paid" ? getPlanLimits(sub.plan) : PLAN_LIMITS.free;
		if (imports === -1) return async () => {};

		await this.ensureUsage(userId);
		const result = await db
			.update(userUsage)
			.set({ resumeUploadsUsed: sql`${userUsage.resumeUploadsUsed} + 1` })
			.where(sql`${userUsage.userId} = ${userId} AND ${userUsage.resumeUploadsUsed} < ${imports}`);
		if ((result.rowCount ?? 0) === 0) return null;

		return async () => {
			await db
				.update(userUsage)
				.set({ resumeUploadsUsed: sql`greatest(${userUsage.resumeUploadsUsed} - 1, 0)` })
				.where(eq(userUsage.userId, userId));
		};
	},

	/** Reset usage counters (called on subscription renewal). */
	async resetUsage(userId: string) {
		await db
			.update(userUsage)
			.set({ resumeUploadsUsed: 0, aiChatsUsed: 0, resetAt: new Date() })
			.where(eq(userUsage.userId, userId));
	},
};
