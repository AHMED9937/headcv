// @vitest-environment happy-dom

import type { AtsTarget } from "@headcv/resume/ats";
import type { ResumeData } from "@headcv/schema/resume/data";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { defaultResumeData } from "@headcv/schema/resume/default";
import { useDialogStore } from "@/dialogs/store";

type Plan = { sub?: object; isPaid: boolean; isError?: boolean; refetch?: () => void };

const mocks = vi.hoisted(() => ({
	plan: { isPaid: false } as Plan,
	data: undefined as unknown,
	engineLoads: 0,
	engineFails: false,
	reveal: vi.fn(),
	open: vi.fn(),
	leave: vi.fn(),
}));

vi.mock("@/features/billing/use-subscription", () => ({ useSubscription: () => mocks.plan }));
vi.mock("@/libs/inline-edit-preview-override", () => ({ useResumeDataForPreview: () => mocks.data }));
vi.mock("@/features/resume/builder/draft", () => ({
	useResumeStore: { getState: () => ({ resume: { data: mocks.data } }) },
}));
vi.mock("./ats-ai", () => ({
	inertAtsAi: {},
	useAtsAi: () => ({ ai: {}, ats: null }),
}));
vi.mock("./ats-navigation", () => ({
	revealTarget: mocks.reveal,
	openTargetEditor: mocks.open,
	leaveOpenEditor: mocks.leave,
}));
vi.mock("@headcv/resume/ats", async (importOriginal) => {
	mocks.engineLoads++;
	const engine = await importOriginal<typeof import("@headcv/resume/ats")>();
	return {
		...engine,
		scoreResume: (...args: Parameters<typeof engine.scoreResume>) => {
			if (mocks.engineFails) throw new Error("engine failed");
			return engine.scoreResume(...args);
		},
	};
});

const { AtsHighlightsProvider, AtsProvider, useAts } = await import("./ats-context");
const { useAtsHighlights } = await import("./ats-highlights");

const PAID: Plan = { sub: { plan: "monthly" }, isPaid: true };
const FREE: Plan = { sub: { plan: "free" }, isPaid: false };

function Probe() {
	const ats = useAts();
	const highlights = useAtsHighlights();
	const phone = ats.report?.issues.find(({ checks }) => checks.includes("phone"));

	return (
		<>
			<p>access {ats.access}</p>
			<p>overall {ats.report?.overall ?? "none"}</p>
			<p>selected {ats.selectedIssueId ?? "none"}</p>
			<p>view {ats.view}</p>
			<p>basics {String(ats.isEditingBasics)}</p>
			<p>highlights {highlights ? highlights.issues.length : "off"}</p>
			<button type="button" onClick={() => ats.selectIssue("phone:basics")}>
				Select
			</button>
			<button type="button" onClick={() => phone && ats.editIssue(phone)}>
				Edit
			</button>
			<button type="button" onClick={ats.retry}>
				Retry
			</button>
		</>
	);
}

const renderAts = ({ highlights = false } = {}) => {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const tree = () => (
		<QueryClientProvider client={client}>
			<AtsProvider resumeId="resume-1">
				<AtsHighlightsProvider active={highlights}>
					<Probe />
				</AtsHighlightsProvider>
			</AtsProvider>
		</QueryClientProvider>
	);
	const view = render(tree());
	return { rerender: () => view.rerender(tree()) };
};

const withPhone = (): ResumeData => {
	const data = structuredClone(defaultResumeData);
	data.basics.phone = "+20 100 123 4567";
	return data;
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.plan = PAID;
	mocks.data = structuredClone(defaultResumeData);
	mocks.leave.mockResolvedValue(true);
	useDialogStore.setState({ activeDialog: null, onBeforeClose: null, presentation: "modal" });
});

