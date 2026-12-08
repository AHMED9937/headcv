// @vitest-environment happy-dom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { DirectionProvider } from "@headcv/ui/components/direction";

const openThreads = vi.hoisted(() => vi.fn());
const plan = vi.hoisted(() => ({ aiLocked: false }));

vi.mock("./ai-assistant", () => ({
	useAiAssistant: () => ({ hasReviewableChanges: false, open: false, openThreads, aiLocked: plan.aiLocked }),
}));

import { AiAssistantFab } from "./ai-assistant-fab";
import { AiFabClearance } from "./ai-fab-clearance";

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

beforeEach(() => {
	openThreads.mockClear();
	plan.aiLocked = false;
	localStorage.clear();
});

const renderFab = (direction: "ltr" | "rtl" = "ltr") =>
	render(
		<I18nProvider i18n={i18n}>
			<DirectionProvider direction={direction}>
				<AiAssistantFab />
			</DirectionProvider>
		</I18nProvider>,
	);

// happy-dom has no layout engine, so these guard the class contract that keeps the FAB off the editor.
describe("AiAssistantFab", () => {
	it("tells a free user the AI is a Pro feature", () => {
		plan.aiLocked = true;
		renderFab();

		expect(screen.getByRole("button", { name: "Open AI assistant, Pro feature" })).toBeInTheDocument();
	});

	it("is icon-only and lifts above bottom-pinned controls in single-pane layouts", () => {
		renderFab();
		const button = screen.getByRole("button", { name: "Open AI assistant" });

		// The full "AI Chat" pill covered form fields and the step bar's Continue button on phones.
		expect(screen.getByText("AI Chat")).toHaveClass("hidden", "lg:inline");
		expect(button).toHaveClass("size-12", "lg:w-auto");
		expect(button.parentElement).toHaveClass("max-2xl:[:root:has([data-fab-avoid])_&]:bottom-22");
	});

	it("sits at the inline end, so in Arabic it stays over the preview instead of the editor", () => {
		renderFab("rtl");
		const wrapper = screen.getByRole("button", { name: "Open AI assistant" }).parentElement;

		// Pinned to the physical right it covered Done and Back, because RTL puts the editor there.
		expect(wrapper).toHaveClass("end-4", "sm:end-6");
		expect(wrapper).not.toHaveClass("right-4");
	});

	it("keeps a dragged position per direction, since the offset is measured from that direction's corner", () => {
		// Left over from the physical-right button, and from using the app in English: both point off-screen here.
		localStorage.setItem("ai-assistant-fab-position", JSON.stringify({ x: -300, y: -40 }));
		localStorage.setItem("ai-assistant-fab-position-ltr", JSON.stringify({ x: -300, y: -40 }));

		renderFab("rtl");
		const wrapper = screen.getByRole("button", { name: "Open AI assistant" }).parentElement;
		expect(wrapper?.style.transform).toBe("translate3d(0px, 0px, 0)");
		expect(JSON.parse(localStorage.getItem("ai-assistant-fab-position-ltr") ?? "null")).toEqual({ x: -300, y: -40 });
	});

	it("restores the position saved for the current direction", () => {
		localStorage.setItem("ai-assistant-fab-position-ltr", JSON.stringify({ x: -300, y: -40 }));

		renderFab("ltr");
		const wrapper = screen.getByRole("button", { name: "Open AI assistant" }).parentElement;
		expect(wrapper?.style.transform).toBe("translate3d(-300px, -40px, 0)");
	});

	it("opens the assistant when tapped", () => {
		renderFab();
		fireEvent.click(screen.getByRole("button", { name: "Open AI assistant" }));
		expect(openThreads).toHaveBeenCalledOnce();
	});
});

describe("AiFabClearance", () => {
	it("reserves the FAB's footprint below lg without exposing anything to assistive tech", () => {
		const { container } = render(<AiFabClearance />);
		const spacer = container.firstElementChild;

		expect(spacer).toHaveAttribute("aria-hidden", "true");
		expect(spacer).toHaveClass("h-16", "lg:hidden");
	});
});
