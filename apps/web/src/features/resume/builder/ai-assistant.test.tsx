// @vitest-environment happy-dom

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defaultResumeData } from "@headcv/schema/resume/default";

const mocks = vi.hoisted(() => ({
	confirm: vi.fn(),
	keep: vi.fn(),
	refresh: vi.fn(),
	navigate: vi.fn(),
	search: {} as { mode?: string },
	action: null as unknown,
	discard: vi.fn(),
	openDialog: vi.fn(),
	plan: { sub: {} as object | undefined, isPaid: true },
}));
vi.mock("@/features/billing/use-subscription", () => ({ useSubscription: () => mocks.plan }));
vi.mock("@/dialogs/store", () => ({
	useDialogStore: (select: (state: { openDialog: typeof mocks.openDialog }) => unknown) =>
		select({ openDialog: mocks.openDialog }),
}));
vi.mock("@/hooks/use-confirm", () => ({ useConfirm: () => mocks.confirm }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate, useSearch: () => mocks.search }));
vi.mock("./draft", () => ({
	useCurrentResume: () => ({ id: "resume-1", data: defaultResumeData }),
	refreshResumeFromServer: mocks.refresh,
}));
vi.mock("@/libs/orpc/client", () => ({
	client: { agent: { threads: { discard: mocks.discard } } },
	orpc: {
		agent: {
			threads: {
				get: { queryKey: ({ input }: { input: { id: string } }) => ["thread", input.id] },
				list: { queryKey: () => ["threads"] },
			},
			actions: {
				latestByResume: {
					queryKey: () => ["action"],
					queryOptions: () => ({ queryKey: ["action"], queryFn: async () => mocks.action }),
				},
				keep: { mutationOptions: () => ({ mutationFn: mocks.keep }) },
				revert: { mutationOptions: () => ({ mutationFn: vi.fn() }) },
			},
		},
		resume: { getById: { queryKey: () => ["resume"] } },
	},
}));

