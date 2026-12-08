import { beforeEach, describe, expect, it, vi } from "vitest";

const dbState = vi.hoisted(() => ({
	subscription: {} as Record<string, unknown>,
	resumeCount: 0,
	// What ran, in order, and on which connection: "db" outside a transaction, "tx" inside one.
	calls: [] as string[],
	// Rows the next usage update touches: 0 when its guard finds no credit left.
	updatedRows: 1,
	updates: [] as string[],
}));

// Minimal chainable stand-in: subscription reads end in `.limit()`, the resume count in `.where()`.
vi.mock("@headcv/db/client", () => {
	const connection = (name: "db" | "tx") => ({
		select: (fields?: Record<string, unknown>) => ({
			from: () => ({
				where: () => {
					if (!(fields && "count" in fields)) return { limit: () => Promise.resolve([dbState.subscription]) };
					dbState.calls.push(`${name}:count`);
					return Promise.resolve([{ count: dbState.resumeCount }]);
				},
			}),
		}),
		insert: () => ({
			values: () => Object.assign(Promise.resolve(), { onConflictDoNothing: () => Promise.resolve() }),
		}),
		update: () => ({
			set: (values: Record<string, { queryChunks?: unknown[] }>) => ({
				where: () => {
					// Only the SQL text pieces: a column inside the fragment points back at its table.
					const sqlText = (values.resumeUploadsUsed?.queryChunks ?? [])
						.map((chunk) => (chunk && typeof chunk === "object" && "value" in chunk ? String(chunk.value) : ""))
						.join("");
					dbState.updates.push(sqlText.includes("greatest") ? "give back" : "take");
					return Promise.resolve({ rowCount: dbState.updatedRows });
				},
			}),
		}),
		execute: (query: { queryChunks: unknown[] }) => {
			dbState.calls.push(
				`${name}:${JSON.stringify(query.queryChunks).includes("pg_advisory_xact_lock") ? "lock" : "sql"}`,
			);
			return Promise.resolve();
		},
	});
	return {
		db: {
			...connection("db"),
			transaction: (run: (tx: unknown) => Promise<unknown>) => run(connection("tx")),
		},
	};
});

const {
	billingService,
	entitlementService,
	getEffectiveAccess,
	getImportsLeft,
	getPlanLimits,
	getTrialEnd,
	hasUsedTrial,
} = await import("./service");

const activeSubscription = (plan: string) => ({
	userId: "user-1",
	plan,
	status: "active",
	cancelAtPeriodEnd: false,
	currentPeriodEnd: null,
	trialUsedAt: null,
});

describe("hasUsedTrial", () => {
	it("allows a first trial", () => {
		expect(hasUsedTrial({ plan: "free", trialUsedAt: null })).toBe(false);
	});

	it("blocks users who are on the trial or already had it", () => {
		expect(hasUsedTrial({ plan: "trial", trialUsedAt: null })).toBe(true);
		expect(hasUsedTrial({ plan: "trial_pass", trialUsedAt: null })).toBe(true);
		expect(hasUsedTrial({ plan: "free", trialUsedAt: new Date("2026-01-01") })).toBe(true);
		expect(hasUsedTrial({ plan: "monthly", trialUsedAt: new Date("2026-01-01") })).toBe(true);
	});
});

describe("getTrialEnd", () => {
	const DAY = 24 * 60 * 60 * 1000;
	const inDays = (days: number) => new Date(Date.now() + days * DAY);
	const trialing = {
		plan: "yearly",
		status: "active",
		cancelAtPeriodEnd: false,
		currentPeriodEnd: inDays(3),
		trialEndsAt: inDays(3),
	};

	it("reports a running trial on the plan it turns into", () => {
		expect(getTrialEnd(trialing)).toEqual(trialing.trialEndsAt);
	});

	it("is over once the trial has converted", () => {
		expect(getTrialEnd({ ...trialing, trialEndsAt: inDays(-1), currentPeriodEnd: inDays(360) })).toBeNull();
	});

	it("is over when the subscription ended during the trial", () => {
		expect(getTrialEnd({ ...trialing, plan: "free", status: "expired" })).toBeNull();
	});

	it("reads the retired $3 weekly trial from its period end", () => {
		expect(getTrialEnd({ ...trialing, plan: "trial", trialEndsAt: null })).toEqual(trialing.currentPeriodEnd);
	});

	it("reads a running 7-day pass from its period end", () => {
		expect(getTrialEnd({ ...trialing, plan: "trial_pass", trialEndsAt: null })).toEqual(trialing.currentPeriodEnd);
	});
});

