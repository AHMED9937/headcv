import type { ResumeData } from "@headcv/schema/resume/data";
import type { UIMessage } from "ai";
import type { AiCredentials } from "./service";
import { ORPCError } from "@orpc/client";
import { type } from "@orpc/server";
import { AISDKError } from "ai";
import { flattenError, ZodError, z } from "zod";
import {
	ATS_ANALYSIS_VERSION,
	ATS_JOB_DESCRIPTION_MAX_LENGTH,
	storedResumeAnalysisSchema,
} from "@headcv/schema/resume/analysis";
import { protectedProcedure } from "../../context";
import { aiRequestRateLimit } from "../../middleware/rate-limit";
import { aiProvidersService } from "../ai-providers/service";
import { aiProcedure, importProcedure } from "../billing/ai-procedure";
import { ATS_SCORE_PAID_MESSAGE, entitlementService, RESUME_LIMIT_MESSAGE } from "../billing/service";
import { upgradeRequired } from "../billing/upgrade-required";
import { resumeService } from "../resume/service";
import { analyzeWithAi, needsAi, planAnalysis, summarizeForApi } from "./ats";
import { EmptyRewriteError, rewriteField, rewriteFieldInputSchema } from "./rewrite-field";
import {
	aiService,
	DOCX_MEDIA_TYPES,
	fileInputSchema,
	getModel,
	IMAGE_MEDIA_TYPES,
	isProviderBusyError,
	MAX_RESUME_TEXT_LENGTH,
} from "./service";

function isInvalidAiBaseUrlError(error: unknown): boolean {
	return error instanceof Error && error.message === "INVALID_AI_BASE_URL";
}

function isAiProviderGatewayError(error: unknown): boolean {
	return error instanceof AISDKError;
}

const AI_BUSY_MESSAGE = "The AI is very busy right now. Please try again in a minute.";

