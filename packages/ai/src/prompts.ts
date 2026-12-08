import { readFileSync } from "node:fs";

const readPrompt = (filename: string) => {
	return readFileSync(new URL(`./prompts/${filename}`, import.meta.url), "utf-8");
};

const analyzeResumeSystemPrompt = readPrompt("analyze-resume-system.md");
const chatSystemPromptTemplate = readPrompt("chat-system.md");
const docxParserSystemPrompt = readPrompt("docx-parser-system.md");
const docxParserUserPrompt = readPrompt("docx-parser-user.md");
const imageParserUserPrompt = readPrompt("image-parser-user.md");
const pdfParserSystemPrompt = readPrompt("pdf-parser-system.md");
const pdfParserUserPrompt = readPrompt("pdf-parser-user.md");
const rewriteFieldSystemPrompt = readPrompt("rewrite-field-system.md");
const textParserUserPromptTemplate = readPrompt("text-parser-user.md");

export {
	analyzeResumeSystemPrompt,
	chatSystemPromptTemplate,
	docxParserSystemPrompt,
	docxParserUserPrompt,
	imageParserUserPrompt,
	pdfParserSystemPrompt,
	pdfParserUserPrompt,
	rewriteFieldSystemPrompt,
	textParserUserPromptTemplate,
};
