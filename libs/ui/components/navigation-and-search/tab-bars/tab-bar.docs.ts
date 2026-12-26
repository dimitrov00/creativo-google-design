import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/tab-bar',
  title: 'Tab bar',
  elements: ['uiTabBar'],
  overview:
    'The shell uses a tab bar for the app’s main destinations at every screen width. Tabs are links inside `nav[uiTabBar]`, so they participate in browser history and keyboard navigation.',
  practices: [
    {
      rule: 'Use tabs for destinations.',
      reason:
        'Visits opens the appointments section. Book starts a task and belongs in that page’s bottom toolbar.',
    },
    {
      rule: 'Keep to three or four tabs.',
      reason:
        'Check the labels at the narrowest width. Keep secondary destinations inside their parent section.',
    },
    {
      rule: 'Distinguish the active section from the current page.',
      reason:
        '`uiSelected` highlights the active section, including its child routes. Use `ariaCurrentWhenActive="page"` with an exact route match so a link announces the current page only when it is open.',
    },
    {
      rule: 'Put a count in the tab’s name too.',
      reason:
        '`uiBadgeCount` hangs the count on the glyph’s corner for the eye only. The tab’s `aria-label` says it in words, as the app’s «Analytics, 3 to decide».',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'A client’s three places. Choose one and the thumb glides there on the segmented control’s `.snappy` spring; a second tap mid-glide carries on from where the thumb is. The current tab’s glyph takes the one accent, on the white thumb where it clears 3:1, and every word stays ink.',
    },
    {
      id: 'a-count-on-a-tab',
      title: 'A count on a tab',
      about:
        '`uiBadgeCount` hangs the solid accent badge on the glyph’s corner, cut out of the glass by a ring of the page’s ground, as iOS hangs a tab’s. The number is in the tab’s name as well.',
    },
    {
      id: 'over-a-page',
      title: 'Over a page',
      about:
        'Where it ships: floating over the page’s last rows, which blur and dim beneath the glass. The track’s film is the press rung of the ink (9% in light, 16% in dark), so the white thumb stands out from the track over any content.',
    },
  ],
  contexts: {
    example: 'what-it-gives',
    gives: true,
    about:
      'Read from DI inside a real tab bar: the `tabBar` context on the bar’s material, every style set around it reset, as a menu and an alert reset them, and what each element takes there from its own table. A tab is drawn by the bar; a picker is not, it writes a destination instead.',
  },
  keyboard: {
    about:
      'The tabs are links in the page’s tab order; the bar adds no keys of its own, as a navigation landmark should not.',
    keys: [
      { keys: ['Tab'], does: 'Move to the next tab.' },
      { keys: ['Return'], does: 'Go to the focused tab’s place.' },
    ],
  },
};
