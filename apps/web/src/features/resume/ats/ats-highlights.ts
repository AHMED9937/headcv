import type { AtsIssue } from "@headcv/resume/ats";
import type { MobileBuilderView } from "@/routes/builder/$resumeId/-components/mobile-view-switch";
import { createContext, useContext } from "react";

/** What the content editor needs to mark issues. Kept apart from the provider so editors stay lightweight. */
export type AtsHighlights = {
	issues: AtsIssue[];
	selectedIssueId: string | null;
	selectIssue: (id: string | null) => void;
	setView: (view: MobileBuilderView) => void;
	/** Opens the AI Assistant about an issue, the same as the issue's "Edit with AI". Null when AI is unavailable. */
	askAI: ((issue: AtsIssue) => void) | null;
};

export const AtsHighlightsContext = createContext<AtsHighlights | null>(null);

/** The issues to mark in the content editor, or null outside the Review page. */
export const useAtsHighlights = () => useContext(AtsHighlightsContext);
