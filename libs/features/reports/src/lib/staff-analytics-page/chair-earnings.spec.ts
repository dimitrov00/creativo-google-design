import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, describe, expect, it } from 'vitest';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  ChairEarningsSystem,
  CommissionBasis,
  TipPolicy,
} from '@creativo/domains/analytics/systems';
import { cents } from '@creativo/domains/booking/testing';
import { localDate } from '@creativo/domains/contracts/testing';
import { BarberId, LocationId } from '@creativo/domains/foundation/primitives';
import { UiChoiceMenu, UiUnitField } from '@creativo/ui/selection-and-input';
import {
  byTestId,
  renderAnalyticsScreen,
  settle,
} from '../../testing/analytics-screen.spec-support';
import { ChairEarnings } from './chair-earnings';
import { chairCsv } from './chair-earnings.presenter';

const monthStart = localDate('2026-03-01');
const day = {
  localDate: monthStart,
  ...TillMonthCall.empty(),
  worked: 1,
  netCents: cents(2000),
  discountCents: cents(200),
  tipsCents: cents(100),
  cashCents: cents(2100),
  expectedCents: cents(2100),
};
const report: TillMonthCall.Report = {
  locationId: LocationId.of('=a;b'),
  monthStart,
  days: [day],
  chairs: [BarberId.of('alpha'), BarberId.of('beta')].map((barberId) => ({
    barberId,
    localDate: monthStart,
    seats: 1,
    splitSeats: 1,
    netCents: cents(1000),
    tipsCents: cents(50),
    discountCents: cents(100),
    chairSettlement: TillMonthCall.settlement.Cleared,
  })),
};
const reconciled = TillMonthCall.compare(day, cents(2100), cents(0));

