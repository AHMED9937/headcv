// @vitest-environment happy-dom

import type { ResumeData } from "@headcv/schema/resume/data";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultResumeData } from "@headcv/schema/resume/default";
import { useDialogStore } from "@/dialogs/store";
import { useSectionStore } from "@/routes/builder/$resumeId/-store/section";
import { getTargetSection, leaveOpenEditor, openTargetEditor, revealTarget } from "./ats-navigation";

const website = { url: "", label: "", inlineLink: false };
const job = {
	id: "job",
	hidden: false,
	company: "Acme",
	position: "",
	location: "",
	website,
	description: "",
	roles: [],
};

const resume = (change: (data: ResumeData) => void = () => {}) => {
	const data = structuredClone(defaultResumeData);
	change(data);
	return data;
};
const activeDialog = () => useDialogStore.getState().activeDialog;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	localStorage.clear();
	useSectionStore.setState({ sections: {} });
	useDialogStore.setState({ open: false, activeDialog: null, onBeforeClose: null, presentation: "modal" });
	document.body.innerHTML = "";
});

afterEach(() => vi.useRealTimers());

describe("getTargetSection", () => {
	it("maps entries of custom sections to the custom card", () => {
		expect(getTargetSection({ section: "experience" })).toBe("experience");
		expect(getTargetSection({ section: "experience", customSectionId: "c1" })).toBe("custom");
	});
});

describe("leaveOpenEditor", () => {
	it.each([true, false])("follows the answer of the open editor (%s)", async (answer) => {
		useDialogStore.setState({ onBeforeClose: async () => answer });

		expect(await leaveOpenEditor()).toBe(answer);
	});

	it("has nothing to ask when nothing is open", async () => {
		expect(await leaveOpenEditor()).toBe(true);
	});
});

describe("openTargetEditor", () => {
	it("opens the entry itself", () => {
		const data = resume((draft) => {
			draft.sections.experience.items = [job];
		});
		openTargetEditor({ section: "experience", itemId: "job" }, data);

		expect(activeDialog()).toEqual({ type: "resume.sections.experience.update", data: { item: job } });
		expect(useDialogStore.getState().presentation).toBe("inline");
	});

	it("opens an entry of a custom section", () => {
		const data = resume((draft) => {
			draft.customSections = [{ id: "c1", type: "experience", title: "", columns: 1, hidden: false, items: [job] }];
		});
		openTargetEditor({ section: "experience", customSectionId: "c1", itemId: "job" }, data);

		expect(activeDialog()).toEqual({
			type: "resume.sections.experience.update",
			data: { item: job, customSectionId: "c1" },
		});
	});

	it("starts a new entry in an empty section", () => {
		openTargetEditor({ section: "skills" }, resume());

		expect(activeDialog()).toEqual({ type: "resume.sections.skills.create", data: undefined });
	});

	it.each([
		["<p>Old</p>", "resume.sections.summary.update"],
		["", "resume.sections.summary.create"],
	])("opens the summary %j", (content, type) => {
		openTargetEditor(
			{ section: "summary" },
			resume((draft) => Object.assign(draft.summary, { content })),
		);

		expect(activeDialog()?.type).toBe(type);
	});

	it("expands the card when the issue is about a whole section with entries", () => {
		const data = resume((draft) => {
			draft.sections.experience.items = [job];
		});
		openTargetEditor({ section: "experience" }, data);

		expect(activeDialog()).toBeNull();
		expect(useSectionStore.getState().sections.experience).toEqual({ collapsed: false });
	});

	it("closes an open entry before showing a card", () => {
		useDialogStore.setState({
			presentation: "inline",
			activeDialog: { type: "resume.sections.experience.create", data: undefined },
		});
		openTargetEditor({ section: "basics" }, resume());
		vi.runAllTimers();

		expect(activeDialog()).toBeNull();
	});
});

describe("revealTarget", () => {
	const scrolled: Element[] = [];
	const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

	beforeEach(() => {
		vi.useRealTimers();
		scrolled.length = 0;
		Element.prototype.scrollIntoView = function scroll() {
			scrolled.push(this);
		};
	});

	it("scrolls to the entry inside its card", async () => {
		document.body.innerHTML = `<div id="sidebar-experience"><div data-entry-id="job" id="row"></div></div>`;
		revealTarget({ section: "experience", itemId: "job" });
		await nextFrame();

		expect(useSectionStore.getState().sections.experience).toEqual({ collapsed: false });
		expect(scrolled.map(({ id }) => id)).toEqual(["row"]);
	});

	it("scrolls to the card when there is no such entry", async () => {
		document.body.innerHTML = `<div id="sidebar-skills"></div>`;
		revealTarget({ section: "skills" });
		await nextFrame();

		expect(scrolled.map(({ id }) => id)).toEqual(["sidebar-skills"]);
	});

	it("follows only the latest request", async () => {
		revealTarget({ section: "skills" });
		revealTarget({ section: "summary" });
		document.body.innerHTML = `<div id="sidebar-skills"></div><div id="sidebar-summary"></div>`;
		await nextFrame();

		expect(scrolled.map(({ id }) => id)).toEqual(["sidebar-summary"]);
	});

	it("waits for the cards while an editor is still closing", async () => {
		revealTarget({ section: "skills" });
		await nextFrame();
		expect(scrolled).toEqual([]);

		document.body.innerHTML = `<div id="sidebar-skills"></div>`;
		await vi.waitFor(() => expect(scrolled).toHaveLength(1));
	});
});
