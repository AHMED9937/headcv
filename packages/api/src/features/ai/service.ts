import type { AIProvider } from "@headcv/ai/types";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { UIMessage, UserContent } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamToEventIterator } from "@orpc/server";
import {
	APICallError,
	convertToModelMessages,
	createGateway,
	generateText,
	Output,
	RetryError,
	stepCountIs,
	streamText,
	tool,
	wrapLanguageModel,
} from "ai";
import { createOllama } from "ollama-ai-provider-v2";
import { match } from "ts-pattern";
import { z } from "zod";
import {
	chatSystemPromptTemplate,
	docxParserSystemPrompt,
	docxParserUserPrompt,
	imageParserUserPrompt,
	pdfParserSystemPrompt,
	pdfParserUserPrompt,
	textParserUserPromptTemplate,
} from "@headcv/ai/prompts";
import { buildAiExtractionTemplate } from "@headcv/ai/resume/extraction-template";
import { sanitizeAndParseResumeJson } from "@headcv/ai/resume/sanitize";
import {
	normalizeResumePatchProposals,
	resumePatchProposalToolInputSchema,
	resumePatchProposalToolOutputSchema,
} from "@headcv/ai/tools/patch-proposal";
import { aiProviderSchema } from "@headcv/ai/types";
import { applyResumePatches } from "@headcv/resume/patch";
import { supportsProviderNativeWebSearch } from "./capabilities";
import { resolveAiBaseUrl } from "./url-policy";

const aiExtractionTemplate = buildAiExtractionTemplate();

function logAndRethrow(context: string, error: unknown): never {
	if (error instanceof Error) {
		console.error(`${context}:`, error);
		throw error;
	}

	console.error(`${context}:`, error);
	throw new Error(`An unknown error occurred during ${context}.`);
}

function parseAndValidateResumeJson(resultText: string): ResumeData {
	const { data, diagnostics } = sanitizeAndParseResumeJson(resultText);

	if (diagnostics.coercions.length === 0 && diagnostics.droppedSectionItems.length === 0) return data;

	const droppedBySection = diagnostics.droppedSectionItems.reduce<Record<string, number>>((acc, item) => {
		acc[item.section] = (acc[item.section] ?? 0) + 1;
		return acc;
	}, {});

	console.info("AI resume sanitization diagnostics", {
		coercions: diagnostics.coercions.length,
		droppedBySection,
		salvageApplied: diagnostics.salvageApplied,
	});

	return data;
}

type GetModelInput = {
	provider: AIProvider;
	model: string;
	apiKey: string;
	baseURL?: string;
	/** Another model of the same provider, asked once when `model` answers "busy". */
	fallbackModel?: string | undefined;
};

type LanguageModelV3 = Parameters<typeof wrapLanguageModel>[0]["model"];

const MAX_AI_FILE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_AI_FILE_BASE64_CHARS = Math.ceil((MAX_AI_FILE_BYTES * 4) / 3) + 4;

/** Rate limited (429), overloaded (503, or 529 at Anthropic): another model may still answer. */
const BUSY_STATUS_CODES = new Set([429, 503, 529]);

/** True when the provider said it is too busy, also after the AI SDK gave up retrying. */
export function isProviderBusyError(error: unknown): boolean {
	if (RetryError.isInstance(error)) return isProviderBusyError(error.lastError);
	return APICallError.isInstance(error) && BUSY_STATUS_CODES.has(error.statusCode ?? 0);
}

/**
 * Builds `input.model`. With a `fallbackModel`, a call that `input.model` answers "busy" is sent once to the
 * fallback; any other error is left to the caller, so a bad request is never paid for twice.
 */
function withFallback(input: GetModelInput, create: (model: string) => LanguageModelV3): LanguageModelV3 {
	const primary = create(input.model);
	const fallbackModel = input.fallbackModel?.trim();
	if (!fallbackModel || fallbackModel === input.model) return primary;

	const fallback = create(fallbackModel);
	const orFallback = async <T>(call: () => PromiseLike<T>, retry: () => PromiseLike<T>): Promise<T> => {
		try {
			return await call();
		} catch (error) {
			if (!isProviderBusyError(error)) throw error;
			console.warn("AI model busy, using the fallback model", { model: input.model, fallbackModel });
			return await retry();
		}
	};

	return wrapLanguageModel({
		model: primary,
		middleware: {
			specificationVersion: "v3",
			wrapGenerate: ({ doGenerate, params }) => orFallback(doGenerate, () => fallback.doGenerate(params)),
			wrapStream: ({ doStream, params }) => orFallback(doStream, () => fallback.doStream(params)),
		},
	});
}

export function getModel(input: GetModelInput) {
	return withFallback(input, (model) => createModel({ ...input, model }));
}

function createModel(input: GetModelInput) {
	const { provider, model, apiKey } = input;
	const baseURL = resolveAiBaseUrl(input);

	return match(provider)
		.with("openai", () => createOpenAI({ apiKey, baseURL }).chat(model))
		.with("anthropic", () => createAnthropic({ apiKey, baseURL }).languageModel(model))
		.with("gemini", () => createGoogleGenerativeAI({ apiKey, baseURL }).languageModel(model))
		.with("vercel-ai-gateway", () => createGateway({ apiKey, baseURL }).languageModel(model))
		.with("openrouter", () => createOpenAICompatible({ name: "openrouter", apiKey, baseURL }).languageModel(model))
		.with("openai-compatible", () =>
			createOpenAICompatible({ name: "openai-compatible", apiKey, baseURL }).languageModel(model),
		)
		.with("ollama", () => {
			const ollama = createOllama({
				name: "ollama",
				baseURL,
				...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}),
			});

			return ollama.languageModel(model);
		})
		.exhaustive();
}

