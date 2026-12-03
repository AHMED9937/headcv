import type { AtsLine } from "@headcv/resume/ats";
import type { AtsAnalysis, AtsLineProblem, ResumeAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { LanguageModel } from "ai";
import { generateText, Output } from "ai";
import z from "zod";
import { analyzeResumeSystemPrompt } from "@headcv/ai/prompts";
import {
	ATS_CATEGORIES,
	getKeywordSource,
	includesTerm,
	listLines,
	listUncheckedLines,
	normalizeText,
	scoreResume,
} from "@headcv/resume/ats";
import { ATS_ANALYSIS_VERSION, atsLineProblemSchema } from "@headcv/schema/resume/analysis";

/** Caps that keep one request small and predictable, whatever the resume or the job post looks like. */
// The answer is only yes/no verdicts and keywords, so it stays small even for 60 lines.
export const ATS_AI_LIMITS = { lines: 60, lineLength: 600, timeoutMs: 45_000, outputTokens: 2000 };

const KEYWORDS = { fromJob: 20, forRole: 12, maxLength: 40 };

/** Problems that make sense for this kind of line; anything else the AI says is ignored. */
const allowedProblems = (line: AtsLine): readonly AtsLineProblem[] =>
	line.kind === "achievement" ? ["verb", "outcome", "method", "language"] : ["language"];

export type AtsPlan = {
	/** Saved verdicts for lines that are still in the resume. */
	known: AtsAnalysis["lines"];
	lines: AtsLine[];
	jobDescription: string;
	keywordSource: string | null;
};

/** Decides what, if anything, the AI must look at. Unchanged lines are never sent twice. */
export function planAnalysis(data: ResumeData, saved: AtsAnalysis | undefined, jobDescription: string): AtsPlan {
	const hashes = new Set(listLines(data).map(({ hash }) => hash));
	// Verdicts for older questions are asked again, so every line gets the current checks.
	const current = saved?.version === ATS_ANALYSIS_VERSION ? saved.lines : {};
	const known = Object.fromEntries(Object.entries(current).filter(([hash]) => hashes.has(hash)));
	const lines = listUncheckedLines(data, {
		version: ATS_ANALYSIS_VERSION,
		lines: known,
		keywords: null,
		jobDescription,
	}).slice(0, ATS_AI_LIMITS.lines);

	const hasRole = jobDescription.trim() !== "" || data.basics.headline.trim() !== "";
	const source = getKeywordSource(data, jobDescription);
	const keywordSource = hasRole && saved?.keywords?.source !== source ? source : null;

	return { known, lines, jobDescription, keywordSource };
}

export const needsAi = (plan: AtsPlan) => plan.lines.length > 0 || plan.keywordSource !== null;

// Problems are read as plain strings and filtered below: one unexpected label must not throw away the whole answer.
const analysisOutputSchema = z.object({
	lines: z.array(
		z.object({
			id: z.string(),
			problems: z.array(z.string()).describe(`Any of: ${atsLineProblemSchema.options.join(", ")}`),
		}),
	),
	keywords: z.array(z.string()),
});

const cleanKeywords = (terms: string[], jobDescription: string) => {
	const fromJob = jobDescription.trim() !== "";
	const unique = new Map<string, string>();
	for (const term of terms.map(normalizeText)) {
		if (term.length < 2 || term.length > KEYWORDS.maxLength) continue;
		// A keyword "from the job post" that is not in the job post was made up.
		if (fromJob && !includesTerm(jobDescription, term)) continue;
		if (!unique.has(term.toLowerCase())) unique.set(term.toLowerCase(), term);
	}
	return [...unique.values()].slice(0, fromJob ? KEYWORDS.fromJob : KEYWORDS.forRole);
};

/** The single AI call behind an analysis: verdicts for new lines, plus keywords when needed. */
export async function analyzeWithAi(model: LanguageModel, data: ResumeData, plan: AtsPlan): Promise<AtsAnalysis> {
	const ids = new Map(plan.lines.map((line, index) => [String(index + 1), line]));
	const input = {
		role: data.basics.headline,
		lines: [...ids].map(([id, line]) => ({
			id,
			kind: line.kind,
			text: line.text.slice(0, ATS_AI_LIMITS.lineLength),
			current: line.current,
		})),
		jobDescription: plan.jobDescription,
		wantKeywords: plan.keywordSource !== null,
	};

	const { output } = await generateText({
		model,
		system: analyzeResumeSystemPrompt,
		prompt: JSON.stringify(input),
		output: Output.object({ schema: analysisOutputSchema }),
		temperature: 0,
		maxOutputTokens: ATS_AI_LIMITS.outputTokens,
		maxRetries: 1,
		abortSignal: AbortSignal.timeout(ATS_AI_LIMITS.timeoutMs),
	});

	// Every line that was sent gets a verdict, so a clean line is not sent again.
	const lines: AtsAnalysis["lines"] = { ...plan.known };
	for (const line of plan.lines) lines[line.hash] = { problems: [] };
	for (const answer of output.lines) {
		const line = ids.get(answer.id);
		if (!line) continue;
		const allowed = allowedProblems(line);
		const asked = [...new Set(answer.problems)].filter((problem): problem is AtsLineProblem =>
			allowed.includes(problem as AtsLineProblem),
		);
		// How (Z) is how a result was reached: a line with no outcome (X) yet is not judged on it.
		lines[line.hash] = {
			problems: asked.includes("outcome") ? asked.filter((problem) => problem !== "method") : asked,
		};
	}

	return {
		version: ATS_ANALYSIS_VERSION,
		lines,
		jobDescription: plan.jobDescription,
		keywords:
			plan.keywordSource === null
				? null
				: {
						source: plan.keywordSource,
						fromJob: plan.jobDescription.trim() !== "",
						terms: cleanKeywords(output.keywords, plan.jobDescription),
					},
	};
}

const CATEGORY_NAMES = { structure: "Resume Structure", measurable: "Measurable Results", keywords: "Keyword Usage" };

/**
 * The older analysis fields, derived from the ATS score so the API and the MCP tool keep their contract.
 * The numbers are the same ones the web app shows.
 */
export function summarizeForApi(data: ResumeData, ats: AtsAnalysis): ResumeAnalysis {
	const report = scoreResume(data, ats);

	return {
		overallScore: report.overall,
		scorecard: ATS_CATEGORIES.map((category) => ({
			dimension: CATEGORY_NAMES[category],
			score: report.categories[category].score,
			rationale: `${report.categories[category].issues} issue(s) found.`,
		})),
		suggestions: report.issues.slice(0, 10).map((issue) => {
			const what = issue.line?.text ?? issue.details.join(", ");
			const title = `${CATEGORY_NAMES[issue.category]}: ${issue.checks.join(", ")}`;
			return {
				title,
				impact: issue.impact,
				why: what ? `${title} in "${what}".` : title,
				// The ATS score points to problems; the fix is the candidate's, with or without the AI Assistant.
				exampleRewrite: null,
				copyPrompt: `Improve this part of my resume (${issue.checks.join(", ")})${what ? `: ${what}` : "."} Keep every fact true.`,
			};
		}),
		strengths: ATS_CATEGORIES.filter((category) => report.categories[category].score >= 80).map(
			(category) => `${CATEGORY_NAMES[category]} is strong.`,
		),
	};
}
