import { i18n } from "@lingui/core";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { isInfoPageSlug } from "@headcv/utils/info-pages";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { infoPages, loadInfoPage } from "@/features/info-pages/pages";
import { Footer } from "./-sections/footer";

export const Route = createFileRoute("/_home/$page")({
	component: InfoPage,
	pendingComponent: LoadingScreen,
	loader: async ({ params, context }) => {
		if (!isInfoPageSlug(params.page)) throw notFound();
		return { slug: params.page, text: await loadInfoPage(params.page, context.locale) };
	},
	head: ({ loaderData }) => {
		if (!loaderData) return {};

		const { title, description } = infoPages[loaderData.slug];
		const pageTitle = `${i18n._(title)} | HeadCV`;
		const pageDescription = i18n._(description);
		const url = `https://www.headcv.com/${loaderData.slug}`;

		return {
			links: [{ rel: "canonical", href: url }],
			meta: [
				{ title: pageTitle },
				{ name: "description", content: pageDescription },
				{ name: "robots", content: "index, follow" },
				{ property: "og:title", content: pageTitle },
				{ property: "og:description", content: pageDescription },
				{ property: "og:url", content: url },
				{ property: "twitter:title", content: pageTitle },
				{ property: "twitter:description", content: pageDescription },
			],
		};
	},
});

function InfoPage() {
	const { text } = Route.useLoaderData();

	return (
		<>
			<main id="main-content" tabIndex={-1} className="px-4 pt-28 pb-16 outline-none sm:px-6 sm:pb-24">
				<article className="prose prose-zinc dark:prose-invert mx-auto max-w-3xl prose-headings:font-display prose-a:text-primary prose-headings:text-primary">
					<ReactMarkdown
						skipHtml
						remarkPlugins={[remarkGfm]}
						components={{
							a: ({ children, href = "" }) =>
								href.startsWith("/") ? <Link to={href}>{children}</Link> : <a href={href}>{children}</a>,
							table: ({ children }) => (
								<div className="overflow-x-auto">
									<table>{children}</table>
								</div>
							),
							th: ({ children }) => <th className="text-start">{children}</th>,
						}}
					>
						{text}
					</ReactMarkdown>
				</article>
			</main>
			<Footer />
		</>
	);
}