describe("billingService.startTrialPass", () => {
	it("grants exactly 7 days from the payment, as a pass with no subscription and the trial marked used", async () => {
		const upsert = vi.spyOn(billingService, "upsertSubscription").mockResolvedValue(undefined as never);
		const startedAt = new Date("2026-11-21T10:00:00Z");

		const endsAt = await billingService.startTrialPass({
			userId: "user-1",
			provider: "dodo",
			providerCustomerId: "cus_1",
			startedAt,
			metadata: { payment_id: "pay_1" },
		});

		expect(endsAt).toEqual(new Date("2026-11-28T10:00:00Z"));
		expect(upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: "user-1",
				plan: "trial_pass",
				status: "active",
				providerSubscriptionId: "",
				currentPeriodStart: startedAt,
				currentPeriodEnd: endsAt,
				cancelAtPeriodEnd: false,
				trial: { endsAt: null },
			}),
		);
		upsert.mockRestore();
	});
});

describe("getPlanLimits", () => {
	it("gives free users 1 resume and every paid plan unlimited", () => {
		expect(getPlanLimits("free").resumes).toBe(1);
		expect(getPlanLimits("trial").resumes).toBe(-1);
		expect(getPlanLimits("trial_pass").resumes).toBe(-1);
		expect(getPlanLimits("monthly").resumes).toBe(-1);
		expect(getPlanLimits("yearly").resumes).toBe(-1);
		expect(getPlanLimits("unknown").resumes).toBe(1);
	});

	it("gives free users no AI and every paid plan unlimited AI", () => {
		expect(getPlanLimits("free").aiChats).toBe(0);
		expect(getPlanLimits("unknown").aiChats).toBe(0);
		expect(getPlanLimits("trial_pass").aiChats).toBe(-1);
		expect(getPlanLimits("monthly").aiChats).toBe(-1);
		expect(getPlanLimits("yearly").aiChats).toBe(-1);
	});
});

describe("getImportsLeft", () => {
	const free = getPlanLimits("free");
	const pro = getPlanLimits("yearly");

	it("gives a free user with no resume their one import", () => {
		expect(free.imports).toBe(1);
		expect(getImportsLeft(free, 0, 0)).toBe(1);
	});

	it("has none left once it is used", () => {
		expect(getImportsLeft(free, 1, 0)).toBe(0);
	});

	it("has none left once the free resume exists, since an import makes a resume", () => {
		expect(getImportsLeft(free, 0, 1)).toBe(0);
	});

	it("is unlimited on Pro", () => {
		expect(getImportsLeft(pro, 7, 40)).toBe(-1);
	});
});

describe("entitlementService.reserveImport", () => {
	beforeEach(() => {
		dbState.subscription = activeSubscription("free");
		dbState.updatedRows = 1;
		dbState.updates = [];
	});

	it("takes the free import and can give it back", async () => {
		const giveBack = await entitlementService.reserveImport("user-1");
		expect(giveBack).toBeTypeOf("function");
		expect(dbState.updates).toEqual(["take"]);

		await giveBack?.();
		expect(dbState.updates).toEqual(["take", "give back"]);
	});

	it("refuses when the guarded update finds no import left", async () => {
		dbState.updatedRows = 0;
		await expect(entitlementService.reserveImport("user-1")).resolves.toBeNull();
	});

	it("takes nothing on Pro", async () => {
		dbState.subscription = activeSubscription("monthly");
		const giveBack = await entitlementService.reserveImport("user-1");

		await giveBack?.();
		expect(dbState.updates).toEqual([]);
	});
});

describe("entitlementService.getResumeAllowance", () => {
	beforeEach(() => {
		dbState.subscription = activeSubscription("free");
		dbState.resumeCount = 0;
	});

	it("lets a free user create their first resume", async () => {
		await expect(entitlementService.getResumeAllowance("user-1")).resolves.toEqual({
			used: 0,
			limit: 1,
			canCreate: true,
		});
	});

	it("blocks a free user's 2nd resume", async () => {
		dbState.resumeCount = 1;
		await expect(entitlementService.getResumeAllowance("user-1")).resolves.toMatchObject({ canCreate: false });
	});

	it("keeps blocking a free user who owned several resumes before the limit dropped", async () => {
		dbState.resumeCount = 3;
		await expect(entitlementService.getResumeAllowance("user-1")).resolves.toMatchObject({ canCreate: false });
	});

	it("never blocks paid users", async () => {
		dbState.subscription = activeSubscription("monthly");
		dbState.resumeCount = 40;
		await expect(entitlementService.getResumeAllowance("user-1")).resolves.toEqual({
			used: 40,
			limit: -1,
			canCreate: true,
		});
	});

	it("applies the free limit when a paid plan is no longer active", async () => {
		dbState.subscription = { ...activeSubscription("monthly"), status: "on_hold" };
		dbState.resumeCount = 5;
		await expect(entitlementService.getResumeAllowance("user-1")).resolves.toMatchObject({
			limit: 1,
			canCreate: false,
		});
	});
});

