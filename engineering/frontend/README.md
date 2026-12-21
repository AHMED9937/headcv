# Frontend overview

**Type:** explanation · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-21 · **For:** anyone changing `apps/web`, `packages/ui` or `packages/pdf`

Read [architecture](../foundation/architecture.md) first. This page goes one level down: how the web app starts, where code goes, where state lives, and the rules that keep the app working in two languages. Next, read the [two walkthroughs](./life-of-a-screen.md). To make a change, go to [build](#build).

## The shape in one paragraph

`apps/web` is a single-page app: Vite, React 19 with the React Compiler, and TanStack Router with file-based routes. Nothing is rendered on the server. All data comes from the API through the **oRPC client**, which gives every server procedure as a typed function, wrapped for **TanStack Query**. The resume being edited lives in a **Zustand** store that saves itself. Generic UI parts (buttons, dialogs, inputs) come from `packages/ui`, a shadcn-style kit built on Base UI and Tailwind CSS 4. The resume PDF is drawn in the browser by `packages/pdf` (React PDF), so the preview is the real file the user downloads. Text is translated with **Lingui** into English and Arabic, and Arabic switches the whole layout to right-to-left.

## How the app starts

1. `src/main.tsx` installs stale-chunk recovery. After a deploy, an open tab may ask for route code that no longer exists, and recovery reloads the page once.
2. `getRouter` in `src/router.tsx` calls `loadRootContext` (`src/libs/root-context.ts`). It reads the theme and language from cookies, and fetches the session and feature flags in parallel. Both are cached for 60 seconds, so changing page costs no network round trip.
3. The router is created with this **router context**: `orpc`, `queryClient`, `theme`, `locale`, `session` and `flags`. Every route can read it. Reuse it instead of fetching these again.
4. The root route (`src/routes/__root.tsx`) wraps every page in providers: Query, motion (it respects "reduce motion"), Lingui, icons, theme, hotkeys, text direction, tooltips, and confirm/prompt dialogs. After the page it renders the dialog manager, the command palette and the toaster. It also sets `lang`, `dir` and the `dark` class on `<html>`.
5. Anything that changes the session (sign-in, sign-out, profile changes) calls `router.invalidate()`. That clears the cached session and flags first, so the next navigation sees the new state.

## Where code goes

| Folder | Put here | Example |
| --- | --- | --- |
| `src/routes/` | One file per page. `route.tsx` is a folder's layout, `index.tsx` its page, `$name` a URL parameter. | `routes/dashboard/resumes/index.tsx` |
| `src/routes/**/-*/` | Code used by only one route. The router ignores names that start with `-`. | `routes/builder/$resumeId/-components/` |
| `src/features/<area>/` | Code for one product area that several routes share: components, hooks, small stores. | `features/billing/use-subscription.ts` |
| `src/dialogs/<area>/` | Dialogs opened through the dialog store. | `dialogs/billing/upgrade.tsx` |
| `src/components/` | App-wide pieces that are not one feature: special inputs, layout screens. | `components/input/month-input.tsx` |
| `src/hooks/`, `src/libs/` | Generic hooks; app plumbing such as the oRPC client, query client, locale and theme. | `libs/orpc/client.ts` |
| `packages/ui` | Generic UI parts with no HeadCV logic. Import them as `@headcv/ui/components/<name>`. | `@headcv/ui/components/button` |
| `packages/pdf` | Resume templates and PDF drawing. No browser APIs in here; the pdf.js viewer stays in `apps/web`. | `packages/pdf/src/templates/` |

Keep code close to where it is used. Move it up (route → feature → `components` → `packages/ui`) only when a second place needs it. `routeTree.gen.ts` is generated: never edit it.

## Where state lives

Pick the first row that fits.

| Kind of state | Where | Example |
| --- | --- | --- |
| Data from the server | TanStack Query, through `orpc.<feature>.<procedure>.queryOptions()` | the resume list, the subscription |
| State a link should keep | URL search parameters, checked with a Zod schema in `validateSearch` | the dashboard's sort and view; the builder's tab, section and step |
| The resume being edited | `useResumeStore` in `features/resume/builder/draft.ts` | everything in the builder |
| UI state several components share | a small Zustand store | the dialog store, the command palette, the builder sidebars |
| UI state of one component | `useState`, or TanStack Form for forms | an open menu, a form's fields |
| Preferences | cookies, read once at start | theme, language |

Do not copy server data into a store. The builder's resume is the one exception: it is edited many times a second and saves itself (see the [walkthroughs](./life-of-a-screen.md)).

## Talking to the API

- `orpc` from `src/libs/orpc/client.ts` gives every procedure as `queryOptions`, `mutationOptions`, `queryKey` and `call`. Use it with `useQuery`, `useSuspenseQuery` and `useMutation`. `client` makes plain calls; `streamClient` is for live streams.
- Calls made at the same moment go out as one HTTP request (oRPC batching).
- Queries are fresh for 1 minute and kept for 5 (`src/libs/query/client.ts`).
- **After any mutation, every query is refetched.** This keeps screens right without bookkeeping. A mutation that changes nothing visible can opt out with `meta: { noInvalidate: true }`.
- When the server answers `UPGRADE_REQUIRED`, the client opens the upgrade dialog by itself. Calls made from inside an entry editor are listed in `UPGRADE_OFFERED_IN_PLACE` and offer the upgrade in place instead, because only one dialog can be open.
- Show errors with `getOrpcErrorMessage` (`src/libs/error-message.ts`), mapping error codes to translated text. Server messages are English only, so show them only where that is acceptable (`allowServerMessage`).

## Routes

- **Signed-in pages check the session in `beforeLoad`** and redirect to `/auth/login`. This only helps the user: the server checks every request again.
- **Load data in the loader** with `context.queryClient.ensureQueryData(orpc….queryOptions(…))`, then read it in the component with `useSuspenseQuery` and the same options. The page then renders once, with data.
- Links start loading a route's code and data on hover or focus (`defaultPreload: "intent"`), and each route's code is its own file (`autoCodeSplitting`).
- Private pages add `createNoindexFollowMeta()` in `head` so search engines skip them.

## Looks: theme, layout and right-to-left

- Colors, radius and fonts are CSS variables in `packages/ui/src/styles/globals.css`. Use the Tailwind names (`bg-primary`, `text-muted-foreground`), never raw colors. Dark mode uses the `dark` class.
- **Write direction-neutral classes**, so Arabic works without extra code: `ms-*`/`me-*` instead of `ml-*`/`mr-*`, `ps-*`/`pe-*`, `start-*`/`end-*`, `text-start`. Icons that point (arrows, chevrons) flip with `rtl:rotate-180`.
- `useIsMobile` (`src/hooks/use-mobile.tsx`) and Tailwind breakpoints decide phone layouts. The builder shows one pane at a time below `lg`.

## Text in two languages

- Wrap every visible string: `<Trans>` in JSX, `` t`…` `` in code, `` msg`…` `` for text defined before the language is known.
- Only `en-US` and `ar-SA` ship (`apps/web/lingui.config.ts`). After adding text, run `pnpm lingui:extract` and write the Arabic in `apps/web/locales/ar-SA.po`. A test fails if any Arabic is missing.
- **Changing the English of a message that has an explicit id (`<Trans id="…">`) needs a new id.** Otherwise the old English keeps shipping, and no check catches it today.

## Dialogs

Dialogs are opened by name through `useDialogStore` (`src/dialogs/store.ts`), for example `openDialog("billing.upgrade", { reason })`. Each area registers its dialogs in a `registry.tsx`, with their data shape in `schema.ts`. **There is one dialog slot:** opening a dialog closes the one that is open, along with any text typed in it. Simple yes/no and text questions use `useConfirm` and `usePrompt` instead.

## Testing the frontend

- Tests sit next to the code (`*.test.ts(x)`) and run with Vitest. Component tests start with `// @vitest-environment happy-dom` and use Testing Library: find elements by role, label or text, the way a user does.
- Wrap components that show text in `I18nProvider`; see `src/components/phrase-picker.test.tsx`.
- `pnpm --filter web test` runs them; `pnpm ci:local` runs everything.

## Build

When you change the frontend:

- [Frontend conventions](./conventions.md): the rules to check before a pull request. **Reference.**
- [Add a page](./how-to/add-a-page.md).
- [Read and change data from a screen](./how-to/use-the-api-in-a-screen.md).
- [Add or change text](./how-to/add-or-change-text.md), in English and Arabic.
- [Add a dialog](./how-to/add-a-dialog.md).

## Known limits

- **No end-to-end browser tests.** Nothing checks a whole journey (sign up, build, download) in a real browser. It is checked by hand after a deploy.
- **The text-change trap above has no automatic check.**
- **Refetching everything after each mutation** is simple, but it repeats requests on busy screens.
- **One dialog slot.** A second dialog replaces the first and loses its typed text.
- 53 of the 55 translation files in `apps/web/locales/` come from the original project and are not shipped.

## Based on

- [GitLab frontend development guidelines](https://docs.gitlab.com/development/fe_guide/): write down the architecture people build on
- [Alert California frontend code tour](https://docs.rd.alertcalifornia.org/Alert.CA.Frontend/introduction/code-tour/): learn a frontend by following one real request
- [TkDodo: practical React Query](https://tkdodo.eu/blog/practical-react-query) and [working with Zustand](https://tkdodo.eu/blog/working-with-zustand): server state belongs to the query cache; keep stores small
- [TanStack Router: search params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params): URL state is first-class state
- [React: rules of React](https://react.dev/reference/rules): the rules the React Compiler relies on
- [Testing Library: guiding principles](https://testing-library.com/docs/guiding-principles/)
