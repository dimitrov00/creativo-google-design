import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetLeading } from '@creativo/ui/presentation';
import { UiHeaderProminenceDirective } from '@creativo/ui/foundations';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { AchievementCategoryPage } from '../achievement-category/achievement-category';
import { AchievementDetailPage } from '../achievement-detail/achievement-detail';
import {
  achievementScopeKey,
  achievementScopeOf,
} from '../achievements.presenter';
import { ClientAchievementsPage } from '../client-achievements/client-achievements';
import {
  type AchievementScope,
  type ClientCardContext,
  ClientCardPage,
  type ClientCardSubject,
  type WalletAnchor,
} from '../client-card.contracts';
import { ClientCardStore } from '../client-card.store';
import { ClientCard } from '../client-card/client-card';
import { ClientHistoryPage } from '../client-history/client-history';
import { ClientLedgerPage } from '../client-ledger/client-ledger';
import { ClientLoyaltyPage } from '../client-loyalty/client-loyalty';
import { ClientPhotoPage } from '../client-photo/client-photo';
import { ClientRecordsPage } from '../client-records/client-records';

/** The chip «Постижения» opens on from the card: every family. */
const ALL_MEDALS_CHIP = 'all';

/** How deep the pages go; a push past it replaces the top one, as in the visit editor. */
const MAX_DEPTH = 4;

/** A page pushed over the card, and how to go back to what it was pushed from. */
type SheetPage = {
  readonly clientCardPage: Exclude<
    ClientCardPage,
    typeof ClientCardPage.Client
  >;
  /** The page's own subject: a scope's key, a medal family's id, a photo's id. */
  readonly subjectId: string | null;
  /** The section «Лоялност» opens on; its top once it is come back to. */
  readonly anchor: WalletAnchor | null;
  /** The control that was pressed: where the focus returns. */
  readonly originTestId: string | null;
  readonly returnTo: SheetPage | null;
  readonly returnScrollTop: number;
};

/**
 * THE CLIENT CARD IN A SHEET OF ITS OWN: the card and the pages it pushes,
 * for a host that has a client and no visit (the client list). The visit
 * editor carries the same pages inside its own stack, where they can write
 * to the draft; here nothing can, so what a visit would take is not bound —
 * the context says so (`clientCardWithoutVisit`) and the card offers none.
 *
 * One sheet, one level at a time: ‹ in the bar goes back a page and gives
 * the focus and the scroll back to where they were; the ✕ leaves the client.
 */
