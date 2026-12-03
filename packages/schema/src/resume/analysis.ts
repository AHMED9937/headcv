import z from "zod";

export const analysisDimensionSchema = z.object({
	dimension: z.string().min(1),
	score: z.number().int().min(0).max(100),
	rationale: z.string().min(1),
});

export const analysisSuggestionSchema = z.object({
	title: z.string().min(1),
	impact: z.enum(["high", "medium", "low"]),
	why: z.string().min(1),
	exampleRewrite: z.string().nullable(),
	copyPrompt: z.string().min(1),
});

export const resumeAnalysisSchema = z.object({
	overallScore: z.number().int().min(0).max(100),
	scorecard: z.array(analysisDimensionSchema).min(1),
	suggestions: z.array(analysisSuggestionSchema).max(10),
	strengths: z.array(z.string().min(1)).max(10),
});

/** The longest job description the ATS score reads. Longer posts are mostly boilerplate. */
export const ATS_JOB_DESCRIPTION_MAX_LENGTH = 6000;

/** Raised whenever the questions the AI answers change, so verdicts saved for older questions are asked again. */
export const ATS_ANALYSIS_VERSION = 2;

/**
 * What the AI may say is wrong with one line. Everything else in the ATS score is decided by code.
 * `outcome` and `method` are the X and Z of "accomplished X, as measured by Y, by doing Z"; code finds Y, the number.
 */
export const atsLineProblemSchema = z.enum(["verb", "outcome", "method", "language"]);

const isLineProblem = (problem: string): problem is z.infer<typeof atsLineProblemSchema> =>
	atsLineProblemSchema.safeParse(problem).success;

/** The AI's verdicts behind the ATS score, saved so an unchanged line is never sent to the AI again. */
export const atsAnalysisSchema = z.object({
	/** Absent on analyses saved before version 2. */
	version: z.number().int().optional(),
	/**
	 * Keyed by the line's text fingerprint. An empty problem list means "checked and fine".
	 * Version 1 also saved "result" and "specific", which no longer count, so they are dropped when read.
	 */
	lines: z.record(
		z.string(),
		z.object({
			problems: z.array(z.string()).transform((problems) => problems.filter(isLineProblem)),
			rewrite: z.string().nullable(),
		}),
	),
	/** `source` fingerprints the job description (or headline) the terms came from. */
	keywords: z.object({ source: z.string(), fromJob: z.boolean(), terms: z.array(z.string()) }).nullable(),
	jobDescription: z.string(),
});

export const storedResumeAnalysisSchema = resumeAnalysisSchema.extend({
	/** Absent on analyses saved before the ATS score existed. */
	ats: atsAnalysisSchema.optional(),
	updatedAt: z.coerce.date(),
	modelMeta: z.object({
		provider: z.string().min(1),
		model: z.string().min(1),
	}),
});

export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;

export type StoredResumeAnalysis = z.infer<typeof storedResumeAnalysisSchema>;

export type AtsLineProblem = z.infer<typeof atsLineProblemSchema>;

export type AtsAnalysis = z.infer<typeof atsAnalysisSchema>;
