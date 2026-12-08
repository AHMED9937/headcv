// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { defaultResumeData } from "@headcv/schema/resume/default";

const mocks = vi.hoisted(() => ({
	createResumePdfBlob: vi.fn(),
	downloadWithAnchor: vi.fn(),
	toastError: vi.fn(),
}));

vi.mock("./pdf-document", () => ({ createResumePdfBlob: mocks.createResumePdfBlob }));
vi.mock("@headcv/utils/file", () => ({
	downloadWithAnchor: mocks.downloadWithAnchor,
	generateFilename: (name: string, ext: string) => `${name}.${ext}`,
}));
vi.mock("sonner", () => ({ toast: { loading: () => "t", dismiss: vi.fn(), error: mocks.toastError } }));

const { DownloadPdfButton } = await import("./download-pdf");

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

beforeEach(() => {
	vi.clearAllMocks();
});

const resume = { name: "Ada Lovelace", data: defaultResumeData };
const renderButton = (value: typeof resume | null = resume) =>
	render(
		<I18nProvider i18n={i18n}>
			<DownloadPdfButton resume={value} />
		</I18nProvider>,
	);

describe("DownloadPdfButton", () => {
	it("shows its label and names the format for screen readers", () => {
		renderButton();
		const button = screen.getByRole("button", { name: "Download PDF" });

		expect(button).toHaveTextContent("Download");
		// 44px tall: a comfortable touch target on phones.
		expect(button).toHaveClass("h-11");
	});

	it("is disabled while the PDF is generated, then saves it", async () => {
		let finish: (blob: Blob) => void = () => {};
		mocks.createResumePdfBlob.mockReturnValue(new Promise<Blob>((resolve) => (finish = resolve)));
		renderButton();
		const button = screen.getByRole("button", { name: "Download PDF" });

		fireEvent.click(button);
		await waitFor(() => expect(button).toBeDisabled());

		finish(new Blob(["pdf"]));
		await waitFor(() => expect(mocks.downloadWithAnchor).toHaveBeenCalledWith(expect.any(Blob), "Ada Lovelace.pdf"));
		await waitFor(() => expect(button).toBeEnabled());
	});

	it("says so when the PDF cannot be generated", async () => {
		mocks.createResumePdfBlob.mockRejectedValue(new Error("worker crashed"));
		renderButton();

		fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));

		await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
		expect(mocks.downloadWithAnchor).not.toHaveBeenCalled();
	});

	it("stays disabled until there is a resume", () => {
		renderButton(null);
		expect(screen.getByRole("button", { name: "Download PDF" })).toBeDisabled();
	});
});
