import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import {
  type UiChoiceOption,
  UiChoiceMenu,
  type UiChoiceTile,
  UiChoiceTiles,
  UiDateRow,
  UiSwitch,
} from '@creativo/ui/selection-and-input';
import {
  UiModalSheet,
  UI_SHEET_HEADLINE,
  UiSheetActionBar,
  UiSheetHeader,
} from '@creativo/ui/presentation';
import { UiProgressRing } from '@creativo/ui/status';
import {
  UiHeaderProminenceDirective,
  UiIcon,
  type UiIconName,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiRevealDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiConfetti } from '@creativo/ui/patterns';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { ScPage } from '@creativo/showcase/shared/page';

/*
 * REFER A FRIEND, COMPOSED: a prototype pass with design-system elements
 * only, as «Екип» had. Two cards on the client's Home and the one sheet both
 * open: how it works before anyone is invited, and what a friend still has
 * to do after.
 *
 * The people are samples. The three steps are the domain's: a referral
 * counts when the friend comes to their first visit
 * (`client.referrals.completed`). The points are the seed catalogue's: 30
 * for the first friend brought, 20 for a newcomer's first visit.
 *
 * THE REWARD IS TOLD ONE OF THREE WAYS, and the shop chooses which: the exact
 * reward, only the best one it may be, or nothing until it is opened. The
 * second and the third are drawn from the same list of prizes and opened in
 * the same sheet; they differ only in what is said beforehand. The rules
 * behind it are `docs/design-research/referral-rewards-design.md`.
 *
 * A friend is on the card only once they have accepted: a shared link says
 * nothing about who received it, so there is no «sent» state to draw.
 */

/** How the shop tells the inviter's reward before it is theirs. */
const RewardMode = {
  /** The exact reward: «30 точки». */
  Exact: 'EXACT',
  /** The best it may be: «До 20 €». */
  UpTo: 'UP_TO',
  /** Nothing but that there is one. */
  Surprise: 'SURPRISE',
} as const;
type RewardMode = (typeof RewardMode)[keyof typeof RewardMode];

/** One prize on the shop's list. */
interface Prize {
  readonly id: string;
  /** What it is, on the sheet and on the shop's list. */
  readonly title: string;
  /** The one line under it: where it is now, or until when. */
  readonly line: string;
  /** What stands in the ring: the figure, or a glyph where there is none. */
  readonly figure: string | null;
  readonly glyph: UiIconName;
  /** The friend's row, once the prize is opened. */
  readonly won: string;
  /** How often it comes up, in the shop's words. */
  readonly chance: string;
}

/** How many of the three steps a friend has done. */
type StepsDone = 1 | 2 | 3;

/** One friend who accepted the invitation. */
interface Friend {
  readonly id: string;
  /** The first name only, and never a photo: all the inviter is shown. */
  readonly name: string;
  readonly done: StepsDone;
}

/** One step of the way, as the sheet lists it. */
interface Step {
  readonly id: string;
  readonly label: string;
  readonly glyph: UiIconName;
  /** The step the friend is on now. */
  readonly next: boolean;
}

/** What the live sheet holds. */
const SheetFace = {
  Steps: 'STEPS',
  /** The reward is there and still closed. */
  Sealed: 'SEALED',
  /** The reward, seen. */
  Opened: 'OPENED',
} as const;

/** What the sheet says, for one friend or for nobody yet. */
interface StepsSheet {
  readonly sheetFace: typeof SheetFace.Steps;
  readonly id: string;
  readonly title: string;
  readonly lede: string;
  /** Whose way it is; `null` explains the way before anyone is on it. */
  readonly friend: Friend | null;
  readonly steps: readonly Step[];
  readonly yourReward: string;
  readonly friendReward: string;
  /** What «Наградата» owes the reader beside the two figures. */
  readonly rewardNote: string | null;
  /** The one thing the inviter can do now; `null` when it is only waiting. */
  readonly action: string | null;
}

/** The gift, closed or opened. */
interface GiftSheet {
  readonly sheetFace: typeof SheetFace.Sealed | typeof SheetFace.Opened;
  readonly id: string;
  readonly title: string;
  readonly lede: string;
  readonly prize: Prize | null;
  readonly action: string;
}

type ReferralSheet = StepsSheet | GiftSheet;

