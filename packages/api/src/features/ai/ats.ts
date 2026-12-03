import type { AtsLine, AtsLineCheck } from "@headcv/resume/ats";
import type { AtsAnalysis, AtsLineProblem, ResumeAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { LanguageModel } from "ai";
import { generateText, Output } from "ai";
import z from "zod";
import { analyzeResumeSystemPrompt, atsRewriteSystemPrompt } from "@headcv/ai/prompts";
import {
	ATS_CATEGORIES,
	findRuleProblems,
	getKeywordSource,
	includesTerm,
	listLines,
	listUncheckedLines,
	normalizeText,
	scoreResume,
} from "@headcv/resume/ats";
import { ATS_ANALYSIS_VERSION, atsLineProblemSchema } from "@headcv/schema/resume/analysis";

/** Caps that keep one request small and predictable, whatever the resume or the job post looks like. */
export const ATS_AI_LIMITS = { lines: 60, lineLength: 600, rewriteLength: 400, timeoutMs: 45_000, outputTokens: 3000 };

const KEYWORDS = { fromJob: 20, forRole: 12, maxLength: 40 };

/**
 * The placeholders the prompts allow; the web app asks the user for the real value of each. Numbers, and the
 * "how" and "what it achieved" of XYZ: the AI may point out that they are missing, never make them up.
 */
const PLACEHOLDER = /\[(number|percent|amount|time|people|how|outcome)(?: \d+)?\]/giu;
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

// Tools, acronyms and product names: two capitals (SQL, TypeScript, AWS), a + or # (C++, C#), or a leading dot (.NET).
const TECHNICAL_TERM = /^(?:\p{L}*\p{Lu}\p{L}*\p{Lu}[\p{L}\p{N}.]*|\p{L}+[+#]+|\.\p{L}+)$/u;

const technicalTermsIn = (value: string) =>
	(value.replace(PLACEHOLDER, " ").match(/[\p{L}\p{N}+#.]+/gu) ?? [])
		.map((token) => token.replace(/\.+$/u, ""))
		.filter((token) => TECHNICAL_TERM.test(token));

// A blank asks the candidate for what only they know, so it must answer a problem the line really has. A line with
// no outcome gets "[outcome] by [how]": the full XYZ. A line that states its outcome must not be asked for one.
const TEXT_BLANKS: Record<string, readonly string[]> = { how: ["method", "outcome"], outcome: ["outcome"] };

// Models add XYZ blanks out of habit ("... by [how] to [outcome]"). Such a clause starts with a connector, so it can
// be cut cleanly; a blank anywhere else ("Achieved [outcome] ...") cannot, and the rewrite is dropped instead.
const CONNECTOR =
	"(?:resulting in|leading to|in order to|which|that|to|and|by|through|via|using|with|لتحقيق|بهدف|مما أدى إلى|من خلال|عبر|بواسطة|باستخدام)";
// The connector may carry up to two words of its own: "to achieve [outcome]", "بهدف تحقيق [outcome]".
const blankClause = (name: string) =>
	new RegExp(`\\s*,?\\s*${CONNECTOR}(?:\\s+[\\p{L}\\p{M}-]+){0,2}\\s+\\[${name}(?: \\d+)?\\]`, "giu");

const dropUnneededBlanks = (text: string, problems: readonly string[]) => {
	let result = text;
	for (const [blank, needs] of Object.entries(TEXT_BLANKS)) {
		if (!needs.some((problem) => problems.includes(problem))) result = result.replace(blankClause(blank), "");
	}
	// "... system ." after a cut: only punctuation that ends a word, so ".NET" or ".js" stay as written.
	return normalizeText(result).replace(/\s+([,.;])(?=\s|$)/gu, "$1");
};

/**
 * Accepts an AI rewrite only when it cannot put words in the candidate's mouth: no number, tool or acronym they
 * did not write, no placeholder outside the allowed list, no markup. `problems` are what the rewrite was asked to
 * fix. Returns the cleaned rewrite, or null to drop it.
 */
export function acceptRewrite(source: string, rewrite: string, problems: readonly string[]): string | null {
	let text = normalizeText(rewrite.replace(/<[^>]*>/g, " ")).replace(/^[-•*"'“”\s]+|["'“”\s]+$/gu, "");
	text = dropUnneededBlanks(text, problems);
	if (!text || text.length > ATS_AI_LIMITS.rewriteLength || normalizeText(source) === text) return null;
	if (ANY_BRACKETS.test(text.replace(PLACEHOLDER, ""))) return null;
	const blanks = [...text.matchAll(PLACEHOLDER)].map(([, name = ""]) => name.toLowerCase());
	if (blanks.some((blank) => TEXT_BLANKS[blank]?.every((problem) => !problems.includes(problem)))) return null;

	const allowed = numbersIn(source);
	if ([...numbersIn(text)].some((number) => !allowed.has(number))) return null;
	// Saying how (the Z of XYZ) tempts a model to name tools the candidate never used.
	if (technicalTermsIn(text).some((term) => !includesTerm(source, term))) return null;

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
			rewrite: z.string(),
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

/** The single AI call behind an analysis: verdicts and rewrites for new lines, plus keywords when needed. */
export async function analyzeWithAi(model: LanguageModel, data: ResumeData, plan: AtsPlan): Promise<AtsAnalysis> {
	const ids = new Map(plan.lines.map((line, index) => [String(index + 1), line]));
	// The rules' findings go with each line, so one call writes a rewrite for every line with any problem.
	const found = new Map(plan.lines.map((line) => [line, findRuleProblems(line)]));
	const input = {
		role: data.basics.headline,
		lines: [...ids].map(([id, line]) => ({
			id,
			kind: line.kind,
			text: line.text.slice(0, ATS_AI_LIMITS.lineLength),
			current: line.current,
			found: found.get(line) ?? [],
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
	for (const line of plan.lines) lines[line.hash] = { problems: [], rewrite: null };
	for (const answer of output.lines) {
		const line = ids.get(answer.id);
		if (!line) continue;
		const allowed = allowedProblems(line);
		const asked = [...new Set(answer.problems)].filter((problem): problem is AtsLineProblem =>
			allowed.includes(problem as AtsLineProblem),
		);
		// How (Z) is how a result was reached: a line with no outcome (X) yet is not judged on it.
		const problems = asked.includes("outcome") ? asked.filter((problem) => problem !== "method") : asked;
		const toFix = [...problems, ...(found.get(line) ?? [])];
		lines[line.hash] = {
			problems,
			rewrite: toFix.length > 0 ? acceptRewrite(line.text, answer.rewrite, toFix) : null,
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

/** A different version of one line. Returns null when the AI could not write one that passes the checks. */
export async function rewriteWithAi(
	model: LanguageModel,
	data: ResumeData,
	line: AtsLine,
	problems: AtsLineCheck[],
	avoid: string | null,
): Promise<string | null> {
	const input = {
		role: data.basics.headline,
		kind: line.kind,
		text: line.text,
		current: line.current,
		problems,
		avoid: avoid ?? "",
	};

	for (let attempt = 0; attempt < 2; attempt++) {
		const { text } = await generateText({
			model,
			system: atsRewriteSystemPrompt,
			prompt: JSON.stringify(input),
			// Enough variety for "another version"; more made the model add claims the candidate never made.
			temperature: 0.4,
			maxOutputTokens: 200,
			maxRetries: 1,
			abortSignal: AbortSignal.timeout(ATS_AI_LIMITS.timeoutMs),
		});
		const rewrite = acceptRewrite(line.text, text, problems);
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
