// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { defaultResumeData } from "@headcv/schema/resume/default";

const downloadWithAnchor = vi.hoisted(() => vi.fn());
const createResumePdfBlob = vi.hoisted(() => vi.fn().mockResolvedValue(new Blob(["x"], { type: "application/pdf" })));

vi.mock("../shared/section-base", () => ({
	SectionBase: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@headcv/utils/file", () => ({
	downloadWithAnchor,
	generateFilename: (name: string, ext: string) => `${name}.${ext}`,
}));
vi.mock("@/features/resume/export/pdf-document", () => ({ createResumePdfBlob }));
vi.mock("@/features/resume/builder/draft", () => ({
	useResume: () => ({ id: "r1", name: "My Resume", data: defaultResumeData }),
}));

const { ExportSectionBuilder } = await import("./export");

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

afterEach(() => {
	downloadWithAnchor.mockReset();
	createResumePdfBlob.mockClear();
});

const renderExport = () =>
	render(
		<I18nProvider i18n={i18n}>
			<ExportSectionBuilder />
		</I18nProvider>,
	);

describe("ExportSectionBuilder", () => {
	it("offers a PDF download only", () => {
		renderExport();

		expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Download PDF"]);
		expect(screen.queryByText(/Word|DOCX|JSON/)).not.toBeInTheDocument();
	});

	it("generates the PDF and saves it under the resume's name", async () => {
		renderExport();
		fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));

		await waitFor(() => expect(downloadWithAnchor).toHaveBeenCalledTimes(1));
		expect(createResumePdfBlob).toHaveBeenCalledWith(defaultResumeData);
		expect(downloadWithAnchor.mock.calls[0]?.[1]).toBe("My Resume.pdf");
	});
});
