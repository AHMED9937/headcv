// @vitest-environment happy-dom

import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => vi.fn(),
	Link: ({ to, search: _search, ...props }: ComponentProps<"a"> & { to?: string; search?: unknown }) => (
		<a href={to} {...props} />
	),
}));
vi.mock("@tanstack/react-query", () => ({ useMutation: () => ({ mutate: vi.fn() }) }));
vi.mock("@/dialogs/store", () => ({ useDialogStore: () => ({ openDialog: vi.fn() }) }));
vi.mock("@/features/billing/plan-badge", () => ({ PlanBadge: () => null }));
vi.mock("@/features/billing/use-subscription", () => ({ useSubscription: () => ({ sub: undefined }) }));
vi.mock("@/features/builder/steps", () => ({
	BUILDER_STEPS: [{ id: "work-experience", required: true }],
	getStepLabel: () => "Work Experience",
	isStepComplete: () => false,
	isStepSkipped: () => false,
}));
const ats = vi.hoisted(() => ({ value: { access: "loading", report: null as unknown } }));
vi.mock("@/features/resume/ats/ats-context", () => ({ useAts: () => ats.value }));
vi.mock("@/features/resume/builder/ai-assistant", () => ({
	useAiAssistant: () => ({ openThreads: vi.fn(), hasReviewableChanges: false }),
}));
vi.mock("@/features/resume/builder/draft", () => ({
	useCurrentResume: () => ({ id: "r1", name: "A long resume name", slug: "cv", tags: [], isLocked: false }),
	usePatchResume: () => vi.fn(),
}));
vi.mock("@/hooks/use-confirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/libs/orpc/client", () => ({
	orpc: { resume: { delete: { mutationOptions: () => ({}) }, setLocked: { mutationOptions: () => ({}) } } },
}));
vi.mock("../-store/sidebar", () => ({ useBuilderSidebar: () => vi.fn() }));

// The header translates its tab labels at module scope, so a locale has to be active before it loads.
i18n.loadAndActivate({ locale: "en", messages: {} });
const { BuilderHeader } = await import("./header");

// happy-dom has no layout engine, so this guards the class contract that keeps the page at the viewport's width.
describe("BuilderHeader", () => {
	it("clips its own overflow, so a long name beside the plan badge can't widen the page on phones", () => {
		const { container } = render(
			<I18nProvider i18n={i18n}>
				<BuilderHeader compact progress={{ currentStep: "work-experience", onChange: vi.fn() }} />
			</I18nProvider>,
		);

		expect(screen.getByRole("heading", { name: "A long resume name" })).toBeInTheDocument();
		// The header is absolute inside an unpositioned shell, so the shell's overflow-hidden never clips it.
		expect(container.firstElementChild).toHaveClass("absolute", "overflow-x-clip");
	});

	it("offers one PDF Download button, with its label, in both builder modes", () => {
		render(
			<I18nProvider i18n={i18n}>
				<BuilderHeader compact progress={{ currentStep: "work-experience", onChange: vi.fn() }} />
				<BuilderHeader workspace={{ activeTab: "content", onChange: vi.fn() }} />
			</I18nProvider>,
		);

		const buttons = screen.getAllByRole("button", { name: "Download PDF" });
		expect(buttons).toHaveLength(2);
		for (const button of buttons) expect(button).toHaveTextContent("Download");
		expect(screen.queryByRole("button", { name: /Word/ })).not.toBeInTheDocument();
	});

	it("gives the step picker its own row until one row fits, so the step name is never squeezed out", () => {
		render(
			<I18nProvider i18n={i18n}>
				<BuilderHeader compact progress={{ currentStep: "work-experience", onChange: vi.fn() }} />
			</I18nProvider>,
		);
		const picker = screen.getByRole("button", { name: /Work Experience/ });

		expect(picker.parentElement).toHaveClass("order-last", "col-span-2", "lg:order-none");
		// A 44px touch target while it has a row to itself.
		expect(picker).toHaveClass("min-h-11", "lg:min-h-0");
	});

	describe("the Review tab", () => {
		const renderTabs = (access: string, issues: number | null) => {
			ats.value = { access, report: issues === null ? null : { issues: Array.from({ length: issues }) } };
			render(
				<I18nProvider i18n={i18n}>
					<BuilderHeader compact workspace={{ activeTab: "content", onChange: vi.fn() }} />
				</I18nProvider>,
			);
			return screen.getByRole("button", { name: /^Review/ });
		};

		it.each([
			["granted", 10, "Review 10 issues"],
			["granted", 1, "Review 1 issue"],
			["granted", 0, "Review"],
			["granted", null, "Review"],
			["loading", null, "Review"],
			["error", null, "Review"],
			["locked", null, "Review Pro feature"],
		])("with access %s and %s issues reads %s", (access, issues, name) => {
			expect(renderTabs(access, issues)).toHaveAccessibleName(name);
		});

		it("shows the count to sighted users", () => {
			expect(renderTabs("granted", 10)).toHaveTextContent("10");
		});

		it("keeps the other tabs' labels dark enough to read (WCAG AA)", () => {
			renderTabs("granted", 0);
			expect(screen.getByRole("button", { name: "Export" })).toHaveClass("text-foreground/70");
		});
	});
});