@Component({
  selector: 'lib-client-card-sheet',
  imports: [
    AchievementCategoryPage,
    AchievementDetailPage,
    ClientAchievementsPage,
    ClientCard,
    ClientHistoryPage,
    ClientLedgerPage,
    ClientLoyaltyPage,
    ClientPhotoPage,
    ClientRecordsPage,
    TranslocoDirective,
    UiButton,
    UiHeaderProminenceDirective,
    UiLabel,
    UiModalSheet,
    UiSheetLeading,
  ],
  providers: [ClientCardStore],
  templateUrl: './client-card-sheet.html',
  styleUrl: './client-card-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientCardSheet {
  readonly uiSubject = input.required<ClientCardSubject>();
  readonly uiContext = input.required<ClientCardContext>();
  /** The host plays the sheet's exit, and unmounts it on {@link closeFinished}. */
  readonly uiClosing = input(false);
  readonly uiCanBook = input(false);
  readonly book = output<void>();

  /** The ✕, the scrim, Escape or a drag down. */
  readonly dismissed = output<void>();
  readonly closeFinished = output<void>();

  protected readonly store = inject(ClientCardStore);
  private readonly injector = inject(Injector);
  private readonly body =
    viewChild.required<ElementRef<HTMLElement>>('pageBody');

  protected readonly titleId = 'client-card-sheet-title';
  protected readonly ClientCardPage = ClientCardPage;

  /** The page over the card; `null` is the card itself. */
  protected readonly page = signal<SheetPage | null>(null);
  private readonly pageId = computed<ClientCardPage>(
    () => this.page()?.clientCardPage ?? ClientCardPage.Client,
  );

  protected readonly title = computed(
    () =>
      this.store.barTitle(this.pageId(), this.page()?.subjectId ?? null) ??
      this.uiSubject().label,
  );
  /** The wallet and a photo have no large title: the bar names them from rest. */
  protected readonly titleInBar = computed(
    () =>
      this.pageId() === ClientCardPage.ClientLoyalty ||
      this.pageId() === ClientCardPage.Photo,
  );
  protected readonly scope = computed<AchievementScope | null>(() => {
    const page = this.page();
    return page?.clientCardPage === ClientCardPage.AchievementCategory &&
      page.subjectId !== null
      ? achievementScopeOf(page.subjectId)
      : null;
  });

  /** The control last pressed: where the focus returns when the page it opened is left. */
  private pressedTestId: string | null = null;

  constructor() {
    // On the way DOWN (capture): the press is known before the page's own
    // handler pushes, and Safari never focuses a pressed button.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const remember = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      this.pressedTestId =
        (target?.closest('button, a, [role="button"]') ?? target)
          ?.closest('[data-testid]')
          ?.getAttribute('data-testid') ?? null;
    };
    host.addEventListener('click', remember, true);
    inject(DestroyRef).onDestroy(() =>
      host.removeEventListener('click', remember, true),
    );
    effect(() => {
      const subject = this.uiSubject();
      const context = this.uiContext();
      untracked(() => {
        if (this.store.subject()?.id !== subject.id) this.page.set(null);
        this.store.open(subject, context);
      });
    });
  }

  protected openLoyalty(anchor: WalletAnchor | null): void {
    this.push(ClientCardPage.ClientLoyalty, null, anchor);
  }

  protected openAchievements(chip: string = ALL_MEDALS_CHIP): void {
    this.store.setMedalsChip(chip);
    this.push(ClientCardPage.ClientAchievements);
  }

  protected openRecords(): void {
    this.push(ClientCardPage.ClientRecords);
  }

  protected openHistory(): void {
    this.push(ClientCardPage.ClientHistory);
  }

  protected openLedger(): void {
    this.push(ClientCardPage.ClientLedger);
  }

  protected openPhoto(photoId: string): void {
    this.push(ClientCardPage.Photo, photoId);
  }

  protected openMedal(seriesId: string): void {
    this.push(ClientCardPage.AchievementDetail, seriesId);
  }

  protected openScope(scope: AchievementScope): void {
    this.push(ClientCardPage.AchievementCategory, achievementScopeKey(scope));
  }

  /** A related medal takes this one's place: the same way back. */
  protected replaceMedal(seriesId: string): void {
    this.page.update((page) =>
      page === null ? null : { ...page, subjectId: seriesId },
    );
    this.landAtTop();
  }

  protected pop(): void {
    const leaving = this.page();
    if (leaving === null) return;
    const target = leaving.returnTo;
    this.page.set(target === null ? null : { ...target, anchor: null });
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = leaving.returnScrollTop;
        const origin =
          leaving.originTestId === null
            ? null
            : this.body().nativeElement.querySelector<HTMLElement>(
                `[data-testid="${CSS.escape(leaving.originTestId)}"]`,
              );
        (origin ?? this.body().nativeElement).focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private push(
    clientCardPage: SheetPage['clientCardPage'],
    subjectId: string | null = null,
    anchor: WalletAnchor | null = null,
  ): void {
    const under = this.page();
    const next = { clientCardPage, subjectId, anchor };
    this.page.set(
      under !== null && depthOf(under) >= MAX_DEPTH
        ? { ...under, ...next }
        : {
            ...next,
            originTestId: this.pressedTestId,
            returnTo: under,
            returnScrollTop: this.scroller()?.scrollTop ?? 0,
          },
    );
    this.landAtTop();
  }

  /** A new page starts at its top, with the focus on it — unless it took the focus to a section itself. */
  private landAtTop(): void {
    const scroller = this.scroller();
    if (scroller !== null) scroller.scrollTop = 0;
    afterNextRender(
      () => {
        const body = this.body().nativeElement;
        const active = body.ownerDocument.activeElement;
        if (active === body || !body.contains(active)) {
          body.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  private scroller(): HTMLElement | null {
    return this.body().nativeElement.closest<HTMLElement>(
      '.modal-sheet__scroll',
    );
  }
}

/** How many pages stand over the card. */
function depthOf(top: SheetPage): number {
  let depth = 0;
  for (let page: SheetPage | null = top; page !== null; page = page.returnTo) {
    depth += 1;
  }
  return depth;
}