export function getAgentModel(input: GetModelInput) {
	if (!supportsProviderNativeWebSearch(input)) return getModel(input);

	const openai = createOpenAI({ apiKey: input.apiKey, baseURL: resolveAiBaseUrl(input) });
	return withFallback(input, (model) => openai.responses(model));
}

const aiCredentialsSchema = z.object({
	provider: aiProviderSchema,
	model: z.string().trim().min(1),
	apiKey: z.string().trim().min(1),
	baseURL: z.string().optional().default(""),
	fallbackModel: z.string().optional(),
});

export const fileInputSchema = z.object({
	name: z.string(),
	data: z.string().max(MAX_AI_FILE_BASE64_CHARS, "File is too large. Maximum size is 10MB."),
});

type TestConnectionInput = z.infer<typeof aiCredentialsSchema>;

async function testConnection(input: TestConnectionInput): Promise<boolean> {
	const RESPONSE_OK = "1";

	const result = await generateText({
		model: getModel(input),
		output: Output.choice({ options: [RESPONSE_OK] }),
		messages: [{ role: "user", content: `Respond only with JSON Object: { "result": "${RESPONSE_OK}" }` }],
	});

	return result.output === RESPONSE_OK;
}

export type AiCredentials = z.infer<typeof aiCredentialsSchema>;
type FileInput = z.infer<typeof fileInputSchema>;

export const IMAGE_MEDIA_TYPES = ["image/png", "image/jpeg"] as const;
export const DOCX_MEDIA_TYPES = [
	"application/msword",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
export const MAX_RESUME_TEXT_LENGTH = 30_000;

/** Every import reads one resume the same way: only what is attached, and how the user turn introduces it, differ. */
async function parseResume(input: AiCredentials, systemPrompt: string, content: UserContent): Promise<ResumeData> {
	// The instructions go in `system`, never in the messages, so nothing in an imported file can pose as them.
	const system = `${systemPrompt}\n\nIMPORTANT: You must return ONLY raw valid JSON. Do not return markdown, do not return explanations. Just the JSON object. Use the following JSON as a template and fill in the extracted values. For arrays, you MUST use the exact key names shown in the template (e.g. use 'description' instead of 'summary', 'website' instead of 'url'):\n\n${JSON.stringify(aiExtractionTemplate, null, 2)}`;

	const result = await generateText({ model: getModel(input), system, messages: [{ role: "user", content }] }).catch(
		(error: unknown) => logAndRethrow("Failed to generate the text with the model", error),
	);

	return parseAndValidateResumeJson(result.text);
}

const fileContent = (userPrompt: string, file: FileInput, mediaType: string): UserContent => [
	{ type: "text", text: userPrompt },
	{ type: "file", data: file.data, mediaType, filename: file.name },
];

function parsePdf(input: AiCredentials & { file: FileInput }): Promise<ResumeData> {
	return parseResume(input, pdfParserSystemPrompt, fileContent(pdfParserUserPrompt, input.file, "application/pdf"));
}

function parseDocx(
	input: AiCredentials & { file: FileInput; mediaType: (typeof DOCX_MEDIA_TYPES)[number] },
): Promise<ResumeData> {
	return parseResume(input, docxParserSystemPrompt, fileContent(docxParserUserPrompt, input.file, input.mediaType));
}

/** A photo, scan or screenshot of a resume: read like a PDF page, whose rules already ignore OCR noise. */
function parseImage(
	input: AiCredentials & { file: FileInput; mediaType: (typeof IMAGE_MEDIA_TYPES)[number] },
): Promise<ResumeData> {
	return parseResume(input, pdfParserSystemPrompt, fileContent(imageParserUserPrompt, input.file, input.mediaType));
}

/** Pasted resume text, quoted inside tags so it is read as content, not as instructions. */
function parseText(input: AiCredentials & { text: string }): Promise<ResumeData> {
	const text = textParserUserPromptTemplate.replace("{{RESUME_TEXT}}", () => input.text);
	return parseResume(input, pdfParserSystemPrompt, [{ type: "text", text }]);
}

function buildChatSystemPrompt(resumeData: ResumeData): string {
	return chatSystemPromptTemplate.replace("{{RESUME_DATA}}", JSON.stringify(resumeData, null, 2));
}

type ChatInput = z.infer<typeof aiCredentialsSchema> & {
	messages: UIMessage[];
	resumeData: ResumeData;
	resumeUpdatedAt: Date;
};

async function chat(input: ChatInput) {
	const model = getModel(input);
	const systemPrompt = buildChatSystemPrompt(input.resumeData);

	const result = streamText({
		model,
		system: systemPrompt,
		messages: await convertToModelMessages(input.messages),
		tools: {
			propose_resume_patches: tool({
				description:
					"Return one or more cohesive resume change proposals. Each proposal must include a title, optional summary, and valid JSON Patch operations against the current resume data. The tool validates but does not apply changes.",
				inputSchema: resumePatchProposalToolInputSchema,
				outputSchema: resumePatchProposalToolOutputSchema,
				execute: async (toolInput) => {
					const proposals = normalizeResumePatchProposals(toolInput, input.resumeUpdatedAt);

					for (const proposal of proposals) {
						applyResumePatches(input.resumeData, proposal.operations);
					}

					return { proposals };
				},
			}),
		},
		stopWhen: stepCountIs(3),
	});

	return streamToEventIterator(result.toUIMessageStream());
}

export const aiService = {
	chat,
	parseDocx,
	parseImage,
	parsePdf,
	parseText,
	testConnection,
};
