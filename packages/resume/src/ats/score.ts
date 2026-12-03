import type { AtsAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData, SectionItem } from "@headcv/schema/resume/data";
import type { AtsEntry, AtsLine, AtsTarget } from "./lines";
import { ATS_ANALYSIS_VERSION } from "@headcv/schema/resume/analysis";
import { getTargetKey, htmlToText, isAchievementSection, listEntries, listEntryLines, listLines } from "./lines";
import {
	countWords,
	findFiller,
	findPlaceholder,
	hashText,
	hasMeasurableResult,
	hasWeakOpener,
	includesTerm,
	isLabelLine,
	isLatinText,
	normalizeText,
} from "./text";

export const ATS_CATEGORIES = ["structure", "measurable", "keywords"] as const;

export type AtsCategory = (typeof ATS_CATEGORIES)[number];

export type AtsImpact = "high" | "medium" | "low";

/** How much each category counts towards the overall score. Adds up to 100. */
export const ATS_WEIGHTS: Record<AtsCategory, number> = { structure: 40, measurable: 35, keywords: 25 };

/**
 * Every check and its share of its category. The share is fixed and split across the entries or lines it
 * looks at, so a long resume does not water down what matters. Checks with nothing to look at are left out.
 */
export const ATS_CHECKS = {
	name: { category: "structure", weight: 3 },
	email: { category: "structure", weight: 4 },
	phone: { category: "structure", weight: 4 },
	headline: { category: "structure", weight: 4 },
	location: { category: "structure", weight: 1 },
	link: { category: "structure", weight: 1 },
	summary: { category: "structure", weight: 4 },
	"summary-length": { category: "structure", weight: 2 },
	history: { category: "structure", weight: 4 },
	"entry-title": { category: "structure", weight: 2 },
	"entry-dates": { category: "structure", weight: 3 },
	"entry-lines": { category: "structure", weight: 3 },
	"entry-bullets": { category: "structure", weight: 2 },
	placeholder: { category: "structure", weight: 6 },
	"no-lines": { category: "measurable", weight: 10 },
	// "Accomplished X, as measured by Y, by doing Z": result is Y (the rules), outcome is X and method is Z (the AI).
	result: { category: "measurable", weight: 6 },
	outcome: { category: "measurable", weight: 3 },
	method: { category: "measurable", weight: 2 },
	verb: { category: "measurable", weight: 3 },
	// Typos are the mistake recruiters reject resumes for most often.
	language: { category: "measurable", weight: 3 },
	length: { category: "measurable", weight: 1 },
	"job-keywords": { category: "keywords", weight: 10 },
	skills: { category: "keywords", weight: 4 },
	"skills-evidence": { category: "keywords", weight: 4 },
	"headline-match": { category: "keywords", weight: 2 },
	filler: { category: "keywords", weight: 2 },
} as const satisfies Record<string, { category: AtsCategory; weight: number }>;

export type AtsCheck = keyof typeof ATS_CHECKS;

/** Checks about the words of a single line: everything a rewrite of that line can fix. */
export const LINE_CHECKS = [
	"result",
	"verb",
	"outcome",
	"method",
	"language",
	"length",
	"filler",
] as const satisfies readonly AtsCheck[];

export type AtsLineCheck = (typeof LINE_CHECKS)[number];

export const isLineCheck = (check: AtsCheck): check is AtsLineCheck =>
	(LINE_CHECKS as readonly string[]).includes(check);

export type AtsIssue = {
	/** Stable while the user edits, so selection and saved state survive a re-score. */
	id: string;
	category: AtsCategory;
	/** Everything wrong here, most important first. A line with several problems is one issue. */
	checks: AtsCheck[];
	target: AtsTarget;
	line?: AtsLine;
	/** The exact words, skills or keywords the issue is about. */
	details: string[];
	/** Overall score this issue costs. */
	points: number;
	impact: AtsImpact;
	/** The AI's rewrite of the line, when it has one. */
	rewrite: string | null;
};

export type AtsReport = {
	overall: number;
	categories: Record<AtsCategory, { score: number; issues: number }>;
	/** Most valuable fix first. */
	issues: AtsIssue[];
	keywords: { fromJob: boolean; found: string[]; missing: string[] } | null;
};

/** Not every line can carry a number; asking for more would push people to invent them. */
export const RESULT_TARGET = 0.6;

const MIN_SKILLS = 5;
const SKILL_EVIDENCE_TARGET = 0.5;
const LINE_WORDS = { min: 5, max: 38 };
const SUMMARY_WORDS = { min: 20, max: 110 };
const WALL_OF_TEXT_WORDS = 45;

