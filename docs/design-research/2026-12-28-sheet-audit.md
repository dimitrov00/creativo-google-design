# Sheet sizing audit · 28 December 2026

[Implementation tracker](2026-12-27-implementation.md) · [Design system conventions](../styling-conventions.md) · [Apple guidance on sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)

## What determines the opening size

Creativo chooses the opening height by task. Loading data, showing an error, selecting another date or reviewing edits should leave the sheet at the same height. A short screen or enlarged text can require more of the available space.

- **Medium → large** lets people preview a result or choose from a few items while keeping the previous screen in view. The shared grabber lets them request more space. The content also scrolls.
- **Large** gives forms, searches, long lists and multi-step tasks room from the start. Width is independent. The default suits a form on a wide screen. The three media-rich detail views explicitly use page width.
- **Fitted** is reserved for brief, stable messages. Existing yes/no decisions use alerts. Both appointment cancellation sheets can involve typing, so they open large.
- The booking map, photo viewer and two full-screen staff workflows have separate interaction requirements.

The audit covers **58 product declarations** in feature and web templates, including inline Angular templates. Of 55 direct modal sheets, 5 offer medium and large, 48 open large and 2 occupy the full screen. The other three are a shared detail sheet, a map panel and a photo viewer. Reused templates count once even when they take different IDs or show different topics.

The [country picker](../../libs/ui/components/selection-and-input/text-fields/phone-field/phone-field.html) is an additional shared control. It uses a large sheet for its searchable list on compact screens and a popover on wider screens. The [service detail wrapper](../../libs/ui/components/presentation/sheets/detail-sheet/detail-sheet.ts) counts under Service details below. The [site menu](../../libs/features/shell/src/lib/menu/site-menu.html) shares focus and dismissal behavior but is full-screen navigation. Showcase examples, alerts and popovers are outside the product sheet count.

## Loyalty and achievements