const { AiAssistantProvider, useAiAssistant } = await import("./ai-assistant");
function Controls() {
	const context = useAiAssistant();
	return (
		<>
			<p>{context.visibleChangedPreviewSectionIds.join(",")}</p>
			<p>{context.reviewData?.summary.content}</p>
			<p>{context.reviewData?.sections.experience.items[0]?.description}</p>
			<p>{context.open ? "Chat open" : "Chat closed"}</p>
			<p>{context.draft}</p>
			<p>{`thread ${context.view === "chat" ? context.threadId : "none"}`}</p>
			<button type="button" onClick={() => context.openChat(undefined, "thread-x")}>
				Open chat x
			</button>
			<button type="button" onClick={() => context.selectThread("thread-y")}>
				Open chat y
			</button>
			<button type="button" onClick={context.backToThreads}>
				Back to chats
			</button>
			<button type="button" onClick={context.close}>
				Close
			</button>
			<button type="button" onClick={() => context.editWithAI("summary")}>
				Edit with AI
			</button>
			<button type="button" onClick={() => context.regenerateSection("summary")}>
				Regenerate
			</button>
			<button type="button" onClick={() => context.editManually("experience")}>
				Edit experience manually
			</button>
			<button type="button" onClick={() => context.askAI("Fix this line")}>
				Ask AI
			</button>
			<button type="button" onClick={context.refreshAction}>
				Refresh
			</button>
		</>
	);
}
beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
beforeEach(() => {
	vi.clearAllMocks();
	mocks.search = {};
	mocks.plan = { sub: {}, isPaid: true };
	mocks.refresh.mockResolvedValue(undefined);
	mocks.keep.mockResolvedValue({ status: "accepted" });
	mocks.discard.mockResolvedValue({ discarded: true });
	mocks.action = {
		id: "action-1",
		threadId: "thread-1",
		status: "applied",
		snapshotData: structuredClone(defaultResumeData),
		operations: [{ op: "replace", path: "/summary/content", value: "Improved summary" }],
	};
});
async function renderProvider() {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
	render(
		<QueryClientProvider client={queryClient}>
			<AiAssistantProvider resumeId="resume-1">
				<Controls />
			</AiAssistantProvider>
		</QueryClientProvider>,
	);
	await screen.findByText("Improved summary");
}
describe("AI review provider", () => {
	it("derives review content from the stored patch even while the builder still has the old data", async () => {
		await renderProvider();
		expect(screen.getByText("summary")).toBeInTheDocument();
		await userEvent.click(screen.getByText("Refresh"));
		expect(mocks.refresh).toHaveBeenCalledWith("resume-1", expect.any(QueryClient));
	});
	it("does not accept or open chat when confirmation is cancelled", async () => {
		mocks.confirm.mockResolvedValue(false);
		await renderProvider();
		await userEvent.click(screen.getByText("Edit with AI"));
		expect(mocks.keep).not.toHaveBeenCalled();
		expect(screen.getByText("Chat closed")).toBeInTheDocument();
	});
	it.each(["Edit with AI", "Regenerate"])("keeps the update before preparing %s in chat", async (button) => {
		mocks.confirm.mockResolvedValue(true);
		await renderProvider();
		await userEvent.click(screen.getByText(button));
		await screen.findByText("Chat open");
		expect(mocks.keep).toHaveBeenCalledWith({ id: "action-1" }, expect.anything());
		expect(screen.getByText(/before applying changes/)).toBeInTheDocument();
	});
	it("stays in review when Keep fails", async () => {
		mocks.confirm.mockResolvedValue(true);
		mocks.keep.mockRejectedValueOnce(new Error("failed"));
		await renderProvider();
		await userEvent.click(screen.getByText("Regenerate"));
		await waitFor(() => expect(mocks.keep).toHaveBeenCalled());
		expect(screen.getByText("Chat closed")).toBeInTheDocument();
	});

	it("detects both summary and experience changes from a stored patch", async () => {
		const snapshotData = structuredClone(defaultResumeData);
		snapshotData.summary.content = "Before summary";
		snapshotData.sections.experience.items = [
			{
				id: "exp-1",
				hidden: false,
				company: "Acme",
				position: "Engineer",
				location: "Remote",
				period: "2020-2024",
				website: { label: "", url: "" },
				description: "<p>Built things.</p>",
				roles: [],
			},
		] as never;
		mocks.action = {
			id: "action-2",
			threadId: "thread-2",
			status: "applied",
			snapshotData,
			operations: [
				{ op: "replace", path: "/summary/content", value: "After summary" },
				{ op: "replace", path: "/sections/experience/items/0/description", value: "<p>Led platform rewrite.</p>" },
			],
		};

		await render(
			<QueryClientProvider
				client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
			>
				<AiAssistantProvider resumeId="resume-1">
					<Controls />
				</AiAssistantProvider>
			</QueryClientProvider>,
		);

		await screen.findByText("After summary");
		const ids = screen.getByText(/summary,/);
		// visibleChangedPreviewSectionIds renders as a comma-separated list.
		expect(ids.textContent).toMatch(/summary/);
		expect(ids.textContent).toMatch(/experience/);
		expect(screen.getByText("<p>Led platform rewrite.</p>")).toBeInTheDocument();
	});

	it("sends Edit manually to the content tab in the edit workspace", async () => {
		await renderProvider();
		await userEvent.click(screen.getByText("Edit experience manually"));
		const { search } = mocks.navigate.mock.calls[0][0];
		expect(search({ mode: "edit" })).toEqual({ mode: "edit", tab: "content", section: "experience" });
	});

	it("sends Edit manually to the matching step in the guided create flow", async () => {
		mocks.search = { mode: "create" };
		await renderProvider();
		await userEvent.click(screen.getByText("Edit experience manually"));
		const { search } = mocks.navigate.mock.calls[0][0];
		expect(search({ mode: "create", step: "review", section: "ai-review", reviewSection: "experience" })).toEqual({
			mode: "create",
			step: "work-experience",
			section: undefined,
			reviewSection: undefined,
		});
	});

	it("keeps Edit manually on the Review page, which edits in place", async () => {
		await renderProvider();
		await userEvent.click(screen.getByText("Edit experience manually"));
		const { search } = mocks.navigate.mock.calls[0][0];
		expect(search({ tab: "review" })).toEqual({ tab: "review", section: "experience" });
	});

	it("asks AI anything after keeping the pending update", async () => {
		mocks.confirm.mockResolvedValue(true);
		await renderProvider();
		await userEvent.click(screen.getByText("Ask AI"));
		await screen.findByText("Chat open");

		expect(mocks.keep).toHaveBeenCalledWith({ id: "action-1" }, expect.anything());
		expect(screen.getByText("Fix this line")).toBeInTheDocument();
	});

	it("asks AI straight away when nothing is pending", async () => {
		mocks.action = null;
		const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		render(
			<QueryClientProvider client={queryClient}>
				<AiAssistantProvider resumeId="resume-1">
					<Controls />
				</AiAssistantProvider>
			</QueryClientProvider>,
		);
		await userEvent.click(screen.getByText("Ask AI"));

		await screen.findByText("Chat open");
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(screen.getByText("Fix this line")).toBeInTheDocument();
	});
});

