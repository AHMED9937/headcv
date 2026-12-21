# How to add or change text

**Type:** how-to · **Owner:** founder · **Tested:** 2026-12-21, on a throwaway branch: ten new messages including a plural. The Arabic test failed until the Arabic was written, then passed. A second extract changed nothing.

Every word a user sees ships in English and Arabic, in the same pull request. You will write the text, extract it, add the Arabic and check the layout right to left.

## 1. Write the text with Lingui

| Where the text is | Write |
| --- | --- |
| JSX | `<Trans>Save changes</Trans>` |
| A string in code (toasts, `aria-label`, `placeholder`) | `` t`Save changes` `` from `@lingui/core/macro` |
| A string defined before a language is chosen (module level, lists of options) | `` msg`Save changes` ``, shown later with `i18n._(message)` |
| A number of things | `<Plural value={count} one="# resume" other="# resumes" />` |

- **Whole sentences only.** Never join translated pieces with `+`. Arabic orders words differently.
- **Name your variables.** `` t`Hello ${data.name}` `` reaches the translator as `Hello {0}`. Write `const name = data.name;` and `` t`Hello ${name}` `` to get `Hello {name}`.
- **Explain short or unclear words** to the translator with a comment: `<Trans comment="Appearance theme option for dark mode">Dark</Trans>`.
- **Do not add an `id`.** Lingui makes one from the text, and the same English is then translated once across the app.

## 2. Extract

```bash
pnpm lingui:extract
```

This updates `apps/web/locales/en-US.po` and `apps/web/locales/ar-SA.po`, the only two languages that ship. New messages appear in `ar-SA.po` with an empty translation:

```po
msgid "Practice page"
msgstr ""
```

## 3. Write the Arabic

Fill every empty `msgstr` in `ar-SA.po`:

```po
msgid "Practice page"
msgstr "صفحة التدريب"
```

- Arabic has six plural forms. Give all of them:

  ```po
  msgid "{0, plural, one {You have # resume.} other {You have # resumes.}}"
  msgstr "{0, plural, zero {ليس لديك أي سيرة ذاتية.} one {لديك سيرة ذاتية واحدة.} two {لديك سيرتان ذاتيتان.} few {لديك # سير ذاتية.} many {لديك # سيرة ذاتية.} other {لديك # سيرة ذاتية.}}"
  ```

- Keep placeholders such as `{0}`, `{name}` and `#` exactly as they are.
- House words: "Pro" stays in Latin letters; a resume is "سيرة ذاتية" (plural "سير ذاتية").
- Text you are unsure of still needs a translation. Write your best one and ask a reviewer who reads Arabic. An empty or English `msgstr` fails the test.

Check it:

```bash
pnpm --filter web exec vitest run src/libs/locale-catalog.test.ts
```

It fails and lists every message with no Arabic. CI runs it too.

## 4. Run extract again

CI runs `pnpm lingui:extract` and fails if the catalogs change. Run it once more after your edits and commit both `.po` files with the code.

## 5. Changing existing text

- **A message without an `id`:** just change the English and extract. The old entry goes away and a new one appears, with an empty Arabic to fill.
- **A message with an explicit `id`** (`<Trans id="billing.refresh">`, `` t({ id: "…", message: "…" }) ``): **give it a new `id`** as well. Under the same `id`, extract keeps the old English, so the old text keeps shipping and no check notices. Explicit ids are common on the landing page and in billing.
- Removing text needs no translation work: extract removes the entry.

## 6. Check right to left

Arabic turns the whole layout around (`dir="rtl"` on `<html>`). To see it:

- choose **Arabic** in the language picker, or in the command palette under Preferences → Language; or
- set the cookie `locale=ar-SA`.

Then check:

- nothing is cut off or overlaps (Arabic words are often longer);
- spacing and alignment are mirrored, which needs logical classes (`ms-*`, `ps-*`, `text-start`);
- arrows and chevrons point the right way (`rtl:rotate-180`);
- numbers, emails and URLs still read correctly inside Arabic sentences.

## Based on

- [Lingui: explicit vs generated IDs](https://lingui.dev/guides/explicit-vs-generated-ids)
- [Lingui: common React patterns](https://lingui.dev/tutorials/react-patterns)
- [Unicode CLDR: language plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html): Arabic uses zero, one, two, few, many and other
- [W3C: structural markup and right-to-left text in HTML](https://www.w3.org/International/questions/qa-html-dir)
- [web.dev: internationalization](https://web.dev/learn/design/internationalization)
