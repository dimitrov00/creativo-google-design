import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  ViewEncapsulation,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  LocalDate,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import { LocationScopeSystem } from '@creativo/domains/foundation/systems';
import { TeamSystem } from '@creativo/domains/team/systems';
import { CatalogContentService } from '@creativo/features/catalog-browser';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiCheckList, UiSwitch } from '@creativo/ui/selection-and-input';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';

import { shopRows } from './shops.presenter';
import type { ShopRowVm } from './shops.vm';
import { TeamMemberStore } from '../team-member.store';
import { TeamWording } from '../team-wording.service';

/**
 * «САЛОНИ» — where a barber works (team onboarding D5): every shop, or the
 * ones ticked. «Всички салони» is its own answer, not a list of every
 * shop: it also means any shop added later, as the stored empty list does.
 *
 * The sheet holds a draft and decides nothing. A shop the roster still has
 * hours at keeps its tick (`TeamSystem.rosteredShops`): the hours go first.
 * Whether the draft may be saved is `TeamSystem.setShops`' answer, the rule
 * the server asks, and whether it changes anything is
 * `LocationScopeSystem.sameScope`'s. Mounted while it is open, so every
 * opening starts from the record.
 */
@Component({
  selector: 'lib-member-shops-sheet',
  imports: [
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiListGroup,
    UiSectionFooter,
    UiListRow,
    UiModalSheet,
    UiNotice,
    UiSheetActionBar,
    UiSheetHeadline,
    UiCheckList,
    UiSwitch,
    UiTextDirective,
  ],
  templateUrl: './member-shops-sheet.html',
  styleUrl: '../team-pages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Every selector in the stylesheet is `team-page`-prefixed.
  encapsulation: ViewEncapsulation.None,
})
export class MemberShopsSheet implements OnInit {
  protected readonly store = inject(TeamMemberStore);
  private readonly wording = inject(TeamWording);
  private readonly content = inject(CatalogContentService);

  /** The record the sheet edits. */
  readonly uiBarber = input.required<Barber>();
  /** The shop's today: a roster's versions are still in force from it on. */
  readonly uiToday = input<LocalDate | null>(null);
  /** The sheet is leaving: its close animation runs. */
  readonly uiClosing = input(false);
  /** ✕, Escape, the scrim — or a save that landed. */
  readonly dismissed = output<void>();
  /** The close animation ended. */
  readonly closeFinished = output<void>();

  /** The catalogue's shops, in its own order. */
  private readonly shops = this.content.locations;
  /** «Всички салони», as drafted. */
  protected readonly everyShop = signal(true);
  /** The shops ticked, as drafted — read while «Всички салони» is off. */
  protected readonly picked = signal<readonly LocationId[]>([]);

  /** The shops the roster still has hours at: their ticks are held. */
  private readonly rostered = computed<readonly LocationId[]>(() => {
    const today = this.uiToday();
    return today === null
      ? []
      : TeamSystem.rosteredShops(this.store.roster(), today);
  });

  /**
   * What «Запази» would send: `[]` for every shop, else the ticked shops in
   * the catalogue's order — `null` while none is ticked, which is no answer.
   */
  private readonly drafted = computed<readonly LocationId[] | null>(() => {
    if (this.everyShop()) return [];
    const picked = this.picked();
    const ticked = this.shops()
      .map((shop) => shop.id)
      .filter((locationId) => picked.includes(locationId));
    return ticked.length === 0 ? null : ticked;
  });

  /** «Всички салони» is off and no shop is ticked yet. */
  protected readonly noneTicked = computed(() => this.drafted() === null);

  /** The record would take the draft, and it changes where they work. */
  protected readonly canSave = computed(() => {
    const drafted = this.drafted();
    const today = this.uiToday();
    if (drafted === null || today === null) return false;
    const barber = this.uiBarber();
    const next = TeamSystem.setShops(
      barber,
      drafted,
      {
        listedShops: this.shops(),
        schedule: this.store.roster(),
        today,
      },
      null,
    );
    return (
      next.ok &&
      !LocationScopeSystem.sameScope(next.value.locationIds, barber.locationIds)
    );
  });

  protected readonly rows = computed<readonly ShopRowVm[]>(() =>
    shopRows({
      shops: this.shops(),
      picked: this.picked(),
      rostered: this.rostered(),
      locale: this.wording.locale(),
    }),
  );

  /** Why the save was refused, in the catalogue's words. */
  protected readonly refusal = computed(() => {
    const error = this.store.refusal();
    return error === null ? null : this.wording.refusalOf(error);
  });

  /**
   * The record as it stands when the sheet opens: read once. A record that
   * works everywhere starts with every shop ticked, so switching «Всички
   * салони» off and taking one tick away is the whole edit.
   */
  ngOnInit(): void {
    const barber = untracked(this.uiBarber);
    const everywhere = LocationScopeSystem.homeOf(barber) === null;
    this.everyShop.set(everywhere);
    this.picked.set(
      everywhere
        ? untracked(this.shops).map((shop) => shop.id)
        : barber.locationIds,
    );
  }

  protected choices(held: string) {
    return this.rows().map((row) => ({
      id: row.locationId,
      label: row.name,
      testId: row.testId,
      disabled: row.held,
      description: row.held ? held : '',
    }));
  }

  /** A shop's tick, turned — unless the roster's hours hold it. */
  protected toggle(id: string): void {
    const row = this.rows().find((row) => row.locationId === id);
    if (!row || row.held || this.store.pending()) return;
    this.picked.update((picked) =>
      picked.includes(row.locationId)
        ? picked.filter((locationId) => locationId !== row.locationId)
        : [...picked, row.locationId],
    );
  }

  protected async save(): Promise<void> {
    const drafted = this.drafted();
    if (drafted === null || !this.canSave() || this.store.pending()) return;
    if (await this.store.saveShops(drafted)) this.dismissed.emit();
  }
}
