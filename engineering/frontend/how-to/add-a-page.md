# How to add a page

**Type:** how-to · **Owner:** founder · **Tested:** 2026-12-21, on a throwaway branch: a `/dashboard/practice` page with a loader, search params, a list query and translated text. Typecheck, build, Biome and the catalog test passed. It was not opened in a browser.

You will add a page with its own address, load its data before it renders, and link to it. Read [the frontend overview](../README.md#routes) first if routes are new to you.

## 1. Choose the file

The file's path is the page's address (`apps/web/src/routes/`):

| File | Address |
| --- | --- |
| `routes/dashboard/practice.tsx` | `/dashboard/practice` |
| `routes/dashboard/practice/index.tsx` | `/dashboard/practice` too, with room for child pages next to it |
| `routes/dashboard/practice/$itemId.tsx` | `/dashboard/practice/<itemId>` |
| `routes/dashboard/practice/-components/list.tsx` | not a page: code used only by this page |

A page under `routes/dashboard/` gets, from `routes/dashboard/route.tsx`:

- the sign-in check;
- the dashboard layout;
- the `noindex` tag.

A signed-in page anywhere else needs its own check (step 2).

## 2. Write the route

```tsx
// apps/web/src/routes/dashboard/practice.tsx
import { t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import z from "zod";
import { orpc } from "@/libs/orpc/client";

const searchSchema = z.object({
	sort: z.enum(["lastUpdatedAt", "createdAt", "name"]).default("lastUpdatedAt"),
});

export const Route = createFileRoute("/dashboard/practice")({
	component: RouteComponent,
	validateSearch: searchSchema,
	loaderDeps: ({ search }) => ({ sort: search.sort }),
	loader: ({ context, deps }) =>
		context.queryClient.ensureQueryData(orpc.resume.list.queryOptions({ input: { sort: deps.sort } })),
	head: () => ({ meta: [{ title: t`Practice - HeadCV` }] }),
});

function RouteComponent() {
	const { sort } = Route.useSearch();
	const { data: resumes } = useSuspenseQuery(orpc.resume.list.queryOptions({ input: { sort } }));

	return (
		<div className="space-y-4">
			<h1 className="font-display text-2xl">
				<Trans>Practice page</Trans>
			</h1>
			<p className="text-muted-foreground">
				<Plural value={resumes.length} one="You have # resume." other="You have # resumes." />
			</p>
		</div>
	);
}
```

What each part does:

- `validateSearch` checks the URL's search parameters and gives them types. Add `search: { middlewares: [stripSearchParams(defaults)] }` to keep default values out of the URL, as `routes/dashboard/resumes/index.tsx` does.
- `loaderDeps` tells the loader which search parameters it uses, so a new `sort` loads new data.
- The loader and the component use **the same `queryOptions`**. The loader fills the cache before the page renders; `useSuspenseQuery` then reads it without a second request.
- **Outside `/dashboard` and `/builder/$resumeId`**, check the session yourself:

  ```tsx
  beforeLoad: ({ context }) => {
  	if (!context.session) throw redirect({ to: "/auth/login", replace: true });
  },
  head: () => ({ meta: [createNoindexFollowMeta()] }),
  ```

  This check only stops a broken screen. The server still checks every request.

## 3. Regenerate the route list

The router keeps a generated list of pages in `apps/web/src/routeTree.gen.ts`. Until it is regenerated, the typecheck fails with:

```text
Argument of type '"/dashboard/practice"' is not assignable to parameter of type 'keyof FileRoutesByPath | undefined'.
```

`pnpm dev` regenerates the list as soon as you save the route file; a build (`pnpm --filter web build`) does too. Commit the regenerated file with your page. Never edit it by hand.

## 4. Link to it

Links are typed, so a wrong address fails the typecheck:

```tsx
<Link to="/dashboard/practice" search={{ sort: "name" }}>
	<Trans>Practice</Trans>
</Link>
```

From code, use `navigate({ to: "/dashboard/practice" })` from `useNavigate()`. Other places users find pages:

- the user menu, `features/user/dropdown-menu.tsx`;
- the command palette, `features/command-palette/pages/navigation.tsx`.

## 5. Translate the text

Run `pnpm lingui:extract` and write the Arabic for the new messages. Then switch the app to Arabic and check the layout reads right to left. [Add or change text](./add-or-change-text.md) has the details.

## 6. Test and check

- Put the page's parts in `-components/` and test them there. Keep the route file thin: options, loader and layout.
- Run the checks:

  ```bash
  pnpm --filter web typecheck
  pnpm --filter web test
  pnpm ci:local
  ```

- Open the page with `pnpm dev`, in English and in Arabic, on a wide and a phone-sized window.

## Based on

- [TanStack Router: file-based routing](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing)
- [TanStack Router: external data loading](https://tanstack.com/router/latest/docs/framework/react/guide/external-data-loading): load in the loader with the same query options the component uses
- [TanStack Router: search params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params)
- [Diátaxis: how-to guides](https://diataxis.fr/how-to-guides/)
