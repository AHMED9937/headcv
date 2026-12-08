// @vitest-environment happy-dom

import type { ReactElement } from "react";
import { fireEvent, render as rtlRender, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";

const navigate = vi.hoisted(() => vi.fn());
const openDialog = vi.hoisted(() => vi.fn());
const plan = vi.hoisted(() => ({ usage: { resumesUsed: 0, resumesLimit: 1, importsLeft: 1 } }));

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => navigate,
}));

vi.mock("@/dialogs/store", () => ({
	useDialogStore: () => ({ openDialog }),
}));

vi.mock("@/features/billing/use-subscription", () => ({
	useSubscription: () => ({ sub: plan }),
}));

import { CreateResumeCard } from "./create-card";
import { ImportResumeCard } from "./import-card";

beforeAll(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
});

beforeEach(() => {
	vi.clearAllMocks();
	plan.usage = { resumesUsed: 0, resumesLimit: 1, importsLeft: 1 };
});

const render = (ui: ReactElement) => rtlRender(<I18nProvider i18n={i18n}>{ui}</I18nProvider>);

const cardOf = (title: string) => screen.getByText(title).closest("div[class*='aspect-page']") as HTMLElement;

describe("CreateResumeCard", () => {
	it("renders the create-resume copy", () => {
		render(<CreateResumeCard />);
		expect(screen.getByText("Create a new resume")).toBeInTheDocument();
		expect(screen.getByText("Choose a template and start building")).toBeInTheDocument();
		expect(screen.queryByText("Pro feature")).not.toBeInTheDocument();
	});

	it("opens template selection when clicked", () => {
		render(<CreateResumeCard />);

		fireEvent.click(cardOf("Create a new resume"));

		expect(navigate).toHaveBeenCalledWith({ to: "/templates" });
	});

	it("opens the upgrade prompt instead once the free resume is used", () => {
		plan.usage = { resumesUsed: 1, resumesLimit: 1, importsLeft: 0 };
		render(<CreateResumeCard />);

		expect(
			screen.getByRole("button", { name: "Create a new resume from a template, Pro feature" }),
		).toBeInTheDocument();
		fireEvent.click(cardOf("Create a new resume"));

		expect(navigate).not.toHaveBeenCalled();
		expect(openDialog).toHaveBeenCalledWith("billing.upgrade", { reason: "resume-limit" });
	});

	it("never blocks an unlimited plan", () => {
		plan.usage = { resumesUsed: 40, resumesLimit: -1, importsLeft: -1 };
		render(<CreateResumeCard />);

		fireEvent.click(cardOf("Create a new resume"));

		expect(navigate).toHaveBeenCalledWith({ to: "/templates" });
	});
});

describe("ImportResumeCard", () => {
	it("renders the import-resume copy", () => {
		render(<ImportResumeCard />);
		expect(screen.getByText("Import an existing resume")).toBeInTheDocument();
		expect(screen.getByText("Continue where you left off")).toBeInTheDocument();
	});

	it("opens the resume import dialog when clicked", () => {
		render(<ImportResumeCard />);

		fireEvent.click(cardOf("Import an existing resume"));

		expect(openDialog).toHaveBeenCalledWith("resume.import", undefined);
	});

	it("still opens the import dialog, marked Pro, once the free import is used: the dialog explains it", () => {
		plan.usage = { resumesUsed: 1, resumesLimit: 1, importsLeft: 0 };
		render(<ImportResumeCard />);

		expect(screen.getByText("Pro feature")).toBeInTheDocument();
		fireEvent.click(cardOf("Import an existing resume"));

		expect(openDialog).toHaveBeenCalledWith("resume.import", undefined);
	});
});
