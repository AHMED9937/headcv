import type { AtsCategory, AtsCheck, AtsImpact } from "@headcv/resume/ats";
import { t } from "@lingui/core/macro";
import { match } from "ts-pattern";

export const getCategoryLabel = (category: AtsCategory): string =>
	match(category)
		.with("structure", () => t`Resume Structure`)
		.with("measurable", () => t`Measurable Results`)
		.with("keywords", () => t`Keyword Usage`)
		.exhaustive();

export const getImpactLabel = (impact: AtsImpact): string =>
	match(impact)
		.with("high", () => t({ comment: "Impact of fixing an ATS score issue", message: "High impact" }))
		.with("medium", () => t({ comment: "Impact of fixing an ATS score issue", message: "Medium impact" }))
		.with("low", () => t({ comment: "Impact of fixing an ATS score issue", message: "Low impact" }))
		.exhaustive();

export type AtsGrade = "strong" | "fair" | "weak";

export const getGrade = (score: number): AtsGrade => (score >= 80 ? "strong" : score >= 60 ? "fair" : "weak");

export const getGradeLabel = (grade: AtsGrade): string =>
	match(grade)
		.with("strong", () => t({ comment: "Verdict next to the ATS score", message: "Strong" }))
		.with("fair", () => t({ comment: "Verdict next to the ATS score", message: "Getting there" }))
		.with("weak", () => t({ comment: "Verdict next to the ATS score", message: "Needs work" }))
		.exhaustive();

/** Points are exact inside the engine; the UI rounds them without ever claiming a point that is not there. */
export const formatPoints = (points: number) => (points < 1 ? "<1" : `+${Math.round(points)}`);

type CheckText = { title: string; why: string };

/** What to do about a failed check, and why it matters. */
export function getCheckText(check: AtsCheck): CheckText {
	return match<AtsCheck, CheckText>(check)
		.with("name", () => ({ title: t`Add your name`, why: t`Employers file and find your resume under your name.` }))
		.with("email", () => ({
			title: t`Add a valid email address`,
			why: t`Employers need it to invite you to an interview.`,
		}))
		.with("phone", () => ({ title: t`Add a phone number`, why: t`Many recruiters call before they write.` }))
		.with("headline", () => ({
			title: t`Add a headline`,
			why: t`A job title under your name shows readers and keyword searches which role you want.`,
		}))
		.with("location", () => ({
			title: t`Add your location`,
			why: t`Recruiters often filter candidates by city or country.`,
		}))
		.with("link", () => ({
			title: t`Add a LinkedIn or portfolio link`,
			why: t`It lets employers see more of your work in one click.`,
		}))
		.with("summary", () => ({
			title: t`Add a professional summary`,
			why: t`A few sentences at the top show your fit before the details.`,
		}))
		.with("summary-length", () => ({
			title: t`Adjust the length of your summary`,
			why: t`Aim for 20 to 110 words: enough to show your fit, short enough to be read.`,
		}))
		.with("history", () => ({
			title: t`Add work experience or education`,
			why: t`They are the first things employers look for.`,
		}))
		.with("entry-title", () => ({
			title: t`Add a job title or degree`,
			why: t`An entry without one is hard to match to a role.`,
		}))
		.with("entry-dates", () => ({
			title: t`Add dates`,
			why: t`Without dates, nobody can work out your years of experience.`,
		}))
		.with("entry-lines", () => ({
			title: t`Describe what you did`,
			why: t`An entry without details gives the reader nothing to evaluate.`,
		}))
		.with("entry-bullets", () => ({
			title: t`Split this text into bullet points`,
			why: t`Short bullet points are easier to scan than one long paragraph.`,
		}))
		.with("placeholder", () => ({
			title: t`Replace leftover template text`,
			why: t`Sample text tells the reader that the resume is not finished.`,
		}))
		.with("no-lines", () => ({
			title: t`Add your achievements`,
			why: t`Describe your work, projects or volunteering, so there are results to measure.`,
		}))
		.with("result", () => ({
			title: t`Show a measurable result`,
			why: t`A number, percentage or amount proves your impact. Only use figures that are true.`,
		}))
		.with("verb", () => ({
			title: t`Start with a strong action verb`,
			why: t`Openers like "Responsible for" describe a duty. Verbs like "Led" or "Built" show what you did.`,
		}))
		.with("outcome", () => ({
			title: t`Show what it achieved`,
			why: t`Say what got better because of your work, not only what the task was.`,
		}))
		.with("method", () => ({
			title: t`Say how you did it`,
			why: t`Name the action, approach or tool behind the result.`,
		}))
		.with("language", () => ({
			title: t`Fix the wording`,
			why: t`Spelling and grammar mistakes make a resume look careless.`,
		}))
		.with("length", () => ({
			title: t`Adjust the length of this line`,
			why: t`Lines of 5 to 38 words are the easiest to read.`,
		}))
		.with("job-keywords", () => ({
			title: t`Add the missing keywords`,
			why: t`These terms were not found in your resume. Add the ones that are true for you.`,
		}))
		.with("skills", () => ({
			title: t`List at least 5 skills`,
			why: t`Keyword searches look for skills by name.`,
		}))
		.with("skills-evidence", () => ({
			title: t`Show your skills in your experience`,
			why: t`A skill is more convincing when your work mentions it. These are only listed:`,
		}))
		.with("headline-match", () => ({
			title: t`Back up your headline`,
			why: t`Your summary and experience do not mention the role in your headline.`,
		}))
		.with("filler", () => ({
			title: t`Replace a filler phrase`,
			why: t`Many resumes use this phrase. An example of it in action says more.`,
		}))
		.exhaustive();
}
