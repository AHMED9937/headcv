// @vitest-environment happy-dom

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { useDialogStore } from "@/dialogs/store";
import { useResumePreviewNavigationStore } from "@/features/resume/preview/preview-navigation";
import { useInlineEditPreviewOverrideStore } from "@/libs/inline-edit-preview-override";
import { BuilderSectionNavigationProvider } from "../../../-components/section-navigation-context";

const askToSave = vi.fn();
const onBasicsOpened = vi.fn();
const ats = vi.hoisted(() => ({ isEditingBasics: false }));
const navigateToSection = vi.fn();
const updateResumeData = vi.fn();
const resume = {
	data: {
		basics: {
			name: "John Doe",
			headline: "Engineer",
			email: "john@example.com",
			phone: "+123",
			location: "Remote",
			website: { url: "https://example.com", label: "Portfolio" },
			customFields: [],
		},
		picture: {
			hidden: false,
			url: "/uploads/photo.jpg",
			size: 80,
			rotation: 0,
			aspectRatio: 1,
			borderRadius: 0,
			borderColor: "rgba(0, 0, 0, 0)",
			borderWidth: 0,
			shadowColor: "rgba(0, 0, 0, 0)",
			shadowWidth: 0,
		},
	},
};

vi.mock("@/features/resume/builder/draft", () => ({
	useCurrentResume: () => resume,
	useUpdateResumeData: () => updateResumeData,
}));
// Uncontrolled forms (no onChange) write straight to the resume store, so the mocks report which mode they got.
vi.mock("./basics", () => ({
	BasicsSectionForm: ({ onChange }: { onChange?: (value: typeof resume.data.basics) => void }) =>
		onChange ? (
			<button type="button" onClick={() => onChange({ ...resume.data.basics, name: "Jane Doe" })}>
				Change name
			</button>
		) : (
			<p>Basics form saves directly</p>
		),
}));
vi.mock("./picture", () => ({
	PictureSectionForm: ({ onChange }: { onChange?: unknown }) => (
		<p>{onChange ? "Picture form in draft" : "Picture form saves directly"}</p>
	),
}));
vi.mock("@/hooks/use-form-blocker", () => ({ useSavePrompt: () => askToSave }));
vi.mock("@/features/resume/ats/ats-context", () => ({
	useAts: () => ({ isEditingBasics: ats.isEditingBasics, onBasicsOpened }),
	useAtsHighlights: () => null,
}));
vi.mock("@/components/section-tips", () => ({ SectionTips: () => <div>Personal details tips</div> }));

const { PersonalDetailsSectionBuilder } = await import("./personal-details");

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

beforeEach(() => {
	vi.clearAllMocks();
	ats.isEditingBasics = false;
	useDialogStore.setState({ onBeforeClose: null });
	useResumePreviewNavigationStore.setState({ request: null });
	useInlineEditPreviewOverrideStore.setState({ override: null });
});

function renderPersonalDetails({ guided = false }: { guided?: boolean } = {}) {
	return render(
		<I18nProvider i18n={i18n}>
			<BuilderSectionNavigationProvider navigateToSection={navigateToSection}>
				<PersonalDetailsSectionBuilder guided={guided} />
			</BuilderSectionNavigationProvider>
		</I18nProvider>,
	);
}

