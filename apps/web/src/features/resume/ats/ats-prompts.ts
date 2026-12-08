import type { AtsEntry, AtsIssue, AtsTarget } from "@headcv/resume/ats";
import { i18n } from "@lingui/core";
import { t } from "@lingui/core/macro";
import { getCheckText } from "./ats-labels";

/** "A, B, C" in English, "A، وB، وC" in Arabic: the list style of the language the prompt is written in. */
const formatList = (items: string[]) => new Intl.ListFormat(i18n.locale, { type: "unit" }).format(items);

const firstText = (value: object, keys: string[]) =>
	keys
		.map((key) => (value as Record<string, unknown>)[key])
		.find((field): field is string => typeof field === "string" && field.trim() !== "")
		?.trim();

const WHAT = ["position", "degree", "title", "name", "language"];
const WHERE = ["company", "school", "organization", "awarder", "issuer", "publisher"];

/** Names an entry the way its owner would: "Flutter Developer, ASD SmartCare". */
export function describeEntry(entries: AtsEntry[], target: AtsTarget): string | undefined {
	const entry = entries.find(
		({ target: own }) => own.itemId === target.itemId && own.customSectionId === target.customSectionId,
	);
	if (!entry) return undefined;
	const roles = "roles" in entry.item ? (entry.item.roles ?? []) : [];
	const role = target.roleId ? roles.find(({ id }) => id === target.roleId) : undefined;
	const what = (role && firstText(role, WHAT)) ?? firstText(entry.item, WHAT);
	return [what, firstText(entry.item, WHERE)].filter(Boolean).join(", ") || undefined;
}

/**
 * What to ask the AI Assistant about an issue, written for the user to read, change and send. One prompt for
 * every issue, built from the issue's own title and reason (already translated), so a new check needs nothing here:
 * what to fix and why, the exact words it is about, and the rule that only true facts go in.
 */
export function getChatPrompt(issue: AtsIssue, entry: string | undefined): string {
	const texts = issue.checks.map(getCheckText);
	const problems = formatList(texts.map(({ title }) => title));
	const reasons = texts.map(({ why }) => why).join(" ");
	const details = formatList(issue.details);
	const text = issue.line?.text;

	const where = text
		? entry
			? t`The line, from my "${entry}" entry: "${text}"`
			: t`The line: "${text}"`
		: entry
			? t`It is about my "${entry}" entry.`
			: "";

	return [
		t`Help me improve my resume. What to fix: ${problems}.`,
		reasons,
		where,
		details && t`Details: ${details}.`,
		t`Use only facts from my resume or that I give you. Ask me for anything you need, such as numbers or details, before you change anything.`,
	]
		.filter(Boolean)
		.join("\n");
}
