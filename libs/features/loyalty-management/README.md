# Loyalty management

The admin's loyalty rules. The first page is «Ритъм» (`/admin/loyalty/rhythm`):
the rule that decides when a visit keeps a client's rhythm, managed by the
admin pair (`admin`, `sysadmin`) and never hard-coded. Design record:
`docs/design-research/client-card-revision-3.md` §2.6 (the page), §3.17 (the
component, the sheets, the guard, the store), §4.1–§4.4 (the rule's domain, the
callable, the use cases).

Import path `@creativo/features/loyalty-management`; tags `scope:app`,
`type:feature`; selector prefix `lib`.

## What it exports

| Export                             | What it is                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `AdminRhythm` (`lib-admin-rhythm`) | The routed page. It provides `AdminRhythmStore`; `confirmLeave()` answers the route's guard |
| `adminRhythmCanDeactivate`         | `CanDeactivateFn<AdminRhythm>`: leaving with a draft asks first                             |

The store, the preview and the sheets (`lib-admin-rhythm-sheet`) are private to
the lib.

## What it may import

`@creativo/ui/*` (controls, patterns, layout, modifiers, icons),
`@creativo/features/visit-browser` (the rule's words), the domains tiers
(`@creativo/domains/<owner>/primitives`, `@creativo/domains/<owner>/components`, `@creativo/domains/<owner>/entities`, `@creativo/domains/<owner>/ports`,
`@creativo/domains/<owner>/systems`; `@creativo/domains/<owner>/testing` from specs only),
`@creativo/infrastructure/ports` (including `CLOCK_PORTS`, `ID_PORTS` and
`FLAGS_PORTS`), `@creativo/features/shop-time` for the shop’s zone and
`@creativo/infrastructure/i18n` for formatting. The translation service lives in
`@creativo/infrastructure/i18n/angular`. Keep `tsconfig.lib.json` references in
sync with these imports.

The feature reads a flat domain `StreakRule` (the draft a `StreakRuleInput`), read through
`STREAK_DEFINITION_PORTS` and published as a `StreakPublishCall` through
`STREAK_PUBLISH_PORTS` (flip 3); the math is the domains systems'
(`RhythmDraftSystem`, `StreakPublishSystem`, `StreakRuleSystem`,
`StreakPreviewSystem`, `StreakSystem`).

The page is built only from DS controls: no native inputs, no chips as pickers,
no hard-coded strings.

## Running unit tests

Run `nx test loyalty-management` to execute the unit tests.
