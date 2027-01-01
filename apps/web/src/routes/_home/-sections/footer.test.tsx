// @vitest-environment happy-dom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";

// The footer module evaluates translated strings at module scope, so activate a
// locale before importing the component.
i18n.loadAndActivate({ locale: "en", messages: {} });

const { Footer } = await import("./footer");

const renderFooter = () =>
	render(
		<I18nProvider i18n={i18n}>
			<Footer />
		</I18nProvider>,
	);

describe("Footer", () => {
	it("renders the HeadCV brand and tagline", () => {
		const { container } = renderFooter();
		expect(screen.getByRole("link", { name: "HeadCV home" })).toBeInTheDocument();
		expect(container.textContent).toContain("HeadCV is a guided CV builder");
	});

	it("renders Product and Explore link group headings", () => {
		renderFooter();
		expect(screen.getByText("Product")).toBeInTheDocument();
		expect(screen.getByText("Explore")).toBeInTheDocument();
	});

	it("renders product and explore links", () => {
		const { container } = renderFooter();
		const text = container.textContent ?? "";
		for (const label of ["Resume builder", "Templates", "Pricing", "How it works", "FAQ", "Sign in"]) {
			expect(text, label).toContain(label);
		}
	});

	it("links every information page", () => {
		renderFooter();
		for (const [name, href] of [
			["About Us", "/about"],
			["Contact Us", "/contact"],
			["Privacy Policy", "/privacy"],
			["Refund & Cancellation Policy", "/refunds"],
			["Delivery & Shipping Policy", "/delivery"],
		]) {
			expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
		}
	});

	it("does not render upstream social links or source code references", () => {
		const { container } = renderFooter();
		const hrefs = Array.from(container.querySelectorAll<HTMLAnchorElement>("a")).map((a) => a.href);
		expect(hrefs.some((h) => h.includes("github.com/AHMED9937"))).toBe(false);
		expect(hrefs.some((h) => h.includes("x.com/KingOKings"))).toBe(false);
		expect(hrefs.some((h) => h.includes("linkedin.com/in/AHMED9937"))).toBe(false);
	});

	it("leaves the contact details, copyright and version out", () => {
		const { container } = renderFooter();
		expect(container.textContent).not.toMatch(/contact@headcv\.com|9383 8724|Omar Toson|©|v\d+\.\d+/);
	});
});
