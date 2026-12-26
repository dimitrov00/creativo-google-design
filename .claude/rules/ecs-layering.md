---
paths:
  - 'libs/domains/src/**'
---

# Domain imports

Read Law 8 and `docs/architecture/domain-boundaries.md`. Choose the owner
first, then the tier. Use a short sibling path only inside one owner and
tier. For example, a booking system may use
`@creativo/domains/foundation/primitives` and
`@creativo/domains/scheduling/systems`. Systems never use ports or pipelines.

For a new public entry, update `tsconfig.base.json`, the local
re-exports, the production import smoke test and any affected fixtures.
Keep focused entries in their actual tier. No production code may depend on
testing entries. Use type-only imports for erased edges. Run
`pnpm nx run verify-tools:layering` and `pnpm nx lint domains`. The guards
check static and lazy dependencies, cycles, entry ownership and tier rules.
