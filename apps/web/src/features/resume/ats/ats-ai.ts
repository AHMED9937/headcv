import type { AtsIssue } from "@headcv/resume/ats";
import type { AtsAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import { t } from "@lingui/core/macro";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { ATS_ANALYSIS_VERSION } from "@headcv/schema/resume/analysis";
import { useAiAssistant } from "@/features/resume/builder/ai-assistant";
import { saveResumeNow } from "@/features/resume/builder/draft";
import { getOrpcErrorMessage } from "@/libs/error-message";
import { orpc } from "@/libs/orpc/client";
import { closeOpenEditor, leaveOpenEditor } from "./ats-navigation";
import { describeEntry, getChatPrompt } from "./ats-prompts";

type Engine = typeof import("@headcv/resume/ats");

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
	jobDescription: string;
	analyze: (jobDescription?: string) => void;
	/** Opens the AI Assistant with a prompt written for this issue, for the user to read and send. */
	askAI: (issue: AtsIssue) => void;
};

const noop = () => {};

export const inertAtsAi: AtsAi = {
	available: false,
	status: "never",
	outdated: false,
	changes: 0,
	isAnalyzing: false,
	jobDescription: "",
	analyze: noop,
	askAI: noop,
};

const aiErrorMessage = (error: unknown) =>
	getOrpcErrorMessage(error, {
		byCode: {
			BAD_GATEWAY: t`Could not reach the AI provider. Please try again.`,
			SERVICE_UNAVAILABLE: t`The AI is very busy right now. Please try again in a minute.`,
			BAD_REQUEST: t`The AI returned an invalid answer. Please try again.`,
			TOO_MANY_REQUESTS: t`Too many requests. Please wait a moment and try again.`,
		},
		fallback: t`Something went wrong. Please try again.`,
	});

/** The AI side of the HeadCV ATS Score: checking lines, and handing issues to the AI Assistant. */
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
	const { askAI: askAssistant } = useAiAssistant();

	const analysisOptions = orpc.resume.analysis.getById.queryOptions({ input: { id: resumeId } });
	const { data: analysis } = useQuery({ ...analysisOptions, enabled: enabled && Boolean(resumeId) });
	const { data: providers } = useQuery({ ...orpc.aiProviders.list.queryOptions(), enabled });
	const ats = analysis?.ats ?? null;
	const available = providers?.some(({ enabled: on, testStatus }) => on && testStatus === "success") ?? false;

	// The result goes straight into the cache, so nothing else needs refetching.
	const analyzeMutation = useMutation({
		...orpc.ai.analyzeResume.mutationOptions(),
		meta: { noInvalidate: true },
		onSuccess: (saved) => queryClient.setQueryData(analysisOptions.queryKey, saved),
		onError: (error) => toast.error(t`Your resume could not be checked.`, { description: aiErrorMessage(error) }),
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
	const analyze = useCallback(
		async (jobDescription?: string) => {
			if (!(await leaveOpenEditor())) return;
			closeOpenEditor();
			await saveResumeNow(resumeId);
			analyzeMutation.mutate({ resumeId, ...(jobDescription === undefined ? {} : { jobDescription }) });
		},
		[analyzeMutation, resumeId],
	);

	const askAI = useCallback(
		(issue: AtsIssue) => {
			if (!engine || !data) return;
			askAssistant(getChatPrompt(issue, describeEntry(engine.listEntries(data), issue.target)));
		},
		[engine, data, askAssistant],
	);

	const ai = useMemo<AtsAi>(
		() => ({
			available,
			status,
			outdated,
			changes,
			isAnalyzing: analyzeMutation.isPending,
			jobDescription: ats?.jobDescription ?? "",
			analyze: (jobDescription) => void analyze(jobDescription),
			askAI,
		}),
		[available, status, outdated, changes, analyzeMutation.isPending, ats, analyze, askAI],
	);

	return { ai, ats };
}
