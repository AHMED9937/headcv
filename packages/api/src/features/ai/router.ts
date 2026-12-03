import type { ResumeData } from "@headcv/schema/resume/data";
import type { UIMessage } from "ai";
import { ORPCError } from "@orpc/client";
import { type } from "@orpc/server";
import { AISDKError } from "ai";
import { flattenError, ZodError, z } from "zod";
import { isLineCheck, listLines, scoreResume } from "@headcv/resume/ats";
import {
	ATS_ANALYSIS_VERSION,
	ATS_JOB_DESCRIPTION_MAX_LENGTH,
	storedResumeAnalysisSchema,
} from "@headcv/schema/resume/analysis";
import { protectedProcedure } from "../../context";
import { aiRequestRateLimit } from "../../middleware/rate-limit";
import { aiProvidersService } from "../ai-providers/service";
import { ATS_SCORE_PAID_MESSAGE, entitlementService, RESUME_LIMIT_MESSAGE } from "../billing/service";
import { resumeService } from "../resume/service";
import { analyzeWithAi, needsAi, planAnalysis, rewriteWithAi, summarizeForApi } from "./ats";
import { aiService, fileInputSchema, getModel } from "./service";

function isInvalidAiBaseUrlError(error: unknown): boolean {
	return error instanceof Error && error.message === "INVALID_AI_BASE_URL";
}

function isAiProviderGatewayError(error: unknown): boolean {
	return error instanceof AISDKError;
}

function throwAiProviderGatewayError(): never {
	throw new ORPCError("BAD_GATEWAY", { message: "Could not reach the AI provider." });
}

function throwAiProviderConfigError(): never {
	throw new ORPCError("BAD_REQUEST", { message: "Invalid AI provider configuration." });
}

function throwResumeStructureError(error: ZodError): never {
	throw new ORPCError("BAD_REQUEST", {
		message: "Invalid resume data structure",
		cause: flattenError(error),
	});
}

async function getRunnableProvider(userId: string) {
	const provider = await aiProvidersService.getDefaultRunnable({ userId });

	if (!provider) throw new ORPCError("BAD_REQUEST", { message: "No tested AI provider is available." });

	return provider;
}

/** The HeadCV ATS Score is paid-only. The structured reason lets the web app open the right upgrade prompt. */
async function assertAtsScoreAccess(userId: string) {
	if (await entitlementService.hasPaidAccess(userId)) return;
	throw new ORPCError("UPGRADE_REQUIRED", { message: ATS_SCORE_PAID_MESSAGE, data: { reason: "ats-score" } });
}

