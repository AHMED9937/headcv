# Frontend conventions

**Type:** reference · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-21 · **For:** writing and reviewing a change to `apps/web` or `packages/ui`

The rules to check before opening a pull request. Each rule is short; the [frontend overview](./README.md) explains the why. Biome (`pnpm exec biome check .`) enforces the formatting and import rules; the rest is for the author and the reviewer.

## Files and names

- File names are `kebab-case`: `plan-picker.tsx`, `use-subscription.ts`. Tests sit next to the file: `plan-picker.test.tsx`.
- Components are `PascalCase` named exports. No default exports.
- Hooks start with `use` and live in a `use-*.ts(x)` file.
- Code used by one route goes in a `-` folder next to it (`-components/`); see [where code goes](./README.md#where-code-goes).
- Import other workspaces through their package name (`@headcv/ui/components/button`), never by path. Biome refuses `packages/**` and `@headcv/*/src/**` imports.
- Type-only imports use `import type`, on their own line.

## Components

- Build on `packages/ui` first. A missing generic part (a new kind of input) goes into `packages/ui` with a test, not into a feature folder.
- Join class names with `cn()` from `@headcv/utils/style`. Biome sorts Tailwind classes inside it.
- Icons come from `@phosphor-icons/react`; their size and weight are set once in the root route.
- **The React Compiler memoizes components for you.** New code does not need `useMemo`, `useCallback` or `memo`. Follow the [rules of React](https://react.dev/reference/rules): no state changes during render, no reading refs during render, no changing props.
- Prefer deriving values during render to copying them into state with `useEffect`.
- Large parts that not every visitor needs (pdf.js, the rich-text editor, dialogs) load lazily with `lazy()` or `lazyRouteComponent`.

## Data

- Read with `useQuery(orpc.<feature>.<procedure>.queryOptions({ input }))`. Use `useSuspenseQuery` only when the route's loader already loaded the same query.
- Write with `useMutation(orpc.<feature>.<procedure>.mutationOptions())`. Every query refreshes after it; add `meta: { noInvalidate: true }` only when nothing on screen can change.
- Never put server data into a Zustand store. The builder's resume is the one exception.
- Never send the user's ID. The server takes it from the session.
- Error text comes from `getOrpcErrorMessage(error, { fallback, byCode })`, translated. Do not show raw server messages unless `allowServerMessage` is fine for that error.
- `UPGRADE_REQUIRED` is handled for you (the upgrade dialog). Do not catch it to show your own message, unless the call runs inside an entry editor (see [add a dialog](./how-to/add-a-dialog.md#the-one-dialog-rule)).

## Text and direction

- Every visible string goes through Lingui (`<Trans>`, `` t`…` ``, `` msg`…` ``, `<Plural>`), and so do `aria-label`, `title`, `placeholder` and toast text.
- Do not add an `id` to new messages. If an existing message has an explicit `id` and its English changes, give it a new `id`.
- Use named variables in messages: `const name = data.name` then `` t`Hello ${name}` ``, not `` t`Hello ${data.name}` ``. Otherwise translators see `{0}`.
- Arabic is required in the same pull request. See [add or change text](./how-to/add-or-change-text.md).
- Use logical classes: `ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`/`text-end`, `rounded-s-`/`rounded-e-`. Use `rtl:` only for things that must look different, such as a pointing icon (`rtl:rotate-180`).
- Never build a sentence from translated pieces. Translate the whole sentence with placeholders, because word order changes between languages.

## Accessibility

- Use real elements: `<button>` for actions, `<a>`/`<Link>` for navigation, `<label>` with every input. The `packages/ui` parts already do this.
- A button with only an icon needs a translated `aria-label`.
- Every dialog has a `DialogTitle`. Add a `DialogDescription` when the title is not enough. `DialogContent` already has a close button; do not add a second "Close".
- Animations respect "reduce motion" through `MotionConfig` in the root route. Do not turn that off.
- Check new screens with the keyboard only: every action can be reached with Tab and used with Enter or Space, and the focus is visible.

## Routes

- A new route file needs `routeTree.gen.ts` regenerated (`pnpm dev` or a build). Commit the generated file, but never edit it by hand.
- Pages under `/dashboard` and `/builder/$resumeId` inherit the sign-in check from their layout route. A signed-in page elsewhere needs its own `beforeLoad` check.
- Private pages are `noindex` (`createNoindexFollowMeta()`); the dashboard layout already does it for its children.
- State that should survive a reload or a shared link goes in search params, with a Zod schema and defaults stripped from the URL (`stripSearchParams`).

## Tests

- Every new component or hook gets a test in the same pull request.
- Start component tests with `// @vitest-environment happy-dom`. Wrap them in `I18nProvider` after `i18n.loadAndActivate({ locale: "en", messages: {} })`.
- Find elements as a user would, in this order: `getByRole` (with `name`), `getByLabelText`, `getByText`. `getByTestId` is the last resort.
- Click and type with `userEvent`, not `fireEvent`, unless you test a low-level event.
- Mock at the edge: `@/libs/orpc/client` and, if needed, `@tanstack/react-query`. Do not mock the component under test's own children without a reason.
- No `sleep` or fixed waits. Use `findBy…` or `waitFor`.

## Based on

- [React: rules of React](https://react.dev/reference/rules) and [React Compiler](https://react.dev/learn/react-compiler/introduction)
- [Lingui: explicit vs generated IDs](https://lingui.dev/guides/explicit-vs-generated-ids): generated IDs are the default; explicit IDs keep their old translation when the text changes
- [W3C: CSS logical properties](https://www.w3.org/TR/css-logical-1/) and [web.dev: logical properties](https://web.dev/learn/css/logical-properties)
- [W3C WAI-ARIA APG: dialog (modal) pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
- [Testing Library: about queries](https://testing-library.com/docs/queries/about/) and [Kent C. Dodds: common mistakes with React Testing Library](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
- [TkDodo: automatic query invalidation after mutations](https://tkdodo.eu/blog/automatic-query-invalidation-after-mutations)