describe("PersonalDetailsSectionBuilder", () => {
	it("renders the compact personal details summary", () => {
		renderPersonalDetails();
		expect(screen.getByText("John Doe")).toBeInTheDocument();
		expect(screen.getByText("Engineer")).toBeInTheDocument();
		expect(screen.getByText("john@example.com")).toBeInTheDocument();
		expect(screen.queryByText("Edit Personal Details")).not.toBeInTheDocument();
	});

	it("opens the editor and navigates the preview", async () => {
		renderPersonalDetails();
		await userEvent.click(screen.getByRole("button", { name: "Edit Personal Details" }));
		expect(screen.getByText("Edit Personal Details")).toBeInTheDocument();
		expect(navigateToSection).toHaveBeenCalledWith("basics");
		expect(useResumePreviewNavigationStore.getState().request?.sectionId).toBe("basics");
		expect(useInlineEditPreviewOverrideStore.getState().override).toBeNull();
	});

	it("shows the same editor, saving directly, in the guided create flow", async () => {
		renderPersonalDetails({ guided: true });
		expect(screen.getByRole("heading", { name: "Edit Personal Details" })).toBeInTheDocument();
		expect(screen.getByText("Basics form saves directly")).toBeInTheDocument();
		expect(screen.getByText("Picture form saves directly")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Get Tips" }));
		expect(screen.getByText("Personal details tips")).toBeInTheDocument();
	});

	it("updates only the live preview draft until Done", async () => {
		renderPersonalDetails();
		await userEvent.click(screen.getByRole("button", { name: "Edit Personal Details" }));
		expect(screen.getByText("Picture form in draft")).toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Change name" }));
		expect(updateResumeData).not.toHaveBeenCalled();
		expect(useInlineEditPreviewOverrideStore.getState().override).toMatchObject({
			kind: "personal-details",
			basics: { name: "Jane Doe" },
		});
		await userEvent.click(screen.getByRole("button", { name: "Done" }));
		expect(updateResumeData).toHaveBeenCalledOnce();
		expect(useInlineEditPreviewOverrideStore.getState().override).toBeNull();
	});

	it("discards the preview draft on Back", async () => {
		renderPersonalDetails();
		await userEvent.click(screen.getByRole("button", { name: "Edit Personal Details" }));
		await userEvent.click(screen.getByRole("button", { name: "Change name" }));
		await userEvent.click(screen.getByRole("button", { name: "Back" }));
		expect(updateResumeData).not.toHaveBeenCalled();
		expect(useInlineEditPreviewOverrideStore.getState().override).toBeNull();
		expect(screen.getByText("John Doe")).toBeInTheDocument();
	});

	it("opens its editor when an ATS score issue asks for it", () => {
		ats.isEditingBasics = true;
		renderPersonalDetails();

		expect(screen.getByRole("heading", { name: "Edit Personal Details" })).toBeInTheDocument();
		expect(onBasicsOpened).toHaveBeenCalledOnce();
	});

	describe("leaving an open draft", () => {
		const openDraft = async ({ changed }: { changed: boolean }) => {
			renderPersonalDetails();
			await userEvent.click(screen.getByRole("button", { name: "Edit Personal Details" }));
			if (changed) await userEvent.click(screen.getByRole("button", { name: "Change name" }));
		};
		const leave = () => act(async () => useDialogStore.getState().onBeforeClose?.());

		it("asks nothing while nothing changed", async () => {
			await openDraft({ changed: false });

			expect(await leave()).toBe(true);
			expect(askToSave).not.toHaveBeenCalled();
			expect(screen.queryByText("Edit Personal Details")).not.toBeInTheDocument();
		});

		it.each([
			["confirm", true, 1],
			["alternative", true, 0],
			["cancel", false, 0],
		] as const)("with changes, %s leaves: %s", async (choice, leaves, saves) => {
			askToSave.mockResolvedValue(choice);
			await openDraft({ changed: true });

			expect(await leave()).toBe(leaves);
			expect(updateResumeData).toHaveBeenCalledTimes(saves);
			expect(screen.queryAllByText("Edit Personal Details")).toHaveLength(leaves ? 0 : 1);
			if (leaves) expect(useInlineEditPreviewOverrideStore.getState().override).toBeNull();
		});

		it("saves what was typed", async () => {
			askToSave.mockResolvedValue("confirm");
			await openDraft({ changed: true });
			await leave();

			const saved = structuredClone(resume.data);
			updateResumeData.mock.calls[0]?.[0](saved);
			expect(saved.basics.name).toBe("Jane Doe");
		});

		it("guards nothing once the editor is closed", async () => {
			await openDraft({ changed: true });
			await userEvent.click(screen.getByRole("button", { name: "Back" }));

			expect(useDialogStore.getState().onBeforeClose).toBeNull();
		});
	});
});
