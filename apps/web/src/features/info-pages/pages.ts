import type { InfoPageSlug } from "@headcv/utils/info-pages";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { defaultLocale } from "@headcv/utils/locale";

/** Each page's name (footer link and browser title) and search description. */
export const infoPages: Record<InfoPageSlug, { title: MessageDescriptor; description: MessageDescriptor }> = {
	about: {
		title: msg`About Us`,
		description: msg`HeadCV helps you build a clear, professional resume in English or Arabic. Learn why we built it and how we work.`,
	},
	contact: {
		title: msg`Contact Us`,
		description: msg`Contact HeadCV by email or phone for help with your account, your resume or a payment.`,
	},
	privacy: {
		title: msg`Privacy Policy`,
		description: msg`What personal data HeadCV collects, why we use it, who receives it, and the choices you have.`,
	},
	refunds: {
		title: msg`Refund & Cancellation Policy`,
		description: msg`How to cancel HeadCV Pro, and when a payment can be returned.`,
	},
	delivery: {
		title: msg`Delivery & Shipping Policy`,
		description: msg`HeadCV is an online service with no shipping. See when your Pro access starts and what to do if it does not.`,
	},
};

// One Markdown document per page and language, so legal text is written, reviewed and translated as a whole.
const documents = import.meta.glob<string>("./content/*.md", { query: "?raw", import: "default" });

export async function loadInfoPage(slug: InfoPageSlug, locale: string): Promise<string> {
	const load = documents[`./content/${slug}.${locale}.md`] ?? documents[`./content/${slug}.${defaultLocale}.md`];
	if (!load) throw new Error(`Missing document for info page: ${slug}`);
	return await load();
}
