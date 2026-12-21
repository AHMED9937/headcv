# How to read and change data from a screen

**Type:** how-to · **Owner:** founder · **Tested:** 2026-12-21, on a throwaway branch: a list query and a rename mutation with toasts. Typecheck, build and Biome passed. The mutation was not run against a server.

You will show data from an API procedure, change it, and handle errors. The procedure must already exist; to add one, see [add an API procedure](../../backend/how-to/add-an-api-procedure.md).

## 1. Find the procedure

Every procedure in `packages/api` is on the `orpc` object, with the same path as on the server. For example, the resume feature's `list` procedure (`packages/api/src/features/resume/crud.ts`, listed in its `router.ts`) is `orpc.resume.list` in the browser. Its input and output types come from the server, so the editor completes them.

## 2. Read data

```tsx
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/libs/orpc/client";

const { data: resumes, isPending, isError } = useQuery(orpc.resume.list.queryOptions({ input: { sort: "name" } }));
```

- Show a skeleton while `isPending` and a short translated message if `isError`.
- If the route's loader already loaded this query, use `useSuspenseQuery` with the same options instead. `data` is then always there ([add a page](./add-a-page.md#2-write-the-route)).
- Data stays fresh for one minute, so moving between pages does not refetch at once.

## 3. Change data

```tsx
import { t } from "@lingui/core/macro";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { getOrpcErrorMessage } from "@/libs/error-message";
import { orpc } from "@/libs/orpc/client";

const rename = useMutation({
	...orpc.resume.update.mutationOptions(),
	onSuccess: () => toast.success(t`Renamed.`),
	onError: (error) =>
		toast.error(
			getOrpcErrorMessage(error, {
				fallback: t`Could not rename the resume.`,
				byCode: { RESUME_SLUG_ALREADY_EXISTS: t`Another resume already uses this address.` },
			}),
		),
});

<Button disabled={rename.isPending} onClick={() => rename.mutate({ id, name })}>
	<Trans>Rename</Trans>
</Button>;
```

- **You do not refresh anything by hand.** When any mutation settles, the query client refetches every query (`apps/web/src/libs/query/client.ts`). The list above updates by itself.
- If the mutation cannot change anything on screen, for example a log or analytics call, skip the refetch:

  ```tsx
  useMutation({ ...orpc.x.y.mutationOptions(), meta: { noInvalidate: true } });
  ```

- Disable the button while `isPending`, so a double click does not send the request twice.
- For a long action, show progress with `toast.loading(…)` and replace it using the same toast `id`.

## 4. Handle errors

| The server answers | What happens | What you write |
| --- | --- | --- |
| `UPGRADE_REQUIRED` (403) | The upgrade dialog opens by itself, with the server's reason. | Nothing. Inside an entry editor, see [the one-dialog rule](./add-a-dialog.md#the-one-dialog-rule). |
| A known error code | `onError` runs. | Map the code to translated text in `byCode`. |
| Anything else | `onError` runs. | Show the translated `fallback`. |
| The request was cancelled | Nothing; aborts are ignored. | Nothing. |

The server's own messages are English only. Show them only with `allowServerMessage: true`, and only where English is acceptable.

## 5. Plain calls and streams

- Outside React, or for a one-off call whose result you only need once, use `await orpc.resume.getById.call({ id })` or `client.resume.getById({ id })`.
- Live streams (the builder's update stream, the AI agent) use `streamClient`. It does not batch requests.

## 6. Test

Mock the client at its edge, and keep the component real:

```tsx
const queryResult = vi.hoisted(() => ({ data: undefined as number | undefined }));

vi.mock("@tanstack/react-query", () => ({ useQuery: () => queryResult }));
vi.mock("@/libs/orpc/client", () => ({
	orpc: { statistics: { github: { getStarCount: { queryOptions: () => ({}) } } } },
}));
```

This is from `apps/web/src/components/input/github-stars-button.test.tsx`. Then test what the user sees in each state: loading, data, error. For mutations, `apps/web/src/features/resume/ats/ats-ai.test.tsx` shows a fuller setup.

## Based on

- [TkDodo: automatic query invalidation after mutations](https://tkdodo.eu/blog/automatic-query-invalidation-after-mutations): one global refetch after every mutation, with an opt-out
- [TanStack Query: invalidation from mutations](https://tanstack.com/query/latest/docs/framework/react/guides/invalidations-from-mutations)
- [oRPC: TanStack Query integration](https://orpc.dev/docs/integrations/tanstack-query)
- [Testing Library: guiding principles](https://testing-library.com/docs/guiding-principles/)