function throwAiProviderGatewayError(error: unknown): never {
	if (isProviderBusyError(error)) throw new ORPCError("SERVICE_UNAVAILABLE", { message: AI_BUSY_MESSAGE });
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

const AI_LIMIT_MESSAGE = "AI limit reached. Upgrade your plan for unlimited AI.";

/** The HeadCV ATS Score is paid-only. The structured reason lets the web app open the right upgrade prompt. */
async function assertAtsScoreAccess(userId: string) {
	if (await entitlementService.hasPaidAccess(userId)) return;
	throw upgradeRequired("ats-score", ATS_SCORE_PAID_MESSAGE);
}

/** Runs one import read with the platform AI and turns provider and shape failures into the API errors. */
async function readResume(userId: string, read: (credentials: AiCredentials) => Promise<ResumeData>) {
	try {
		const provider = await getRunnableProvider(userId);
		return await read({
			provider: provider.provider,
			model: provider.model,
			apiKey: provider.apiKey,
			baseURL: provider.baseURL ?? "",
			fallbackModel: provider.fallbackModel,
		});
	} catch (error) {
		if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
		if (isAiProviderGatewayError(error)) throwAiProviderGatewayError(error);
		if (error instanceof ZodError) throwResumeStructureError(error);
		throw error;
	}
}

const importErrors = {
	BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
	SERVICE_UNAVAILABLE: { message: AI_BUSY_MESSAGE, status: 503 },
	BAD_REQUEST: { message: "The AI returned an improperly formatted structure.", status: 400 },
	UPGRADE_REQUIRED: { message: RESUME_LIMIT_MESSAGE, status: 403 },
};

const MIN_RESUME_TEXT_LENGTH = 50;

export const aiRouter = {
	parsePdf: importProcedure
		.route({
			method: "POST",
			path: "/ai/parse-pdf",
			tags: ["AI"],
			operationId: "parseResumePdf",
			summary: "Parse a PDF file into resume data",
			description:
				"Extracts structured resume data from a PDF file using the configured AI provider. The file should be sent as a base64-encoded string. Returns a complete ResumeData object. Requires authentication; a free plan allows one import, and only while it has room for its one resume.",
			successDescription: "The PDF was successfully parsed into structured resume data.",
		})
		.input(z.object({ aiProviderId: z.string().optional(), file: fileInputSchema }))
		.use(aiRequestRateLimit)
		.errors(importErrors)
		.handler(({ context, input }) =>
			readResume(context.user.id, (credentials) => aiService.parsePdf({ ...credentials, file: input.file })),
		),

	parseDocx: importProcedure
		.route({
			method: "POST",
			path: "/ai/parse-docx",
			tags: ["AI"],
			operationId: "parseResumeDocx",
			summary: "Parse a DOCX file into resume data",
			description:
				"Extracts structured resume data from a DOCX or DOC file using the configured AI provider. The file should be sent as a base64-encoded string along with the document's media type. Returns a complete ResumeData object. Requires authentication; a free plan allows one import, and only while it has room for its one resume.",
			successDescription: "The DOCX was successfully parsed into structured resume data.",
		})
		.input(
			z.object({ aiProviderId: z.string().optional(), file: fileInputSchema, mediaType: z.enum(DOCX_MEDIA_TYPES) }),
		)
		.use(aiRequestRateLimit)
		.errors(importErrors)
		.handler(({ context, input }) =>
			readResume(context.user.id, (credentials) =>
				aiService.parseDocx({ ...credentials, file: input.file, mediaType: input.mediaType }),
			),
		),

	parseImage: importProcedure
		.route({
			method: "POST",
			path: "/ai/parse-image",
			tags: ["AI"],
			operationId: "parseResumeImage",
			summary: "Parse a resume photo or screenshot into resume data",
			description:
				"Extracts structured resume data from a PNG or JPEG image of a resume (a photo, scan or screenshot) using the configured AI provider. The file should be sent as a base64-encoded string along with its media type. Returns a complete ResumeData object. Requires authentication; a free plan allows one import, and only while it has room for its one resume.",
			successDescription: "The image was successfully parsed into structured resume data.",
		})
		.input(z.object({ file: fileInputSchema, mediaType: z.enum(IMAGE_MEDIA_TYPES) }))
		.use(aiRequestRateLimit)
		.errors(importErrors)
		.handler(({ context, input }) =>
			readResume(context.user.id, (credentials) =>
				aiService.parseImage({ ...credentials, file: input.file, mediaType: input.mediaType }),
			),
		),

	parseText: importProcedure
		.route({
			method: "POST",
			path: "/ai/parse-text",
			tags: ["AI"],
			operationId: "parseResumeText",
			summary: "Parse pasted resume text into resume data",
			description:
				"Extracts structured resume data from plain resume text using the configured AI provider. Returns a complete ResumeData object. Requires authentication; a free plan allows one import, and only while it has room for its one resume.",
			successDescription: "The text was successfully parsed into structured resume data.",
		})
		.input(z.object({ text: z.string().trim().min(MIN_RESUME_TEXT_LENGTH).max(MAX_RESUME_TEXT_LENGTH) }))
		.use(aiRequestRateLimit)
		.errors(importErrors)
		.handler(({ context, input }) =>
			readResume(context.user.id, (credentials) => aiService.parseText({ ...credentials, text: input.text })),
		),

	chat: aiProcedure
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
					fallbackModel: provider.fallbackModel,
					messages: input.messages,
					resumeData: resume.data,
					resumeUpdatedAt: resume.updatedAt,
				});
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError(error);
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
			SERVICE_UNAVAILABLE: { message: AI_BUSY_MESSAGE, status: 503 },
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
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError(error);
				if (error instanceof ZodError) {
					throw new ORPCError("BAD_REQUEST", {
						message: "Invalid resume analysis structure",
						cause: flattenError(error),
					});
				}
				throw error;
			}
		}),

	rewriteField: aiProcedure
		.route({
			method: "POST",
			path: "/ai/rewrite-field",
			tags: ["AI"],
			operationId: "rewriteResumeField",
			summary: "Rewrite one resume text field with AI",
			description:
				"Improves, extends, corrects or shortens the HTML of one resume field, such as an entry's description, and returns the whole new field. Nothing is saved: the user decides whether to keep it. Uses one AI credit. Requires authentication and a paid plan.",
			successDescription: "The rewritten field as HTML.",
		})
		.input(rewriteFieldInputSchema)
		.use(aiRequestRateLimit)
		.output(z.object({ text: z.string() }))
		.errors({
			BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
			SERVICE_UNAVAILABLE: { message: AI_BUSY_MESSAGE, status: 503 },
			BAD_REQUEST: { message: "The AI returned an invalid answer.", status: 400 },
			UPGRADE_REQUIRED: { message: AI_LIMIT_MESSAGE, status: 403 },
		})
		.handler(async ({ context, input, errors }) => {
			// The credit is taken before the AI is asked, so a user at the limit never costs an AI call.
			if (!(await entitlementService.reserveAiChat(context.user.id))) throw errors.UPGRADE_REQUIRED();

			try {
				const provider = await getRunnableProvider(context.user.id);
				const model = getModel({ ...provider, baseURL: provider.baseURL ?? "" });
				return { text: await rewriteField(model, input, context.locale) };
			} catch (error) {
				if (isInvalidAiBaseUrlError(error)) throwAiProviderConfigError();
				if (isAiProviderGatewayError(error)) throwAiProviderGatewayError(error);
				if (error instanceof EmptyRewriteError) throw errors.BAD_REQUEST();
				throw error;
			}
		}),
};
