import { describe, expect, it } from "vitest";
import { infoPageSlugs } from "@headcv/utils/info-pages";
import { supportedLocales } from "@headcv/utils/locale";
import { loadInfoPage } from "./pages";

const internalLinks = (text: string) => [...text.matchAll(/\]\((\/[^)]*)\)/g)].map((match) => match[1]);

describe("info pages", () => {
	it.each(infoPageSlugs)("%s has its own finished document in every language", async (slug) => {
		const texts = await Promise.all(supportedLocales.map((locale) => loadInfoPage(slug, locale)));

		expect(new Set(texts).size).toBe(supportedLocales.length);
		for (const text of texts) {
			expect(text).toMatch(/^# \S/);
			expect(text).not.toMatch(/\[CONFIRM|للتأكيد|\[publication/);
			for (const link of internalLinks(text))
				expect(["/templates", ...infoPageSlugs.map((s) => `/${s}`)]).toContain(link);
		}
	});

	it("falls back to English for a language without a document", async () => {
		expect(await loadInfoPage("privacy", "fr-FR")).toBe(await loadInfoPage("privacy", "en-US"));
	});
});
