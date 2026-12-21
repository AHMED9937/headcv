# Life of a screen: two walkthroughs

**Type:** explanation · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-21 · **For:** anyone about to change the builder or add a page

Two real paths through the web app, step by step, with the files involved. Read the [frontend overview](./README.md) first. What the server does with a save is in the backend's [life of a request](../backend/life-of-a-request.md#1-saving-an-edit-in-the-builder).

1. [Opening the builder](#1-opening-the-builder): how a page gets its data and its layout
2. [From a keystroke to the preview](#2-from-a-keystroke-to-the-preview): how an edit reaches the PDF and the server

## 1. Opening the builder

A signed-in user clicks a resume on the dashboard.

```mermaid
sequenceDiagram
  participant U as User
  participant R as Router
  participant Q as Query cache
  participant S as Server
  U->>R: hovers the resume card
  R->>S: load route code, resume.getById (preload)
  S-->>Q: the resume
  U->>R: clicks
  R->>R: root beforeLoad: session and flags (cached)
  R->>R: builder beforeLoad: signed in?
  R->>Q: loader: ensureQueryData (already cached)
  R->>R: render: put the resume in the store
  R->>S: open the live update stream
```

**Before the click** (`routes/dashboard/resumes/-components/cards/resume-card.tsx`)

1. The card is a `<Link to="/builder/$resumeId">`. On hover or focus the router starts loading the builder's code and runs its loader (`defaultPreload: "intent"`), so most of the work is done before the click.

**Navigation** (`routes/__root.tsx`, `routes/builder/$resumeId/route.tsx`)

2. The root route's `beforeLoad` runs `loadRootContext`. Session and flags come from a 60-second cache, so this usually costs nothing.
3. The builder's `beforeLoad` checks `context.session`. No session means a redirect to `/auth/login`. The server would refuse the data anyway; this check only saves the user a broken screen.
4. The loader calls `queryClient.ensureQueryData(orpc.resume.getById.queryOptions(…))`. After a preload, the resume is already in the cache. The loader returns the resume's name, and `head` uses it for the tab title. The page is marked `noindex`.

**First render**

5. `RouteComponent` reads the same query with `useSuspenseQuery`, so no second request is made.
6. `initializeResumeStore` puts the resume into `useResumeStore` (`features/resume/builder/draft.ts`). On the way it cleans the data (`enforceResumeLocale`, `upgradeLegacyResumeTypography`) and keeps a copy as the **baseline**, the last version the server has. Until the store holds this resume, the route renders nothing, so no component ever sees half-loaded data.
7. Two hooks start:
   - `useResumeUpdateSubscription` opens the live update stream (`resume.updates.subscribe`) and reloads the resume once. If the stream drops, it reconnects after 2.5 seconds.
   - `useResumeCleanup` waits for the user to leave. Then it sends any waiting save, stops the stream and empties the store.

**Choosing the layout** (`-components/workspace-search.ts`)

8. The URL decides the layout, so a link or a reload keeps the user's place.
   - `?mode=create` shows the **guided editor**. A stepper walks through setup, template, personal details, work experience, education, skills, summary, extra sections, review (the ATS Score), design and export (`features/builder/steps.ts`).
   - Any other mode shows the **workspace**, with Content and Design tabs. `tab`, `section` and `designSection` in the URL say which part is open.
9. The preview is the child route `routes/builder/$resumeId/index.tsx`. It loads its code only when shown (`lazyRouteComponent`), because pdf.js is large.
10. Below `lg` width, the builder shows the form or the preview, not both (`-components/split-view.tsx`).

## 2. From a keystroke to the preview

The user types their name in Personal details.

```mermaid
flowchart LR
  F[Form field] -->|onInput| V[Zod check]
  V --> ST[useResumeStore]
  ST -->|wait 350 ms| P[PDF in a web worker]
  P --> PV[pdf.js preview]
  ST -->|wait 500 ms| SV[resume.patch to the server]
  SV --> B[new baseline]
```

**The form** (`routes/builder/$resumeId/-sidebar/left/sections/basics.tsx`)

1. Every input event calls `field.handleChange`, then `form.handleSubmit`. TanStack Form checks the values with the section's Zod schema.
2. Valid values go to `updateResumeData((draft) => { draft.basics = data })`, from `useUpdateResumeData`.
3. `useSyncFormValues` works the other way: when the store changes for another reason (an undo, the AI agent), the form resets to the new values.

**The store** (`features/resume/builder/draft.ts`)

4. `updateResumeData` refuses changes to a locked resume, with a toast. Otherwise Immer turns the change into a new resume object and reuses every part that did not change.
5. Components read the store through selectors such as `useCurrentBuilderResumeSelector((resume) => resume.data.basics)`. Only components whose slice changed render again.
6. The change is marked as not yet saved, and the save waits for 500 ms without typing.

**The preview** (`features/resume/preview/preview.browser.tsx`)

7. The preview reads the data through `useResumeDataForPreview()`: the store, plus any entry that is open in an editor (see step 12).
8. When the data changes, it waits 350 ms (no wait the first time). Each newer change cancels the older one.
9. `createResumePdfBlob` (`features/resume/export/pdf-document.tsx`) asks a **web worker** to draw the PDF with `@headcv/pdf/browser`, so typing never freezes. If the browser cannot start the worker, it draws on the main thread instead.
10. pdf.js draws the new PDF on top of the old one and swaps them when it is ready, so the preview never flashes empty. Downloading uses the same function, so **the preview is the downloaded file**.

**The save**

11. After 500 ms quiet, `save` compares the store with the baseline and sends only the difference as JSON Patch operations to `resume.patch`. The [backend walkthrough](../backend/life-of-a-request.md#1-saving-an-edit-in-the-builder) follows it from there. The server's answer becomes the new baseline.

**Things that are different**

12. **Entry editors** (one job, one degree) do not write to the store while open. Their values go to a preview-only override (`libs/inline-edit-preview-override.ts`), and the store gets the entry when the user presses Done. This keeps half-filled entries off the server and avoids re-rendering the whole builder on every key.
13. **Changes from elsewhere.** When another tab or the AI agent saves, the stream sends an event and `refreshResumeFromServer` loads the resume. With no unsaved edits, the new version simply replaces the store. With unsaved edits, it rebuilds them as patch operations against the old baseline, applies them on top of the new version, and saves again, so neither side's work is lost.
14. **Actions that read the saved resume**, such as the ATS check (`features/resume/ats/ats-ai.ts`), first call `saveResumeNow` and wait until the server has the latest edits.

**Things to know**

- The store keeps a little state outside React: the debounced save, the baseline and an abort controller for each open resume (`runtimes` in `draft.ts`). Leaving the builder cleans it up. Closing the tab sends the waiting save first (`beforeunload`).
- A failed save shows "Your latest changes could not be saved." and keeps it on screen until a save works.
- **Tests:**
  - `features/resume/builder/draft.test.ts`: saving and merging;
  - `features/resume/builder/ai-changes.test.ts`;
  - `libs/use-inline-resume-form-auto-sync.test.tsx`: entry editors.

## Based on

- [Alert California frontend code tour](https://docs.rd.alertcalifornia.org/Alert.CA.Frontend/introduction/code-tour/): follow one real request from a component to the backend and back
- [TanStack Router: preloading](https://tanstack.com/router/latest/docs/framework/react/guide/preloading) and [external data loading](https://tanstack.com/router/latest/docs/framework/react/guide/external-data-loading): load in the loader, read with the same query options
- [TkDodo: working with Zustand](https://tkdodo.eu/blog/working-with-zustand): small stores read through selectors
- [MDN: using web workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers): keep heavy work off the main thread
