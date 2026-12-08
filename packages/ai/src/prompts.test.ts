import { describe, expect, it } from "vitest";
import {
	analyzeResumeSystemPrompt,
	chatSystemPromptTemplate,
	docxParserSystemPrompt,
	docxParserUserPrompt,
	imageParserUserPrompt,
	pdfParserSystemPrompt,
	pdfParserUserPrompt,
	rewriteFieldSystemPrompt,
	textParserUserPromptTemplate,
} from "./prompts";

describe("prompts", () => {
	it("loads markdown prompts as strings in Node runtimes", () => {
		expect(analyzeResumeSystemPrompt).toContain("resume");
		expect(chatSystemPromptTemplate).toContain("resume");
		expect(docxParserSystemPrompt).toContain("DOCX");
		expect(docxParserUserPrompt).toContain("Microsoft Word");
		expect(pdfParserSystemPrompt).toContain("PDF");
		expect(pdfParserUserPrompt).toContain("PDF");
		expect(rewriteFieldSystemPrompt).toContain("resume");
		expect(imageParserUserPrompt).toContain("image");
		expect(textParserUserPromptTemplate).toContain("{{RESUME_TEXT}}");
	});
});
