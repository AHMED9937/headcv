import type { LanguageModel } from "ai";
import { generateText, Output } from "ai";
import z from "zod";
import { rewriteFieldSystemPrompt } from "@headcv/ai/prompts";

/** Caps that keep one request small and predictable, whatever the field holds. */
export const REWRITE_FIELD_LIMITS = { text: 12_000, label: 200, timeoutMs: 45_000, outputTokens: 4000 };

const hasWords = (html: string) => html.replace(/<[^>]*>/g, "").trim() !== "";

export const rewriteFieldInputSchema = z
	.object({
		action: z.enum(["improve", "suggest", "grammar", "shorten"]),
		/** The field as HTML, unsaved typing included. */
		text: z.string().max(REWRITE_FIELD_LIMITS.text),
		/** The kind of section the field is in, such as "experience". */
		section: z.string().regex(/^[a-z-]{1,40}$/),
		/** Names the entry, such as "Flutter Developer, ASD SmartCare". */
		entry: z.string().trim().max(REWRITE_FIELD_LIMITS.label).default(""),
		/** The job the candidate is aiming for (the resume headline). */
		role: z.string().trim().max(REWRITE_FIELD_LIMITS.label).default(""),
	})
	// Only "suggest" can start from an empty field: the others would have nothing to work on.
	.refine(({ action, text }) => action === "suggest" || hasWords(text), {
		message: "The field is empty.",
		path: ["text"],
	});

export type RewriteFieldInput = z.infer<typeof rewriteFieldInputSchema>;

/** Thrown when the AI answers with an empty field; the router turns it into a "try again". */
export class EmptyRewriteError extends Error {
	override name = "EmptyRewriteError";
}

/** Rewrites one field with one of the four actions. Returns the whole new field as HTML. */
export async function rewriteField(model: LanguageModel, input: RewriteFieldInput, language: string): Promise<string> {
	const { output } = await generateText({
		model,
		system: rewriteFieldSystemPrompt,
		prompt: JSON.stringify({ ...input, language }),
		output: Output.object({ schema: z.object({ text: z.string() }) }),
		temperature: input.action === "grammar" ? 0 : 0.4,
		maxOutputTokens: REWRITE_FIELD_LIMITS.outputTokens,
		maxRetries: 1,
		abortSignal: AbortSignal.timeout(REWRITE_FIELD_LIMITS.timeoutMs),
	});

	const text = output.text.trim();
	if (!hasWords(text)) throw new EmptyRewriteError("The AI returned an empty field.");
	return text;
}