@Component({
  imports: [ChairEarnings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<lib-chair-earnings
    [report]="report"
    [comparison]="comparison()"
    [today]="today"
    lang="bg"
  />`,
})
class Host {
  readonly today = localDate('2026-04-04');
  readonly report = report;
  readonly comparison = signal(reconciled);
}

afterEach(() => TestBed.resetTestingModule());

describe('chair draft', () => {
  it('separates each barber’s rates and policies and locks export on a changed count', async () => {
    const { host, fixture } = await renderAnalyticsScreen(Host);
    expect(
      host.querySelectorAll('[data-testid="earn-missing-rate"]'),
    ).toHaveLength(2);
    expect(
      host.querySelectorAll(
        '[data-testid="earn-missing-rate"] ui-avatar[aria-hidden="true"]',
      ),
    ).toHaveLength(1);
    expect(
      byTestId(host, 'earn-barber')?.querySelector(
        'ui-avatar[aria-hidden="true"]',
      ),
    ).toBeTruthy();
    // The closed menu keeps its option templates mounted. Count the visible
    // selector and pending identities independently of the separate picker.
    expect(byTestId(host, 'earn-barber')?.textContent).toContain('alpha');
    expect(
      host.querySelector('[data-testid="earn-missing-rate"] ui-avatar')
        ?.parentElement?.textContent,
    ).toContain('beta');
    const pick = (menu: string, value: string) => {
      const row = fixture.debugElement
        .queryAll(By.directive(UiChoiceMenu))
        .map((node) => node.injector.get(UiChoiceMenu))
        .find((item) => item.uiTestId() === menu);
      expect(row).toBeDefined();
      row?.uiPicked.emit(value);
    };
    const field = fixture.debugElement
      .query(By.directive(UiUnitField))
      .injector.get(UiUnitField);
    field.uiInput.emit('50');
    await settle(fixture);
    expect(byTestId(host, 'earn-total')).toBeNull();
    expect(byTestId(host, 'earn-pay-template')).toBeNull();
    pick('earn-basis', CommissionBasis.Gross);
    pick('earn-tips', TipPolicy.Include);
    await settle(fixture);
    expect(byTestId(host, 'earn-total')?.textContent).toContain('6,00');
    expect(byTestId(host, 'earn-export')?.hasAttribute('disabled')).toBe(false);
    fixture.componentInstance.comparison.set(null);
    await settle(fixture);
    expect(byTestId(host, 'earn-export')?.hasAttribute('disabled')).toBe(true);
    pick('earn-barber', 'beta');
    await settle(fixture);
    expect(byTestId(host, 'earn-total')).toBeNull();
    expect(field.uiValue()).toBe('');
    field.uiInput.emit('50');
    await settle(fixture);
    expect(byTestId(host, 'earn-total')).toBeNull();
    expect(byTestId(host, 'earn-save-rates')?.hasAttribute('disabled')).toBe(
      true,
    );
    pick('earn-basis', CommissionBasis.Net);
    pick('earn-tips', TipPolicy.Separate);
    fixture.componentInstance.comparison.set(reconciled);
    await settle(fixture);
    expect(byTestId(host, 'earn-total')?.textContent).toContain('5,00');
    expect(byTestId(host, 'earn-pay-template')).not.toBeNull();
    expect(
      host.querySelectorAll(
        '[data-testid="earn-reference"] ui-avatar[aria-hidden="true"]',
      ),
    ).toHaveLength(2);
    pick('earn-barber', 'alpha');
    await settle(fixture);
    expect(byTestId(host, 'earn-total')?.textContent).toContain('6,00');
  });

  it('can cancel and reopen the same schedule, then apply it only on confirmation', async () => {
    const { host, fixture } = await renderAnalyticsScreen(Host);
    const component = fixture.debugElement
      .query(By.directive(ChairEarnings))
      .injector.get(ChairEarnings);
    const file = new File([], 'rates.csv');
    file.text = async () =>
      [
        'monthStart;location;currency;barber;commissionBasis;tipPolicy;effective;percentage',
        '2026-03-01;shop-%3Da%3Bb;EUR;barber-alpha;NET_SERVICES;SEPARATE_TIPS;2026-03-01;40',
      ].join('\n');
    await component['read'](file, true);
    await settle(fixture);
    expect(byTestId(host, 'earn-restore')).not.toBeNull();
    expect(
      host.querySelectorAll('[data-testid="earn-missing-rate"] ui-avatar'),
    ).toHaveLength(0);
    expect(
      byTestId(host, 'earn-preview')?.querySelector(
        'ui-avatar[aria-hidden="true"]',
      ),
    ).toBeTruthy();
    byTestId(host, 'earn-cancel')?.click();
    await settle(fixture);
    expect(byTestId(host, 'earn-restore')).toBeNull();
    expect(byTestId(host, 'earn-total')).toBeNull();
    await component['read'](file, true);
    await settle(fixture);
    expect(byTestId(host, 'earn-total')).toBeNull();
    byTestId(host, 'earn-restore')?.click();
    await settle(fixture);
    expect(byTestId(host, 'earn-restore')).toBeNull();
    expect(byTestId(host, 'earn-total')?.textContent).toContain('4,00');
    expect(byTestId(host, 'earn-pay-template')).toBeNull();
  });

  it('discards a late file read if a register input changed before it completed', async () => {
    const { host, fixture } = await renderAnalyticsScreen(Host);
    const component = fixture.debugElement
      .query(By.directive(ChairEarnings))
      .injector.get(ChairEarnings);
    const file = new File([], 'rates.csv');
    let release: (contents: string) => void = () => undefined;
    file.text = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const reading = component['read'](file, true);
    fixture.componentInstance.comparison.set(null);
    await settle(fixture);
    release('irrelevant');
    await reading;
    await settle(fixture);
    expect(component['problem']()).toBe('stale');
    expect(byTestId(host, 'earn-restore')).toBeNull();
  });

  it('exports only the selected chair and treats external identifiers as literal CSV data', () => {
    const draft = ChairEarningsSystem.statement(
      report,
      BarberId.of('alpha'),
      [{ effective: monthStart, percentage: '50' }],
      CommissionBasis.Net,
      TipPolicy.Include,
      reconciled,
    );
    expect(draft?.canExport).toBe(true);
    if (!draft) return;
    const before = structuredClone([report, draft]);
    const file = chairCsv(report, draft);
    expect(file).toContain('DRAFT;2026-03-01;shop-%3Da%3Bb;barber-alpha;');
    expect(file).not.toContain('beta');
    expect(file).toContain(';5000;1000;500;50;550\r\n');
    expect(file.split('\r\n')).toHaveLength(3);
    expect(chairCsv(report, draft)).toBe(file);
    expect([report, draft]).toEqual(before);
  });
});
