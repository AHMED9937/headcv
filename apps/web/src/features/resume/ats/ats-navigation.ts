import type { AtsTarget } from "@headcv/resume/ats";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { LeftSidebarSection } from "@/libs/resume/section";
import { useDialogStore } from "@/dialogs/store";
import { getSummaryItem } from "@/libs/resume/section-actions";
import { useSectionStore } from "@/routes/builder/$resumeId/-store/section";

/** The content card a target lives in. */
export const getTargetSection = ({ section, customSectionId }: AtsTarget): LeftSidebarSection =>
	customSectionId ? "custom" : section;

const isInlineEditorOpen = () => {
	const { presentation, activeDialog } = useDialogStore.getState();
	return presentation === "inline" && activeDialog !== null;
};

/** Asks about unsaved changes in whatever entry is open. Resolves to false when the user keeps editing. */
export async function leaveOpenEditor(): Promise<boolean> {
	const { onBeforeClose } = useDialogStore.getState();
	return onBeforeClose ? await onBeforeClose() : true;
}

export function closeOpenEditor() {
	if (isInlineEditorOpen()) useDialogStore.getState().closeDialog();
}

const REVEAL_TIMEOUT_MS = 1000;

// Only the latest request may scroll; an older one that is still waiting would pull the page back.
let revealFrame = 0;

/** Expands the card a target lives in and scrolls to it, waiting for an editor that is still closing. */
export function revealTarget(target: AtsTarget) {
	const section = getTargetSection(target);
	useSectionStore.getState().expandLeftSection(section);

	const deadline = performance.now() + REVEAL_TIMEOUT_MS;
	const scroll = () => {
		const card = document.getElementById(`sidebar-${section}`);
		if (!card) {
			if (performance.now() < deadline) revealFrame = requestAnimationFrame(scroll);
			return;
		}
		const entry = target.itemId ? card.querySelector(`[data-entry-id="${CSS.escape(target.itemId)}"]`) : null;
		(entry ?? card).scrollIntoView({ behavior: "smooth", block: "center" });
	};
	cancelAnimationFrame(revealFrame);
	revealFrame = requestAnimationFrame(scroll);
}

/** Opens the editor for a target: the entry itself, a new entry for an empty section, or else its card. */
export function openTargetEditor(target: AtsTarget, data: ResumeData) {
	const { openInlineDialog } = useDialogStore.getState();
	const { section, customSectionId, itemId } = target;

	if (section === "basics") {
		closeOpenEditor();
		revealTarget(target);
		return;
	}
	if (section === "summary") {
		const item = getSummaryItem(data.summary);
		if (item) openInlineDialog("resume.sections.summary.update", { item });
		else openInlineDialog("resume.sections.summary.create", undefined);
		return;
	}

	const items: { id: string }[] =
		(customSectionId
			? data.customSections.find(({ id }) => id === customSectionId)?.items
			: data.sections[section].items) ?? [];
	const item = items.find(({ id }) => id === itemId);

	// The dialog data type cannot be narrowed through a template literal (same as in SectionItem).
	if (item) openInlineDialog(`resume.sections.${section}.update`, { item, customSectionId } as never);
	else if (items.length === 0) openInlineDialog(`resume.sections.${section}.create`, undefined);
	else {
		closeOpenEditor();
		revealTarget(target);
	}
}
