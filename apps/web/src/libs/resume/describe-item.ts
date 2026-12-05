const firstText = (value: object, keys: string[]) =>
	keys
		.map((key) => (value as Record<string, unknown>)[key])
		.find((field): field is string => typeof field === "string" && field.trim() !== "")
		?.trim();

const WHAT = ["position", "degree", "title", "name", "language"];
const WHERE = ["company", "school", "organization", "awarder", "issuer", "publisher"];

/**
 * Names a resume entry the way its owner would: "Flutter Developer, ASD SmartCare". Works for any section's item;
 * a role, when given, names the job instead of the item.
 */
export function describeItem(item: object, role?: object): string | undefined {
	const what = (role && firstText(role, WHAT)) ?? firstText(item, WHAT);
	return [what, firstText(item, WHERE)].filter(Boolean).join(", ") || undefined;
}
