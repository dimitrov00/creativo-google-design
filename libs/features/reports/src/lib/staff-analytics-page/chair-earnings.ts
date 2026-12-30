import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  type ChairComparison,
  ChairEarningsSystem,
  ChairPeriodSystem,
  type ChairRateInput,
  type ChairTerms,
  CommissionBasis,
  TipPolicy,
} from '@creativo/domains/analytics/systems';
import {
  type BarberId,
  Currency,
  type LocalDate,
  type PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  CatalogWording,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  formatCents,
  formatCount,
  formatDayLong,
} from '@creativo/ui/foundations/formatting';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiNotice } from '@creativo/ui/presentation';
import { UiButton, UiMenuItem } from '@creativo/ui/menus-and-actions';
import { UiChoiceMenu, UiUnitField } from '@creativo/ui/selection-and-input';
import { chairCsv } from './chair-earnings.presenter';

/** Exists only inside the open admin month. No storage, telemetry or network access for trial rates. */
@Component({
  selector: 'lib-chair-earnings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './chair-earnings.html',
  imports: [
    UiNotice,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiMenuItem,
    UiStack,
    UiTextDirective,
    UiUnitField,
  ],
})
export class ChairEarnings {
  readonly today = input.required<LocalDate>();
  readonly lang = input.required<string>();
  readonly report = input.required<TillMonthCall.Report>();
  readonly comparison = input.required<TillMonthCall.Comparison | null>();
  private readonly team = inject(TeamCatalogService);
  private readonly wording = inject(CatalogWording);
  private readonly destroy = inject(DestroyRef);
  protected readonly bases = CommissionBasis;
  protected readonly policies = TipPolicy;
  protected readonly barberMenu = signal(false);
  protected readonly basisMenu = signal(false);
  protected readonly tipsMenu = signal(false);
  protected readonly dateMenu = signal(-1);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  private readonly ids = computed(() =>
    ChairEarningsSystem.barbers(this.report()),
  );
  protected readonly barbers = computed(() =>
    this.ids().map((id) => {
      const barber = this.team.findTeamBarber(id);
      return {
        id,
        label: barber ? this.wording.text(barber.name) : id,
        testId: 'earn-barber-' + id,
        avatarSrc: this.team.findTeamBarberVm(id)?.avatarSrc ?? null,
        reference: this.reference(id),
      };
    }),
  );
  protected readonly barber = linkedSignal(() => this.ids().at(0) ?? null);
  protected readonly soleBarber = computed(() =>
    this.barbers().length === 1 ? this.barbers().at(0) : null,
  );
  private readonly terms = linkedSignal(() =>
    ChairPeriodSystem.blank(this.report()),
  );
  private readonly selected = computed(() =>
    this.terms().find((row) => row.barberId === this.barber()),
  );
  protected readonly basis = computed(
    () => this.selected()?.commissionBasis ?? null,
  );
  protected readonly tips = computed(() => this.selected()?.tipPolicy ?? null);
  protected readonly dates = computed(() =>
    ChairEarningsSystem.dates(this.report().monthStart),
  );
  protected readonly dateOptions = computed(() =>
    this.dates().map((id) => ({
      id,
      label: this.date(id),
      testId: 'earn-date-' + id,
    })),
  );
  protected readonly rates = computed(() => this.selected()?.rates ?? []);
  protected readonly period = computed(() =>
    ChairPeriodSystem.period(this.report(), this.terms(), this.comparison()),
  );
  protected readonly draft = computed(() =>
    this.period().statements.find((item) => item.barberId === this.barber()),
  );
  protected readonly result = linkedSignal({
    source: this.period,
    computation: (): ChairComparison | null => null,
  });
  protected readonly review = linkedSignal({
    source: this.period,
    computation: (): readonly ChairTerms[] | null => null,
  });
  protected readonly replacement = computed(() => {
    const terms = this.review();
    return terms ? ChairPeriodSystem.period(this.report(), terms, null) : null;
  });
  protected readonly problem = linkedSignal({
    source: this.period,
    computation: (): 'badRates' | 'badPay' | 'stale' | null => null,
  });