| Workflow                                                                                                   | Start on phone | Why                                                                                                        |
| ---------------------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------- |
| [Rhythm](../../libs/features/customer-home/src/lib/client-account/account-rhythm-card.html#L27)            | Medium → large | The current streak and deadline come before rules and dated history.                                       |
| [Achievement](../../libs/features/customer-home/src/lib/client-achievements/client-achievements.html#L111) | Medium → large | All medals share an opening height. Progress and the next requirement come before the full list of levels. |
| [Points and Coupons](../../libs/features/customer-home/src/lib/client-loyalty/loyalty-guide.html#L13)      | Medium → large | Each topic starts with the explanation. People can expand to read the remaining details.                   |
| [Referrals](../../libs/features/customer-home/src/lib/client-referral/client-referral.html#L146)           | Medium → large | The invitation guide and one friend's progress share the same steps and reward breakdown.                  |

## Visits and profile

| Workflow                                                                                                                  | Start on phone | Why                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [Visits on a calendar day](../../libs/features/my-appointments/src/lib/client-appointments/client-appointments.html#L449) | Medium → large | A date with multiple items including a waiting request opens a choice. Selecting one replaces the chooser with its details. |
| [Waiting request](../../libs/features/my-appointments/src/lib/client-appointments/client-appointments.html#L490)          | Large          | Availability, contact details, leaving the list and retry states can change while open.                                     |
| [Visit detail](../../libs/features/my-appointments/src/lib/client-appointments/client-appointments.html#L700)             | Large          | The staged visit view needs room for people, directions, charges and visit actions.                                         |
| [Client cancellation](../../libs/features/my-appointments/src/lib/client-appointments/client-appointments.html#L963)      | Large          | The client can type a reason, then confirm.                                                                                 |
| [Personal information](../../libs/features/profile/src/lib/client-profile/client-profile.html#L306)                       | Large          | Name, birthday and email editing share a shell across field types.                                                          |

## Public pages and booking

| Workflow                                                                                                                   | Start on phone | Why                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| [Program contact](../../libs/features/catalog-browser/src/lib/contact/contact-sheet.ts#L57)                                | Large          | A job, course or event can open with a full cover and rich text before the contact links.                          |
| [Service details](../../libs/features/catalog-browser/src/lib/service-sheet/service-detail-sheet.html#L7)                  | Large, wide    | Variants, performers, the gallery and booking actions share one detail view on Home, in onboarding and in booking. |
| [Location details](../../libs/features/public-home/src/lib/pages/home/locations/locations.html#L170)                       | Large, wide    | Map, opening hours, images and directions.                                                                         |
| [Barber details](../../libs/features/public-home/src/lib/sections/team-showcase/team-showcase.html#L90)                    | Large, wide    | Profile, gallery, prices and booking.                                                                              |
| [Photo viewer](../../libs/features/public-home/src/lib/sections/work-gallery/work-gallery.html#L69)                        | Fitted media   | The low-level lightbox follows the image bounds and preserves its aspect ratio.                                    |
| [Booking bag](../../libs/features/customer-booking/src/lib/bag-sheet/booking-bag-sheet.html#L60)                           | Large          | Service lines can span several people, with quantities, prices and a docked total.                                 |
| [Booking contact](../../libs/features/customer-booking/src/lib/contact-sheet/booking-contact-sheet.html#L2)                | Large          | The keyboard and local validation need stable space.                                                               |
| [Location selection](../../libs/features/customer-booking/src/lib/location-step/booking-location-step.html#L45)            | Map panel      | The two stops preserve access to the map and pins.                                                                 |
| [Booking note](../../libs/features/customer-booking/src/lib/review-step/booking-review-step.html#L534)                     | Large          | Text entry and save.                                                                                               |
| [Times and waiting list](../../libs/features/customer-booking/src/lib/schedule-step/time-sheet/booking-time-sheet.html#L2) | Large          | Time selection, date changes, multiple days, custom windows and review keep the same frame.                        |

## Clients, programs, reports and services

| Workflow                                                                                                       | Start on phone | Why                                                                                         |
| -------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------- |
| [Client import](../../libs/features/customer-directory/src/lib/staff-clients/client-import-sheet.html#L2)      | Large          | File selection leads to a variable review list, outcomes and retries.                       |
| [Client record](../../libs/features/customer-record/src/lib/client-card-sheet/client-card-sheet.html#L2)       | Large          | A customer can have many visits and the record loads in sections.                           |
| [Rhythm setup](../../libs/features/loyalty-management/src/lib/admin-rhythm-sheet/admin-rhythm-sheet.html#L5)   | Large          | Service selection, protections, exceptions, recovery and day settings remain the same size. |
| [Program editor](../../libs/features/program-management/src/lib/admin-programs/admin-programs.html#L408)       | Large          | Jobs, courses and events have translations and variable editing sections.                   |
| [Analytics rows](../../libs/features/reports/src/lib/analytics-rows-page/analytics-rows-page.html#L2)          | Large          | Detailed results, including long result sets.                                               |
| [Monthly goal](../../libs/features/reports/src/lib/staff-analytics-page/analytics-goal-sheet.html#L2)          | Large          | Amount fields, keyboard, validation, removal and asynchronous saving.                       |
| [Custom period](../../libs/features/reports/src/lib/staff-analytics-page/analytics-range-sheet.html#L2)        | Large          | Both date controls, calendar and range errors stay in one frame.                            |
| [Category](../../libs/features/service-management/src/lib/category-sheet/category-sheet.html#L2)               | Large          | Edit the category, translate it or remove it.                                               |
| [Service effective date](../../libs/features/service-management/src/lib/schedule-sheet/schedule-sheet.html#L2) | Large          | Schedule a launch or change, read scope information and handle refused saves.               |
| [Service](../../libs/features/service-management/src/lib/service-sheet/service-sheet.html#L2)                  | Large          | The same editor supports translation, variants, pricing and staff assignments.              |

## Staff calendar

| Workflow                                                                                                                           | Start on phone | Why                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------- |
| [Personal calendar import](../../libs/features/staff-calendar/src/lib/staff-dashboard/calendar-import.html#L2)                     | Large          | File, conflict review and confirmation are successive states of one import.                           |
| [Disruption review](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1441)                         | Large          | The number of appointments requiring attention can change.                                            |
| [Staff waiting list](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1503)                        | Large          | Several dates and client actions can appear together.                                                 |
| [Agenda fields](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1601)                             | Large          | Eleven switch rows and an optional reset action.                                                      |
| [Staff visit editor](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1684)                        | Large          | Visit data and editing actions arrive in stages.                                                      |
| [Staff booking](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1797)                             | Large          | Client, services, time and confirmation share an editor.                                              |
| [Block time](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1868)                                | Large          | Single and recurring time off can require additional fields.                                          |
| [Staff cancellation](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-dashboard.html#L1921)                        | Large          | The reason options can reveal a note field.                                                           |
| [Create recurring visits](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-repeat-sheet.html#L2)                   | Large          | Check proposed dates, choose occurrences and resolve failures.                                        |
| [Edit recurring visits](../../libs/features/staff-calendar/src/lib/staff-dashboard/staff-series-sheet.html#L2)                     | Large          | Dates, move or cancellation options and per-visit outcomes.                                           |
| [Walk-in queue](../../libs/features/staff-calendar/src/lib/staff-dashboard/walk-in-queue.html#L2)                                  | Large          | Variable queue, service selection, availability and retry actions.                                    |
| [Staff welcome](../../libs/features/staff-calendar/src/lib/staff-home/staff-welcome.html#L6)                                       | Full screen    | The existing first-run introduction occupies the screen.                                              |
| [Staff search](../../libs/features/staff-calendar/src/lib/staff-search-sheet/staff-search-sheet.html#L10)                          | Full screen    | The search field, results and keyboard share a dedicated search surface.                              |
| [Status and staff filters](../../libs/features/staff-calendar/src/lib/staff-status-filter-sheet/staff-status-filter-sheet.html#L1) | Large          | The roster and status groups have independent selections.                                             |
| [Time scale](../../libs/features/staff-calendar/src/lib/staff-time-scale-sheet/staff-time-scale-sheet.html#L1)                     | Large          | Show all four scales with the Apply action. The same toolbar action opens agenda fields in list view. |

## Team and support

| Workflow                                                                                                             | Start on phone | Why                                                                               |
| -------------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------- |
| [Account selection](../../libs/features/team-management/src/lib/account-pick-sheet/account-pick-sheet.html#L2)       | Large          | Search and select a login for a barber, member link, team role or support lookup. |
| [Permissions](../../libs/features/team-management/src/lib/admin-permissions/staff-policy-editor.html#L91)            | Large          | Group membership, personal exceptions, rule editing and review.                   |
| [Booking policy](../../libs/features/team-management/src/lib/admin-team/booking-policy-sheet.html#L2)                | Large          | Policy inputs and review stay stable during submission.                           |
| [Location hours](../../libs/features/team-management/src/lib/admin-team/location-hours-sheet.html#L2)                | Large          | The shop's schedule, validation and confirmation share the same editor.           |
| [Staff invitation](../../libs/features/team-management/src/lib/admin-team/staff-invite-sheet.html#L2)                | Large          | Role and chair selection, contact details and review.                             |
| [Member services](../../libs/features/team-management/src/lib/member-offerings-sheet/member-offerings-sheet.html#L2) | Large          | List, per-service settings and price terms.                                       |
| [Employment period](../../libs/features/team-management/src/lib/member-period-sheet/member-period-sheet.html#L2)     | Large          | Start and end dates, warnings and affected appointments.                          |
| [Member profile](../../libs/features/team-management/src/lib/member-profile-sheet/member-profile-sheet.html#L2)      | Large          | Several text fields and a keyboard.                                               |
| [Return to work](../../libs/features/team-management/src/lib/member-return-sheet/member-return-sheet.html#L2)        | Large          | A returning member can need a new login and relinking options.                    |
| [Member locations](../../libs/features/team-management/src/lib/member-shops-sheet/member-shops-sheet.html#L2)        | Large          | The set of eligible shops can change.                                             |
| [Read-only support view](../../libs/features/team-management/src/lib/support/read-as-sheet.html#L2)                  | Large          | The operator enters a reason before opening the view.                             |
| [Client help review](../../libs/features/team-management/src/lib/support/support-review-form.html#L10)               | Large          | Incident evidence and input validation.                                           |
| [Add team member](../../libs/features/team-management/src/lib/team-add-sheet/team-add-sheet.html#L2)                 | Large          | Enter details and handle account-linking errors.                                  |
| [Working hours](../../libs/features/working-hours/src/lib/staff-hours-sheet.html#L1)                                 | Large          | Schedule overview and day editing within the team and calendar workflows.         |

## Interaction contract

Apple describes [medium and large heights](https://developer.apple.com/documentation/swiftui/presentationdetent) and [resizing a sheet](https://developer.apple.com/design/human-interface-guidelines/sheets). The dimensions below are Creativo’s web implementation.

- On a phone the large sheet uses up to 96% of the small viewport height, capped at 60 rem. Medium uses half of that height. When the viewport is less than 30 rem tall or 16 rem wide, previews open large. On regular widths a centered dialog uses up to 90% of the viewport height. The size stays stable as data arrives.
- A localized resize button shows only when there are two heights. Tap or use Enter or Space to toggle, or press Up and Down to choose a height. The first upward swipe or downward wheel scroll expands the sheet. The content then scrolls normally. Drag the handle down to return to medium and again to dismiss. Canceling a drag retains the previous state. Closing and reopening starts at medium.
- The close action, Escape, focus containment, focus return and page scroll lock stay with the shared modal. A reduced-motion preference skips the resizing animation. The nonmodal map keeps the map interactive. An interruption leaves its current height intact.
- [Modal shell](../../libs/ui/components/presentation/sheets/modal-sheet/modal-sheet.ts) · [Resize button](../../libs/ui/components/presentation/sheets/modal-sheet/sheet-grabber.ts) · [Example](../../apps/showcase/src/app/examples/presentation/modal-sheet/inline-title.example.ts) · [Sizing and rotation tests](../../apps/showcase/e2e/modal-sizing.spec.ts)

## Workflow checks

The [implementation tracker](2026-12-27-implementation.md) records execution and results. These suites are useful when rechecking the sizing decisions.

| Area                   | Related checks                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contextual previews    | [Client Home and rewards](../../apps/showcase/e2e/client-home.spec.ts), [referral](../../apps/web/e2e/referral.spec.ts), [mixed calendar day](../../apps/showcase/e2e/waitlist.spec.ts), [day chooser and detail handoff](../../libs/features/my-appointments/src/lib/client-appointments/client-appointments.spec.ts)                                         |
| Booking and media      | [Home](../../apps/web/e2e/home-landing.spec.ts), [programs](../../apps/web/e2e/programs.spec.ts), [booking](../../apps/web/e2e/booking-core.spec.ts), [reflow](../../apps/web/e2e/booking-reflow.spec.ts), [appointments](../../apps/web/e2e/appointments.spec.ts)                                                                                             |
| Editing and validation | [Rhythm setup](../../libs/features/loyalty-management/src/lib/admin-rhythm-sheet/admin-rhythm-sheet.spec.ts), [goals and periods](../../apps/web/e2e/staff-analytics.spec.ts), [service scheduling](../../libs/features/service-management/src/lib/admin-services/admin-services.spec.ts), [personal details](../../apps/web/e2e/profile-email-change.spec.ts) |
| Staff tasks            | [Calendar import](../../apps/web/e2e/staff-calendar-import.spec.ts), [recurrence](../../apps/web/e2e/staff-repeat.spec.ts), [staff reflow](../../apps/web/e2e/staff-reflow.spec.ts), [search](../../apps/web/e2e/staff-search-sheet.spec.ts), [welcome](../../apps/web/e2e/staff-welcome.spec.ts)                                                              |
| Team controls          | [Membership](../../apps/web/e2e/team-member.spec.ts), [permissions](../../apps/web/e2e/team-permissions.spec.ts), [booking policy](../../apps/web/e2e/team-booking-policy.spec.ts), [opening hours](../../apps/web/e2e/location-hours.spec.ts)                                                                                                                 |

## Verification

- **Component and feature tests** passed across 18 projects, 7,684 cases in the full run. A further Achievements case passed in the focused 132-test customer-home rerun. The [grabber tests](../../libs/ui/components/presentation/sheets/modal-sheet/sheet-grabber.spec.ts) cover keyboard activation, scroll position, closing, hidden controls, zoom and pointer cancellation. The map and fixed sheets also keep their state when the system cancels a pointer.
- **Generated references, lint and builds** passed the UI reference checks, both Angular template checks, type checks, lint and style lint. Existing lint warnings remain. The final web build met the original bundle limits. The map component already owned its stylesheet, so the duplicate global import was removed. The cancellation reference control now loads with the existing visit actions. If that code fails to load, the reference is available as text.
- **Design system** passed 16 local Chromium checks including the sheet accessibility scans and six reviewed light and dark screenshots. The catalog changes show the updated modal guidance and API, generated sheet history and the existing avatar on the Loyalty card in the components index.
- **Calendar** exposed two issues. Sticky all-day notices remained over the cash drawer. They now stop at the end of the agenda. A separate Showcase drag after Undo could land outside the appointment. The browser test centers the card inside the hour grid and checks the hit target before dragging. Five consecutive isolated runs passed the conflict, discard and day-off flow.
- **Showcase** passed 41 browser journeys including opening, expanding and closing the five preview templates, selecting a visit day, permissions, waitlist, Home, a short phone in landscape and a modal with a docked action. Measurements covered Bulgarian at 389 × 853, English at 768 × 1024 and 1280 × 800, reduced motion and 200% text. Eight Home and rewards tests passed again after adding an explicit check for the final history row inside the expanded sheet.
- **Web journeys** ran in an isolated demo Firebase emulator with simulated deposits. Of 325 cases across 63 spec files, 324 passed initially. The one blocked tap in the cash drawer was corrected. A focused rerun passed all 24 cases in `cash-drawer`, `staff-reflow`, `staff-calendar-import`, `staff-till-deposit`, `referral`, `booking-core` and `appointments`. Each of the 325 cases has a passing result across those two runs. There was no second full run.
- **Scope** covers the whole template inventory, supported by component and browser workflows. Browser checks use Chromium with emulated devices and local fixtures. Real iPhone Safari and VoiceOver remain unverified.

## Interaction performance

The local production Showcase used a Bulgarian returning client with the lived-in fixtures, a 390 × 844 phone and a 1280 × 800 desktop. The accessibility scans covered light and dark. Frame timing used the light theme at 4× CPU slowdown and the existing 50 ms limit. Report directories below are in `dist/design-check/`.

1. The [first replay](2026-12-28-client-loyalty.steps.json) opened and dismissed Rhythm, Points and Coupons. The first Rhythm frame reached **54.7 ms on the phone and 54.4 ms on desktop**. Most time was spent rendering, 41.7 ms and 41.6 ms respectively. The other guides stayed within budget. The 95th percentile warned at 16.8 ms on both. Screenshots, phone video and reports reviewed in `showcase-frame-persona-client-permissions-default-data-lived-in-lang-bg-acts-account-loyalty-20261228T223532Z/`.
2. The sheet now gets its accessible name from the title present on the opening frame. The deadline and rules render next, followed by the dated list. Pending work belongs to that presentation and is canceled on dismissal. The 131 customer-home tests, eight reward and Home journeys, templates, lint and web bundle checks passed again. The [extended replay](2026-12-28-client-sheets.steps.json) repeats the first sequence and continues to Achievements, then opens and dismisses the Visits medal.

No guide or medal opening exceeded 50 ms. Navigating into the Achievements grid took **69.9 ms on phone and 77.4 ms on desktop** in the longest frame. Rendering accounted for 45.2 and 47.9 ms. The 95th percentiles warned at 16.7 and 16.8 ms. The phone also flagged the focus sequence from the sticky Back control to the first medal. Screenshots, phone video and reports reviewed in `showcase-frame-persona-client-permissions-default-data-lived-in-lang-bg-acts-account-loyalty-20261228T223943Z/`.

The grid now draws up to four medals at a time from the same account snapshot. The first medal is usable as later rows arrive. The shared modal keeps its selected medal throughout that work. A [regression test](../../libs/features/customer-home/src/lib/client-achievements/client-achievements.spec.ts) checks that the original button stays in place, the open detail survives and the account read happens once.

The focused customer-home rerun passed 132 unit tests, including the new grid case. All eight Home and rewards browser journeys passed. After closing the Visits medal, Shift+Tab reaches Back and Tab returns to the original medal in view at 389, 768 and 1280 px. The reading-order check adds page scroll to each control’s position, including the sticky Back button ([measurement](../../apps/web/e2e/design-check/support/measures.ts#L602)). Templates, styles, types, lint and the existing bundle budgets passed again.

### Final result · R10 open

The third run repeated the [extended replay](2026-12-28-client-sheets.steps.json). Achievements entry, opening the Visits medal, Points and Coupons all stayed under the 50 ms limit. The only failures were on the first Rhythm click. That frame took **51.8 ms on phone** and **51.5 ms on desktop**, including 40.6 and 38.8 ms of rendering respectively. The 95th percentiles warned at 16.7 and 16.8 ms. The phone reading-order warning persisted between the sticky Back control and the first medal. The two-way keyboard check passed at all three widths. No waiver was applied.

Reviewed the screenshots, phone recording and reports in `dist/design-check/showcase-frame-persona-client-permissions-default-data-lived-in-lang-bg-acts-account-loyalty-20261228T224551Z/`. The [three-run limit](../accessibility-conventions.md) ends this review. A follow-up should profile the first presentation of the shared modal on a fresh page and compare it with subsequent openings. Keep the 50 ms limit.
