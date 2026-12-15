/**
 * THE AXE WAIVERS THE OWNER HAS DECIDED. Each row forgives one rule on the
 * named elements of one page, never on the whole page: the rule still runs
 * on every other element. Each row is a decision, with its reason and the
 * date it was made, recorded in `docs/designs/accessibility-findings.md`.
 *
 * Both accessibility specs (`apps/web/e2e/accessibility.spec.ts`,
 * `apps/showcase/e2e/accessibility.spec.ts`) and the design check
 * (`pnpm design:check`) read this table, so it is the only place a waiver
 * lives.
 *
 * A row may only be removed: fix the element or the page, then delete the
 * row here and its line in `docs/designs/accessibility-findings.md`. A new
 * row needs the owner's ruling, recorded in that document first. Nobody adds
 * a row to make the design check pass.
 */

/** One rule forgiven on the elements `nodes` selects, with its reason. */
export interface AxeWaiver {
  /** The axe rule id. */
  readonly rule: string;
  /** The CSS selector of the elements the waiver forgives. */
  readonly nodes: string;
  readonly reason: string;
}

/** The waivers that apply while an overlay `opened` selects is on screen. */
export interface OverlayWaivers {
  readonly opened: string;
  readonly waivers: readonly AxeWaiver[];
}

/**
 * Not a fault. A control that holds a small chart draws the chart's own
 * marks as text — an axis' first and last date, a bar's count, a weekday
 * table — and is named by a sentence that begins with its title and says
 * the same figures in words. The marks are the picture; WCAG 2.5.3 is about
 * the label's words, which lead the name. (The scan already forgives what
 * axe gets wrong about separate blocks — `rejudgeNameMismatches` — so what
 * is left on these pages is only the charts.)
 */
const CHART_MARKS = (where: string, nodes: string): AxeWaiver => ({
  rule: 'label-content-name-mismatch',
  nodes,
  reason: `not a fault: ${where}, and its name begins with its title and says those figures as a sentence. Decided 2026-11-26, docs/designs/accessibility-findings.md.`,
});

/**
 * Not a fault. The two edge handles that resize the draft in the schedule's
 * sheets draw as a pill 20px thick and are pressed through a 44px area
 * their `::before` lays over the edge. They are the frame's
 * (`.staff-frame__handle`, staff-time-grid.block.css), which the visit
 * sheet draws and the block sheet draws for one or two chairs, and the
 * timeline's (`.staff-timeline__handle`, staff-timeline.band.css), which
 * the block sheet draws from three chairs. axe measures the element's own
 * box and cannot see a pseudo-element, so it reads the pill as the whole
 * target.
 */
const HANDLE_REACH: AxeWaiver = {
  rule: 'target-size',
  nodes: '.staff-frame__handle, .staff-timeline__handle',
  reason:
    'not a fault: an edge handle of the frame or the timeline is a 20px pill pressed through a 44px ::before area, which axe cannot measure. Decided 2026-11-26, docs/designs/accessibility-findings.md.',
};

/**
 * Not a fault: axe compares the accessible name with every
 * glyph drawn inside the control, and here the only drawn text the name
 * leaves out is a picture — initials, a monogram, a count badge — while
 * every word a person would say is in the name. The waiver names those
 * controls only, so the rule still holds everywhere else on the page.
 */
const GLYPH = (where: string, nodes: string): AxeWaiver => ({
  rule: 'label-content-name-mismatch',
  nodes,
  reason: `${where}, which is a picture and not the control’s label (WCAG 2.5.3 is about label text); its words are in the accessible name. Decided 2026-11-26, docs/designs/accessibility-findings.md.`,
});

