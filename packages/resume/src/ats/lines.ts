import type { ResumeData, SectionItem, SectionType } from "@headcv/schema/resume/data";
import type { HTMLElement, Node } from "node-html-parser";
import { NodeType, parse, TextNode } from "node-html-parser";
import { hashText, normalizeText } from "./text";

/** Where something lives in the resume, precise enough to open its editor. */
export type AtsTarget = {
	section: "basics" | "summary" | SectionType;
	customSectionId?: string;
	itemId?: string;
	roleId?: string;
};

export type AtsLine = {
	/** Location key: stable while the line's words change. */
	id: string;
	/** Fingerprint of the line's words: changes when they do. */
	hash: string;
	text: string;
	kind: "achievement" | "summary";
	target: AtsTarget;
	index: number;
	isListItem: boolean;
	/** One-click replacement would drop a link, so such lines are only edited by hand. */
	hasLink: boolean;
	/** The line describes a job the candidate still holds, so present tense is right for it. */
	current: boolean;
};

export type AtsEntry = {
	section: SectionType;
	item: SectionItem;
	target: AtsTarget;
};

const ACHIEVEMENT_SECTIONS = new Set<SectionType>(["experience", "projects", "volunteer"]);

export const isAchievementSection = (section: SectionType) => ACHIEVEMENT_SECTIONS.has(section);

export const getTargetKey = ({ section, customSectionId, itemId, roleId }: AtsTarget) =>
	[customSectionId ?? section, itemId, roleId].filter(Boolean).join("/");

// --- Rich text ---------------------------------------------------------------

const TEXT_BLOCK = /^(?:p|h[1-6])$/;
const CONTAINER = /^(?:ul|ol|li|div|blockquote|table|thead|tbody|tfoot|tr|th|td)$/;

type TextBlock = { parent: HTMLElement; nodes: Node[]; text: string; isListItem: boolean; hasLink: boolean };

const isElement = (node: Node): node is HTMLElement => node.nodeType === NodeType.ELEMENT_NODE;
const tagOf = (element: HTMLElement) => element.rawTagName?.toLowerCase() ?? "";

// A <br> separates words; without this "one<br>two" would read as "onetwo".
const blockText = (nodes: Node[]) =>
	normalizeText(nodes.map((node) => (isElement(node) && tagOf(node) === "br" ? " " : node.text)).join(""));

