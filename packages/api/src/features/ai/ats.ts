import type { AtsLine } from "@headcv/resume/ats";
import type { AtsAnalysis, AtsLineProblem, AtsRequirement, ResumeAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { LanguageModel } from "ai";
import { generateText, Output } from "ai";
import z from "zod";
import { analyzeResumeSystemPrompt } from "@headcv/ai/prompts";
import {
	ATS_CATEGORIES,
	getKeywordSource,
	listLines,
	listUncheckedLines,
	matchTerm,
	normalizeText,
	scoreResume,
} from "@headcv/resume/ats";
import { ATS_ANALYSIS_VERSION, atsLineProblemSchema } from "@headcv/schema/resume/analysis";

/** Caps that keep one request small and predictable, whatever the resume or the job post looks like. */
// The answer is only yes/no verdicts and keywords, so it stays small even for 60 lines.
export const ATS_AI_LIMITS = { lines: 60, lineLength: 600, timeoutMs: 45_000, outputTokens: 2000 };

const KEYWORDS = { fromJob: 20, forRole: 12, maxLength: 40, aliases: 3, titleLength: 80 };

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
	// Keywords saved before they carried requirements are asked again once, so they gain other names and weights.
	const isSaved = saved?.keywords?.source === source && saved.keywords.requirements !== undefined;
	const keywordSource = hasRole && !isSaved ? source : null;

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
	keywords: z.array(
		z.object({
			term: z.string(),
			aliases: z.array(z.string()).optional(),
			required: z.boolean().optional(),
		}),
	),
	title: z.string().nullable().optional(),
});

const isKeywordLength = (text: string) => text.length >= 2 && text.length <= KEYWORDS.maxLength;

/**
 * Keeps only what can be trusted: terms from the post written as the post writes them, and other names that are
 * not themselves another term (if the post asks for both Java and JavaScript, "Java" is no other name for either).
 */
export function cleanRequirements(
	raw: z.infer<typeof analysisOutputSchema>["keywords"],
	jobDescription: string,
): AtsRequirement[] {
	const fromJob = jobDescription.trim() !== "";
	const unique = new Map<string, AtsRequirement>();
	for (const { term: rawTerm, aliases = [], required = true } of raw) {
		// From a post, the term as the post writes it; one the post does not contain was made up.
		const term = fromJob ? matchTerm(jobDescription, rawTerm) : normalizeText(rawTerm);
		if (!term || !isKeywordLength(term)) continue;
		const key = term.toLowerCase();
		if (!unique.has(key)) unique.set(key, { term, aliases, required: fromJob ? required : true });
	}

	const terms = new Set(unique.keys());
	return [...unique.values()].slice(0, fromJob ? KEYWORDS.fromJob : KEYWORDS.forRole).map((requirement) => {
		const aliases = new Map<string, string>();
		for (const alias of requirement.aliases.map(normalizeText)) {
			const key = alias.toLowerCase();
			if (isKeywordLength(alias) && !terms.has(key) && !aliases.has(key)) aliases.set(key, alias);
		}
		return { ...requirement, aliases: [...aliases.values()].slice(0, KEYWORDS.aliases) };
	});
}

/** The job title the post hires for, as the post writes it, only when the post really says it. */
const cleanTitle = (title: string | null | undefined, jobDescription: string) => {
	const posted = matchTerm(jobDescription, title ?? "");
	return posted && posted.length <= KEYWORDS.titleLength ? posted : null;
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
		keywords: plan.keywordSource === null ? null : keywordsFrom(output, plan),
	};
}

function keywordsFrom(output: z.infer<typeof analysisOutputSchema>, plan: AtsPlan): AtsAnalysis["keywords"] {
	const requirements = cleanRequirements(output.keywords, plan.jobDescription);
	const fromJob = plan.jobDescription.trim() !== "";
	return {
		source: plan.keywordSource ?? "",
		fromJob,
		// Kept for analyses read by older code; requirements carry the same terms.
		terms: requirements.map(({ term }) => term),
		requirements,
		title: fromJob ? cleanTitle(output.title, plan.jobDescription) : null,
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
