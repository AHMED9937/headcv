// @vitest-environment happy-dom

import type { LeftSidebarSection } from "@/libs/resume/section";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSectionStore } from "../-store/section";

const seen = vi.hoisted(() => ({ collapsedOnFirstRender: {} as Record<string, boolean | undefined> }));

/** Records whether the section was already collapsed the first time it rendered. */
function Section({ type }: { type: LeftSidebarSection }) {
	const collapsed = useSectionStore((state) => state.sections[type]?.collapsed);
	if (!(type in seen.collapsedOnFirstRender)) seen.collapsedOnFirstRender[type] = collapsed;
	return <div id={`sidebar-${type}`}>{type}</div>;
}

vi.mock("@/features/resume/builder/ai-assistant", () => ({ useAiAssistant: () => ({ hasReviewableChanges: false }) }));
vi.mock("@/features/resume/builder/draft", () => ({ useCurrentResume: () => ({ data: {} }) }));
vi.mock("@/libs/resume/section", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/libs/resume/section")>()),
	getLayoutOrderedLeftSidebarSections: () => ["basics", "experience", "education", "skills"],
}));
vi.mock("../-sidebar/left/section-components", () => ({
	getSectionComponent: (type: LeftSidebarSection) => <Section type={type} />,
}));
vi.mock("../-sidebar/left/sections/custom", () => ({ CustomSectionBuilder: () => null }));
vi.mock("../-sidebar/left/sections/personal-details", () => ({
	PersonalDetailsSectionBuilder: () => <Section type="basics" />,
}));
vi.mock("../-sidebar/right/sections/layout/visibility", () => ({ isVisibleEditorSection: () => true }));
vi.mock("./inline-section-editor", () => ({ InlineSectionEditor: () => null }));

const { ContentWorkspacePanel } = await import("./content-workspace");

const scrollIntoView = vi.fn();

beforeEach(() => {
	localStorage.clear();
	useSectionStore.setState({ sections: {} });
	seen.collapsedOnFirstRender = {};
	scrollIntoView.mockClear();
	Element.prototype.scrollIntoView = scrollIntoView;
});

describe("ContentWorkspacePanel", () => {
	it("mounts sections already collapsed, instead of animating them shut and shifting the page", () => {
		render(<ContentWorkspacePanel section="experience" onSectionChange={vi.fn()} />);

		expect(seen.collapsedOnFirstRender).toEqual({ basics: true, experience: false, education: true, skills: true });
	});

	it("scrolls to the section in the URL on load, and again when it changes", () => {
		const { rerender } = render(<ContentWorkspacePanel section="experience" onSectionChange={vi.fn()} />);
		expect(scrollIntoView.mock.contexts).toEqual([screen.getByText("experience")]);

		rerender(<ContentWorkspacePanel section="skills" onSectionChange={vi.fn()} />);
		expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByText("skills"));
		expect(useSectionStore.getState().sections.skills).toEqual({ collapsed: false });
	});
});
