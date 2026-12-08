// @vitest-environment happy-dom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { PlanPicker } from "./plan-picker";

const checkout = vi.hoisted(() => vi.fn());

vi.mock("./use-subscription", () => ({
	useCheckout: () => ({ checkout, pendingPlan: null, isLoading: false }),
	useLocalizedPricing: () => ({ currency: "USD", rate: 1 }),
}));

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en-US", messages: {} });
});

const renderPicker = (props: { hideTrial?: boolean } = {}) =>
	render(
		<I18nProvider i18n={i18n}>
			<PlanPicker {...props} />
		</I18nProvider>,
	);

const tab = (name: RegExp) => screen.getByRole("button", { name });

describe("PlanPicker", () => {
	it("sells Pro by what it does, only with features that exist, and no separate trial banner", () => {
		renderPicker();
		expect(screen.getByText("Includes all Free features, plus:")).toBeInTheDocument();
		expect(screen.getByText("Unlimited resumes — one for every job you apply to")).toBeInTheDocument();
		expect(screen.getByText("AI edits your resume for you — keep or undo every change")).toBeInTheDocument();
		// Advertised before but never built; "35 checks" was dropped on purpose.
		expect(screen.queryByText(/Job Application Tracker|cover letter|checks/i)).not.toBeInTheDocument();
		expect(screen.queryByText("Try all of Pro.")).not.toBeInTheDocument();
	});

	it("leads with the 10.6x interview finding, always with its source", () => {
		renderPicker();
		expect(screen.getByText("10.6×")).toBeInTheDocument();
		expect(screen.getByText("more interviews when your resume's job title matches the job")).toBeInTheDocument();
		expect(screen.getByText("Jobscan analysis of 2.5 million job applications, 2025.")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Read the study" })).toHaveAttribute(
			"href",
			"https://www.jobscan.co/blog/interview-rates-study",
		);
	});

	it("sells the 7-day trial from its own tab as a one-time $3 with no auto-renewal", () => {
		renderPicker();
		fireEvent.click(tab(/7-day trial/));

		expect(screen.getByText("$3")).toBeInTheDocument();
		expect(screen.getByText("one-time")).toBeInTheDocument();
		expect(screen.getByText(/No auto-renewal/)).toHaveTextContent(
			"7 days of every Pro tool. No auto-renewal: nothing is charged after.",
		);
		fireEvent.click(screen.getByRole("button", { name: "Start 7-day trial" }));
		expect(checkout).toHaveBeenLastCalledWith("trial");
	});

	it("buys the selected plan from Get Pro", () => {
		renderPicker();
		fireEvent.click(screen.getByRole("button", { name: "Get Pro" }));
		expect(checkout).toHaveBeenLastCalledWith("yearly");

		fireEvent.click(tab(/Monthly/));
		fireEvent.click(screen.getByRole("button", { name: "Get Pro" }));
		expect(checkout).toHaveBeenLastCalledWith("monthly");
	});

	it("drops the trial tab once the trial is used", () => {
		renderPicker({ hideTrial: true });
		expect(screen.queryByRole("button", { name: /7-day trial/ })).not.toBeInTheDocument();
	});
});
