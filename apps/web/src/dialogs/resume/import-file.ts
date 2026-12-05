/** What the import dialog offers, as shown to the user and as the file picker's filter. */
export const IMPORT_EXTENSIONS = [".pdf", ".docx", ".png", ".jpeg", ".jpg"] as const;
export const IMPORT_ACCEPT = [
	...IMPORT_EXTENSIONS,
	".doc",
	"application/pdf",
	"application/msword",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	"image/png",
	"image/jpeg",
].join(",");

/** The server's base64 cap (10MB) in file bytes, checked first so a large file fails fast and clearly. */
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

export type ImportFileKind =
	| { kind: "pdf" }
	| {
			kind: "docx";
			mediaType: "application/msword" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
	  }
	| { kind: "image"; mediaType: "image/png" | "image/jpeg" };

/**
 * Which reader a picked or dropped file needs, from its extension or its type (some systems leave the type empty for
 * Word files). Null for anything the import does not read.
 */
export function getImportFileKind(file: Pick<File, "name" | "type">): ImportFileKind | null {
	const extension = file.name.toLowerCase().split(".").pop() ?? "";
	const type = file.type.toLowerCase();

	if (type === "application/pdf" || extension === "pdf") return { kind: "pdf" };
	if (type === "application/msword" || extension === "doc") return { kind: "docx", mediaType: "application/msword" };
	if (type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || extension === "docx") {
		return { kind: "docx", mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
	}
	if (type === "image/png" || extension === "png") return { kind: "image", mediaType: "image/png" };
	if (type === "image/jpeg" || extension === "jpg" || extension === "jpeg")
		return { kind: "image", mediaType: "image/jpeg" };

	return null;
}
