import { describe, expect, it } from "vitest";
import { ATS_ANALYSIS_VERSION, atsAnalysisSchema } from "./analysis";

describe("atsAnalysisSchema", () => {
	it("still reads analyses saved by version 1, dropping what no longer counts and the old suggestions", () => {
		const saved = {
			lines: { abc: { problems: ["result", "verb", "specific", "language"], rewrite: "Better" } },
			keywords: null,
			jobDescription: "",
		};

		expect(atsAnalysisSchema.parse(saved)).toEqual({
			lines: { abc: { problems: ["verb", "language"] } },
			keywords: null,
			jobDescription: "",
		});
	});

	it("keeps the version and the XYZ problems of current analyses", () => {
		const saved = {
			version: ATS_ANALYSIS_VERSION,
			lines: { abc: { problems: ["outcome", "method"] } },
			keywords: null,
			jobDescription: "",
		};

		expect(atsAnalysisSchema.parse(saved)).toEqual(saved);
	});
});
