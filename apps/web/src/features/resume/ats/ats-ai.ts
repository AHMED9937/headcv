import type { AtsIssue, AtsTarget } from "@headcv/resume/ats";
import type { AtsAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import { t } from "@lingui/core/macro";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { ATS_ANALYSIS_VERSION } from "@headcv/schema/resume/analysis";
import { useAiAssistant } from "@/features/resume/builder/ai-assistant";
import { saveResumeNow, useResumeStore, useUpdateResumeData } from "@/features/resume/builder/draft";
import { getOrpcErrorMessage } from "@/libs/error-message";
import { orpc } from "@/libs/orpc/client";
import { getCheckText } from "./ats-labels";
import { closeOpenEditor, leaveOpenEditor } from "./ats-navigation";

type Engine = typeof import("@headcv/resume/ats");

/** A line the user replaced with an AI suggestion in this session, and how to put it back. */
export type AtsFix = {
	issueId: string;
	target: AtsTarget;
	/** The whole field before and after, so Revert restores formatting exactly. */
	before: string;
	after: string;
	text: string;
	gained: number;
};

type AtsAiStatus = "never" | "stale" | "current";

export type AtsAi = {
	/** False when no AI provider is set up: the score then runs on rules alone. */
	available: boolean;
	status: AtsAiStatus;
	/** The saved check answered older questions; checking again adds the newer checks. */
	outdated: boolean;
	/** Lines changed since the last check. */
	changes: number;
	isAnalyzing: boolean;
	/** The fingerprint of the line getting a new suggestion. */
	regenerating: string | null;
	jobDescription: string;
	analyze: (jobDescription?: string) => void;
	regenerate: (issue: AtsIssue) => void;
	/** A suggestion for a line that has none yet. A line the AI has not checked is checked first. */
	suggest: (issue: AtsIssue) => void;
	keep: (issue: AtsIssue, text: string) => void;
	revert: (fix: AtsFix) => void;
	askAI: (issue: AtsIssue) => void;
	fixes: AtsFix[];
};

const noop = () => {};

export const inertAtsAi: AtsAi = {
	available: false,
	status: "never",
	outdated: false,
	changes: 0,
	isAnalyzing: false,
	regenerating: null,
	jobDescription: "",
	analyze: noop,
	regenerate: noop,
	suggest: noop,
	keep: noop,
	revert: noop,
	askAI: noop,
	fixes: [],
};

const aiErrorMessage = (error: unknown) =>
	getOrpcErrorMessage(error, {
		byCode: {
			BAD_GATEWAY: t`Could not reach the AI provider. Please try again.`,
			BAD_REQUEST: t`The AI returned an invalid answer. Please try again.`,
			CONFLICT: t`This line changed since it was checked. Check your resume again.`,
			TOO_MANY_REQUESTS: t`Too many requests. Please wait a moment and try again.`,
		},
		fallback: t`Something went wrong. Please try again.`,
	});

/** What to ask the AI Assistant, written for the user to read and send. */
function getChatPrompt(issue: AtsIssue): string {
	const problems = issue.checks.map((check) => getCheckText(check).title).join(", ");

	if (issue.line) {
		const line = issue.line.text;
		return t`Help me improve this line from my resume: "${line}". What to fix: ${problems}. Use only facts I give you, and ask me for any missing numbers before you change anything.`;
	}
	if (issue.checks.includes("job-keywords")) {
		const keywords = issue.details.join(", ");
		return t`Help me add these keywords to my resume where they are true for me: ${keywords}. Ask me which ones I really have before you change anything.`;
	}
	return t`Help me with this part of my resume: ${problems}. Ask me what you need before you change anything.`;
}

/** The AI side of the HeadCV ATS Score: checking lines, suggestions, and keeping or reverting them. */
export function useAtsAi({
	resumeId,
	enabled,
	engine,
	data,
}: {
	resumeId: string;
	enabled: boolean;
	engine: Engine | undefined;
	data: ResumeData | undefined;
}): { ai: AtsAi; ats: AtsAnalysis | null } {
	const queryClient = useQueryClient();
	const updateResumeData = useUpdateResumeData();
	const { askAI: askAssistant } = useAiAssistant();
	const [fixes, setFixes] = useState<AtsFix[]>([]);

	const analysisOptions = orpc.resume.analysis.getById.queryOptions({ input: { id: resumeId } });
	const { data: analysis } = useQuery({ ...analysisOptions, enabled: enabled && Boolean(resumeId) });
	const { data: providers } = useQuery({ ...orpc.aiProviders.list.queryOptions(), enabled });
	const ats = analysis?.ats ?? null;
	const available = providers?.some(({ enabled: on, testStatus }) => on && testStatus === "success") ?? false;

	// Both results go straight into the cache, so nothing else needs refetching.
	const analyzeMutation = useMutation({
		...orpc.ai.analyzeResume.mutationOptions(),
		meta: { noInvalidate: true },
		onSuccess: (saved) => queryClient.setQueryData(analysisOptions.queryKey, saved),
		onError: (error) => toast.error(t`Your resume could not be checked.`, { description: aiErrorMessage(error) }),
	});
	const rewriteMutation = useMutation({
		...orpc.ai.rewriteAtsLine.mutationOptions(),
		meta: { noInvalidate: true },
		onSuccess: ({ rewrite }, { hash }) =>
			queryClient.setQueryData(analysisOptions.queryKey, (saved) => {
				const verdict = saved?.ats?.lines[hash];
				if (!saved?.ats || !verdict) return saved;
				return { ...saved, ats: { ...saved.ats, lines: { ...saved.ats.lines, [hash]: { ...verdict, rewrite } } } };
			}),
		onError: (error) => toast.error(t`No new suggestion this time.`, { description: aiErrorMessage(error) }),
	});

	const outdated = ats !== null && ats.version !== ATS_ANALYSIS_VERSION;
	const { status, changes } = useMemo(() => {
		if (!engine || !data || !ats) return { status: "never" as const, changes: 0 };
		const changes = engine.listUncheckedLines(data, ats).length;
		const hasRole = ats.jobDescription.trim() !== "" || data.basics.headline.trim() !== "";
		const staleKeywords = hasRole && ats.keywords?.source !== engine.getKeywordSource(data, ats.jobDescription);
		return { status: changes > 0 || staleKeywords ? ("stale" as const) : ("current" as const), changes };
	}, [engine, data, ats]);

	/** The server reads the saved resume, so open edits are settled and saved first. */
	const settle = useCallback(async () => {
		if (!(await leaveOpenEditor())) return false;
		closeOpenEditor();
		await saveResumeNow(resumeId);
		return true;
	}, [resumeId]);

	const analyze = useCallback(
		async (jobDescription?: string) => {
			if (!(await settle())) return;
			analyzeMutation.mutate({ resumeId, ...(jobDescription === undefined ? {} : { jobDescription }) });
		},
		[settle, analyzeMutation, resumeId],
	);

	const regenerate = useCallback(
		(issue: AtsIssue) => {
			if (issue.line) rewriteMutation.mutate({ resumeId, hash: issue.line.hash });
		},
		[rewriteMutation, resumeId],
	);

	const suggest = useCallback(
		(issue: AtsIssue) => {
			const { line } = issue;
			if (!line || !engine || !data) return;
			// One check covers every new line at once; a line it has seen gets just its own new suggestion.
			const unchecked = engine.listUncheckedLines(data, ats).some(({ hash }) => hash === line.hash);
			if (unchecked) void analyze();
			else regenerate(issue);
		},
		[engine, data, ats, analyze, regenerate],
	);

	const keep = useCallback(
		async (issue: AtsIssue, text: string) => {
			const { line } = issue;
			if (!engine || !line || !(await settle())) return;
			const resume = useResumeStore.getState().resume;
			if (!resume) return;

			const draft = structuredClone(resume.data);
			const before = engine.getLineField(draft, line.target);
			if (before === undefined || !engine.replaceLine(draft, line, text)) {
				toast.error(t`This line changed since it was checked. Check your resume again.`);
				return;
			}
			const after = engine.getLineField(draft, line.target) ?? "";
			updateResumeData((current) => {
				engine.setLineField(current, line.target, after);
			});
			// A locked resume refuses the change (and says so); there is then nothing to undo.
			if (engine.getLineField(useResumeStore.getState().resume?.data ?? draft, line.target) !== after) return;

			const gained = engine.scoreResume(draft, ats).overall - engine.scoreResume(resume.data, ats).overall;
			const fix = { issueId: issue.id, target: line.target, before, after, text, gained };
			setFixes((current) => [fix, ...current.filter(({ target }) => target !== line.target)]);
		},
		[engine, settle, updateResumeData, ats],
	);

	const revert = useCallback(
		async (fix: AtsFix) => {
			if (!engine || !(await settle())) return;
			setFixes((current) => current.filter((candidate) => candidate !== fix));
			const data = useResumeStore.getState().resume?.data;
			if (!data || engine.getLineField(data, fix.target) !== fix.after) {
				toast.error(t`This line changed after you kept it, so it cannot be reverted.`);
				return;
			}
			updateResumeData((current) => {
				engine.setLineField(current, fix.target, fix.before);
			});
		},
		[engine, settle, updateResumeData],
	);

	const askAI = useCallback((issue: AtsIssue) => askAssistant(getChatPrompt(issue)), [askAssistant]);

	const ai = useMemo<AtsAi>(
		() => ({
			available,
			status,
			outdated,
			changes,
			isAnalyzing: analyzeMutation.isPending,
			regenerating: rewriteMutation.isPending ? (rewriteMutation.variables?.hash ?? null) : null,
			jobDescription: ats?.jobDescription ?? "",
			analyze: (jobDescription) => void analyze(jobDescription),
			regenerate,
			suggest,
			keep: (issue, text) => void keep(issue, text),
			revert: (fix) => void revert(fix),
			askAI,
			fixes,
		}),
		[
			available,
			status,
			outdated,
			changes,
			analyzeMutation.isPending,
			rewriteMutation.isPending,
			rewriteMutation.variables,
			ats,
			analyze,
			regenerate,
			suggest,
			keep,
			revert,
			askAI,
			fixes,
		],
	);

	return { ai, ats };
}
