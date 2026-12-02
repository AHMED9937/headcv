// @vitest-environment happy-dom

import type { ResumeData } from "@headcv/schema/resume/data";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { defaultResumeData } from "@headcv/schema/resume/default";

const state = vi.hoisted(() => ({
	step: "review",
	navigate: vi.fn(),
	resume: null as unknown as { id: string; data: ResumeData },
}));

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => state.navigate,
	useSearch: () => ({ step: state.step }),
}));
vi.mock("@/features/resume/builder/draft", () => ({
	useCurrentResume: () => state.resume,
	useUpdateResumeData: () => (change: (draft: ResumeData) => void) => {
		const data = structuredClone(state.resume.data);
		change(data);
		state.resume = { ...state.resume, data };
	},
}));

import { BuilderStepActions } from "./step-actions";

const continueButton = () => screen.getByRole("button", { name: "Continue" });

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

beforeEach(() => {
	state.step = "review";
	state.navigate.mockClear();
	state.resume = { id: "r1", data: structuredClone(defaultResumeData) };
});

describe("Continue", () => {
	it.each([
		"additional-sections",
		"review",
		"design",
	])("is open on the %s step, which has nothing to fill in", (step) => {
		state.step = step;
		render(<BuilderStepActions />);
		expect(continueButton()).toBeEnabled();
	});

	it("marks the step done and opens the next one", () => {
		render(<BuilderStepActions />);
		fireEvent.click(continueButton());

		expect(state.resume.data.metadata.completedSteps).toContain("review");
		const { search } = state.navigate.mock.calls[0]?.[0] as { search: (previous: object) => { step: string } };
		expect(search({}).step).toBe("design");
	});

	it("waits for the details a step needs", () => {
		state.step = "work-experience";
		render(<BuilderStepActions />);
		expect(continueButton()).toBeDisabled();
	});

	it("opens once those details are filled in", () => {
		state.step = "work-experience";
		state.resume.data.sections.experience.items = [{ id: "job" }] as ResumeData["sections"]["experience"]["items"];
		render(<BuilderStepActions />);
		expect(continueButton()).toBeEnabled();
	});

	it("has nowhere to go on the last step", () => {
		state.step = "export";
		render(<BuilderStepActions />);
		expect(continueButton()).toBeDisabled();
	});
});

// happy-dom has no layout engine, so these guard the class contract that keeps Continue reachable.
describe("BuilderStepActions", () => {
	it("wraps instead of clipping Continue on narrow phones", () => {
		render(<BuilderStepActions />);
		const bar = screen.getByRole("button", { name: "Back" }).parentElement;

		// Back + "Skip / Not applicable" + Continue need ~357px; a 360px phone leaves 328px.
		expect(bar).toHaveClass("flex-wrap");
		expect(continueButton().parentElement).toHaveClass("ms-auto", "flex-wrap");
	});

	it("asks the floating AI button to sit above it", () => {
		render(<BuilderStepActions />);
		expect(screen.getByRole("button", { name: "Back" }).parentElement).toHaveAttribute("data-fab-avoid");
	});
});
