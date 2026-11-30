import { describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({
	FLAG_DISABLE_SIGNUPS: false,
	FLAG_DISABLE_EMAIL_AUTH: false,
	SIGNUP_ALLOWED_EMAIL_DOMAINS: ["gmail.com", "outlook.com"],
	DODO_PRODUCT_TRIAL_PASS_ID: undefined as string | undefined,
}));

vi.mock("@headcv/env/server", () => ({ env: envMock }));

const { flagsService } = await import("./service");

describe("flagsService.getFlags", () => {
	it("reads disableSignups + disableEmailAuth from env", () => {
		envMock.FLAG_DISABLE_SIGNUPS = false;
		envMock.FLAG_DISABLE_EMAIL_AUTH = false;
		expect(flagsService.getFlags()).toEqual({
			disableSignups: false,
			disableEmailAuth: false,
			signupEmailDomains: ["gmail.com", "outlook.com"],
			trialAvailable: false,
		});
	});

	it("returns disableSignups=true when env flag is set", () => {
		envMock.FLAG_DISABLE_SIGNUPS = true;
		envMock.FLAG_DISABLE_EMAIL_AUTH = false;
		expect(flagsService.getFlags()).toEqual({
			disableSignups: true,
			disableEmailAuth: false,
			signupEmailDomains: ["gmail.com", "outlook.com"],
			trialAvailable: false,
		});
	});

	it("returns disableEmailAuth=true when env flag is set", () => {
		envMock.FLAG_DISABLE_SIGNUPS = false;
		envMock.FLAG_DISABLE_EMAIL_AUTH = true;
		expect(flagsService.getFlags()).toEqual({
			disableSignups: false,
			disableEmailAuth: true,
			signupEmailDomains: ["gmail.com", "outlook.com"],
			trialAvailable: false,
		});
	});

	it("offers the 7-day trial only once its one-time product is configured", () => {
		envMock.DODO_PRODUCT_TRIAL_PASS_ID = undefined;
		expect(flagsService.getFlags().trialAvailable).toBe(false);

		envMock.DODO_PRODUCT_TRIAL_PASS_ID = "pdt_pass";
		expect(flagsService.getFlags().trialAvailable).toBe(true);
		envMock.DODO_PRODUCT_TRIAL_PASS_ID = undefined;
	});

	it("reads the latest env values on every call (no stale cache)", () => {
		envMock.FLAG_DISABLE_SIGNUPS = false;
		const before = flagsService.getFlags();
		envMock.FLAG_DISABLE_SIGNUPS = true;
		const after = flagsService.getFlags();

		expect(before.disableSignups).toBe(false);
		expect(after.disableSignups).toBe(true);
	});
});
