import type { AtsIssue, AtsReport, AtsTarget } from "@headcv/resume/ats";
import type { ReactNode } from "react";
import type { MobileBuilderView } from "@/routes/builder/$resumeId/-components/mobile-view-switch";
import type { AtsAi } from "./ats-ai";
import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useDeferredValue, useMemo, useState } from "react";
import { useDialogStore } from "@/dialogs/store";
import { useSubscription } from "@/features/billing/use-subscription";
import { useResumeStore } from "@/features/resume/builder/draft";
import { useResumeDataForPreview } from "@/libs/inline-edit-preview-override";
import { inertAtsAi, useAtsAi } from "./ats-ai";
import { leaveOpenEditor, openTargetEditor, revealTarget } from "./ats-navigation";

type AtsAccess = "loading" | "locked" | "granted" | "error";

type AtsContextValue = {
	access: AtsAccess;
	report: AtsReport | null;
	ai: AtsAi;
	retry: () => void;
	selectedIssueId: string | null;
	/** Opens an issue in the list and shows its place in the content editor. */
	selectIssue: (id: string | null) => void;
	/** Opens the editor of the entry an issue is about. */
	editIssue: (issue: AtsIssue) => void;
	/** Set while the Personal Details card should open its editor. */
	isEditingBasics: boolean;
	onBasicsOpened: () => void;
	/** Which pane phones show on the Review page. */
	view: MobileBuilderView;
	setView: (view: MobileBuilderView) => void;
};

const noop = () => {};

const AtsContext = createContext<AtsContextValue>({
	access: "loading",
	report: null,
	ai: inertAtsAi,
	retry: noop,
	selectedIssueId: null,
	selectIssue: noop,
	editIssue: noop,
	isEditingBasics: false,
	onBasicsOpened: noop,
	view: "preview",
	setView: noop,
});

export const useAts = () => useContext(AtsContext);

/**
 * Holds the HeadCV ATS Score of the open resume. Both sides of the Review page and the header read it from here.
 * The engine is only downloaded for users whose plan includes the score.
 */
export function AtsProvider({ resumeId, children }: { resumeId: string; children: ReactNode }) {
	const { sub, isPaid, isError: isPlanError, refetch: refetchPlan } = useSubscription();
	const {
		data: engine,
		isError: isEngineError,
		refetch: refetchEngine,
	} = useQuery({
		queryKey: ["ats-engine"],
		queryFn: () => import("@headcv/resume/ats"),
		enabled: isPaid,
		staleTime: Number.POSITIVE_INFINITY,
		structuralSharing: false,
	});

	// Unsaved typing counts too, but typing must never wait for the score.
	const data = useDeferredValue(useResumeDataForPreview());
	const { ai, ats } = useAtsAi({ resumeId, enabled: isPaid, engine, data });
	const report = useMemo(
		() => (engine && data && isPaid ? engine.scoreResume(data, ats) : null),
		[engine, data, isPaid, ats],
	);

	const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
	const [isEditingBasics, setIsEditingBasics] = useState(false);
	const [view, setView] = useState<MobileBuilderView>("preview");

	const access: AtsAccess = sub
		? isPaid
			? isEngineError
				? "error"
				: "granted"
			: "locked"
		: isPlanError
			? "error"
			: "loading";

	const retry = useCallback(() => {
		if (isPlanError) void refetchPlan();
		if (isEngineError) void refetchEngine();
	}, [isPlanError, isEngineError, refetchPlan, refetchEngine]);

	const selectIssue = useCallback(
		(id: string | null) => {
			setSelectedIssueId(id);
			const issue = report?.issues.find((candidate) => candidate.id === id);
			// An open editor stays open: selecting is for looking, not for leaving unsaved work.
			if (issue && !useDialogStore.getState().activeDialog) revealTarget(issue.target);
		},
		[report],
	);

	const editTarget = useCallback(async (target: AtsTarget) => {
		if (!(await leaveOpenEditor())) return;
		const data = useResumeStore.getState().resume?.data;
		if (!data) return;

		setView("editor");
		if (target.section === "basics") setIsEditingBasics(true);
		openTargetEditor(target, data);
	}, []);

	const editIssue = useCallback(
		(issue: AtsIssue) => {
			setSelectedIssueId(issue.id);
			void editTarget(issue.target);
		},
		[editTarget],
	);

	const onBasicsOpened = useCallback(() => setIsEditingBasics(false), []);

	const value = useMemo<AtsContextValue>(
		() => ({
			access,
			report,
			ai,
			retry,
			selectedIssueId,
			selectIssue,
			editIssue,
			isEditingBasics,
			onBasicsOpened,
			view,
			setView,
		}),
		[access, report, ai, retry, selectedIssueId, selectIssue, editIssue, isEditingBasics, onBasicsOpened, view],
	);

	return <AtsContext.Provider value={value}>{children}</AtsContext.Provider>;
}

// --- Highlights in the content editor ------------------------------------------

type AtsHighlights = Pick<AtsContextValue, "selectedIssueId" | "selectIssue" | "setView"> & { issues: AtsIssue[] };

const AtsHighlightsContext = createContext<AtsHighlights | null>(null);

/** The issues to mark in the content editor, or null outside the Review page. */
export const useAtsHighlights = () => useContext(AtsHighlightsContext);

/** Turns the markers on for the content editor inside it. Everywhere else the editor looks as it always did. */
export function AtsHighlightsProvider({ active, children }: { active: boolean; children: ReactNode }) {
	const { report, selectedIssueId, selectIssue, setView } = useAts();
	const value = useMemo(
		() => (active && report ? { issues: report.issues, selectedIssueId, selectIssue, setView } : null),
		[active, report, selectedIssueId, selectIssue, setView],
	);

	return <AtsHighlightsContext.Provider value={value}>{children}</AtsHighlightsContext.Provider>;
}