describe("on the free plan", () => {
	beforeEach(() => {
		mocks.plan = { sub: {}, isPaid: false };
	});

	it.each([
		"Open chat x",
		"Edit with AI",
		"Regenerate",
		"Ask AI",
	])("%s opens the upgrade prompt and never the chat", async (button) => {
		await renderProvider();
		await userEvent.click(screen.getByText(button));

		expect(mocks.openDialog).toHaveBeenCalledWith("billing.upgrade", { reason: "ai-pro" });
		expect(screen.getByText("Chat closed")).toBeInTheDocument();
		// Nothing is kept on the way: a pending update stays for the user to review.
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(mocks.keep).not.toHaveBeenCalled();
	});

	it("does not lock the chat while the plan is still loading", async () => {
		mocks.plan = { sub: undefined, isPaid: false };
		await renderProvider();
		await userEvent.click(screen.getByText("Open chat x"));

		await screen.findByText("Chat open");
		expect(mocks.openDialog).not.toHaveBeenCalled();
	});
});

describe("leaving a chat", () => {
	/** A provider with no pending AI update, and chat x loaded with `messages`. */
	function renderWithChat(messages: unknown[]) {
		mocks.action = null;
		const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		queryClient.setQueryData(["thread", "thread-x"], { messages, isReadOnly: false });
		queryClient.setQueryData(["threads"], [{ id: "thread-x" }, { id: "thread-y" }]);
		render(
			<QueryClientProvider client={queryClient}>
				<AiAssistantProvider resumeId="resume-1">
					<Controls />
				</AiAssistantProvider>
			</QueryClientProvider>,
		);
		return queryClient;
	}

	it.each([
		"Close",
		"Back to chats",
		"Open chat y",
	])("deletes a chat the user leaves (%s) without writing anything", async (leave) => {
		const queryClient = renderWithChat([]);
		await userEvent.click(screen.getByText("Open chat x"));
		await screen.findByText("thread thread-x");

		await userEvent.click(screen.getByText(leave));

		await waitFor(() => expect(mocks.discard).toHaveBeenCalledWith({ id: "thread-x" }));
		expect(mocks.discard).toHaveBeenCalledOnce();
		// Gone from the list straight away, so Edit with AI cannot reopen it while it is being deleted.
		expect(queryClient.getQueryData(["threads"])).toEqual([{ id: "thread-y" }]);
	});

	it("keeps a chat the user wrote in", async () => {
		renderWithChat([{ id: "message-1" }]);
		await userEvent.click(screen.getByText("Open chat x"));
		await userEvent.click(screen.getByText("Close"));

		expect(mocks.discard).not.toHaveBeenCalled();
	});

	it("puts Edit with AI into the chat that is open, and leaves nothing to delete", async () => {
		renderWithChat([]);
		await userEvent.click(screen.getByText("Open chat x"));
		await userEvent.click(screen.getByText("Ask AI"));

		expect(await screen.findByText("Fix this line")).toBeInTheDocument();
		expect(screen.getByText("thread thread-x")).toBeInTheDocument();
		expect(mocks.discard).not.toHaveBeenCalled();
	});
});
