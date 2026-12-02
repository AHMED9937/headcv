// @vitest-environment happy-dom

import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDialogStore } from "./store";

vi.mock("./renderers", () => ({
	renderDialog: (dialog: { type: string }) => <p data-testid="rendered-dialog">{dialog.type}</p>,
}));

const { DialogManager } = await import("./manager");

beforeEach(() => {
	useDialogStore.setState({ open: false, activeDialog: null, onBeforeClose: null, presentation: "modal" });
});

describe("DialogManager", () => {
	it("renders modal dialogs", async () => {
		render(<DialogManager />);
		act(() => useDialogStore.getState().openDialog("resume.create", undefined));

		expect(await screen.findByTestId("rendered-dialog")).toHaveTextContent("resume.create");
	});

	it("leaves inline dialogs to the editor that shows them, so their form runs once", async () => {
		render(<DialogManager />);
		act(() => useDialogStore.getState().openInlineDialog("resume.sections.skills.create", undefined));
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

		expect(screen.queryByTestId("rendered-dialog")).not.toBeInTheDocument();
	});
});
