# Documentation types

The contract of a design-system documentation file: the types a
`<slug>.docs.ts` beside an element is written against
(`ElementPageDocs`).

It holds types only and imports nothing, so every library of `libs/ui` and
the showcase can import it without a cycle. The generator that reads the
docs files is `tools/ui-index/build-element-docs.mjs` (`pnpm ui:docs`); the
decision is
`docs/architecture/decisions/2026-12-09-element-docs-beside-the-element.md`.
