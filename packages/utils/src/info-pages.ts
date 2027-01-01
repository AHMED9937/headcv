/**
 * The public information pages (contact, legal), one URL each: `/contact`, `/privacy`, ...
 * The web route, the footer, the sitemap and the server's known paths all read this list. To add a page, add its slug
 * here, then its text and labels in `apps/web/src/features/info-pages`.
 */
export const infoPageSlugs = ["about", "contact", "privacy", "refunds", "delivery"] as const;

export type InfoPageSlug = (typeof infoPageSlugs)[number];

export const isInfoPageSlug = (value: string): value is InfoPageSlug =>
	(infoPageSlugs as readonly string[]).includes(value);
