import type { AtsLine } from "@headcv/resume/ats";
import type { AtsAnalysis, AtsLineProblem, ResumeAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { LanguageModel } from "ai";
import { generateText, Output } from "ai";
import z from "zod";
import { analyzeResumeSystemPrompt, atsRewriteSystemPrompt } from "@headcv/ai/prompts";
import {
	ATS_CATEGORIES,
	getKeywordSource,
	includesTerm,
	listLines,
	listUncheckedLines,
	normalizeText,
	scoreResume,
} from "@headcv/resume/ats";
import { atsLineProblemSchema } from "@headcv/schema/resume/analysis";

/** Caps that keep one request small and predictable, whatever the resume or the job post looks like. */
export const ATS_AI_LIMITS = { lines: 60, lineLength: 600, rewriteLength: 400, timeoutMs: 45_000, outputTokens: 3000 };

const KEYWORDS = { fromJob: 20, forRole: 12, maxLength: 40 };

/** The placeholders the prompts allow; the web app asks the user for the real value of each. */
const PLACEHOLDER = /\[(number|percent|amount|time|people)(?: \d+)?\]/giu;
const ANY_BRACKETS = /[[\]]/u;
const NUMBER_WORDS =
	/\b(?:zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|millions?|billions?|half|halved|doubled|tripled|quadrupled)\b/giu;

// Arabic-Indic (U+0660) and Persian (U+06F0) digits start on a multiple of 16, so the low four bits are the value.
const toLatinDigits = (value: string) =>
	value.replace(/[\u0660-\u0669\u06f0-\u06f9]/gu, (digit) => String((digit.codePointAt(0) ?? 0) % 16));

const numbersIn = (value: string) =>
	new Set([
		...(toLatinDigits(value.replace(PLACEHOLDER, "")).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, "")),
		...(value.match(NUMBER_WORDS) ?? []).map((word) => word.toLowerCase()),
	]);

/**
 * Accepts an AI rewrite only when it cannot put words in the candidate's mouth: no number they did not write,
 * no placeholder outside the allowed list, no markup. Returns the cleaned rewrite, or null to drop it.
 */
export function acceptRewrite(source: string, rewrite: string): string | null {
	let text = normalizeText(rewrite.replace(/<[^>]*>/g, " ")).replace(/^[-•*"'“”\s]+|["'“”\s]+$/gu, "");
	if (!text || text.length > ATS_AI_LIMITS.rewriteLength || normalizeText(source) === text) return null;
	if (ANY_BRACKETS.test(text.replace(PLACEHOLDER, ""))) return null;

	const allowed = numbersIn(source);
	if ([...numbersIn(text)].some((number) => !allowed.has(number))) return null;

	// The same placeholder twice would get one shared value, so each gets its own number.
	const seen = new Map<string, number>();
	text = text.replace(PLACEHOLDER, (_match, name: string) => {
		const key = name.toLowerCase();
		const count = (seen.get(key) ?? 0) + 1;
		seen.set(key, count);
		return count === 1 ? `[${key}]` : `[${key} ${count}]`;
	});
	return text;
}

/** Problems that make sense for this kind of line; anything else the AI says is ignored. */
const allowedProblems = (line: AtsLine): readonly AtsLineProblem[] =>
	line.kind === "achievement" ? ["result", "verb", "specific", "language"] : ["specific", "language"];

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
	const known = Object.fromEntries(Object.entries(saved?.lines ?? {}).filter(([hash]) => hashes.has(hash)));
	const lines = listUncheckedLines(data, { lines: known, keywords: null, jobDescription }).slice(
		0,
		ATS_AI_LIMITS.lines,
	);

	const hasRole = jobDescription.trim() !== "" || data.basics.headline.trim() !== "";
	const source = getKeywordSource(data, jobDescription);
	const keywordSource = hasRole && saved?.keywords?.source !== source ? source : null;

	return { known, lines, jobDescription, keywordSource };
}

export const needsAi = (plan: AtsPlan) => plan.lines.length > 0 || plan.keywordSource !== null;

const analysisOutputSchema = z.object({
	lines: z.array(z.object({ id: z.string(), problems: z.array(atsLineProblemSchema), rewrite: z.string() })),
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

/** The single AI call behind an analysis: verdicts and rewrites for new lines, plus keywords when needed. */
export async function analyzeWithAi(model: LanguageModel, data: ResumeData, plan: AtsPlan): Promise<AtsAnalysis> {
	const ids = new Map(plan.lines.map((line, index) => [String(index + 1), line]));
	const input = {
		role: data.basics.headline,
		lines: [...ids].map(([id, line]) => ({ id, kind: line.kind, text: line.text.slice(0, ATS_AI_LIMITS.lineLength) })),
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
	for (const line of plan.lines) lines[line.hash] = { problems: [], rewrite: null };
	for (const answer of output.lines) {
		const line = ids.get(answer.id);
		if (!line) continue;
		const allowed = allowedProblems(line);
		const problems = [...new Set(answer.problems)].filter((problem) => allowed.includes(problem));
		lines[line.hash] = { problems, rewrite: problems.length > 0 ? acceptRewrite(line.text, answer.rewrite) : null };
	}

	return {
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

/** A different version of one line. Returns null when the AI could not write one that passes the checks. */
export async function rewriteWithAi(
	model: LanguageModel,
	data: ResumeData,
	line: AtsLine,
	problems: AtsLineProblem[],
	avoid: string | null,
): Promise<string | null> {
	const input = { role: data.basics.headline, kind: line.kind, text: line.text, problems, avoid: avoid ?? "" };

	for (let attempt = 0; attempt < 2; attempt++) {
		const { text } = await generateText({
			model,
			system: atsRewriteSystemPrompt,
			prompt: JSON.stringify(input),
			temperature: 0.7,
			maxOutputTokens: 200,
			maxRetries: 1,
			abortSignal: AbortSignal.timeout(ATS_AI_LIMITS.timeoutMs),
		});
		const rewrite = acceptRewrite(line.text, text);
		if (rewrite && rewrite !== avoid) return rewrite;
	}
	return null;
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
				exampleRewrite: issue.rewrite,
				copyPrompt: `Improve this part of my resume (${issue.checks.join(", ")})${what ? `: ${what}` : "."} Keep every fact true.`,
			};
		}),
		strengths: ATS_CATEGORIES.filter((category) => report.categories[category].score >= 80).map(
			(category) => `${CATEGORY_NAMES[category]} is strong.`,
		),
	};
}
