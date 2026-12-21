# How to add a dialog

**Type:** how-to · **Owner:** founder · **Tested:** 2026-12-21, on a throwaway branch: a `practice.hello` dialog with data, opened from a page. Typecheck, build, Biome and a role-based test passed.

You will add a dialog that any screen can open by name, with typed data. Use this for real tasks: a form, a choice, an upgrade. A yes/no question is simpler with `useConfirm()`, and asking for one line of text with `usePrompt()` (`apps/web/src/hooks/`).

Dialogs live in `apps/web/src/dialogs/<area>/`. Each area has a `schema.ts` (names and data) and a `registry.tsx` (what to show).

## 1. Name the dialog and its data

```ts
// apps/web/src/dialogs/practice/schema.ts
import z from "zod";

export const practiceDialogSchemas = [
	z.object({ type: z.literal("practice.hello"), data: z.object({ name: z.string() }) }),
] as const;
```

Names are `<area>.<action>`. A dialog with no data uses `data: z.undefined()`, like `api-key.create`.

## 2. Write the dialog

```tsx
// apps/web/src/dialogs/practice/hello.tsx
import type { DialogProps } from "../store";
import { Trans } from "@lingui/react/macro";
import { Button } from "@headcv/ui/components/button";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@headcv/ui/components/dialog";
import { useDialogStore } from "../store";

export function HelloDialog({ data }: DialogProps<"practice.hello">) {
	const closeDialog = useDialogStore((state) => state.closeDialog);
	const name = data.name;

	return (
		<DialogContent>
			<DialogHeader>
				<DialogTitle>
					<Trans>Hello</Trans>
				</DialogTitle>
				<DialogDescription>
					<Trans>Your first resume is called {name}.</Trans>
				</DialogDescription>
			</DialogHeader>
			<DialogFooter>
				<Button onClick={closeDialog}>
					<Trans>Done</Trans>
				</Button>
			</DialogFooter>
		</DialogContent>
	);
}
```

- Return `DialogContent`, not `Dialog`. The dialog manager owns the outer `Dialog` and its open state.
- Always give a `DialogTitle`. Screen readers announce it as the dialog's name.
- `DialogContent` already has a close (✕) button labelled "Close". Do not add a second one.
- Focus moves into the dialog, Tab stays inside it, and Escape closes it. Base UI does this for you.
- A dialog with a form calls `useFormBlocker(form)` (`apps/web/src/hooks/use-form-blocker.tsx`). Then closing with unsaved changes asks first. See `dialogs/api-key/create.tsx`.

## 3. Register it

```tsx
// apps/web/src/dialogs/practice/registry.tsx
import { defineDialogRenderer, defineDialogRendererRegistry } from "../renderer-registry";
import { HelloDialog } from "./hello";

export const practiceDialogRendererRegistry = defineDialogRendererRegistry("practice", [
	defineDialogRenderer("practice.hello", (dialog) => <HelloDialog data={dialog.data} />),
]);
```

A new area also needs two lines in each shared file:

- **`dialogs/schemas.ts`:** add `{ domain: "practice", schemas: practiceDialogSchemas }` to `dialogSchemaRegistries`, and `...practiceDialogSchemas` to `dialogSchemaEntries`.
- **`dialogs/renderers.tsx`:** add `practiceDialogRendererRegistry` to `dialogRendererRegistries`.

All dialogs are loaded in one lazy chunk, after the page is idle, so they never slow the first page load.

## 4. Open it

```tsx
const openDialog = useDialogStore((state) => state.openDialog);

<Button onClick={() => openDialog("practice.hello", { name: resume.name })}>
	<Trans>Say hello</Trans>
</Button>;
```

The data is checked against the schema type, so a wrong name or missing field fails the typecheck.

## The one-dialog rule

There is one dialog slot. `openDialog` replaces the open dialog, and anything typed in it is lost. So:

- do not open a dialog from inside another dialog's form; finish or close the first one;
- the AI field buttons run inside entry editors. When they need Pro, they show the upgrade offer inside the editor, not as a dialog. Their procedures are listed in `UPGRADE_OFFERED_IN_PLACE` (`apps/web/src/libs/orpc/client.ts`). Add yours there if it can be called from an open editor.

## 5. Translate and test

- Extract and write the Arabic ([add or change text](./add-or-change-text.md)).
- Test the dialog the way a user meets it: render it inside `Dialog`, find it by role and name, and use its buttons.

  ```tsx
  render(
  	<I18nProvider i18n={i18n}>
  		<Dialog open>
  			<HelloDialog data={{ name: "My CV" }} />
  		</Dialog>
  	</I18nProvider>,
  );
  expect(screen.getByRole("dialog", { name: "Hello" })).toHaveTextContent("Your first resume is called My CV.");
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  ```

  `dialogs/store.test.ts` covers opening and closing in general.

## Based on

- [W3C WAI-ARIA APG: dialog (modal) pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): a label, focus kept inside, Escape to close
- [Base UI: dialog](https://base-ui.com/react/components/dialog)
- [Testing Library: about queries](https://testing-library.com/docs/queries/about/): find elements by role and name
