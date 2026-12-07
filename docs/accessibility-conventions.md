# Accessibility conventions

House style for the design system (`libs/ui/*`) and every feature built on it: `data-*` is a pure styling hook with zero assistive-technology (AT) meaning; `aria-*` (and the native semantics of the element) carries all AT-relevant state. Style off `data-*`. Never mirror state into `aria-*` just to style it, and never select on a hand-authored `aria-*` attribute — pair it with a `data-*` hook driven by the same signal. The one exception is an ARIA attribute a component _owns_ as the single source of truth (see [styling-conventions.md](./styling-conventions.md), the grammar).

| Attribute pattern                                                                                          | Purpose                                                                       | When to use                                                                                                                                                                                                                                                    | Reference                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-button-style` / `data-control-size` / `data-tone` / …                                                | Visual variant selection, zero AT meaning                                     | Any component with mutually-exclusive style variants                                                                                                                                                                                                           | `.ui-button[data-button-style='bordered']`                                                                                                                                                                                              |
| `data-spread` / `data-on-media` / `data-icon-only`                                                         | Layout/visual toggles, zero AT meaning                                        | Boolean style toggles (empty-string-or-null)                                                                                                                                                                                                                   | `ui-button` (`libs/ui/controls/src/lib/button/button.ts`)                                                                                                                                                                               |
| `data-invalid` **paired with** `aria-invalid`                                                              | Style hook mirrored 1:1 from a real ARIA attribute, single source signal      | Whenever a styling data-attribute has AT-relevant meaning — always pair, driven from one input/signal                                                                                                                                                          | `ui-text-field` (`libs/ui/controls/src/lib/text-field/text-field.ts`) — canonical template, reuse verbatim; `ui-code-field`                                                                                                             |
| `aria-expanded` / `aria-disabled` styled directly                                                          | An ARIA attribute the component itself owns as the single source of truth     | Only when no parallel `data-*` exists for the same state — a second attribute would duplicate it                                                                                                                                                               | the expand chevron (`libs/ui/icons/src/lib/icon/icon.css`), the disabled gate (`libs/ui/modifiers/modifiers.css`)                                                                                                                       |
| `role="status"` / `aria-live`                                                                              | Only for content that _dynamically updates_ and should be announced           | Opt-in only — never on static content; `role="alert"` only for a refusal that must interrupt                                                                                                                                                                   | `ui-toast` (its always-mounted host is the region: `status` and polite, `alert` when `uiAnnounce="assertive"`); `ui-notice`'s `uiAnnounce` (`note` by default, `status` when polite, `alert` when assertive); `ui-count-stepper`        |
| `aria-busy` **paired with** an activation guard                                                            | Signals ongoing work and blocks activation while busy                         | `aria-busy` alone does not block activation (WAI-ARIA APG) — pair it with a guard, and hide the spinner from AT (`aria-busy` already says it)                                                                                                                  | `ui-button`'s `uiLoading` → `data-state="loading"` + `aria-busy` + `pointer-events: none` for the pointer and a capture-phase `click` guard for the keyboard and an implicit submit, the ring `aria-hidden` (`button.ts`, `button.css`) |
| `aria-pressed` (stable label across states)                                                                | Two-state toggle buttons; visible label text must stay constant across states | Real toggles only — an unset state omits the attribute, so a plain button never announces as an unpressed toggle                                                                                                                                               | `button[uiChip]` (`uiSelected`); `ui-button`'s `uiSelected` (`libs/ui/controls/src/lib/button/button.ts`)                                                                                                                               |
| `role="switch"` + `aria-checked`                                                                           | One binary setting that takes effect at once                                  | A setting row's toggle — a native `<button>`, never a checkbox restyled                                                                                                                                                                                        | `button[uiSwitch]` (`libs/ui/controls/src/lib/switch/switch.ts`)                                                                                                                                                                        |
| `role="radiogroup"` / `role="radio"` + `aria-checked`                                                      | One choice among a few, all visible                                           | A segmented picker or view toggle                                                                                                                                                                                                                              | `ui-segmented-control` (`libs/ui/controls/src/lib/segmented-control/segmented-control.ts`)                                                                                                                                              |
| `aria-describedby`                                                                                         | Associates a control with the text that explains it                           | Whenever a message, unit or hint element exists alongside a form control or a dialog's question                                                                                                                                                                | `ui-unit-field` / `ui-amount-field` (the unit), `ui-alert` (the message)                                                                                                                                                                |
| `:focus-visible` → `--sys-color-ring` / the field glow                                                     | Focus indication on keyboard/AT focus only, ≥3:1 contrast (WCAG 1.4.11)       | Every interactive component, always via `:focus-visible`, never bare `:focus`; fields draw the glow (`--sys-focus-glow-*`) and `outline: none`                                                                                                                 | `button.css`, `modifiers.css` (`[data-interactive]`, `[data-link]`), `text-field.css` — mandatory standing rule                                                                                                                         |
| `min-block-size` target floor (36 / 44 / 52 by `uiControlSize`), and a 44 TARGET under every smaller paint | WCAG 2.5.8 (AA) minimum target size; 44 is the HIG tap target                 | Every interactive component's size tiers (`--control-size-small/regular/large`). A control that PAINTS under 44 (the small rung, a switch, a segment, a toast's ✕) extends its hit area to 44 with an invisible `::before`: the floor is a target, never paint | `button.css` (the small rung), `switch.css`, `segmented-control.css`                                                                                                                                                                    |

## Non-interactive by default

`ui-card` (`libs/ui/patterns/src/lib/card/card.ts`) as an element has no `role` or `tabindex` — it is not interactive, and any interactive affordance inside it (a `Book now` button) is its own real focusable element. A pressable card is a real `<a uiCard>` or `<button uiCard>` with `uiInteractive`, never a `<div>` with `role="button"` + `tabindex="0"` bolted on — that anti-pattern re-implements native keyboard activation, focus, and AT semantics by hand and reliably gets at least one of them wrong. The same holds for rows (`a[uiListRow]`, `button[uiListRow]`) and quick actions (`a[uiQuickAction]`, `button[uiQuickAction]`). Where a whole surface is already the control, button chrome inside it is the decorative `span[uiButton]`, hidden from AT with `aria-hidden` on the cluster — never a nested real button.

## Disabled, busy and motion

- A host that is itself activatable (`<button>`, `<a>`) uses the native `disabled` attribute; a surface that only claims it uses `aria-disabled="true"`. Every hover and press rule is gated against `:disabled`, `[aria-disabled='true']` and `[data-disabled]`, so a disabled surface never lights up; the disabled cursor is one recipe in `modifiers.css`.
- A button at work is not a button asleep: `uiLoading` keeps the label's box, draws the ring, takes no pointer, and says why with `aria-busy`.
- The OS "reduce motion" preference wins globally (`libs/ui/tokens/reduced-motion.css`); motion that carries meaning opts out with `data-motion-essential` and states its own reduced-motion treatment. Press scales drop to `none` under reduced motion.

## Dialogs, sheets and announcements

- A calendar is one tab stop: `ui-calendar-grid` moves a roving `tabindex` over its days with the arrow keys, Home and End, and hands a step past the days on screen to its owner (`uiEdge`). The chosen day is `aria-pressed`, today is `aria-current="date"`, and each day is named in full.
- A yes/no question is `ui-alert`, built on the native `<dialog>` shown modally — the top layer, the focus trap and Escape come from the platform. Return gives the preferred answer.
- Sheets (`ui-sheet`, `ui-modal-sheet`) share `UiSheetBehavior` (`libs/ui/layout/src/lib/sheet/sheet-behavior.ts`): the body scroll lock, the focus trap and its restore, Escape, and `inert` on the page chrome an owner names (`inertSelectors`). The trap holds fields as well as buttons and links, and wraps from the surface itself (`sheetTabTarget`). A stacked sheet takes the top layer over the one beneath.
- When a control removes the element that has focus, focus moves to a nearby element in the same sheet. The client details design applies it to its sheets (`docs/design-research/client-details-design.md` § 8.7.3). Owed (2026-12-07): the program sheet's contact ✕ removes its own row and leaves focus nowhere (`admin-programs.ts`, `removeContact`).
- Visually hidden text for AT only is `uiVisuallyHidden`, never an ad-hoc off-screen class.

## Contrast

Words meet 4.5:1 with a margin: the house floor is 4.6:1 (`libs/ui/tokens/src/lib/accent-rule.spec.ts`, `contrast.ts`). That is why the accent law keeps small words in ink — the raw accent as small type is 3.04:1 on white — and why quiet words on a fill take `--sys-color-secondary-label-on-fill`.

Tertiary ink (`--sys-color-tertiary-label`) is the ink of marks — a glyph, a ring, a dash — and of the words of a disabled or inert control, such as a calendar day with nothing free, which WCAG 1.4.3 exempts (owner, 2026-12-03). Every other word, however quiet, takes `--sys-color-secondary-label` (on a fill, `--sys-color-secondary-label-on-fill`). Tertiary holds 3:1 on every ground it lands on, as the theme files measure it in their comments: 3.45:1 on white and 3.22:1 on the segment grey in light, and 3.19:1 on the elevated surface in dark. No spec enforces that ratio.

A word on a success fill takes `--sys-color-on-success` (4.9:1 in light, 5.7:1 in dark), because white fails there.

Increase Contrast (`prefers-contrast: more`) raises the separator to 3:1 or more on every ground (46% in light, 38% in dark) and steps the tertiary ink up to the secondary ink, in both themes. The light half ends `libs/ui/tokens/theme-light.css`; the dark half ends `theme-dark.css`, after that theme's own declarations; and `libs/ui/tokens/src/lib/increase-contrast.spec.ts` holds both.

Reduced transparency (`prefers-reduced-transparency: reduce`) turns every `[data-material]` surface solid and unblurred (`libs/ui/modifiers/modifiers.css`), as a browser without `backdrop-filter` does. Blur set outside `[data-material]` does not change with it: the glass button, a fill control's backdrop in a bar (`--ui-control-backdrop`), `ui-menu`'s surface, the popover list group and the phone field's pinned search.

Forced colours (`forced-colors: active`) draw focus as a 2px `Highlight` outline with `!important`, whatever the element says — one of the places `docs/styling-conventions.md` § Layers allows it — and paint `.ui-divider` in `CanvasText` (`modifiers.css`).

## Checking a screen

**What it is.** `pnpm design:check` checks one screen of the web app: a production build behind the Hosting emulator, the full dev seed, a phone (390 × 844) and a desktop (1280 × 800), light and dark. `pnpm design:check:showcase` checks one page of the showcase. Both leave a folder of evidence. A run takes minutes, longer while another design check holds the machine's lock, so an agent starts it as a background command and reads the folder when it ends. `pnpm design:check` cannot run beside `pnpm dev`, `e2e:web`, `verify:p0`, `verify:csp`, `verify:appcheck` or `test:emulator`, which hold the same ports: it stops at once and names the port. `pnpm design:check:showcase` starts no emulator, so it holds none of those ports.

**Running it**, one call for each app:

```sh
DESIGN_CHECK_PATH=/staff/schedule DESIGN_CHECK_ROLES=barber,admin DESIGN_CHECK_STEPS=dist/design-check/steps/staff-schedule.json pnpm design:check
DESIGN_CHECK_PATH=/controls/person-tile DESIGN_CHECK_STEPS=none pnpm design:check:showcase
```

Only environment variables reach it; an argument after the script's name does not. The variables and their rules:

- `DESIGN_CHECK_PATH`, required: the page's path from the app's root; a query is allowed (`/account/appointments?visit=appt-dev-8`).
- `DESIGN_CHECK_ROLES`, web only: a comma-separated set of `client`, `barber`, `receptionist`, `content_manager`, `admin` and `sysadmin`. Empty or unset means signed out; never write the word `none`.
- `DESIGN_CHECK_UID`, web only, optional, and only with roles (see **Accounts**).
- `DESIGN_CHECK_STEPS`: a steps file, its path from the repository root, or `none`.
- `DESIGN_CHECK_READY`, web only, optional: a selector that is visible once the page has drawn, for a page the default does not fit. By default the design check waits for `main[data-load="READY"]`, which the schedule, team and analytics pages set once their data has arrived, or, on a page without `main[data-load]`, for a visible `h1` or `h2`.

A bad input stops the run once the builds are done, before anything is seeded, and the message names the variable.

**Accounts.** `client` signs in as `dev-client-1`, a regular client with visits; `barber,admin` as `dev-staff-ivan`, the staff account; any other set as a bare `design-check-<roles>` profile with no data, its roles sorted and joined with `-` (`design-check-admin` for `admin`). `DESIGN_CHECK_UID` names a seeded account whose stored roles equal the roles (`DESIGN_CHECK_UID=dev-client-8 DESIGN_CHECK_ROLES=client`), or a new id that starts with `design-check-`, which the design check creates bare (`DESIGN_CHECK_UID=design-check-no-visits DESIGN_CHECK_ROLES=client`); any other id stops the run.

**Steps.** A steps file is a JSON array of one or more steps. A step has an `action`, the fields that action needs and, if wanted, `projects`; no other key, and every value is a JSON string:

- `click`: `target`.
- `fill`: `target`, and `value`, the text to type.
- `press`: `value`, a key name such as `Escape`, `Enter`, `Tab` or `ArrowDown`, and an optional `target`; without one the key goes to whatever has focus.
- `wait`: exactly one of `value`, whole milliseconds from 0 to 10000, or `target`, which it waits to see.

A `target` is any selector Playwright's `page.locator()` accepts: CSS, with the house's test ids first (`[data-testid="staff-scope-trigger"]`), and Playwright's `text=`, `role=`, `nth=` and `>>` chains. A target that matches more than one element is an error that names the matches; `>> nth=0` picks the first. `projects`, a non-empty array of `phone` and `desktop`, runs the step only there, for a control that exists at one width only. This example opens and closes the schedule's barber picker:

```json
[
  { "action": "click", "target": "[data-testid=\"staff-scope-trigger\"]" },
  { "action": "wait", "value": "800" },
  { "action": "press", "value": "Escape" },
  { "action": "wait", "value": "800" }
]
```

`DESIGN_CHECK_STEPS=none` is for a page with no interaction; its frames are then not measured, which is a warning. Steps files live in `dist/design-check/steps/<name>.json`, which git ignores, and `report.json` keeps a copy of the steps. The steps run up to five times on each width, each from a fresh page, so they leave stored data as they found it: no booking, cancellation or saved form, no note or photo, no notification marked read, and no visit to `/account/notifications` while the account has unread notifications, because opening it marks them all read. And they work at any time of the run's day.

**The clock and the data.** The dev seed is written at the run's day; pinned pages read 10:00 on the shop's clock that day; the frames, frame-timing and video passes read the live clock. A pinned page cannot add a note or a photo or mark a notification read, because the rules judge those stamps against the server's real time. Client stats follow the live clock, and the seed's shop is closed on Sundays, so staff screens are empty then.

**What fails, and what warns.** Failures:

- an axe violation outside a decided waiver (a target under 24 px fails here, unless nothing else is within 24 px of its centre, WCAG 2.5.8's spacing exception);
- a control that Tab never reaches, where a roving set (a segmented control, choice tiles, a calendar grid, a pickable chart) or a popup that a focused field points into (the phone field's country list) counts as one stop, and inert, `aria-hidden`, hidden and transparent content is skipped;
- focus that does not show;
- a focused control entirely covered;
- a control with no name;
- text cut off, or the page scrolling sideways, at 200% text on the phone;
- an animation that moves or resizes still running under reduced motion, outside `data-motion-essential`;
- a long animation frame over 50 ms with the CPU slowed 4× during the steps (owner, 2026-11-07);
- a page that never draws or lands elsewhere;
- a step that cannot run;
- `DESIGN_CHECK_STEPS` unset.

Warnings:

- reading order;
- a target that does not cover a 44 px circle round its centre;
- a deliberate ellipsis or line clamp at 200% text (owner, 2026-12-03);
- frame timing: the 95th-percentile frame and the frames over 16.7 ms at 4× (owner, 2026-12-03);
- what a decided waiver covers;
- frames not measured under `none`.

**The evidence.** Each run writes `dist/design-check/<app>-<path>-<UTC time>/` (`dist/design-check/web-staff-schedule-20261206T090507Z/`, say), named on the line it prints that starts `design check report:`. It holds `report.md`, `report.json`, the screenshots `<phone|desktop>-<light|dark>-<rest|end>.png`, and `phone-steps.webm`. Exit codes: 0 passed, 1 failed, 75 nothing was checked (the lock or a port). One exception: on the showcase, a taken port 4411 stops the run at once with Playwright's «is already used» and exit 1, before any folder is written. Stop whatever holds the port, then run it again; that run checked nothing and does not count.

**When it fails.** Fix what your change caused and run it again. A false alarm, or a fault already on `main`, is reported with evidence, not worked around: name the finding; for a fault on `main`, give the file and line that cause it, untouched by your change; for a false alarm, give what the design check measured and why that is wrong. Never add a decided waiver: one needs the owner's ruling recorded in `docs/designs/accessibility-findings.md`, and lives in `libs/shared/axe-scan/src/decided-waivers.ts`.

**At most three runs for one task.** Every run that checked something counts; a run that exits 75 checked nothing and does not count. After the third counted run, stop and report what still fails (owner, 2026-12-03).

**Limits.** Chromium only, so Safari's rendering and timing are not measured; names come from Chromium's accessibility tree, not a screen reader; a composite's arrow keys are trusted, not pressed; a control that comes after the walk began is not judged missed; reading order and targets are estimates, so they only warn; axe has no rule for non-text contrast, so control edges, icons and focus rings are judged against 3:1 by eye in the screenshots; and axe holds text at 4.5:1, while the house floor of 4.6:1 is held by the token specs.

**Changing the design check.** Run `pnpm design:check:self-test`. CI runs only the design check's unit specs, `apps/web/src/testing/design-check-support.spec.ts` and `tools/verify/design-check/with-lock.spec.mjs`.

## Canonical templates to copy from

- **`data-invalid`/`aria-invalid` pairing:** `ui-text-field` (`libs/ui/controls/src/lib/text-field/text-field.ts`).
- **`aria-pressed` toggle:** `button[uiChip]` (`libs/ui/controls/src/lib/chip/chip.ts`).
- **Switch:** `button[uiSwitch]` (`libs/ui/controls/src/lib/switch/switch.ts`).
- **Opt-in live region:** `ui-toast` (`libs/ui/patterns/src/lib/toast/toast.ts`) and `ui-notice`'s `uiAnnounce` (`libs/ui/patterns/src/lib/notice/notice.ts`).
- **`aria-busy` + activation guard:** `ui-button`'s `uiLoading` (`libs/ui/controls/src/lib/button/button.ts`).
- **Modal question:** `ui-alert` (`libs/ui/patterns/src/lib/alert/alert.ts`).
