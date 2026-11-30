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
vi.mock("@/features/builder/steps", () => ({
	BUILDER_STEPS: [{ id: "work-experience", required: true }],
	getStepLabel: () => "Work Experience",
	isStepComplete: () => false,
	isStepSkipped: () => false,
}));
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
});
