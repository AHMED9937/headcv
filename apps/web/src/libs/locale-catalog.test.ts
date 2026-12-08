import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const catalogPath = (locale: string) => fileURLToPath(new URL(`../../locales/${locale}.po`, import.meta.url));

/** Active (non-obsolete) msgids whose msgstr is empty. */
function untranslatedMessages(locale: string): string[] {
	const entries = readFileSync(catalogPath(locale), "utf8").replaceAll("\r\n", "\n").split("\n\n");

	return entries.flatMap((entry) => {
		const id = /^msgid "(.*)"$/m.exec(entry)?.[1];
		if (!id) return []; // header entry or obsolete (#~) entry
		return /^msgstr ""$/m.test(entry) && !/^"/m.test(entry.split(/^msgstr/m)[1] ?? "") ? [id] : [];
	});
}

describe("Arabic catalog", () => {
	it("translates every message the app uses", () => {
		expect(untranslatedMessages("ar-SA")).toEqual([]);
	});
});

const sourceDir = fileURLToPath(new URL("../", import.meta.url));
const plainText = (text: string) => text.replace(/\s+/g, " ").trim().replaceAll('\\"', '"');

/** English msgstr per msgid. */
function englishCatalog(): Map<string, string> {
	const entries = readFileSync(catalogPath("en-US"), "utf8").replaceAll("\r\n", "\n").split("\n\n");
	return new Map(
		entries.flatMap((entry) => {
			const id = /^msgid "(.*)"$/m.exec(entry)?.[1];
			const text = /^msgstr "(.*)"$/m.exec(entry)?.[1];
			return id && text !== undefined ? [[id, plainText(text)] as const] : [];
		}),
	);
}

describe("English catalog", () => {
	// Lingui keeps an existing msgstr when the text of an explicit-id message changes, so the old English kept shipping
	// (the pricing subtitle, 2026-12-08). Every plain-text explicit-id message must match its English entry.
	it("matches the source text of every explicit-id message", () => {
		const english = englishCatalog();
		const stale: string[] = [];

		for (const file of globSync("**/*.{ts,tsx}", { cwd: sourceDir })) {
			if (file.includes(".test.")) continue;
			const source = readFileSync(`${sourceDir}/${file}`, "utf8");
			const messages = [
				...source.matchAll(/<Trans id="([^"]+)"[^>]*>([\s\S]*?)<\/Trans>/g),
				...source.matchAll(/id:\s*"([^"]+)",\s*message:\s*"([^"]+)"/g),
			];
			for (const [, id, text] of messages) {
				const message = plainText(text);
				if (/[<{]/.test(message) || !english.has(id)) continue; // placeholders and JSX are compiled, not compared
				if (english.get(id) !== message) stale.push(`${id}: "${english.get(id)}" ≠ "${message}"`);
			}
		}

		expect(stale).toEqual([]);
	});
});