/** The editable text blocks of a rich text field: each paragraph, heading or list item, nested lists included. */
function collectBlocks(element: HTMLElement, insideListItem = false, blocks: TextBlock[] = []): TextBlock[] {
	const push = (parent: HTMLElement, nodes: Node[]) => {
		const text = blockText(nodes);
		if (!text) return;
		const hasLink = nodes.some((node) => isElement(node) && (tagOf(node) === "a" || !!node.querySelector("a")));
		blocks.push({ parent, nodes, text, isListItem: insideListItem, hasLink });
	};

	let inline: Node[] = [];
	const flushInline = () => {
		push(element, inline);
		inline = [];
	};

	for (const node of element.childNodes) {
		const tag = isElement(node) ? tagOf(node) : "";
		if (!isElement(node) || (!TEXT_BLOCK.test(tag) && !CONTAINER.test(tag))) {
			inline.push(node);
			continue;
		}
		flushInline();
		if (TEXT_BLOCK.test(tag)) push(node, [...node.childNodes]);
		else collectBlocks(node, insideListItem || tag === "li", blocks);
	}
	flushInline();

	return blocks;
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Replaces one block's words. Returns null when the block is gone or no longer says what the caller expects. */
export function replaceBlockText(html: string, index: number, expectedHash: string, text: string): string | null {
	const root = parse(html);
	const block = collectBlocks(root)[index];
	if (!block || hashText(block.text) !== expectedHash) return null;

	const [first, ...rest] = block.nodes;
	const removed = new Set(rest);
	block.parent.childNodes = block.parent.childNodes
		.filter((node) => !removed.has(node))
		.map((node) => (node === first ? new TextNode(escapeHtml(text), block.parent) : node));
	return root.toString();
}

/** Plain text of a rich text field, one block per line. */
export const htmlToText = (html: string) =>
	collectBlocks(parse(html))
		.map((block) => block.text)
		.join("\n");

function linesFromHtml(html: string, kind: AtsLine["kind"], target: AtsTarget, current = false): AtsLine[] {
	return collectBlocks(parse(html)).map(({ text, isListItem, hasLink }, index) => ({
		id: `${getTargetKey(target)}#${index}`,
		hash: hashText(text),
		text,
		kind,
		target,
		index,
		isListItem,
		hasLink,
		current,
	}));
}

const PRESENT = /\b(?:present|current|now|today)\b|حتى الآن|الآن|حالي/iu;

/** Still held: started with no end date, or an older free-text period that ends in "Present". */
export function isCurrentEntry(value: object): boolean {
	const { startDate, endDate, period } = value as { startDate?: string; endDate?: string; period?: string };
	return (!!startDate?.trim() && !endDate?.trim()) || PRESENT.test(period ?? "");
}

// --- Resume ------------------------------------------------------------------

/** Every visible entry of the built-in sections and of the custom sections that reuse their shape. */
export function listEntries(data: ResumeData): AtsEntry[] {
	const entries: AtsEntry[] = [];
	const add = (section: SectionType, items: SectionItem[], customSectionId?: string) => {
		for (const item of items) {
			if (item.hidden) continue;
			const target = { section, itemId: item.id, ...(customSectionId ? { customSectionId } : {}) };
			entries.push({ section, item, target });
		}
	};

	for (const [section, value] of Object.entries(data.sections)) {
		if (!value.hidden) add(section as SectionType, value.items);
	}
	for (const section of data.customSections) {
		if (section.hidden || !(section.type in data.sections)) continue;
		add(section.type as SectionType, section.items as SectionItem[], section.id);
	}

	return entries;
}

export function listEntryLines({ section, item, target }: AtsEntry): AtsLine[] {
	if (!isAchievementSection(section)) return [];
	const description = "description" in item ? item.description : "";
	const lines = linesFromHtml(description, "achievement", target, isCurrentEntry(item));
	const roles = "roles" in item ? (item.roles ?? []) : [];
	for (const role of roles) {
		lines.push(...linesFromHtml(role.description, "achievement", { ...target, roleId: role.id }, isCurrentEntry(role)));
	}
	return lines;
}

/** The sentences worth judging: the summary plus every achievement. */
export function listLines(data: ResumeData): AtsLine[] {
	const summary = data.summary.hidden ? [] : linesFromHtml(data.summary.content, "summary", { section: "summary" });
	return [...summary, ...listEntries(data).flatMap(listEntryLines)];
}

/** The object holding the rich text field a line lives in, and that field's key. */
function findField(data: ResumeData, { section, customSectionId, itemId, roleId }: AtsTarget) {
	if (section === "summary") return { holder: data.summary as Record<string, unknown>, key: "content" };
	if (section === "basics") return null;

	const items = customSectionId
		? data.customSections.find(({ id }) => id === customSectionId)?.items
		: data.sections[section].items;
	const item = (items as SectionItem[] | undefined)?.find(({ id }) => id === itemId);
	const holder = roleId && item && "roles" in item ? item.roles.find(({ id }) => id === roleId) : roleId ? null : item;
	return holder && "description" in holder ? { holder: holder as Record<string, unknown>, key: "description" } : null;
}

/** The whole rich text field a line lives in, or undefined when it is gone. */
export function getLineField(data: ResumeData, target: AtsTarget): string | undefined {
	const field = findField(data, target);
	return field ? String(field.holder[field.key]) : undefined;
}

/** Replaces the whole rich text field a line lives in. Returns false when it is gone. */
export function setLineField(draft: ResumeData, target: AtsTarget, html: string): boolean {
	const field = findField(draft, target);
	if (field) field.holder[field.key] = html;
	return field !== null;
}

/** Writes new words into one line of a resume draft. Returns false when that line has changed or is gone. */
export function replaceLine(
	draft: ResumeData,
	line: Pick<AtsLine, "target" | "index" | "hash">,
	text: string,
): boolean {
	const html = getLineField(draft, line.target);
	const next = html === undefined ? null : replaceBlockText(html, line.index, line.hash, text);
	return next !== null && setLineField(draft, line.target, next);
}