export const aiRouter = {
	parsePdf: protectedProcedure
		.route({
			method: "POST",
			path: "/ai/parse-pdf",
			tags: ["AI"],
			operationId: "parseResumePdf",
			summary: "Parse a PDF file into resume data",
			description:
				"Extracts structured resume data from a PDF file using the specified AI provider. The file should be sent as a base64-encoded string along with AI provider credentials. Returns a complete ResumeData object. Requires authentication.",
			successDescription: "The PDF was successfully parsed into structured resume data.",
		})
		.input(z.object({ aiProviderId: z.string().optional(), file: fileInputSchema }))
		.use(aiRequestRateLimit)
		.errors({
			BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
			BAD_REQUEST: { message: "The AI returned an improperly formatted structure.", status: 400 },
			UPGRADE_REQUIRED: { message: RESUME_LIMIT_MESSAGE, status: 403 },
		})
		.handler(async ({ context, input }): Promise<ResumeData> => {
			// Parsing feeds a new resume, so fail fast before spending AI credits.
			const { canCreate } = await entitlementService.getResumeAllowance(context.user.id);
			if (!canCreate) throw new ORPCError("UPGRADE_REQUIRED", { message: RESUME_LIMIT_MESSAGE });

			try {
				const provider = await getRunnableProvider(context.user.id);
				return await aiService.parsePdf({
					provider: provider.provider,
					model: provider.model,
					apiKey: provider.apiKey,
					baseURL: provider.baseURL ?? "",
					file: input.file,
				});
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError();
				if (error instanceof ZodError) throwResumeStructureError(error);
				throw error;
			}
		}),

	parseDocx: protectedProcedure
		.route({
			method: "POST",
			path: "/ai/parse-docx",
			tags: ["AI"],
			operationId: "parseResumeDocx",
			summary: "Parse a DOCX file into resume data",
			description:
				"Extracts structured resume data from a DOCX or DOC file using the specified AI provider. The file should be sent as a base64-encoded string along with AI provider credentials and the document's media type. Returns a complete ResumeData object. Requires authentication.",
			successDescription: "The DOCX was successfully parsed into structured resume data.",
		})
		.input(
			z.object({
				aiProviderId: z.string().optional(),
				file: fileInputSchema,
				mediaType: z.enum([
					"application/msword",
					"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
				]),
			}),
		)
		.use(aiRequestRateLimit)
		.errors({
			BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
			BAD_REQUEST: { message: "The AI returned an improperly formatted structure.", status: 400 },
			UPGRADE_REQUIRED: { message: RESUME_LIMIT_MESSAGE, status: 403 },
		})
		.handler(async ({ context, input }) => {
			// Parsing feeds a new resume, so fail fast before spending AI credits.
			const { canCreate } = await entitlementService.getResumeAllowance(context.user.id);
			if (!canCreate) throw new ORPCError("UPGRADE_REQUIRED", { message: RESUME_LIMIT_MESSAGE });

			try {
				const provider = await getRunnableProvider(context.user.id);
				return await aiService.parseDocx({
					provider: provider.provider,
					model: provider.model,
					apiKey: provider.apiKey,
					baseURL: provider.baseURL ?? "",
					mediaType: input.mediaType,
					file: input.file,
				});
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError();
				if (error instanceof ZodError) throwResumeStructureError(error);
				throw error;
			}
		}),

	chat: protectedProcedure
		.route({
			method: "POST",
			path: "/ai/chat",
			tags: ["AI"],
			operationId: "aiChat",
			summary: "Chat with AI to modify resume",
			description:
				"Streams a chat response from the configured AI provider. The LLM can call the propose_resume_patches tool to generate JSON Patch proposals for explicit user approval. Requires authentication and AI provider credentials.",
		})
		.input(
			type<{
				aiProviderId?: string;
				messages: UIMessage[];
				resumeId: string;
			}>(),
		)
		.use(aiRequestRateLimit)
		.errors({
			UPGRADE_REQUIRED: { message: "AI chat limit reached. Upgrade your plan.", status: 403 },
		})
		.handler(async ({ context, input }) => {
			const reserved = await entitlementService.reserveAiChat(context.user.id);
			if (!reserved) {
				throw new ORPCError("UPGRADE_REQUIRED", {
					message: "AI chat limit reached. Upgrade your plan for unlimited AI chats.",
				});
			}

			try {
				const [provider, resume] = await Promise.all([
					getRunnableProvider(context.user.id),
					resumeService.getById({ id: input.resumeId, userId: context.user.id }),
				]);

				return await aiService.chat({
					provider: provider.provider,
					model: provider.model,
					apiKey: provider.apiKey,
					baseURL: provider.baseURL ?? "",
					messages: input.messages,
					resumeData: resume.data,
					resumeUpdatedAt: resume.updatedAt,
				});
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError();
				throw error;
			}
		}),

	analyzeResume: protectedProcedure
		.route({
			method: "POST",
			path: "/ai/analyze-resume",
			tags: ["AI"],
			operationId: "analyzeResume",
			summary: "Check the resume for the HeadCV ATS Score and persist the result",
			description:
				"Asks AI about the lines of the resume that changed since the last check (and for target keywords when the job description or headline changed), then persists the verdicts with a scorecard derived from them. An unchanged resume makes no AI call. Requires authentication and a paid plan.",
			successDescription: "The persisted analysis, including the verdicts behind the HeadCV ATS Score.",
		})
		.input(
			z.object({
				aiProviderId: z.string().optional(),
				resumeId: z.string(),
				/** Omitted keeps the saved job description; an empty string removes it. */
				jobDescription: z.string().trim().max(ATS_JOB_DESCRIPTION_MAX_LENGTH).optional(),
			}),
		)
		.use(aiRequestRateLimit)
		.output(storedResumeAnalysisSchema)
		.errors({
			BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
			BAD_REQUEST: { message: "The AI returned an improperly formatted structure.", status: 400 },
			UPGRADE_REQUIRED: { message: ATS_SCORE_PAID_MESSAGE, status: 403 },
		})
		.handler(async ({ context, input }) => {
			// Ownership first (never reveal a resume to someone who can't act on it), then the plan.
			const resume = await resumeService.getById({ id: input.resumeId, userId: context.user.id });
			await assertAtsScoreAccess(context.user.id);

			const saved = await resumeService.analysis.getById({ id: input.resumeId, userId: context.user.id });
			const plan = planAnalysis(resume.data, saved?.ats, input.jobDescription ?? saved?.ats?.jobDescription ?? "");
			const unchanged = !needsAi(plan) && saved?.ats?.jobDescription === plan.jobDescription;
			if (saved && unchanged) return saved;

			try {
				const provider = needsAi(plan) ? await getRunnableProvider(context.user.id) : null;
				const ats = provider
					? await analyzeWithAi(getModel({ ...provider, baseURL: provider.baseURL ?? "" }), resume.data, plan)
					: {
							version: ATS_ANALYSIS_VERSION,
							lines: plan.known,
							keywords: saved?.ats?.keywords ?? null,
							jobDescription: plan.jobDescription,
						};

				return await resumeService.analysis.upsert({
					id: input.resumeId,
					userId: context.user.id,
					analysis: {
						...summarizeForApi(resume.data, ats),
						ats,
						updatedAt: new Date(),
						modelMeta: provider
							? { provider: provider.provider, model: provider.model }
							: (saved?.modelMeta ?? { provider: "none", model: "none" }),
					},
				});
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError();
				if (error instanceof ZodError) {
					throw new ORPCError("BAD_REQUEST", {
						message: "Invalid resume analysis structure",
						cause: flattenError(error),
					});
				}
				throw error;
			}
		}),

	rewriteAtsLine: protectedProcedure
		.route({
			method: "POST",
			path: "/ai/rewrite-ats-line",
			tags: ["AI"],
			operationId: "rewriteAtsLine",
			summary: "Suggest another version of one resume line",
			description:
				"Writes a new suggestion for one line of the resume, identified by the fingerprint of its words, and saves it with the analysis. The line is read from the saved resume, never from the request. Requires authentication and a paid plan.",
			successDescription: "The new suggestion.",
		})
		.input(z.object({ resumeId: z.string(), hash: z.string().min(1).max(32) }))
		.use(aiRequestRateLimit)
		.output(z.object({ rewrite: z.string() }))
		.errors({
			BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
			CONFLICT: { message: "This line has changed since it was checked.", status: 409 },
			UPGRADE_REQUIRED: { message: ATS_SCORE_PAID_MESSAGE, status: 403 },
		})
		.handler(async ({ context, input }) => {
			const resume = await resumeService.getById({ id: input.resumeId, userId: context.user.id });
			await assertAtsScoreAccess(context.user.id);

			const line = listLines(resume.data).find(({ hash }) => hash === input.hash);
			const saved = await resumeService.analysis.getById({ id: input.resumeId, userId: context.user.id });
			const verdict = saved?.ats?.lines[input.hash];
			if (!line || !saved?.ats || !verdict) throw new ORPCError("CONFLICT");

			// What to fix comes from the score, so the rewrite also fixes what the rules found, not only the AI.
			const checks = scoreResume(resume.data, saved.ats)
				.issues.filter((issue) => issue.line?.hash === input.hash)
				.flatMap(({ checks }) => checks)
				.filter(isLineCheck);
			if (checks.length === 0) throw new ORPCError("CONFLICT");

			try {
				const provider = await getRunnableProvider(context.user.id);
				const model = getModel({ ...provider, baseURL: provider.baseURL ?? "" });
				const rewrite = await rewriteWithAi(model, resume.data, line, [...new Set(checks)], verdict.rewrite);
				if (!rewrite) throwAiProviderGatewayError();

				const ats = { ...saved.ats, lines: { ...saved.ats.lines, [input.hash]: { ...verdict, rewrite } } };
				await resumeService.analysis.upsert({
					id: input.resumeId,
					userId: context.user.id,
					analysis: { ...saved, ats, updatedAt: new Date() },
				});
				return { rewrite };
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError();
				throw error;
			}
		}),
};
