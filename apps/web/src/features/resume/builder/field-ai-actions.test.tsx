// @vitest-environment happy-dom

import type { InlineResumeFormContextValue } from "@/libs/inline-resume-form-context";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useDialogStore } from "@/dialogs/store";
import { useInlineEditPreviewOverrideStore } from "@/libs/inline-edit-preview-override";
import { InlineResumeFormContext } from "@/libs/inline-resume-form-context";

const mocks = vi.hoisted(() => ({
	providers: [] as { enabled: boolean; testStatus: string }[],
	rewrite: vi.fn(),
	toastError: vi.fn(),
}));
vi.mock("@/libs/orpc/client", () => ({
	orpc: {
		aiProviders: {
			list: { queryOptions: () => ({ queryKey: ["ai-providers"], queryFn: async () => mocks.providers }) },
		},
		ai: { rewriteField: { mutationOptions: () => ({ mutationFn: mocks.rewrite }) } },
	},
}));
vi.mock("./draft", () => ({
	useResumeData: vi.fn(),
	useResumeStore: { getState: () => ({ resume: { data: { basics: { headline: "Data Analyst" } } } }) },
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

const { FieldAiActions } = await import("./field-ai-actions");

const BEFORE = "<p>Worked on reports for the sales team</p>";
const AFTER = "<p>Built weekly sales reports that cut reporting time by [X%]</p>";

const experience: InlineResumeFormContextValue = {
	sectionType: "experience",
	isCreate: false,
	updateResumeDataLocal: vi.fn(),
};

let editor: Editor;

const renderField = ({
	content = BEFORE,
	form = experience,
}: {
	content?: string;
	form?: typeof experience | null;
} = {}) => {
	editor = new Editor({
		element: document.body.appendChild(document.createElement("div")),
		extensions: [StarterKit],
		content,
	});
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	// Known before the first render, so "nothing shows" is never just "not loaded yet".
	queryClient.setQueryData(["ai-providers"], mocks.providers);
	render(
		<I18nProvider i18n={i18n}>
			<QueryClientProvider client={queryClient}>
				<InlineResumeFormContext.Provider value={form}>
					<FieldAiActions editor={editor} />
				</InlineResumeFormContext.Provider>
			</QueryClientProvider>
		</I18nProvider>,
	);
};

const button = (name: string) => screen.findByRole("button", { name });
const status = () => screen.queryByRole("status");

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
beforeEach(() => {
	vi.clearAllMocks();
	mocks.providers = [{ enabled: true, testStatus: "success" }];
	mocks.rewrite.mockResolvedValue({ text: AFTER });
	useInlineEditPreviewOverrideStore.setState({
		override: { sectionType: "experience", itemId: "job", values: { position: "Analyst", company: "Acme" } },
	});
});
afterEach(() => editor?.destroy());

describe("AI buttons under a resume field", () => {
	it("rewrites what is in the field now, for this entry, and says so", async () => {
		renderField();
		await userEvent.click(await button("Improve writing"));

		expect(mocks.rewrite.mock.calls[0]?.[0]).toEqual({
			action: "improve",
			text: BEFORE,
			section: "experience",
			entry: "Analyst, Acme",
			role: "Data Analyst",
		});
		await waitFor(() => expect(editor.getHTML()).toBe(AFTER));
		expect(status()).toHaveTextContent("AI changed this text.");
		expect(status()).toHaveTextContent("Replace the [brackets] with your own details.");
	});

	it("offers all four, and lets an empty field ask only for content", async () => {
		renderField({ content: "" });

		for (const name of ["Improve writing", "Grammar check", "Shorter"]) expect(await button(name)).toBeDisabled();
		await userEvent.click(await button("Suggest content"));
		expect(mocks.rewrite.mock.calls[0]?.[0]).toMatchObject({ action: "suggest", text: "<p></p>" });
	});

	it("puts the old text back on Undo", async () => {
		renderField();
		await userEvent.click(await button("Shorter"));
		await waitFor(() => expect(editor.getHTML()).toBe(AFTER));

		await userEvent.click(await button("Undo"));
		expect(editor.getHTML()).toBe(BEFORE);
		expect(status()).toBeEmptyDOMElement();
	});

	it("tries again from the text before the AI's change", async () => {
		renderField();
		await userEvent.click(await button("Grammar check"));
		await waitFor(() => expect(editor.getHTML()).toBe(AFTER));

		mocks.rewrite.mockResolvedValue({ text: "<p>Second try</p>" });
		await userEvent.click(await button("Try again"));

		expect(mocks.rewrite.mock.calls[1]?.[0]).toMatchObject({ action: "grammar", text: BEFORE });
		await waitFor(() => expect(editor.getHTML()).toBe("<p>Second try</p>"));
	});

	it("stops offering Undo once the user types, so their typing is never thrown away", async () => {
		renderField();
		await userEvent.click(await button("Improve writing"));
		await waitFor(() => expect(status()).toHaveTextContent("AI changed this text."));

		editor.commands.insertContent(" More");
		await waitFor(() => expect(status()).toBeEmptyDOMElement());
	});

	it("locks the field while the AI writes, so typing is not overwritten", async () => {
		let answer: (value: { text: string }) => void = () => {};
		mocks.rewrite.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		renderField();
		await userEvent.click(await button("Improve writing"));

		expect(editor.isEditable).toBe(false);
		expect(await button("Shorter")).toBeDisabled();
		answer({ text: AFTER });
		await waitFor(() => expect(editor.getHTML()).toBe(AFTER));
		expect(editor.isEditable).toBe(true);
	});

	it("keeps only safe text from the AI's answer", async () => {
		mocks.rewrite.mockResolvedValue({ text: '<p onclick="steal()">Hi<script>steal()</script></p>' });
		renderField();
		await userEvent.click(await button("Improve writing"));

		await waitFor(() => expect(editor.getHTML()).toBe("<p>Hi</p>"));
	});

	it("explains a failure and leaves the text as it was", async () => {
		mocks.rewrite.mockRejectedValue(new ORPCError("SERVICE_UNAVAILABLE"));
		renderField();
		await userEvent.click(await button("Improve writing"));

		await waitFor(() =>
			expect(mocks.toastError).toHaveBeenCalledWith("The AI could not change this text.", {
				description: "The AI is very busy right now. Please try again in a minute.",
			}),
		);
		expect(editor.getHTML()).toBe(BEFORE);
		expect(editor.isEditable).toBe(true);
	});

	it("offers the upgrade in place to a user without AI credits, keeping the entry open", async () => {
		mocks.rewrite.mockRejectedValue(new ORPCError("UPGRADE_REQUIRED"));
		const guard = vi.fn(async () => true);
		useDialogStore.setState({
			presentation: "inline",
			activeDialog: { type: "resume.sections.experience.update", data: { item: {} } } as never,
			onBeforeClose: guard,
		});
		renderField();
		await userEvent.click(await button("Improve writing"));

		await waitFor(() => expect(status()).toHaveTextContent("Upgrade to Pro to let AI edit your resume."));
		expect(mocks.toastError).not.toHaveBeenCalled();
		expect(editor.getHTML()).toBe(BEFORE);
		expect(useDialogStore.getState().activeDialog?.type).toBe("resume.sections.experience.update");

		// Leaving the entry for the upgrade asks about its unsaved changes first.
		await userEvent.click(await button("Upgrade"));
		expect(guard).toHaveBeenCalled();
		expect(useDialogStore.getState().activeDialog).toEqual({ type: "billing.upgrade", data: { reason: "ai-limit" } });
	});

	it("shows in an entry of the content editor when AI is set up", () => {
		renderField();
		expect(screen.getByRole("group", { name: "Edit with AI" })).toBeInTheDocument();
	});

	it("shows nothing outside the content editor's entries", () => {
		renderField({ form: null });
		expect(screen.queryByRole("group", { name: "Edit with AI" })).toBeNull();
	});

	it("needs no data outside an entry, so text fields elsewhere render as before", () => {
		editor = new Editor({
			element: document.body.appendChild(document.createElement("div")),
			extensions: [StarterKit],
		});
		// No QueryClientProvider, as for the notes or the summary helper: asking for data here would throw.
		expect(() => render(<FieldAiActions editor={editor} />)).not.toThrow();
	});

	it("shows nothing when no AI is set up", () => {
		mocks.providers = [];
		renderField();
		expect(screen.queryByRole("group", { name: "Edit with AI" })).toBeNull();
	});
});