/** A Home with friends on it. */
interface FriendsHome {
  readonly id: string;
  readonly mode: RewardMode;
  /** At most three: a gift to open first, then whoever is closest, then done. */
  readonly friends: readonly Friend[];
  /** There are others past these three. */
  readonly more: boolean;
  readonly caption: string;
}

const PITCHES: Readonly<Record<RewardMode, string>> = {
  EXACT: '30 точки за теб и 20 за приятеля ти, щом дойде за първи път.',
  UP_TO:
    'Награда до 20 € за теб и 20 точки за приятеля ти, щом дойде за първи път.',
  SURPRISE:
    'Изненада за теб и 20 точки за приятеля ти, щом дойде за първи път.',
};

const YOUR_REWARDS: Readonly<Record<RewardMode, string>> = {
  EXACT: '30 точки',
  UP_TO: 'До 20 €',
  SURPRISE: 'Изненада',
};

/** What a reward not known yet may turn out to be. */
const PRIZE_KINDS =
  'Твоята награда може да е ваучер, отстъпка, точки или значка.';

const REWARD_NOTES: Readonly<Record<RewardMode, string | null>> = {
  EXACT: null,
  UP_TO: PRIZE_KINDS,
  SURPRISE: PRIZE_KINDS,
};

const PRIZES: readonly Prize[] = [
  {
    id: 'voucher',
    title: 'Ваучер за 20 €',
    line: 'Важи до 22 юни 2027.',
    figure: '20 €',
    glyph: 'promo.voucher',
    won: 'Ваучер за 20 €',
    chance: 'rarely',
  },
  {
    id: 'points',
    title: '50 точки',
    line: 'Вече са при твоите точки.',
    figure: '+50',
    glyph: 'loyalty.points',
    won: '+50 точки',
    chance: 'often',
  },
  {
    id: 'discount',
    title: '20% отстъпка',
    line: 'За следващото ти посещение.',
    figure: '−20%',
    glyph: 'promo.percent',
    won: '20% отстъпка',
    chance: 'sometimes',
  },
  {
    id: 'badge',
    title: 'Значка «Добра дума»',
    line: 'Вече е при значките ти.',
    figure: null,
    glyph: 'loyalty.badge.handshake',
    won: 'Нова значка',
    chance: 'rarely',
  },
];

const STEPS = [
  { id: 'accept', label: 'Приема поканата и си прави профил' },
  { id: 'book', label: 'Запазва първия си час' },
  { id: 'visit', label: 'Идва на посещението' },
] as const;

/** The line under a friend's name: only what is still ahead. */
const ROW_LINES: Readonly<Record<StepsDone, string>> = {
  1: 'Остава да запази час',
  2: 'Остава първото посещение',
  3: 'Готово',
};

const SHEET_LEDES: Readonly<Record<StepsDone, string>> = {
  1: 'Вече има профил. Остава да запази час и да дойде.',
  2: 'Часът е запазен. Следва посещението.',
  3: 'Първото посещение мина. Точките са при вас.',
};

const MARTIN: Friend = { id: 'martin', name: 'Мартин', done: 2 };
const VIKTOR: Friend = { id: 'viktor', name: 'Виктор', done: 1 };
const ELENA: Friend = { id: 'elena', name: 'Елена', done: 3 };

function stepsOf(done: 0 | StepsDone): readonly Step[] {
  return STEPS.map((step, index) => ({
    ...step,
    glyph: index < done ? 'checklist.complete' : 'checklist.pending',
    next: done > 0 && index === done,
  }));
}

function howItWorks(mode: RewardMode): StepsSheet {
  return {
    sheetFace: SheetFace.Steps,
    id: `how-${mode.toLowerCase()}`,
    title: 'Как става',
    lede: 'Сподели линка си. Останалото е при приятеля ти.',
    friend: null,
    steps: stepsOf(0),
    yourReward: YOUR_REWARDS[mode],
    friendReward: 'За приятеля ти',
    rewardNote: REWARD_NOTES[mode],
    action: 'Сподели покана',
  };
}