/** Mistakes that matter even once: one costs a third of the check, however long the resume is. */
const OCCASIONAL_CHECKS = new Set<AtsCheck>(["placeholder", "filler"]);
const OCCASIONAL_LIMIT = 3;

/** One place a check looked at. `passed` is 1 when it is fine, 0 when it failed, or a share in between. */
type Unit = {
	check: AtsCheck;
	passed: number;
	issue: Pick<AtsIssue, "id" | "target"> & Partial<Pick<AtsIssue, "line" | "details" | "rewrite">>;
};

const impactOf = (points: number): AtsImpact => (points >= 3 ? "high" : points >= 1 ? "medium" : "low");

const within = (value: number | null, { min, max }: { min: number; max: number }) =>
	value === null || (value >= min && value <= max);

const hasText = (value: string | undefined) => !!value?.trim();

const rolesOf = (item: SectionItem) => ("roles" in item ? (item.roles ?? []) : []);

const isDated = (value: object) =>
	["startDate", "endDate", "period"].some((key) => hasText((value as Record<string, string | undefined>)[key]));

/** Lines the score judges: real sentences, not tool lists or leftover template text. */
const listJudgedLines = (data: ResumeData) =>
	listLines(data).filter((line) => !isLabelLine(line.text) && !findPlaceholder(line.text));

/** Saved verdicts answer the AI's current questions; older ones are asked again. */
const isCurrentAnalysis = (ai?: AtsAnalysis | null) => ai?.version === ATS_ANALYSIS_VERSION;

/** Judged lines the AI has not seen yet, or that changed since it did. Identical lines are sent once. */
export function listUncheckedLines(data: ResumeData, ai?: AtsAnalysis | null): AtsLine[] {
	const seen = new Set(isCurrentAnalysis(ai) ? Object.keys(ai?.lines ?? {}) : []);
	return listJudgedLines(data).filter((line) => {
		if (seen.has(line.hash)) return false;
		seen.add(line.hash);
		return true;
	});
}

/** What target keywords are derived from: the job description, or the headline when there is none. */
export const getKeywordSource = (data: ResumeData, jobDescription: string) =>
	hashText(jobDescription.trim() ? `job:${jobDescription}` : `headline:${data.basics.headline}`);

const listSkills = (data: ResumeData): string[] => {
	const terms = listEntries(data).flatMap(({ section, item }) => {
		if (section !== "skills" || !("name" in item)) return [];
		const keywords = "keywords" in item ? item.keywords.filter(hasText) : [];
		return keywords.length > 0 ? keywords : [item.name];
	});
	return [...new Set(terms.map(normalizeText).filter(Boolean))];
};

const entryStrings = ({ item }: AtsEntry): string[] =>
	[item, ...rolesOf(item)].flatMap((value) =>
		Object.entries(value).flatMap(([key, field]) => {
			if (typeof field !== "string" || key === "id" || key.startsWith("icon")) return [];
			return key === "description" ? [htmlToText(field)] : [field];
		}),
	);

function structureUnits(data: ResumeData, entries: AtsEntry[]): Unit[] {
	const { basics, summary } = data;
	const units: Unit[] = [];
	const add = (check: AtsCheck, passed: boolean, target: AtsTarget, details: string[] = []) =>
		units.push({ check, passed: Number(passed), issue: { id: `${check}:${getTargetKey(target)}`, target, details } });
	const addPlaceholder = (texts: string[], target: AtsTarget) => {
		const placeholder = texts.map(findPlaceholder).find(Boolean);
		add("placeholder", !placeholder, target, placeholder ? [placeholder] : []);
	};

	const basicsTarget: AtsTarget = { section: "basics" };
	add("name", hasText(basics.name), basicsTarget);
	add("email", /^\S+@\S+\.\S{2,}$/.test(basics.email.trim()), basicsTarget);
	add("phone", (basics.phone.match(/\p{Nd}/gu)?.length ?? 0) >= 7, basicsTarget);
	add("headline", hasText(basics.headline), basicsTarget);
	add("location", hasText(basics.location), basicsTarget);
	add("link", hasText(basics.website.url) || basics.customFields.some(({ link }) => hasText(link)), basicsTarget);
	addPlaceholder([basics.name, basics.headline, basics.location], basicsTarget);

	const summaryTarget: AtsTarget = { section: "summary" };
	const summaryText = summary.hidden ? "" : normalizeText(htmlToText(summary.content));
	add("summary", summaryText !== "", summaryTarget);
	if (summaryText) add("summary-length", within(countWords(summaryText), SUMMARY_WORDS), summaryTarget);
	addPlaceholder([summaryText], summaryTarget);

	const history = entries.some(({ section }) => section === "experience" || section === "education");
	add("history", history, { section: "experience" });

	for (const entry of entries) {
		const { section, item, target } = entry;

		if (section === "experience" && "position" in item) {
			const positions = [item.position, ...rolesOf(item).map(({ position }) => position)];
			add("entry-title", positions.some(hasText), target);
		}
		if (section === "education" && "degree" in item) {
			add("entry-title", hasText(item.degree) || hasText(item.area), target);
		}
		if (section === "experience" || section === "education" || section === "volunteer") {
			add("entry-dates", [item, ...rolesOf(item)].some(isDated), target);
		}
		if (isAchievementSection(section)) {
			const lines = listEntryLines(entry);
			const [only] = lines;
			add("entry-lines", lines.length > 0, target);
			if (only) {
				const isWall = lines.length === 1 && !only.isListItem && (countWords(only.text) ?? 0) > WALL_OF_TEXT_WORDS;
				add("entry-bullets", !isWall, target);
			}
		}
		addPlaceholder(entryStrings(entry), target);
	}

	return units;
}