  protected reference(id: BarberId): string {
    return ChairPeriodSystem.barberColumn(id);
  }
  protected name(id: BarberId): string {
    return this.barbers().find((barber) => barber.id === id)?.label ?? id;
  }
  protected photo(id: BarberId): string | null {
    return this.barbers().find((barber) => barber.id === id)?.avatarSrc ?? null;
  }

  private update(
    patch: Partial<Pick<ChairTerms, 'rates' | 'commissionBasis' | 'tipPolicy'>>,
  ): void {
    const current = this.barber();
    this.terms.update((list) =>
      list.map((row) =>
        row.barberId === current ? { ...row, ...patch } : row,
      ),
    );
    this.failed.set(false);
  }

  protected pickBarber(id: string): void {
    const barber = this.ids().find((item) => item === id);
    if (!barber || barber === this.barber()) return;
    this.barber.set(barber);
    this.dateMenu.set(-1);
    this.failed.set(false);
  }

  protected pickBasis(id: string | null): void {
    this.update({
      commissionBasis:
        id === CommissionBasis.Net || id === CommissionBasis.Gross ? id : null,
    });
  }
  protected pickTips(id: string | null): void {
    this.update({
      tipPolicy:
        id === TipPolicy.Include || id === TipPolicy.Separate ? id : null,
    });
  }
  protected edit(index: number, patch: Partial<ChairRateInput>): void {
    this.update({
      rates: this.rates().map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    });
  }
  protected add(): void {
    this.update({
      rates: [...this.rates(), { effective: '', percentage: '' }],
    });
  }
  protected undo(): void {
    this.update({ rates: this.rates().slice(0, -1) });
  }
  protected money(value: PriceCents): string {
    return formatCents(value, Currency.EUR, this.lang());
  }
  protected date(value: LocalDate): string {
    return formatDayLong(value, this.today(), this.lang());
  }
  protected rate(points: number): string {
    return formatCount(points / 100, this.lang());
  }

  protected exportDraft(): void {
    const draft = this.draft();
    if (!draft?.canExport || this.busy()) return;
    void this.download('draft', chairCsv(this.report(), draft));
  }

  protected async download(label: string, text: string | null): Promise<void> {
    if (!text || this.busy()) return;
    this.failed.set(false);
    this.busy.set(true);
    try {
      const contents = new Blob([text], { type: 'text/csv;charset=utf-8' });
      await shareOrDownloadFile(
        'creativo-' + label + '-' + this.report().monthStart + '.csv',
        contents,
      );
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected async read(
    file: File | undefined,
    ratesOnly: boolean,
  ): Promise<void> {
    const period = this.period();
    if (!file || this.busy() || (!ratesOnly && !period.template)) return;
    this.busy.set(true);
    this.failed.set(false);
    this.review.set(null);
    this.result.set(null);
    this.problem.set(null);
    try {
      const contents =
        file.size <= ChairPeriodSystem.maxBytes ? await file.text() : '';
      if (this.destroy.destroyed) return;
      if (this.period() !== period) {
        this.problem.set('stale');
        return;
      }
      if (ratesOnly) {
        const terms = ChairPeriodSystem.restore(this.report(), contents);
        if (terms) this.review.set(terms);
        else this.problem.set('badRates');
      } else {
        const comparison = ChairPeriodSystem.compare(
          this.report(),
          period,
          contents,
        );
        if (comparison) this.result.set(comparison);
        else this.problem.set('badPay');
      }
    } catch {
      this.problem.set(ratesOnly ? 'badRates' : 'badPay');
    } finally {
      this.busy.set(false);
    }
  }

  protected replace(): void {
    const next = this.review();
    if (next) this.terms.set(next);
  }
}
