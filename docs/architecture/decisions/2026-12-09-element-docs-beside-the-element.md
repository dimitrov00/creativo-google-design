# An element's documentation lives beside the element — decision (2026-12-09)

> **Status: DECIDED, pilot first (2026-12-09).** The owner chose the four
> answers below on 2026-12-09. The harness and three pages (button, menu,
> modal sheet) are built; the owner reviews those three and the contract
> before any other page is converted and before the rule is written into
> `CLAUDE.md`. Until then this record is the only place the rule is stated.

## The problem

The showcase's reference was half generated and half written by hand.

- **Generated, and held by CI:** the element index, every API table, the
  import line, the "Related" links (`tools/ui-index/build-ui-index.mjs`).
- **Written by hand:** 73 page folders under
  `apps/showcase/src/app/pages/controls/` (17,708 template lines, all in
  the same order), each slug typed in up to eight places, with prose that
  restated the element's own tags.
- **Held by nothing:** that an element has a page at all (`ui-rich-text`
  and `ui-rich-text-editor` have none); that an input has a description
  (224 of 617 had none); any reference for content slots or styling hooks.

So a new element could merge with no documentation, and every page was a
template someone composed.

## Decisions

1. **The words live beside the element.** A page is one file,
   `libs/ui/<library>/src/lib/<name>/<slug>.docs.ts`, in the folder of the
   element the page is first about. It exports one record,
   `export const DOCS: ElementPageDocs`, typed by the leaf library
   `@creativo/ui/docs` (`libs/ui/docs`, types only, imports nothing). It is
   plain data with type imports only; `creativo/docs-data-only` says so in
   the editor.
2. **The examples live in the showcase, in a tree that mirrors the
   elements.** Each example the record names is one standalone component,
   `apps/showcase/src/app/examples/<library>/<slug>/<id>.example.ts`
   (class `<Slug><Id>Example`, selector `sc-ex-<slug>-<id>`, inline
   template, no inputs). They are not in `libs/ui`: 32 of the 73 pages draw
   an element from a library above the documented one, which would make a
   project cycle.
3. **One fixed layout.** The record has named fields and nothing free-form:
   overview, anatomy, practices, do and don't, examples, keyboard. One
   shared page (`pages/element-docs`) lays every page out in that order and
   then prints what is read from the element's own source: API, content
   slots, custom properties, state attributes, resources, change log. A
   page that cannot fit gets a new named field by owner decision, never a
   free-form section.
4. **The reference owes its words.** A documented element has a doc comment
   on every public input, model and output, an `@uiSlot` line for every
   slot and an `@uiCssVar` line for every custom property it offers.
5. **Pilot, then ratchet.** The pages that existed before this rule are
   listed in `tools/ui-index/legacy-pages.json` (71 pages, and 2 elements
   with no page). An element on the list is waived from decision 4 and
   owes it the day its page converts. The list is exact and is meant only
   to shrink; the last conversion deletes it.

Nobody writes a route, a catalogue name or path, a page template, a code
view or a reference table for a converted page. What stays hand-kept: the
page's place in the catalogue's reading order (`docs('<slug>')` in
`catalog.ts`) and its index thumbnail, each already held by a spec.

## What enforces it

CI's `build` job runs every generated-file check on every change, each as
its own step, and `pnpm ui:check` runs the same set locally (`pnpm ui:gen`
writes what they check; the workflow spec holds the two lists together).
The part for this rule is `pnpm ui:docs:check`
(`tools/ui-index/build-element-docs.mjs`), whose messages name the file to
create:

| Rule                                                                                                                                                              | Held by                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Every whole element is named by exactly one docs file, or by the list                                                                                             | `build-element-docs` `validate`                       |
| A docs file sits beside its primary element and is named for its slug                                                                                             | `validate`                                            |
| A docs file is one typed record of plain data                                                                                                                     | `creativo/docs-data-only`                             |
| Every example a record names exists, with its class, selector and inline template; every example file is named; no example imports the page's frame or the router | `validate`                                            |
| A converted slug keeps no hand-written page; a hand-written page is on the list; a list entry has a page                                                          | `validate`                                            |
| Prose is written: no placeholder, a length floor per field, a rule ends in a full stop                                                                            | `validate`                                            |
| Prose names only what exists: every backticked `ui-*` element, `--ui-*` property and `ui…` attribute                                                              | `validate`                                            |
| Prose does not repeat the tags: no SwiftUI in the overview, no practice that restates `@uiNotThis`                                                                | `validate`                                            |
| A documented element's members, slots and custom properties have descriptions                                                                                     | `build-ui-index` `missingWords`                       |
| The generated pages, index and loaders are current, and none is left over                                                                                         | `--check`                                             |
| Each page renders through its route, each example draws an element the page documents, the anatomy places every piece, the page has a catalogue row               | `examples/examples.spec.ts`                           |
| A generated page is scanned for accessibility                                                                                                                     | `e2e/accessibility.spec.ts` reads the generated index |

## What the pilot changed for a reader

The three URLs are the same. On the three pages:

- **Button:** the overview loses the sentence naming SwiftUI (the page
  prints `@uiSwiftUI` already).
- **Menu:** the overview keeps one sentence; two practices that restated
  `@uiNotThis` are gone; the first example is titled "Trigger and items"
  where it was "Anatomy" (it is an example, not a diagram), so its fragment
  is `#trigger-and-items`, not `#anatomy`. Two examples that shared a
  readout now each keep their own.
- **Modal sheet:** the overview is gone (every sentence of it restated a
  tag); two hand-written slot lists are gone from the examples' words,
  because the page now prints the slots from the source.
- All three gain the content slots, custom properties and state attributes
  tables. Every code view is byte-identical to the one before.

## Rejected

- **Examples beside the element, inside `libs/ui`.** Cycles between the
  libraries (decision 2), and example code in a published library.
- **MDX, Storybook or another documentation tool.** A second renderer and
  a second place for the design system's taste rules; the showcase already
  is the workbench, and its pages already follow one order.
- **A free-form section as an escape hatch.** It is where hand-composed
  pages would come back. Bespoke arrangement goes inside an example.
- **Converting all 73 pages in one change.** Nothing to review the
  contract against, and no way back if it is wrong.

## Costs accepted

- Editing prose in `libs/ui` marks that library and what depends on it as
  affected in CI, as editing a spec does.
- Renaming an element touches two trees.
- An example cannot style its own host: it is mounted without a box
  (`display: contents`), so what it draws lays out in the page's canvas.
- State two examples used to share on a hand-written page is per example.

## Left, after the owner's review

- The text of the rule in `CLAUDE.md` / `AGENTS.md` and `.claude/rules`.
- A check that a pull request never adds an entry to the list.
- A scaffold (`pnpm ui:docs:new`) for a new element's docs file and first
  example.
- Converting the 71 listed pages, chapter by chapter, and writing the two
  missing ones; then deleting the list, `pages/controls/**`, `control()`
  and the page-template half of `build-demo-sources.mjs`.
