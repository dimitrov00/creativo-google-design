# Domain ownership

Business rules run on flat data in one Nx project. Each owner keeps the applicable ECS tiers under `libs/domains/src/<owner>/`. The ownership change preserves the current transaction, identity, money and wall-clock rules. See the [phase log](restructure-checkpoints.md) for the active layout. P04 introduced this layout.

| Owner         | Responsible for                                                                      |
| ------------- | ------------------------------------------------------------------------------------ |
| identity      | Authentication, principal and profile                                                |
| team          | Roles, permissions, employment and staff eligibility                                 |
| customers     | Customer records, contact details, consent, directory and visit history              |
| catalog       | Services, offerings, effective terms and prices                                      |
| scheduling    | Rosters, busy projections and availability                                           |
| booking       | Appointment admission, lifecycle and bills                                           |
| waitlist      | Day and time preferences, matching, timed offers and claims                          |
| loyalty       | Referrals, points, vouchers, streaks and rewards                                     |
| notifications | Delivery, reminder and inbox decisions                                               |
| analytics     | Reports, goals and daily computations                                                |
| marketing     | Courses, events, jobs and publication                                                |
| governance    | Audit, privacy, maintenance and support                                              |
| foundation    | Brands and shared operations including dates, location scope, generic media and text |
| contracts     | Protocols, registries and transaction plans shared across owners                     |

## Imports and checks

Use `@creativo/domains/<owner>/<tier>` across boundaries. Within an owner and tier, import siblings directly. Same-tier calls across owners are subject to runtime cycle detection. A system can use other systems and the data tiers below it. A port can use the data tiers. Systems never depend on ports, and ports never depend on systems. Pipelines coordinate the two. The foundation has no dependencies on product owners. Specifications remain leaves. Keep testing entries out of deployed code.

Six narrow entries cover dependencies for which importing a whole tier would create a cycle. Keep their implementations in their original tier. The narrow entry cannot import its own index.

| Path below `@creativo/domains/` | Contract                                  |
| ------------------------------- | ----------------------------------------- |
| `booking/indexing`              | Appointment keys used by busy projections |
| `customers/records`             | Customer queries, visits and search       |
| `customers/statistics`          | Reusable statistics calculations          |
| `governance/audit`              | Audit facts and governed changes          |
| `loyalty/redemption`            | Coupon grants, discounts and vouchers     |
| `scheduling/zone`               | Read and resolve a location's time zone   |

The verifier derives file ownership independently of the TypeScript path map. A single implementation can be an entry itself. Multiple files use a side-effect-free index or a focused `*.api.ts`. Keep runtime imports acyclic through re-exports. The migration identified cycles involving types in errors, components and systems. Verify erasure in the build and keep one domain project until these dependencies can support independent packages.

## Browser bundles

Re-export one implementation per line with `export * from './sibling'` or `export type *` for files containing only types. Keep entries side-effect free. Import named symbols at use sites and retain the lazy phone bridges. In the P04 comparison, enumerating each symbol in every re-export pulled phone metadata and unrelated systems into the initial web bundle. Run `pnpm run verify:bundle` after changing an entry.
