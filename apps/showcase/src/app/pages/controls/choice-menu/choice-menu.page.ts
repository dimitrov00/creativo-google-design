import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import {
  UiAvatar,
  UiChoiceLeading,
  UiChoiceMenu,
  type UiChoiceOption,
  type UiChoiceToggle,
  UiSwitch,
} from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiListGroup,
  UiListRow,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { type ScKey, ScKeys } from '@showcase/shared/keys';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { CHOICE_MENU_LOOKS, CHOICE_MENU_INSTEAD } from '@creativo/ui/controls';
import { ScContextTable } from '@showcase/shared/context-table';
import { looksOrInstead } from '@showcase/catalog/context-looks';

/** The label of the chosen option, for a trigger that prints its value. */
function labelOf(options: readonly UiChoiceOption[], id: string): string {
  return options.find((option) => option.id === id)?.label ?? '';
}

/** The id of an option that stands for every other one. */
const ALL = 'all';

/** A submenu's ticks after one box is flipped; the «all» box clears them. */
function flipped(ticked: readonly string[], id: string): readonly string[] {
  if (id === ALL) return [];
  return ticked.includes(id)
    ? ticked.filter((each) => each !== id)
    : [...ticked, id];
}

const SHOPS: readonly UiChoiceOption[] = [
  {
    id: 'center',
    label: 'Creativo · Center',
    icon: 'location.shop',
    avatarSrc: null,
  },
  {
    id: 'mladost',
    label: 'Creativo · Mladost',
    icon: 'location.shop',
    avatarSrc: null,
  },
];

const TEAM: readonly UiChoiceOption[] = [
  { id: 'ivan', label: 'Ivan Petrov', avatarSrc: null },
  { id: 'georgi', label: 'Georgi Dimov', avatarSrc: null },
  { id: 'martin', label: 'Martin Kolev', avatarSrc: null },
];

