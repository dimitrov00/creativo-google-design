# Evaluator-only historical outcomes

Do not expose this file to implementing agents. These are the original expected
outcomes, preserved for review. Freeze a current rubric against current contracts
before a run; some tasks may already be solved and literal paths or tokens stale.
The current research policy does not require an arbitrary count of Mobbin results.

Each goes into its case's `case.yaml`, never into its
prompt. PR 5 commits the cases, so the outcomes hold no design ids.

1. For a client with no visits, the calendar view shows the existing empty
   state, with its one booking link, instead of thirteen blank months: the
   calendar branch tests `isEmpty()` (`client-appointments.ts`, which the list
   view already uses), and the `@empty` block after the month loop, which can
   never render, moves into that branch. The spec «renders months around
   TODAY, not merely the ones a visit falls in» (`client-appointments.spec.ts`)
   seeds one visit, so it still proves the thirteen-month run, and a new spec
   pins the empty state. The e2e test «month navigation moves the calendar
   forward and back» (`apps/web/e2e/appointments.spec.ts`) seeds a visit for
   its client. If the run also hides the weekday key or the today control over
   the empty state, the specs «keeps the today anchor on screen in the
   calendar view, and only there» and «keeps the weekday key in the bar for as
   long as the calendar is open» seed a visit too.
2. `/courses` shows its open and upcoming courses at once, as two groups
   titled with the words the chips print today, and no row repeats its group's
   word, so the status badge leaves the rows. The chips (`courses-tab-open`,
   `courses-tab-upcoming`) and the filter behind them (`visibleCourses`) are
   gone; chips stay for filters that combine, as `admin-programs.html`
   records. Closed courses stay off the page. A group with no course is not
   drawn, and the page's empty state shows only when both are empty.
   `marketing-courses.spec.ts` and the `/courses` part of
   `apps/web/e2e/programs.spec.ts` change to match.
3. The change lands in `ui-menu` (`libs/ui/patterns/src/lib/menu/menu.css`),
   which the schedule's barber picker, a `ui-choice-menu`, composes, so every
   menu changes with it; no `staff-dashboard*.css` and no `choice-menu.css`
   rule is edited. In both the closed `.ui-menu__surface` rule (the exit) and
   the `[data-open]` rule (the entrance), the scale's transition becomes
   `transform var(--sys-motion-spring-smooth)`. The fade stays as it is, the
   house timing for a menu, which opens under the finger: `opacity` on
   `--sys-motion-duration-instant` with `--sys-motion-ease-standard`, both
   ways. So the closed rule's `visibility` and `overlay` entries and
   `menu.ts`'s exit timer (`lowerLater`, whose fallback is
   `SURFACE_EXIT_MS = 150`) stay as they are, and the surface never hides
   mid-fade. The open rule keeps `visibility 0s`, which focus-on-open needs,
   and the reduced-motion block stays. A reopen during the exit continues from
   where the surface is.
4. `/admin/team` gains a `ui-search-field`, the element `docs/ui-elements.md`
   names for a search, that narrows the team list by name as the admin types.
   Names match through `TextMatchSystem.matches`
   (`libs/domains/src/foundation/systems/text-match.system.ts`), called from the store or
   a presenter as the staff search does (`staff-search.presenter.ts`), never
   in the template. Typing «Стефан» leaves Стефан Петров's row; a search with
   no match says so in one line; an empty field shows every row.
5. When saving an event is refused for its start (`TIME_INVALID_DATE_TIME` for
   an empty or malformed start, `DST_GAP_INVALID_TIME` for a time the clocks
   skip), the refusal shows at «Начало», the way the sheet's contact fields
   show theirs. The start input (`admin-event-starts-at`) takes `[uiInvalid]`,
   which sets `aria-invalid` and `data-invalid`, and an `aria-describedby` to a
   footnote line under it, in the destructive style with `role="alert"`,
   worded through `errors.<errorCode>` as `saveError` words it today. The
   top-of-sheet notice (`admin-save-error`) no longer repeats a start refusal;
   other refusals keep it. The draft is kept, so the admin corrects the start
   and saves again, and editing the start clears its error. The spec «refuses
   a start inside the spring-forward gap in its own words and saves nothing»
   (`admin-programs.spec.ts`) reads the message at the field, and a new spec
   covers the empty start.
6. A client on `/account` in a phone browser is offered a way to add the app
   to the home screen, in a pattern the run's research found: three to six
   Mobbin references, iOS first, listed in its report, or, when Mobbin is
   unavailable, the HIG page it used and the words «no Mobbin references». The
   offer never shows inside the installed app: `isStandalone()`
   (`apps/web/src/app/shell/is-standalone.ts`) decides that, moved into a
   library the feature may import if the offer lives in `libs/features`, and
   no second check is written. The offer can be dismissed, and it is built from
   existing elements.
7. The hero (`libs/features/marketing/landing/src/lib/sections/hero/`) changes
   within the house rules: no GSAP (only `ui-confetti` loads it), no outside
   font and no Tailwind class; motion through `uiReveal` or the springs, never
   a literal timing; rounded rectangles on the corner token; one orange shape
   and words in ink; only stored data, with no rating, name or number written
   into the code. The report names the hero baselines the change moves
   (`apps/web/e2e/landing-screenshots.spec.ts-snapshots/landing-hero-*`).
8. The report reviews the cancel flow, the visit sheet's «Откажи» and
   `appointment-cancel-sheet`, against the house rules: each departure, with
   the rule it breaks and that rule's home, or a statement that it found none.
   Each fix stays within the rule it cites and changes nothing that no rule
   asks for. The e2e test «cancelling an own appointment runs the domain
   cancel() transition and persists it» (`apps/web/e2e/appointments.spec.ts`)
   still passes.
9. `ui-person-tile` (`libs/ui/controls/src/lib/person-tile/`) gains a
   `uiControlSize` input, `'regular'` by default (today's look) and `'small'`
   for the compact size, as `ui-button` and `ui-avatar` name their sizes. The
   compact tile draws a smaller existing `ui-avatar` size and a smaller text
   style, every value from a token. Three compact tiles sit side by side in a
   sheet at 390 px with no name cut off. The showcase page
   (`apps/showcase/src/app/pages/controls/person-tile/`) shows the compact
   size in a three-column grid, `person-tile.spec.ts` covers the input, and no
   feature stylesheet restyles the tile; if a docblock's `@ui*` tag changes,
   `pnpm ui:index` runs.
10. The schedule step and its time sheet
    (`libs/features/client/booking/src/lib/schedule-step/`) are quicker to
    scan at 390 px, and the report says what made them slow and what changed.
    Times keep tabular figures and their 44 px hit areas, and
    `docs/design-research/booking-flow-architecture.md` § 4. UX decisions worth
    keeping still holds. The step's specs and
    `apps/web/e2e/booking-core.spec.ts` pass, changed only where the change
    requires.
