// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Dialog } from "@headcv/ui/components/dialog";

const mocks = vi.hoisted(() => ({
	navigate: vi.fn(),
	openDialog: vi.fn(),
	closeDialog: vi.fn(),
	importResume: vi.fn(),
	parsePdf: vi.fn(),
	parseDocx: vi.fn(),
	parseImage: vi.fn(),
	parseText: vi.fn(),
	toastError: vi.fn(),
	plan: { usage: { importsLeft: 1 } } as { usage: { importsLeft: number } } | undefined,
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("sonner", () => ({
	toast: { loading: () => "toast", success: vi.fn(), error: mocks.toastError, dismiss: vi.fn() },
}));
vi.mock("@/features/billing/use-subscription", () => ({ useSubscription: () => ({ sub: mocks.plan }) }));
vi.mock("../store", () => ({
	useDialogStore: () => ({ openDialog: mocks.openDialog, closeDialog: mocks.closeDialog }),
}));
vi.mock("@/libs/orpc/client", () => ({
	client: {
		ai: {
			parsePdf: mocks.parsePdf,
			parseDocx: mocks.parseDocx,
			parseImage: mocks.parseImage,
			parseText: mocks.parseText,
		},
	},
	orpc: {
		resume: { import: { mutationOptions: () => ({ mutationFn: mocks.importResume }) } },
		aiProviders: {
			list: {
				queryOptions: () => ({
					queryKey: ["ai-providers"],
					queryFn: async () => [{ enabled: true, testStatus: "success" }],
				}),
			},
		},
	},
}));

const { ImportResumeDialog } = await import("./import");

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

beforeEach(() => {
	vi.clearAllMocks();
	mocks.plan = { usage: { importsLeft: 1 } };
	const parsed = { basics: { name: "Ada" } };
	for (const parse of [mocks.parsePdf, mocks.parseDocx, mocks.parseImage, mocks.parseText])
		parse.mockResolvedValue(parsed);
	mocks.importResume.mockResolvedValue("resume-1");
});

const renderDialog = async () => {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	render(
		<QueryClientProvider client={queryClient}>
			<I18nProvider i18n={i18n}>
				<Dialog open>
					<ImportResumeDialog />
				</Dialog>
			</I18nProvider>
		</QueryClientProvider>,
	);
	// The AI provider check must have loaded before an import can start.
	await waitFor(() => expect(queryClient.getQueryData(["ai-providers"])).toBeDefined());
};

const pick = (file: File) => fireEvent.change(screen.getByLabelText("Select Resume"), { target: { files: [file] } });
const fileOf = (name: string, type: string) => new File(["resume"], name, { type });

describe("ImportResumeDialog", () => {
	it("offers only a resume file or pasted text, and the formats it reads", async () => {
		await renderDialog();

		expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Resume File", "Paste Text"]);
		expect(screen.getByText("Choose a file or drag and drop it here")).toBeInTheDocument();
		expect(screen.getByText(".pdf, .docx, .png, .jpeg, .jpg")).toBeInTheDocument();
		expect(screen.getByText("1 import left on the free plan.")).toBeInTheDocument();
	});

	it.each([
		["cv.pdf", "application/pdf", "parsePdf", {}],
		[
			"cv.docx",
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			"parseDocx",
			{ mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
		],
		["photo.png", "image/png", "parseImage", { mediaType: "image/png" }],
		["photo.jpg", "image/jpeg", "parseImage", { mediaType: "image/jpeg" }],
	] as const)("imports %s with %s and opens the new resume", async (name, type, reader, extra) => {
		await renderDialog();
		pick(fileOf(name, type));

		await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
		expect(mocks[reader]).toHaveBeenCalledWith({ file: { name, data: expect.any(String) }, ...extra });
		expect(mocks.importResume).toHaveBeenCalledWith({ data: { basics: { name: "Ada" } } }, expect.anything());
		expect(mocks.navigate).toHaveBeenCalledWith({ to: "/builder/$resumeId", params: { resumeId: "resume-1" } });
	});

	it("imports a dropped file", async () => {
		await renderDialog();
		const zone = screen.getByText("Choose a file or drag and drop it here").parentElement as HTMLElement;
		fireEvent.drop(zone, { dataTransfer: { files: [fileOf("cv.pdf", "application/pdf")] } });

		await waitFor(() => expect(mocks.parsePdf).toHaveBeenCalled());
	});

	it("refuses a file it cannot read, without calling the AI", async () => {
		await renderDialog();
		pick(fileOf("cv.txt", "text/plain"));

		await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
		expect(mocks.toastError.mock.calls[0]?.[0]).toMatch(/PDF, Word or image/);
		for (const parse of [mocks.parsePdf, mocks.parseDocx, mocks.parseImage]) expect(parse).not.toHaveBeenCalled();
	});

	it("imports pasted text once it is long enough", async () => {
		const user = userEvent.setup();
		await renderDialog();
		await user.click(screen.getByRole("tab", { name: "Paste Text" }));

		const importButton = screen.getByRole("button", { name: "Import" });
		await user.type(screen.getByLabelText("Resume text"), "Too short");
		expect(importButton).toBeDisabled();

		const resume = "Ada Lovelace, Analyst. Wrote the first program for the Analytical Engine.";
		fireEvent.change(screen.getByLabelText("Resume text"), { target: { value: resume } });
		await user.click(importButton);

		await waitFor(() => expect(mocks.parseText).toHaveBeenCalledWith({ text: resume }));
		await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
	});

	it("shows a used-up free import, blocks it, and offers the upgrade", async () => {
		mocks.plan = { usage: { importsLeft: 0 } };
		await renderDialog();

		expect(screen.getByText("0 imports left on the free plan.")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Select Resume" })).toBeDisabled();

		await userEvent.click(screen.getByRole("button", { name: "Upgrade for unlimited imports" }));
		expect(mocks.openDialog).toHaveBeenCalledWith("billing.upgrade", { reason: "import-limit" });
	});

	it("shows no import count on an unlimited plan", async () => {
		mocks.plan = { usage: { importsLeft: -1 } };
		await renderDialog();

		expect(screen.queryByText(/imports? left/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Select Resume" })).toBeEnabled();
	});
});
