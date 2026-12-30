import { PrepaidDesk } from '../prepaid/prepaid';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import type { ClientPrivacyCall } from '@creativo/domains/governance/components';
import type { VisitLeg } from '@creativo/domains/customers/components';
import type {
  BarberId,
  CouponGrantId,
  CustomerId,
} from '@creativo/domains/foundation/primitives';
import { VisitCard } from '@creativo/features/visit-browser';
import { UiBadge, UiProgressView, UiSkeleton } from '@creativo/ui/status';
import {
  UiButton,
  UiQuickAction,
  UiQuickActions,
} from '@creativo/ui/menus-and-actions';
import { UiAvatar, UiMediaCard } from '@creativo/ui/content';
import { UiCheckList, UiPersonTile } from '@creativo/ui/selection-and-input';
import {
  UiFlow,
  UiGrid,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiRadiusDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
} from '@creativo/ui/foundations';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  UiAlert,
  UI_SHEET_HEADLINE,
  UiNotice,
} from '@creativo/ui/presentation';
import { UiCouponCard } from '@creativo/ui/loyalty';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import { BirthdayCard } from '../birthday-card/birthday-card';
import { GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import { ClientCardRegion, type WalletAnchor } from '../client-card.contracts';
import { partedAtJoints } from '../client-card.format';
import { ClientCardStore } from '../client-card.store';
import {
  type ClientPhotoVm,
  ErasureAlertAnswer,
  type LinePart,
  QuickActionId,
} from '../client-pages.vm';
import { LoadState } from '@creativo/shared/view-state';
import { LoyaltyGlance } from '../loyalty-glance/loyalty-glance';
import { MedalsGlance } from '../medals-glance/medals-glance';
import { regularSheetWidth } from '../sheet-width';
import { formatCount } from '@creativo/ui/foundations/formatting';

/** A module of the glance that reads data of its own, and can fail on its own. */
type GlanceModule = Exclude<
  ClientCardRegion,
  | typeof ClientCardRegion.Profile
  | typeof ClientCardRegion.History
  | typeof ClientCardRegion.Vouchers
  | typeof ClientCardRegion.Activity
>;

/** The photo grid: ONE row of three on a phone, two rows of five in the ≥ 761 dialog (§2.1.3 I1). */
const PHOTO_COLUMNS = { compact: 3, regular: 5 } as const;
const PHOTO_ROWS = { compact: 1, regular: 2 } as const;

/**
 * The placeholders' geometry (§2.1.5 Loading): each module one block shaped
 * like what lands in it, so the page never jumps when the reads answer.
 * The heights are the DS pieces' own, measured at 390 (D4-5, V1, §2.1.3).
 */
const PLACEHOLDER = {
  /** E — a ticket without a figure (124). */
  ticket: 'calc(var(--sys-space-unit) * 31)',
  /** H — one visit card: label, services, facts (117). */
  visitCard: 'calc(var(--sys-space-unit) * 29.25)',
  /** F — the loyalty card: figure, sentence, holdings (128). */
  loyaltyCard: 'calc(var(--sys-space-unit) * 32)',
  /** G — the medals card: three large medals, the cue, the records line (214). */
  medalsCard: 'calc(var(--sys-space-unit) * 53.5)',
  /** The count or «Всички» a heading's action will read. */
  actionWidth: 'calc(var(--sys-space-unit) * 10)',
  actionHeight: 'calc(var(--sys-space-unit) * 5)',
} as const;

/**
 * THE GLANCE PAGE «client» (client-card-revision-3 §2.1) — who the person
 * is, how to reach them, the reward to use now, what was done last time
 * and what comes next, then their loyalty, their achievements and their
 * past cuts, and the one way to take them off the visit. The barber's
 * three-second questions, in that order.
 *
 * THE HEAD is a centred HERO (R2-C): the face at 112 in a ring box of 128
 * that rises 37 into the bar's row, the tier as a white plate on the ring's
 * rim and the ring itself the progress to the next tier (a paused client's
 * warning ring takes its place), the name as the page's one `h2`
 * (`uiSheetLargeTitle`, `title` 28/700 — the only 28 on the page), one
 * quiet line 4 under it whose facts are primary ink. The ring and the plate
 * are the headline's and `aria-hidden`; a visually hidden span says them in
 * words after the line.
 *
 * EVERY MODULE is a heading over a WHITE ELEVATED surface (R2-E), 32
 * apart: the birthday as a solid band — the page's ONE orange slab — before
 * the verbs; the verbs as round discs with their word under them, the
 * repeat verb promoted; the ready reward as a white ticket wearing the
 * decorative pill; the visits as the `/account` card, one shape and one
 * order for the last visit, the next one and a waiting request; the
 * loyalty as ONE card and ONE button to the wallet; the medals as three
 * named rings in a grid with the cue and the records line; the photos as a
 * grid of three, never a rail; one list group, the exits. After them, for
 * the shop's admin only, a second group: the person's data (L), whose
 * «Изтегли данните» saves the bundle the server answers as a file, and
 * whose «Изтрий личните данни» asks ONE alert, worded with the server's
 * census, before the store erases exactly the record it previewed.
 *
 * A module is ABSENT when its slice is (a flag off, no account, a guest,
 * nothing to show); while its read runs it holds a placeholder shaped like
 * its content; when its read fails its heading stays over one compact
 * «Опитай пак» notice — two or more failures fold into one notice under
 * the head. A failed profile is the whole card's failure: the head, one
 * notice, the verbs and the exits.
 *
 * The page computes nothing: the store's `hero`, `overview` and `privacy`
 * are already worded. It writes nothing either — every act is an output the
 * visit editor turns into a push, a draft change or a pop, except the
 * admin's export, which the store asks the server for and this page saves,
 * and the admin's erasure and roles change, which the store carries out.
 */
@Component({
  selector: 'lib-client-card',
  imports: [
    PrepaidDesk,
    BirthdayCard,
    LoyaltyGlance,
    MedalsGlance,
    NgTemplateOutlet,
    UI_SHEET_HEADLINE,
    UiAlert,
    UiAvatar,
    UiBadge,
    UiButton,
    UiCouponCard,
    UiFlow,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiGrid,
    UiCheckList,
    UiPersonTile,
    UiIcon,
    UiInteractiveDirective,
    UiListGroup,
    UiListRow,
    UiMediaCard,
    UiNotice,
    UiQuickAction,
    UiQuickActions,
    UiRadiusDirective,
    UiProgressView,
    UiSectionFooter,
    UiSectionHeader,
    UiSkeleton,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
    UiWeightDirective,
    VisitCard,
  ],
  templateUrl: './client-card.html',
  styleUrls: ['../fact-line.css', './client-card.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'client-card',
    '[attr.data-sheet-width]': "wide() ? 'regular' : 'compact'",
  },
})
export class ClientCard {
  /** The `h2`'s id: the sheet's page container is labelled by it. */
  readonly titleId = input.required<string>();
  /** Only a host without a visit can start a new one for this person. */
  readonly canBook = input(false);
  readonly book = output<void>();

  /** Where each module's read stands, for the template's switches. */
  protected readonly LoadState = LoadState;
  /** The glance's regions, for the template's headings and retries. */
  protected readonly ClientCardRegion = ClientCardRegion;
  /** The quick actions' ids, for the template's «Повтори» switch. */
  protected readonly QuickActionId = QuickActionId;

  /** The loyalty card and «Всички»: the wallet at its top (`null`). The anchors stay for the editor's binding. */
  readonly openLoyalty = output<WalletAnchor | null>();
  /** «38 ›»: the achievements collection. */
  readonly openAchievements = output<void>();
  /** A medal of the card: its family's detail (the series id). */
  readonly openMedal = output<string>();
  /** The records line: «Рекорди». */
  readonly openRecords = output<void>();
  /** «23 ›»: the history. */
  readonly openHistory = output<void>();
  /** A past cut, from the grid or the last visit's thumbs (the photo id). */
  readonly openPhoto = output<string>();
  /** A ticket's «Използвай» (the reward's, the birthday gift's): the sheet puts that grant on the bill and opens the discount page on it. */
  readonly openReward = output<CouponGrantId>();
  /** An applied ticket's «Премахни»: the sheet takes that grant off the bill, as the discount page's card does. */
  readonly removeReward = output<CouponGrantId>();
  /** «Повтори»: the last visit's services, for the draft. */
  readonly repeatLast = output<readonly VisitLeg[]>();
  /** «Махни от посещението». */
  readonly removeClient = output<void>();

  private readonly store = inject(ClientCardStore);
  protected readonly prepaidTarget = inject(GATEWAY_PORTS, { optional: true })
    ? this.store.prepaidTarget
    : null;
  protected readonly words = this.store.words;
  protected readonly hero = this.store.hero;
  protected readonly overview = this.store.overview;
  /** L — the admin's privacy block; `null` is no block. */
  protected readonly privacy = this.store.privacy;
  /** L — the erasure's rows and its ONE alert; `null` is none. */
  protected readonly erasure = this.store.erasure;
  /** «Роли» — the admin's roles block; `null` is no block. */
  protected readonly roles = this.store.roles;
  /** «Снимки от посещенията» — the client's photo consent and its one act; `null` is no group. */
  protected readonly photoConsent = this.store.photoConsent;
  protected readonly setPhotoConsent = this.store.setPhotoConsent;
  protected readonly online = this.store.online;

  protected readonly placeholder = PLACEHOLDER;

  /** The ≥ 761 centred dialog: two cards to a row, five photos to a row. */
  protected readonly wide = regularSheetWidth();

  /**
   * A5 — the quiet line as a reader hears it: the sentence, its joints
   * and all («Клиент от март 2025 г. · идва през 4 седмици»).
   */
  protected readonly lineName = computed(() => {
    const line = this.hero().line;
    return line === null ? null : line.map((part) => part.text).join('');
  });

  /**
   * A5 — the line as the page draws it: its FACTS, each as its runs,
   * parted at the presenter's joints (`fact-line.css` draws the dots, and
   * only between two facts on one line): «Клиент от **март 2025 г.**» ·
   * «идва през **4 седмици**».
   */
  protected readonly facts = computed(
    (): readonly (readonly LinePart[])[] | null => {
      const line = this.hero().line;
      return line === null ? null : partedAtJoints(line);
    },
  );

  /** A2 — the paused client's WARNING ring on the face; it wins over the tier's arc. */
  protected readonly mediaTone = computed(() =>
    this.hero().paused ? ('warning' as const) : null,
  );

  /** A2 — the tier ring: progress to the next tier; `null` keeps the box and draws none. */
  protected readonly ringValue = computed(
    () => this.hero().tier?.progress ?? null,
  );

  /** S7: `users/{uid}` did not load — the head, one notice, the verbs and the exits. */
  protected readonly profileFailed = computed(() =>
    this.overview().failed.includes(ClientCardRegion.Profile),
  );

  /** The modules whose read failed. */
  private readonly failedModules = computed(() =>
    this.overview().failed.filter(
      (region): region is GlanceModule =>
        region !== ClientCardRegion.Profile &&
        region !== ClientCardRegion.History &&
        region !== ClientCardRegion.Vouchers &&
        region !== ClientCardRegion.Activity,
    ),
  );

  /** Two or more failed: one notice under the head, headings alone in the modules. */
  protected readonly failuresFolded = computed(
    () => this.failedModules().length >= 2,
  );

  /** H0 — «23 ›» and the sentence it is named by; `null` until the module is ready. */
  protected readonly visitsAction = computed(() => {
    const slice = this.overview().visits;
    const words = this.words();
    if (slice?.loadState !== LoadState.Ready || words === null) {
      return null;
    }
    const count = slice.data.count;
    return {
      figure: formatCount(count, words.lang),
      name: words.visitsModule.allName(count),
    };
  });

  /** G0 — «38 ›» and its sentence; `null` until the module is ready. */
  protected readonly achievementsAction = computed(() => {
    const slice = this.overview().medals;
    const words = this.words();
    if (slice?.loadState !== LoadState.Ready || words === null) {
      return null;
    }
    const count = slice.data.levelCount;
    return {
      figure: formatCount(count, words.lang),
      name: words.achievements.allName(count),
    };
  });

  /** H — the cards pad `comfortable` on a phone, `regular` where two share a row (V1-7). */
  protected readonly cardPadding = computed(() =>
    this.wide() ? ('regular' as const) : ('comfortable' as const),
  );

  /** I1 — three columns on a phone, five in the dialog. */
  protected readonly photoColumns = computed(() =>
    this.wide() ? PHOTO_COLUMNS.regular : PHOTO_COLUMNS.compact,
  );

  /** I1 — the newest cuts that fill the grid's rows: three on a phone, ten in the dialog. */
  protected readonly shownPhotos = computed((): readonly ClientPhotoVm[] => {
    const photos = this.overview().photos;
    if (photos?.loadState !== LoadState.Ready) return [];
    const rows = this.wide() ? PHOTO_ROWS.regular : PHOTO_ROWS.compact;
    return photos.data.slice(0, this.photoColumns() * rows);
  });

  /** I1 while the grid reads: one row of tiles in the grid's own frame. */
  protected readonly photoPlaceholders = computed(() =>
    Array.from({ length: this.photoColumns() }, (_, index) => index),
  );

  /** A module heading's id, unique per page (the title's id leads it). */
  protected headingId(module: GlanceModule): string {
    return `${this.titleId()}-${module}`;
  }

  /** «Опитай пак» under one module. */
  protected retry(region: ClientCardRegion): void {
    this.store.retry(region);
  }

  /** L «Изтегли данните»: the store asks for the bundle; a bundle that came back is saved. */
  protected async exportData(): Promise<void> {
    const answer = await this.store.exportData();
    if (answer !== null) this.save(answer);
  }

  /**
   * The bundle as a file, byte for byte as the server decided it, named by
   * the record's id — no clock and no zone in the name — handed to the
   * app's one file hand-off (`shareOrDownloadFile`): the share sheet where
   * the device takes files, else a download.
   */
  private save(answer: ClientPrivacyCall.Exported): void {
    const blob = new Blob([answer.exportJson], {
      type: 'application/json;charset=utf-8',
    });
    void shareOrDownloadFile(
      `creativo-client-${answer.exportedCustomerId}.json`,
      blob,
    );
  }

  /** L «Изтрий личните данни»: the store previews the card's record; its census opens the alert. */
  protected eraseRecord(): void {
    const customerId = this.store.customerId();
    if (customerId !== null) void this.store.previewErasure(customerId);
  }

  /** L a sibling record's row: its own act — its own preview, alert and id. */
  protected eraseSibling(customerId: CustomerId): void {
    void this.store.previewErasure(customerId);
  }

  /** The alert's answer: «Изтрий» erases the previewed record; «Отказ» drops the act. */
  protected onErasurePick(answer: string): void {
    if (answer === ErasureAlertAnswer.Erase) void this.store.confirmErasure();
    else this.store.dismissErasure();
  }

  /** Escape or the scrim: the safe answer. */
  protected dismissErasure(): void {
    this.store.dismissErasure();
  }

  /** «Роли» a role's row: on ⇄ off in the set Save would send. */
  protected toggleRole(id: string): void {
    const option = this.roles()?.options.find((item) => item.id === id);
    if (option) this.store.toggleRole(option.id);
  }

  /** «Кой бръснар е» a barber record's tile: tick it, or untick the ticked one. */
  protected toggleBarber(barberId: BarberId): void {
    this.store.toggleBarber(barberId);
  }

  /** «Запази ролите»: the store sends the set; its line follows the answer. */
  protected saveRoles(): void {
    void this.store.saveRoles();
  }

  /** «Опитай пак» under the head: every failed module again — or the whole card. */
  protected retryAll(): void {
    if (this.profileFailed()) {
      this.store.retry(ClientCardRegion.Profile);
      return;
    }
    for (const region of this.failedModules()) this.store.retry(region);
  }
}