describe("AtsProvider access", () => {
	// Runs first: the engine module may only be requested once a paid user shows up.
	it.each<[string, Plan]>([
		["loading", { isPaid: false }],
		["locked", FREE],
		["error", { isPaid: false, isError: true }],
	])("is %s without ever downloading the engine", async (access, plan) => {
		mocks.plan = plan;
		renderAts({ highlights: true });

		expect(screen.getByText(`access ${access}`)).toBeInTheDocument();
		await act(async () => {});
		expect(mocks.engineLoads).toBe(0);
		expect(screen.getByText("overall none")).toBeInTheDocument();
		expect(screen.getByText("highlights off")).toBeInTheDocument();
	});

	// The first paid render downloads the engine cold, which takes seconds on a busy machine.
	it("gives paid users the score", { timeout: 15_000 }, async () => {
		renderAts();

		expect(await screen.findByText(/overall \d/, undefined, { timeout: 10_000 })).toBeInTheDocument();
		expect(screen.getByText("access granted")).toBeInTheDocument();
		expect(mocks.engineLoads).toBe(1);
	});

	it("takes the score away as soon as the plan ends", async () => {
		const { rerender } = renderAts({ highlights: true });
		await screen.findByText(/overall \d/);

		mocks.plan = FREE;
		rerender();

		expect(screen.getByText("access locked")).toBeInTheDocument();
		expect(screen.getByText("overall none")).toBeInTheDocument();
		expect(screen.getByText("highlights off")).toBeInTheDocument();
	});

	it("asks for the plan again when loading it failed", async () => {
		const refetch = vi.fn();
		mocks.plan = { isPaid: false, isError: true, refetch };
		renderAts();
		await userEvent.click(screen.getByText("Retry"));

		expect(refetch).toHaveBeenCalledOnce();
	});
});

describe("the live score", () => {
	it("follows the resume, unsaved typing included", async () => {
		const { rerender } = renderAts();
		const before = (await screen.findByText(/overall \d/)).textContent;

		mocks.data = withPhone();
		rerender();

		await waitFor(() => expect(screen.getByText(/overall \d/).textContent).not.toBe(before));
	});

	it("marks the content editor only where highlights are on", async () => {
		renderAts({ highlights: true });

		expect(await screen.findByText(/highlights \d/)).toBeInTheDocument();
	});

	it("leaves the content editor unmarked everywhere else", async () => {
		renderAts({ highlights: false });
		await screen.findByText(/overall \d/);

		expect(screen.getByText("highlights off")).toBeInTheDocument();
	});
});

describe("selecting an issue", () => {
	it("shows its place in the content editor", async () => {
		renderAts();
		await screen.findByText(/overall \d/);
		await userEvent.click(screen.getByText("Select"));

		expect(screen.getByText("selected phone:basics")).toBeInTheDocument();
		expect(mocks.reveal).toHaveBeenCalledWith({ section: "basics" } satisfies AtsTarget);
	});

	it("leaves an open editor alone", async () => {
		useDialogStore.setState({
			activeDialog: { type: "resume.sections.skills.create", data: undefined },
			presentation: "inline",
		});
		renderAts();
		await screen.findByText(/overall \d/);
		await userEvent.click(screen.getByText("Select"));

		expect(screen.getByText("selected phone:basics")).toBeInTheDocument();
		expect(mocks.reveal).not.toHaveBeenCalled();
	});
});

describe("editing an issue", () => {
	it("opens its editor and shows the editor pane on phones", async () => {
		renderAts();
		await screen.findByText(/overall \d/);
		await userEvent.click(screen.getByText("Edit"));

		expect(await screen.findByText("view editor")).toBeInTheDocument();
		expect(screen.getByText("basics true")).toBeInTheDocument();
		expect(mocks.open).toHaveBeenCalledWith({ section: "basics" }, mocks.data);
	});

	it("goes nowhere when the user keeps editing unsaved changes", async () => {
		mocks.leave.mockResolvedValue(false);
		renderAts();
		await screen.findByText(/overall \d/);
		await userEvent.click(screen.getByText("Edit"));

		expect(mocks.open).not.toHaveBeenCalled();
		expect(screen.getByText("view preview")).toBeInTheDocument();
		expect(screen.getByText("basics false")).toBeInTheDocument();
	});

	it("opens what was just saved, not what was on screen before", async () => {
		const saved = withPhone();
		mocks.leave.mockImplementation(async () => {
			mocks.data = saved;
			return true;
		});
		renderAts();
		await screen.findByText(/overall \d/);
		await userEvent.click(screen.getByText("Edit"));

		await waitFor(() => expect(mocks.open).toHaveBeenCalledWith({ section: "basics" }, saved));
	});
});
