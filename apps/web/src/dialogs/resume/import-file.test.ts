import { describe, expect, it } from "vitest";
import { getImportFileKind } from "./import-file";

const file = (name: string, type = "") => ({ name, type });

describe("getImportFileKind", () => {
	it.each([
		[file("cv.pdf", "application/pdf"), { kind: "pdf" }],
		[file("CV.PDF"), { kind: "pdf" }],
		[
			file("cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
			{ kind: "docx", mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
		],
		// Windows often leaves the type of a Word file empty: the extension decides.
		[
			file("cv.docx"),
			{ kind: "docx", mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
		],
		[file("old.doc"), { kind: "docx", mediaType: "application/msword" }],
		[file("photo.png", "image/png"), { kind: "image", mediaType: "image/png" }],
		[file("photo.jpg", "image/jpeg"), { kind: "image", mediaType: "image/jpeg" }],
		[file("scan.JPEG"), { kind: "image", mediaType: "image/jpeg" }],
	])("reads %o with the right reader", (picked, expected) => {
		expect(getImportFileKind(picked)).toEqual(expected);
	});

	it.each([
		file("cv.txt", "text/plain"),
		file("anim.gif", "image/gif"),
		file("cv.json", "application/json"),
		file("cv"),
	])("refuses %o", (picked) => {
		expect(getImportFileKind(picked)).toBeNull();
	});
});