describe("entitlementService.createWithinResumeLimit", () => {
	beforeEach(() => {
		dbState.subscription = activeSubscription("free");
		dbState.resumeCount = 0;
		dbState.calls = [];
	});

	it("takes the per-user lock, then counts and creates inside the same transaction", async () => {
		const create = vi.fn(async () => dbState.calls.push("tx:insert"));

		await expect(entitlementService.createWithinResumeLimit("user-1", create)).resolves.toBe(true);
		// The lock must come before the count: two requests at the same moment would otherwise both count 0.
		expect(dbState.calls).toEqual(["tx:lock", "tx:count", "tx:insert"]);
	});

	it("does not create a free user's 2nd resume", async () => {
		dbState.resumeCount = 1;
		const create = vi.fn();

		await expect(entitlementService.createWithinResumeLimit("user-1", create)).resolves.toBe(false);
		expect(create).not.toHaveBeenCalled();
	});

	it("does not create for a lapsed Pro user who already owns resumes", async () => {
		dbState.subscription = { ...activeSubscription("monthly"), status: "on_hold" };
		dbState.resumeCount = 5;
		const create = vi.fn();

		await expect(entitlementService.createWithinResumeLimit("user-1", create)).resolves.toBe(false);
		expect(create).not.toHaveBeenCalled();
	});

	it("creates for paid users without counting or locking", async () => {
		dbState.subscription = activeSubscription("yearly");
		dbState.resumeCount = 40;
		const create = vi.fn();

		await expect(entitlementService.createWithinResumeLimit("user-1", create)).resolves.toBe(true);
		expect(create).toHaveBeenCalledOnce();
		expect(dbState.calls).toEqual([]);
	});
});

// Deleting resumes and the HeadCV ATS Score are both paid-only, through the same rule.
describe.each(["canDeleteResume", "hasPaidAccess"] as const)("entitlementService.%s", (check) => {
	beforeEach(() => {
		dbState.subscription = activeSubscription("free");
	});

	it("blocks free users", async () => {
		dbState.subscription = activeSubscription("free");
		await expect(entitlementService[check]("user-1")).resolves.toBe(false);
	});

	it("allows paid users", async () => {
		dbState.subscription = activeSubscription("monthly");
		await expect(entitlementService[check]("user-1")).resolves.toBe(true);
	});

	it("blocks a user whose paid plan has lapsed (treated as free)", async () => {
		dbState.subscription = { ...activeSubscription("monthly"), status: "on_hold" };
		await expect(entitlementService[check]("user-1")).resolves.toBe(false);
	});
});

describe("getEffectiveAccess", () => {
	const HOUR = 60 * 60 * 1000;
	const active = (periodEndOffsetMs: number) => ({
		plan: "monthly",
		status: "active",
		cancelAtPeriodEnd: false,
		currentPeriodEnd: new Date(Date.now() + periodEndOffsetMs),
	});

	it("keeps Pro briefly after the period ends while the renewal webhook is on its way", () => {
		expect(getEffectiveAccess(active(-2 * HOUR))).toBe("paid");
	});

	it("drops to Free when no renewal arrived within a day", () => {
		expect(getEffectiveAccess(active(-25 * HOUR))).toBe("free");
	});

	it("keeps Pro until the end of a period whose cancellation is scheduled", () => {
		expect(getEffectiveAccess({ ...active(5 * 24 * HOUR), status: "cancelled", cancelAtPeriodEnd: true })).toBe("paid");
		expect(getEffectiveAccess({ ...active(-HOUR), status: "cancelled", cancelAtPeriodEnd: true })).toBe("free");
	});

	it("ends a 7-day pass exactly on time, since nothing renews it", () => {
		const pass = (periodEndOffsetMs: number) => ({ ...active(periodEndOffsetMs), plan: "trial_pass" });
		expect(getEffectiveAccess(pass(HOUR))).toBe("paid");
		expect(getEffectiveAccess(pass(-60 * 1000))).toBe("free");
		expect(getEffectiveAccess({ ...pass(HOUR), currentPeriodEnd: null })).toBe("free");
	});
});