function sheetOf(
  friend: Friend,
  mode: RewardMode,
  won: Prize | null,
): StepsSheet {
  return {
    sheetFace: SheetFace.Steps,
    id: friend.id,
    title: friend.name,
    lede: SHEET_LEDES[friend.done],
    friend,
    steps: stepsOf(friend.done),
    yourReward: won?.title ?? YOUR_REWARDS[mode],
    friendReward: `За ${friend.name}`,
    rewardNote: won === null ? REWARD_NOTES[mode] : null,
    // Once the visit is booked there is nothing to remind anyone of.
    action: friend.done === 1 ? 'Напомни' : null,
  };
}

function sealedFor(friend: Friend): GiftSheet {
  return {
    sheetFace: SheetFace.Sealed,
    id: 'sealed',
    title: `${friend.name} дойде`,
    lede: 'Наградата ти е готова.',
    prize: null,
    action: 'Отвори',
  };
}

function openedOf(prize: Prize): GiftSheet {
  return {
    sheetFace: SheetFace.Opened,
    id: `opened-${prize.id}`,
    title: prize.title,
    lede: prize.line,
    prize,
    action: 'Готово',
  };
}

@Component({
  selector: 'sc-referral-composition-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    ScPage,
    UiAvatar,
    UiButton,
    UiCard,
    UiChoiceMenu,
    UiChoiceTiles,
    UiConfetti,
    UiDateRow,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiProgressRing,
    UiRevealDirective,
    UiSectionFooter,
    UiSectionHeader,
    UiSheetActionBar,
    UiSheetHeader,
    UiStack,
    UiSwitch,
    UiTextDirective,
    ...UI_SHEET_HEADLINE,
  ],
  templateUrl: './referral.page.html',
  styleUrl: './referral.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReferralCompositionPage {
  protected readonly SheetFace = SheetFace;
  protected readonly RewardMode = RewardMode;

  /** The samples' language: the setting's dates follow it. */
  protected readonly samples = inject(SampleLanguage);

  /** The card, each way the reward can be told. */
  protected readonly invites: readonly {
    readonly mode: RewardMode;
    readonly id: string;
    readonly caption: string;
  }[] = [
    {
      mode: RewardMode.Exact,
      id: 'exact',
      caption: 'Exact, on Home: the reward is known',
    },
    {
      mode: RewardMode.UpTo,
      id: 'up-to',
      caption: 'Up to: only the best one is known',
    },
    {
      mode: RewardMode.Surprise,
      id: 'surprise',
      caption: 'Surprise: nothing is known until it is opened',
    },
  ];

  /** The steps before anyone is on them. */
  protected readonly how = howItWorks(RewardMode.Surprise);

  /** Home with one friend on the way, with one at every step, and the same
      three where the reward is a surprise. */
  protected readonly homes: readonly FriendsHome[] = [
    {
      id: 'one',
      mode: RewardMode.Exact,
      friends: [MARTIN],
      more: false,
      caption: 'Home, one friend on the way',
    },
    {
      id: 'many',
      mode: RewardMode.Exact,
      friends: [MARTIN, VIKTOR, ELENA],
      more: true,
      caption: 'Home, three of five friends, one at every step',
    },
    {
      id: 'gift',
      mode: RewardMode.Surprise,
      friends: [ELENA, MARTIN, VIKTOR],
      more: false,
      caption: 'The same with a surprise: Elena’s is ready to open',
    },
  ];

  /** The same sheet at each of the three states a friend can be in. */
  protected readonly friendSheets: readonly StepsSheet[] = [
    VIKTOR,
    MARTIN,
    ELENA,
  ].map((friend) => sheetOf(friend, RewardMode.Exact, null));

  /** The gift closed, then each prize it can turn out to be. */
  protected readonly giftSheets: readonly GiftSheet[] = [
    sealedFor(ELENA),
    ...PRIZES.map(openedOf),
  ];

  /** The prize Elena's visit brought, once opened. */
  protected readonly won = signal<Prize | null>(null);
  /** The next one to come out: a sample takes them in turn, never by chance. */
  private readonly turn = signal(0);

  /** The live sheet: what it holds stays while it leaves. */
  protected readonly presented = signal<ReferralSheet>(
    howItWorks(RewardMode.Exact),
  );
  protected readonly sheetOpen = signal(false);
  protected readonly sheetClosing = signal(false);

  /* ── the shop's setting ────────────────────────────────────────────── */

  protected readonly invitesOn = signal(true);
  protected readonly mode = signal<RewardMode>(RewardMode.Surprise);
  protected readonly modeTiles: readonly UiChoiceTile[] = [
    { id: RewardMode.Exact, label: '30 точки', detail: 'точна' },
    { id: RewardMode.UpTo, label: 'До 20 €', detail: 'най-много' },
    { id: RewardMode.Surprise, label: 'Изненада', detail: 'до отварянето' },
  ];
  protected readonly prizes = PRIZES;
  protected readonly chanceOptions: readonly UiChoiceOption[] = [
    { id: 'often', label: 'Често' },
    { id: 'sometimes', label: 'Понякога' },
    { id: 'rarely', label: 'Рядко' },
  ];
  private readonly chances = signal<Readonly<Record<string, string>>>(
    Object.fromEntries(PRIZES.map((prize) => [prize.id, prize.chance])),
  );
  protected readonly whenOptions: readonly UiChoiceOption[] = [
    { id: 'always', label: 'Винаги' },
    { id: 'period', label: 'За период' },
  ];
  protected readonly when = signal('period');
  /** A fixed today, so the months open the same on every visit. */
  protected readonly today = LocalDate.fromEpochDay(
    LocalDate.epochDayOf(2026, 12, 22),
  );
  protected readonly from = signal<LocalDate | null>(
    LocalDate.fromEpochDay(LocalDate.epochDayOf(2027, 1, 1)),
  );
  protected readonly until = signal<LocalDate | null>(
    LocalDate.fromEpochDay(LocalDate.epochDayOf(2027, 1, 31)),
  );
  protected readonly openMenu = signal<string | null>(null);
  /** A list of prizes is asked for only where one is drawn. */
  protected readonly drawn = computed(() => this.mode() !== RewardMode.Exact);

  protected pitch(mode: RewardMode): string {
    return PITCHES[mode];
  }

  /** Whether the friend's reward waits to be opened. */
  protected sealed(friend: Friend, mode: RewardMode): boolean {
    return (
      friend.done === 3 && mode !== RewardMode.Exact && this.won() === null
    );
  }

  /**
   * The line under the name: what is still ahead, then what came of it. An
   * opened prize is said here, not at the row's end: «Ваучер за 20 €» beside
   * a name leaves the name no room on a narrow phone.
   */
  protected rowLine(friend: Friend, mode: RewardMode): string {
    if (this.sealed(friend, mode)) return 'Наградата те чака';
    if (friend.done === 3 && mode !== RewardMode.Exact) {
      return this.won()?.won ?? ROW_LINES[friend.done];
    }
    return ROW_LINES[friend.done];
  }

  protected explain(mode: RewardMode): void {
    this.present(howItWorks(mode));
  }

  protected follow(friend: Friend, mode: RewardMode): void {
    this.present(
      this.sealed(friend, mode)
        ? sealedFor(friend)
        : sheetOf(
            friend,
            mode,
            mode === RewardMode.Exact || friend.done !== 3 ? null : this.won(),
          ),
    );
  }

  /** The sheet's one button: it opens the gift, else it is done here. */
  protected act(): void {
    if (this.presented().sheetFace !== SheetFace.Sealed) {
      this.requestClose();
      return;
    }
    const prize = PRIZES[this.turn() % PRIZES.length] as Prize;
    this.turn.update((turn) => turn + 1);
    this.won.set(prize);
    this.presented.set(openedOf(prize));
  }

  /** For the reader of this page: the gift again, with the next prize in it. */
  protected sealAgain(): void {
    this.won.set(null);
  }

  protected chanceOf(prize: Prize): string {
    return this.chances()[prize.id] ?? prize.chance;
  }

  protected pickChance(prize: Prize, chance: string): void {
    this.chances.update((chances) => ({ ...chances, [prize.id]: chance }));
  }

  protected pickMode(id: string): void {
    this.mode.set(id as RewardMode);
  }

  protected requestClose(): void {
    if (!this.sheetOpen()) return;
    this.sheetOpen.set(false);
    this.sheetClosing.set(true);
  }

  protected finishClose(): void {
    this.sheetClosing.set(false);
  }

  private present(sheet: ReferralSheet): void {
    this.presented.set(sheet);
    this.sheetClosing.set(false);
    this.sheetOpen.set(true);
  }
}