/** The web app's waivers, keyed by the route as `libs/features/app/routes/src/lib/app.routes.ts` writes it. */
export const WEB_ROUTE_WAIVERS: Readonly<Record<string, readonly AxeWaiver[]>> =
  {
    'staff/schedule': [
      {
        rule: 'color-contrast',
        // Today's chosen number on the week strip's sliding disc
        // (staff-dashboard.html: its `.staff-weeks__number` sits in that day).
        nodes: '.staff-weeks__day[aria-current="date"]',
        reason:
          'not a fault: today’s chosen number is near-black on the orange disc (6.16:1, held by accent-label.spec.ts), but the disc is a separate sliding marker, so axe measures the number against the bar behind it. Decided 2026-11-26, docs/designs/accessibility-findings.md.',
      },
    ],
    'staff/analytics': [
      CHART_MARKS(
        'a bento card with a chart draws the chart’s axis dates and day figures',
        '.analytics-bento__card',
      ),
      CHART_MARKS(
        'the «предстои» card draws its open and working hours with a chart that names the coming days under its bars',
        '.staff-analytics__ahead',
      ),
    ],
    'staff/analytics/:card': [
      CHART_MARKS(
        'a bar of the services chart draws its service, its count and its sum as marks',
        '.ui-bar-chart [role="button"]',
      ),
    ],
  };

/** The web app's waivers that apply while an overlay is open, on any page. */
export const WEB_OVERLAY_WAIVERS: readonly OverlayWaivers[] = [
  { opened: '[data-testid="staff-create-sheet"]', waivers: [HANDLE_REACH] },
  { opened: '[data-testid="staff-block-sheet"]', waivers: [HANDLE_REACH] },
];

/** The showcase's waivers, keyed by page as `apps/showcase/src/app/app.routes.ts` writes it. */
export const SHOWCASE_PAGE_WAIVERS: Readonly<
  Record<string, readonly AxeWaiver[]>
> = {
  'controls/chip': [
    GLYPH(
      'a person chip draws the avatar’s initials',
      'button[uiChip]:has(ui-avatar)',
    ),
  ],
  'controls/quick-actions': [
    GLYPH(
      'a quick action draws its count as a badge before its word',
      'a[uiQuickAction]:has(.ui-badge), button[uiQuickAction]:has(.ui-badge)',
    ),
  ],
  'controls/search-field': [
    GLYPH(
      'a token draws its faces’ initials between its key and value',
      '.ui-search-field__token',
    ),
  ],
  'controls/medal': [
    GLYPH(
      'a medal draws its monogram, its level and its «ново» marker',
      'ui-medal, button[uiMedal]',
    ),
  ],
  'controls/weekday-picker': [
    GLYPH(
      'a day draws its initial; its name is the day in full',
      '.ui-weekday-picker__day',
    ),
  ],
  'controls/charts': [
    GLYPH(
      'a bar draws its day’s short name and its figure; its name says the day in full, then the figure',
      '.ui-bar-chart [role="button"]',
    ),
  ],
};

/** The table key a path matched, and its waivers. */
export interface RouteWaivers {
  readonly key: string;
  readonly waivers: readonly AxeWaiver[];
}

/** `/staff/analytics/takings?x=1` → `staff/analytics/takings`. */
const routeOf = (path: string): string =>
  (path.split(/[?#]/, 1)[0] ?? '').replace(/^\/+|\/+$/g, '');

/** A key's segments against the path's: a `:name` segment matches any one segment. */
const segmentsMatch = (key: string, route: string): boolean => {
  const keyParts = key.split('/');
  const routeParts = route.split('/');
  return (
    keyParts.length === routeParts.length &&
    keyParts.every(
      (part, index) => part.startsWith(':') || part === routeParts[index],
    )
  );
};

/**
 * The waivers for one address. On the web, the path's pathname without its
 * outer slashes is matched against each key, exact keys before keys with a
 * parameter (`/staff/analytics/takings` gives `staff/analytics/:card`); on
 * the showcase, the page is the key. `null` when no row matches.
 */
export function routeWaivers(
  app: 'web' | 'showcase',
  path: string,
): RouteWaivers | null {
  const route = routeOf(path);
  const table = app === 'web' ? WEB_ROUTE_WAIVERS : SHOWCASE_PAGE_WAIVERS;
  const keys = Object.keys(table);
  const key =
    keys.find((candidate) => candidate === route) ??
    (app === 'web'
      ? keys.find(
          (candidate) =>
            candidate.includes(':') && segmentsMatch(candidate, route),
        )
      : undefined);
  if (key === undefined) return null;
  return { key, waivers: table[key] ?? [] };
}
