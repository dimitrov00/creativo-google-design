# Formatting

The template layer's clock and money faces — `formatWallClock`,
`formatWallClockParts`, `formatWallClockRange`, `formatMinute`,
`formatInstant`, `formatWeekdayLabels`, `civilMs`, `formatCents` — on native
`Intl`, formatters cached per locale + zone + options, never a `Date`.
Imported as `@creativo/ui/foundations/formatting` by features, `libs/ui/*` and the apps;
depends on `@creativo/domains/foundation/primitives` only.
