const LETTERS = /\p{L}/gu;
const LATIN_LETTERS = /\p{Script=Latin}/gu;
/** Scripts that do not put spaces between words, where a word count means nothing. */
const UNSPACED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}]/u;

export const normalizeText = (value: string) => value.replace(/\s+/g, " ").trim();

/** Word lists below are English, so they only apply to text that is mostly written in Latin letters. */
export function isLatinText(text: string): boolean {
	const letters = text.match(LETTERS)?.length ?? 0;
	return letters > 0 && (text.match(LATIN_LETTERS)?.length ?? 0) / letters >= 0.5;
}

/** Number of space-separated words, or null for scripts that do not use spaces. */
export function countWords(text: string): number | null {
	const normalized = normalizeText(text);
	if (!normalized) return 0;
	return UNSPACED_SCRIPT.test(normalized) ? null : normalized.split(" ").length;
}

/** Stable, dependency-free fingerprint (cyrb53) so a line keeps its saved verdict until its words change. */
export function hashText(value: string): string {
	const text = normalizeText(value);
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index);
		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Numbers that name something (a year, a version, a product) rather than measure a result. */
const NON_RESULT_NUMBERS: RegExp[] = [
	// Dates: "in 2021", "March 2022", "2019 – 2021", "(2020)", a trailing "2021".
	/\b(?:in|since|from|until|till|during|of|jan\w*|feb\w*|mar\w*|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|spring|summer|fall|autumn|winter|q[1-4])\.?\s+(?:19|20)\d{2}\b/giu,
	/\b(?:19|20)\d{2}\s*[-–—/]\s*(?:(?:19|20)\d{2}|present|now)\b/giu,
	/(?:^|[(,\s])(?:19|20)\d{2}(?=\s*(?:$|[).,;:]))/gu,
	// Names that start with a letter: ES6, S3, HTML5, B2B, v2.0.
	/(?<![\p{L}\p{Nd}])\p{L}[\p{L}\p{M}_.+-]*\p{Nd}[\p{L}\p{Nd}_.]*/gu,
	/\b(?:[234]D|[45]G|4K|24\/7|360°)/giu,
	// Product and standard names: "Unreal Engine 5 for", "Office 365", "ISO 27001,".
	/\b\p{Lu}[\p{L}+#.]*\s+v?\d+(?:\.\d+)*(?=\s*(?:$|[.,;:)])|\s+(?:for|and|or|with|using|as|the|on|at)\b)/gu,
];

const NUMBER_WORDS =
	/\b(?:zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|millions?|billions?|half|halved|doubled|tripled|quadrupled)\b(?!-)/iu;

/** Whether a line states something countable. AI refines this verdict; this is the instant, free version. */
export function hasMeasurableResult(text: string): boolean {
	const withoutNames = NON_RESULT_NUMBERS.reduce((value, pattern) => value.replace(pattern, " "), text);
	return /\p{Nd}/u.test(withoutNames) || NUMBER_WORDS.test(text);
}

const WEAK_OPENER =
	/^(?:responsible for|worked (?:on|with|in|as)|helped|helping|assisted|assisting|duties (?:included?|including)|tasked with|participated in|involved in|in charge of|contributed to|was|were|had to|did|made sure|i|my|we|our)(?![\p{L}\p{M}])/iu;

export const hasWeakOpener = (text: string) => WEAK_OPENER.test(text.replace(/^[^\p{L}]+/u, ""));

const FILLER =
	/\b(?:team[- ]player|hard[- ]?working|hard worker|results?[- ](?:driven|oriented)|detail[- ]oriented|self[- ](?:motivated|starter)|go[- ]getter|think(?:ing)? outside the box|synerg(?:y|ies|ize)|proven track record|excellent communication skills|strong work ethic|(?:fast|quick) learner|people person|dynamic (?:professional|individual)|highly motivated)\b/iu;

/** The first filler phrase in a line, e.g. "team player". */
export const findFiller = (text: string): string | null => text.match(FILLER)?.[0] ?? null;

const PLACEHOLDER =
	/\{\s*\p{L}[\p{L} _-]{1,40}\}|\[\s*\p{L}[\p{L} _/-]{1,40}\]|\blorem ipsum\b|\bdolor sit amet\b|\badipisicing\b|\bconsectetur\b|\bxx+\s*%/iu;

/** Leftover template text such as "{Company Name}", "[number]" or lorem ipsum. */
export const findPlaceholder = (text: string): string | null => text.match(PLACEHOLDER)?.[0] ?? null;

const LABEL_LINE =
	/^(?:tech(?:nolog(?:y|ies))?(?: stack)?|stack|tools?(?: used)?|skills?|languages?|environment|keywords|links?|website|urls?)\b[^.]{0,20}:|^https?:\/\/\S+$/iu;

/** Lines that only list tools or links, which nobody expects to contain an achievement. */
export const isLabelLine = (text: string) => LABEL_LINE.test(text);

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whole-term, case-insensitive search that also works for "C++", "C#", ".NET" and simple plurals. Returns the term
 * as the text writes it ("PostgreSQL" for "postgresql"), without a plural ending, or null when it is not there.
 */
export function matchTerm(text: string, term: string): string | null {
	const needle = normalizeText(term);
	if (!needle) return null;
	const pattern = escapeRegExp(needle).replace(/ /g, "\\s+");
	return new RegExp(`(?<![\\p{L}\\p{Nd}])(${pattern})(?:e?s)?(?![\\p{L}\\p{Nd}+#])`, "iu").exec(text)?.[1] ?? null;
}

export const includesTerm = (text: string, term: string): boolean => matchTerm(text, term) !== null;