const isLineLengthOk = (line: AtsLine) => within(countWords(line.text), LINE_WORDS);

/**
 * What the rules alone find wrong with a line, sent with it to the AI so its rewrite fixes these too.
 * A missing number is listed for every achievement, though the score only asks for one on most of them.
 */
export function findRuleProblems(line: AtsLine): AtsLineCheck[] {
	const problems: AtsLineCheck[] = [];
	if (line.kind === "achievement" && !hasMeasurableResult(line.text)) problems.push("result");
	if (line.kind === "achievement" && !isLineLengthOk(line)) problems.push("length");
	if (isLatinText(line.text) && findFiller(line.text)) problems.push("filler");
	return problems;
}

function lineUnits(lines: AtsLine[], ai: AtsAnalysis | null | undefined): Unit[] {
	const units: Unit[] = [];
	const add = (line: AtsLine, check: AtsCheck, passed: boolean, details: string[] = []) =>
		units.push({
			check,
			passed: Number(passed),
			issue: {
				id: `${ATS_CHECKS[check].category}:${line.id}`,
				target: line.target,
				line,
				details,
				rewrite: ai?.lines[line.hash]?.rewrite ?? null,
			},
		});

	const achievements = lines.filter(({ kind }) => kind === "achievement");
	if (achievements.length === 0) {
		units.push({ check: "no-lines", passed: 0, issue: { id: "no-lines", target: { section: "experience" } } });
	}

	// "Is there a real number?" is mechanical: the rules answered it better than the AI did in our evaluation,
	// and they never change their answer. The AI still flags it, to write a rewrite with a blank for the number.
	const hasResult = (line: AtsLine) => hasMeasurableResult(line.text);
	const hasStrongVerb = (line: AtsLine) => {
		const verdict = ai?.lines[line.hash];
		return verdict ? !verdict.problems.includes("verb") : !hasWeakOpener(line.text);
	};

	// Only as many lines as the target needs are flagged, weakest first, so the list never asks for more than it scores.
	const needed = Math.ceil(achievements.length * RESULT_TARGET);
	const withResult = achievements.filter(hasResult).slice(0, needed);
	const missing = achievements
		.filter((line) => !hasResult(line))
		.sort((left, right) => Number(hasStrongVerb(left)) - Number(hasStrongVerb(right)))
		.slice(0, needed - withResult.length);
	for (const line of withResult) add(line, "result", true);
	for (const line of missing) add(line, "result", false);

	for (const line of lines) {
		const verdict = ai?.lines[line.hash];

		if (line.kind === "achievement") {
			if (verdict || isLatinText(line.text)) add(line, "verb", hasStrongVerb(line));
			// Only the current questions ask about X and Z; older verdicts still answer the rest until checked again.
			if (verdict && isCurrentAnalysis(ai)) {
				const hasOutcome = !verdict.problems.includes("outcome");
				add(line, "outcome", hasOutcome);
				// Z is how a result was reached. Without one, the task itself is the how: the line needs X first.
				if (hasOutcome) add(line, "method", !verdict.problems.includes("method"));
			}
			add(line, "length", isLineLengthOk(line));
		}
		if (verdict) add(line, "language", !verdict.problems.includes("language"));
		if (isLatinText(line.text)) {
			const filler = findFiller(line.text);
			add(line, "filler", !filler, filler ? [filler] : []);
		}
	}

	return units;
}

