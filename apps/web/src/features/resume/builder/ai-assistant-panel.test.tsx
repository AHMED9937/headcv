// @vitest-environment happy-dom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const assistant = vi.hoisted(() => ({ draft: undefined as string | undefined, threads: [] as unknown[] }));
const createThread = vi.hoisted(() => vi.fn());
const close = vi.fn();
const selectThread = vi.fn();
const backToThreads = vi.fn();
const focusChanges = vi.fn();

vi.mock("./ai-assistant", () => ({
	useAiAssistant: () => ({
		open: true,
		view: "threads",
		threadId: null,
		resumeId: "resume-1",
		hasReviewableChanges: true,
		action: { id: "action-1" },
		visibleChangedPreviewSectionIds: ["summary"],
		close,
		selectThread,
		backToThreads,
		focusChanges,
		draft: assistant.draft,
		refreshAction: vi.fn(),
	}),
}));

vi.mock("@/libs/orpc/client", () => ({
	orpc: {
		agent: {
			threads: {
				list: {
					queryKey: () => ["threads"],
					queryOptions: () => ({ queryKey: ["threads"], queryFn: async () => assistant.threads }),
				},
				create: { mutationOptions: () => ({ mutationFn: createThread }) },
			},
		},
	},
}));

vi.mock("@/routes/agent/-components/thread-sidebar", () => ({
	AgentThreadList: () => <div data-testid="thread-list">Threads</div>,
}));

vi.mock("@/routes/agent/-components/thread-workspace", () => ({
	AgentChat: () => <div data-testid="chat">Chat</div>,
}));

const { AiAssistantPanel } = await import("./ai-assistant-panel");

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

beforeEach(() => {
	createThread.mockReset();
	selectThread.mockReset();
	assistant.draft = undefined;
	assistant.threads = [];
});

const createTestQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const renderPanel = () =>
	render(
		<QueryClientProvider client={createTestQueryClient()}>
			<I18nProvider i18n={i18n}>
				<AiAssistantPanel />
			</I18nProvider>
		</QueryClientProvider>,
	);

describe("AiAssistantPanel", () => {
	it("renders the thread list when open", () => {
		renderPanel();

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByTestId("thread-list")).toBeInTheDocument();
		expect(screen.queryByTestId("chat")).not.toBeInTheDocument();
	});

	it("calls close when the close button is clicked", async () => {
		renderPanel();

		const closeButton = screen.getByRole("button", { name: /Close AI assistant/i });
		await userEvent.click(closeButton);

		expect(close).toHaveBeenCalledOnce();
	});

	it("keeps responsive fixed positioning classes", () => {
		renderPanel();

		const panel = screen.getByRole("dialog");
		expect(panel).toHaveClass("fixed", "end-3", "bottom-20", "sm:end-6");
	});

	it("sits on the same layer as menus and dialogs, so its thread menu and delete confirmation show above it", () => {
		renderPanel();

		expect(screen.getByRole("dialog")).toHaveClass("z-50");
	});

	it("calls focusChanges when the View changes button is clicked", async () => {
		renderPanel();

		const viewChangesButton = screen.getByRole("button", { name: /View changes/i });
		await userEvent.click(viewChangesButton);

		expect(focusChanges).toHaveBeenCalledOnce();
	});

	it("starts a new chat when a request is typed in and this resume has no chat to continue", async () => {
		assistant.draft = "Help me improve this line";
		assistant.threads = [
			{ id: "other-resume", workingResumeId: "resume-2", status: "active" },
			{ id: "archived", workingResumeId: "resume-1", status: "archived" },
		];
		createThread.mockResolvedValue({ id: "thread-9" });
		renderPanel();

		await vi.waitFor(() => expect(selectThread).toHaveBeenCalledWith("thread-9"));
		expect(createThread).toHaveBeenCalledOnce();
	});

	it("puts a typed-in request into the latest chat about this resume instead of starting another", async () => {
		assistant.draft = "Help me improve this line";
		// Newest first, as the server lists them.
		assistant.threads = [
			{ id: "other-resume", workingResumeId: "resume-2", status: "active" },
			{ id: "latest", workingResumeId: "resume-1", status: "active" },
			{ id: "older", workingResumeId: "resume-1", status: "active" },
		];
		renderPanel();

		await vi.waitFor(() => expect(selectThread).toHaveBeenCalledWith("latest"));
		expect(selectThread).toHaveBeenCalledOnce();
		expect(createThread).not.toHaveBeenCalled();
	});

	it("waits on the list when nothing is typed in", async () => {
		renderPanel();
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(createThread).not.toHaveBeenCalled();
	});
});
