import { env } from "@headcv/env/server";

export type FeatureFlags = {
	disableSignups: boolean;
	disableEmailAuth: boolean;
	/** Mailbox domains accepted for email/password sign-up; ["*"] accepts any. */
	signupEmailDomains: string[];
	/** The one-time 7-day trial can be bought (its Dodo product is configured); hides the trial tab otherwise. */
	trialAvailable: boolean;
};

export const flagsService = {
	getFlags: (): FeatureFlags => ({
		disableSignups: env.FLAG_DISABLE_SIGNUPS,
		disableEmailAuth: env.FLAG_DISABLE_EMAIL_AUTH,
		signupEmailDomains: env.SIGNUP_ALLOWED_EMAIL_DOMAINS,
		trialAvailable: !!env.DODO_PRODUCT_TRIAL_PASS_ID,
	}),
};