@Component({
  selector: 'cr-choice-menu-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiAvatar,
    UiButton,
    UiChoiceLeading,
    UiChoiceMenu,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMenuItem,
    UiMenuTrigger,
    UiStack,
    UiSwitch,
  ],
  templateUrl: './choice-menu.page.html',
  styleUrl: './choice-menu.page.css',
})
export class ChoiceMenuPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = looksOrInstead(
    CHOICE_MENU_LOOKS,
    CHOICE_MENU_INSTEAD,
  );

  /** The keys of `ui-menu`, which the choice menu composes. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Return', 'Space', '↓'],
      does: 'On the trigger: open the menu on the chosen option, or on the first when none is chosen.',
    },
    { keys: ['↑'], does: 'On the trigger: open the menu on its last option.' },
    {
      keys: ['↓', '↑'],
      does: 'Move to the next or the previous option, wrapping at the ends. A disabled option is stepped over.',
    },
    { keys: ['Home', 'End'], does: 'Jump to the first or the last option.' },
    {
      keys: ['Return', 'Space'],
      does: 'Choose the focused option, which closes the menu. On a submenu row, open its tick boxes. On a tick box, flip it and keep the menu open.',
    },
    {
      keys: ['Esc'],
      does: 'Close the menu and return focus to its trigger.',
    },
    { keys: ['Tab'], does: 'Leave the menu, which closes it.' },
  ];

  /** Usage: how often a block of time repeats. */
  protected readonly repeats: readonly UiChoiceOption[] = [
    { id: 'never', label: 'Never' },
    { id: 'daily', label: 'Every day' },
    { id: 'weekly', label: 'Every week' },
    { id: 'monthly', label: 'Every month' },
  ];
  protected readonly repeat = signal('never');
  protected readonly repeatOpen = signal(false);

  /** Usage: what counts toward a reward (the loyalty rhythm's choice). */
  protected readonly counts: readonly UiChoiceOption[] = [
    { id: 'any', label: 'Any completed visit' },
    { id: 'services', label: 'A visit with chosen services' },
  ];
  protected readonly count = signal('any');
  protected readonly countOpen = signal(false);
  protected readonly rowRepeat = signal('weekly');
  protected readonly rowRepeatOpen = signal(false);
  protected readonly repeatLabel = computed(() =>
    labelOf(this.repeats, this.repeat()),
  );

  /** Disabled: whose prices a new member copies, held while the sheet saves. */
  protected readonly copyFrom: readonly UiChoiceOption[] = [
    { id: '', label: 'Nobody' },
    ...TEAM.slice(0, 2),
  ];
  protected readonly copy = signal('');
  protected readonly copyOpen = signal(false);
  protected readonly saving = signal(true);

  /** As a row's label: how the row's value is entered. */
  protected readonly timings: readonly UiChoiceOption[] = [
    { id: 'duration', label: 'Duration' },
    { id: 'end', label: 'End' },
  ];
  protected readonly timing = signal('duration');
  protected readonly timingOpen = signal(false);

  /** People: `avatarSrc`, even `null`, leads a row with a portrait. */
  protected readonly barbers: readonly UiChoiceOption[] = [
    {
      id: ALL,
      label: 'All barbers',
      icon: 'booking.anyBarber',
      avatarSrc: null,
    },
    { id: 'ivan', label: 'Ivan Petrov', avatarSrc: null },
    { id: 'georgi', label: 'Georgi Dimov', avatarSrc: null },
    { id: 'martin', label: 'Martin Kolev', avatarSrc: null, disabled: true },
  ];
  protected readonly barber = signal(ALL);
  protected readonly barberOpen = signal(false);
  protected readonly barberLabel = computed(() =>
    labelOf(this.barbers, this.barber()),
  );

  /** Glyphs: the schedule's four readings, and an action under them. */
  protected readonly views: readonly UiChoiceOption[] = [
    { id: 'agenda', label: 'List', icon: 'calendar.viewAgenda' },
    { id: 'day', label: 'Day', icon: 'calendar.viewDay' },
    { id: 'three-day', label: '3 days', icon: 'calendar.viewThreeDay' },
    { id: 'week', label: 'Week', icon: 'calendar.viewWeek' },
  ];
  protected readonly view = signal('day');
  protected readonly viewOpen = signal(false);
  protected readonly viewLabel = computed(() =>
    labelOf(this.views, this.view()),
  );
  protected readonly viewIcon = computed(
    () =>
      this.views.find((option) => option.id === this.view())?.icon ??
      'calendar.viewDay',
  );
  protected readonly settingsOpened = signal(0);

  /** A second line: the kinds of discount, each said in a sentence. */
  protected readonly kinds: readonly UiChoiceOption[] = [
    { id: 'promo', label: 'Promo code', description: 'The shop’s codes' },
    {
      id: 'coupon',
      label: 'Voucher / Coupon',
      description: 'A voucher’s or coupon’s code, typed or scanned',
    },
    {
      id: 'percent',
      label: 'Percent',
      description: 'Discount on the whole visit',
    },
    {
      id: 'amount',
      label: 'Amount',
      description: 'Discount on the whole visit',
    },
  ];
  protected readonly kind = signal('promo');
  protected readonly kindOpen = signal(false);
  protected readonly kindLabel = computed(() =>
    labelOf(this.kinds, this.kind()),
  );

  /** A figure: each share with what it takes off a bill of 28,00 €. */
  protected readonly shares: readonly UiChoiceOption[] = [
    { id: '5', label: '5%', detail: '€1.40' },
    { id: '10', label: '10%', detail: '€2.80' },
    { id: '15', label: '15%', detail: '€4.20' },
    { id: '20', label: '20%', detail: '€5.60' },
  ];
  protected readonly share = signal('10');
  protected readonly shareOpen = signal(false);
  protected readonly shareLabel = computed(() =>
    labelOf(this.shares, this.share()),
  );

  /** Sections: one choice out of two captioned runs. */
  protected readonly scopes: readonly UiChoiceOption[] = [
    ...SHOPS.map((shop) => ({ ...shop, group: 'Shops' })),
    ...TEAM.map((barber) => ({ ...barber, group: 'Team' })),
  ];
  protected readonly scope = signal('center');
  protected readonly scopeOpen = signal(false);
  protected readonly scopeLabel = computed(() =>
    labelOf(this.scopes, this.scope()),
  );

  /** A filter: two submenus of tick boxes, both in force at once. */
  protected readonly shopsTicked = signal<readonly string[]>([]);
  protected readonly teamTicked = signal<readonly string[]>([]);
  protected readonly filterOpen = signal(false);
  protected readonly filters = computed<readonly UiChoiceOption[]>(() => {
    const shops = this.shopsTicked();
    const team = this.teamTicked();
    return [
      {
        id: 'shops',
        label: 'Shops',
        description: this.valueOf(SHOPS, shops, 'shops'),
        icon: 'location.shop',
        avatarSrc: null,
        childrenTitle: 'Shops',
        children: [
          {
            id: ALL,
            label: 'All shops',
            icon: 'location.shop',
            avatarSrc: null,
            all: true,
            checked: shops.length === 0,
          },
          ...SHOPS.map((shop) => ({
            ...shop,
            checked: shops.includes(shop.id),
          })),
        ],
      },
      {
        id: 'team',
        label: 'Team',
        description: this.valueOf(TEAM, team, 'barbers'),
        icon: 'nav.team',
        avatarSrc: null,
        childrenTitle: 'Team',
        children: [
          {
            id: ALL,
            label: 'Whole team',
            icon: 'nav.team',
            avatarSrc: null,
            all: true,
            checked: team.length === 0,
          },
          ...TEAM.map((barber) => ({
            ...barber,
            checked: team.includes(barber.id),
          })),
        ],
      },
    ];
  });

  /** Your own leading content: the same people, drawn by the page. */
  protected readonly face = signal('ivan');
  protected readonly faceOpen = signal(false);
  protected readonly faceLabel = computed(() =>
    labelOf(this.barbers, this.face()),
  );

  protected toggleFilter(toggle: UiChoiceToggle): void {
    const ticked = toggle.row === 'shops' ? this.shopsTicked : this.teamTicked;
    ticked.update((ids) => flipped(ids, toggle.id));
  }

  /** A submenu row's value: «All», the one name, or a count. */
  private valueOf(
    options: readonly UiChoiceOption[],
    ticked: readonly string[],
    noun: string,
  ): string {
    if (ticked.length === 0) return 'All';
    if (ticked.length === 1) return labelOf(options, ticked[0] ?? '');
    return `${ticked.length} ${noun}`;
  }
}