function keywordUnits(
	data: ResumeData,
	entries: AtsEntry[],
	lines: AtsLine[],
	ai: AtsAnalysis | null | undefined,
): { units: Unit[]; keywords: AtsReport["keywords"] } {
	const units: Unit[] = [];
	const add = (check: AtsCheck, passed: number, target: AtsTarget, details: string[] = []) =>
		units.push({ check, passed, issue: { id: check, target, details } });

	const skills = listSkills(data);
	const positions = entries.flatMap(({ section, item }) => [
		...(section === "experience" && "position" in item ? [item.position] : []),
		...rolesOf(item).map(({ position }) => position),
	]);
	const experience = [...lines.map(({ text }) => text), ...positions].join("\n");

	add("skills", Math.min(1, skills.length / MIN_SKILLS), { section: "skills" });
	if (skills.length > 0) {
		const unproven = skills.filter((skill) => !includesTerm(experience, skill));
		const proven = (skills.length - unproven.length) / Math.ceil(skills.length * SKILL_EVIDENCE_TARGET);
		add("skills-evidence", Math.min(1, proven), { section: "skills" }, unproven);
	}

	const headline = normalizeText(data.basics.headline);
	const headlineWords = headline.match(/[\p{L}\p{Nd}+#.]{3,}/gu) ?? [];
	if (headlineWords.length > 0) {
		const matches = headlineWords.filter((word) => includesTerm(experience, word)).length;
		add("headline-match", Number(matches * 2 >= headlineWords.length), { section: "summary" }, [headline]);
	}

	// Terms picked for an older headline or job post would judge the resume against the wrong role.
	const isCurrent = ai?.keywords?.source === getKeywordSource(data, ai?.jobDescription ?? "");
	if (!ai?.keywords || !isCurrent || ai.keywords.terms.length === 0) return { units, keywords: null };

	const { terms, fromJob } = ai.keywords;
	const summary = data.summary.hidden ? "" : htmlToText(data.summary.content);
	const everything = [headline, summary, ...entries.flatMap(entryStrings), ...skills].join("\n");
	const found = terms.filter((term) => includesTerm(everything, term));
	const missing = terms.filter((term) => !found.includes(term));
	add("job-keywords", found.length / terms.length, { section: "skills" }, missing);

	return { units, keywords: { fromJob, found, missing } };
}

/**
 * Scores a resume. Pure and deterministic: the same resume and the same saved AI verdicts always
 * give the same report. AI only ever answers yes/no questions about single lines; the numbers come from here.
 */
export function scoreResume(data: ResumeData, ai?: AtsAnalysis | null): AtsReport {
	const entries = listEntries(data);
	const lines = listJudgedLines(data);
	const { units: keywordChecks, keywords } = keywordUnits(data, entries, lines, ai);
	const units = [...structureUnits(data, entries), ...lineUnits(lines, ai), ...keywordChecks];

	const looked = new Map<AtsCheck, { places: number; failed: number }>();
	for (const { check, passed } of units) {
		const { places, failed } = looked.get(check) ?? { places: 0, failed: 0 };
		looked.set(check, { places: places + 1, failed: failed + Number(passed < 1) });
	}

	const totals = { structure: 0, measurable: 0, keywords: 0 };
	const lost = { structure: 0, measurable: 0, keywords: 0 };
	for (const check of looked.keys()) totals[ATS_CHECKS[check].category] += ATS_CHECKS[check].weight;

	const issues = new Map<string, AtsIssue>();
	for (const { check, passed, issue } of units) {
		if (passed >= 1) continue;
		const { category, weight } = ATS_CHECKS[check];
		const { places, failed } = looked.get(check) ?? { places: 1, failed: 1 };
		const share = OCCASIONAL_CHECKS.has(check) ? Math.max(OCCASIONAL_LIMIT, failed) : places;
		const loss = (weight * (1 - passed)) / share;
		const points = (ATS_WEIGHTS[category] * loss) / totals[category];
		lost[category] += loss;

		const existing = issues.get(issue.id);
		if (existing) {
			existing.points += points;
			existing.checks.push(check);
			existing.details.push(...(issue.details ?? []));
		} else {
			const details = [...(issue.details ?? [])];
			issues.set(issue.id, { rewrite: null, ...issue, details, category, checks: [check], points, impact: "low" });
		}
	}

	const ranked = [...issues.values()]
		.map((issue) => ({ ...issue, impact: impactOf(issue.points) }))
		.sort((left, right) => right.points - left.points);
	const passedShare = (category: AtsCategory) => 1 - lost[category] / totals[category];
	const summarize = (category: AtsCategory) => ({
		score: Math.round(100 * passedShare(category)),
		issues: ranked.filter((issue) => issue.category === category).length,
	});

	return {
		overall: Math.round(
			ATS_CATEGORIES.reduce((sum, category) => sum + ATS_WEIGHTS[category] * passedShare(category), 0),
		),
		categories: {
			structure: summarize("structure"),
			measurable: summarize("measurable"),
			keywords: summarize("keywords"),
		},
		issues: ranked,
		keywords,
	};
}
