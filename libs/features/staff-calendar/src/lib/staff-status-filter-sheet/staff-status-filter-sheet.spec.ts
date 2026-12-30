import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { ScheduleStatusFilter } from '../schedule-status-filter';
import { SCOPE_ALL, type ScopeChoiceVm } from '../staff-dashboard/staff-day.vm';
import { StaffStatusFilterSheet } from './staff-status-filter-sheet';

const EVERYONE: ScopeChoiceVm = {
  id: SCOPE_ALL,
  label: 'Всички бръснари',
  avatarSrc: null,
  tone: null,
  testId: 'staff-scope-all',
};
const IVAN: ScopeChoiceVm = {
  id: 'ivan',
  label: 'Иван Колев',
  avatarSrc: null,
  tone: 2,
  testId: 'staff-scope-ivan',
};
const NIKO: ScopeChoiceVm = {
  id: 'niko',
  label: 'Нико',
  avatarSrc: null,
  tone: 3,
  testId: 'staff-scope-niko',
};

@Component({
  imports: [StaffStatusFilterSheet],
  template: `@if (open()) {
    <lib-staff-status-filter-sheet
      [barbers]="barbers()"
      [selectedBarbersNow]="selectedBarbersNow()"
      (selectedBarbersPicked)="picked.push($event)"
      (closed)="open.set(false)"
    />
  }`,
})
class Host {
  readonly open = signal(true);
  readonly barbers = signal<readonly ScopeChoiceVm[]>([EVERYONE, IVAN, NIKO]);
  readonly selectedBarbersNow = signal<readonly string[]>([]);
  readonly picked: (readonly string[])[] = [];
}

describe('StaffStatusFilterSheet', () => {
  let fixture: ComponentFixture<Host>;

  afterEach(() => localStorage.clear());

  async function mount(
    barbers: readonly ScopeChoiceVm[] = [EVERYONE, IVAN, NIKO],
  ): Promise<ScheduleStatusFilter> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['bg'],
            defaultLang: 'bg',
            missingHandler: { logMissingKey: false },
          },
          loader: class {
            getTranslation() {
              return of({});
            }
          },
        }),
      ],
    });
    const filter = TestBed.inject(ScheduleStatusFilter);
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.barbers.set(barbers);
    fixture.detectChanges();
    await fixture.whenStable();
    return filter;
  }

  const el = <T extends HTMLElement>(testId: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${testId}"]`,
    ) as T | null;
  const press = (testId: string) => {
    el<HTMLButtonElement>(testId)?.click();
    fixture.detectChanges();
  };

  it('says where free time works — the list alone — and nothing on the switches that filter every view', async () => {
    await mount();
    const note = el('staff-status-free-time-note');
    expect(note?.textContent).toBe('staff.day.statusFilterFreeTimeNote');
    expect(
      note?.closest('ui-list-row')?.contains(el('staff-status-free-time')),
    ).toBe(true);
    expect(
      el('staff-status-blocks')
        ?.closest('ui-list-row')
        ?.querySelector('[uifont="footnote"]'),
    ).toBeNull();
  });

  it('edits a draft: the schedule changes only on «Приложи», which closes the sheet', async () => {
    const filter = await mount();
    press('staff-status-CANCELLED');
    press('staff-status-blocks');
    press('staff-status-free-time');
    expect(filter.hidden()).toEqual([]);
    expect(filter.blocksShown()).toBe(true);
    expect(filter.freeTimeShown()).toBe(false);

    press('staff-status-apply');
    expect(filter.hidden()).toEqual([BookingStatus.Cancelled]);
    expect(filter.blocksShown()).toBe(false);
    expect(filter.freeTimeShown()).toBe(true);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('greys «Изчисти филтрите» until something is filtered, and resets barbers, statuses, and switches in the draft', async () => {
    const filter = await mount();
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(true);
    press('staff-scope-niko');
    press('staff-status-NO_SHOW');
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(false);

    press('staff-status-reset');
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(true);
    expect(el('staff-scope-all')?.getAttribute('data-all-selected')).toBe(
      'true',
    );
    expect(el('staff-status-all')).toBeNull();
    expect(filter.hidden()).toEqual([]);
  });

  it('opens on what the schedule draws now', async () => {
    localStorage.setItem(
      'staff-schedule-hidden-statuses',
      JSON.stringify([BookingStatus.Completed]),
    );
    await mount();
    expect(el('staff-status-COMPLETED')?.getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(el('staff-status-all')).not.toBeNull();
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(false);
  });

  describe('barber multi-select list', () => {
    it('leads with all barbers checked (with colour swatches) and narrows to a subset on «Приложи»', async () => {
      await mount();
      expect(el('staff-scope-all')?.getAttribute('data-all-selected')).toBe(
        'true',
      );
      expect(el('staff-scope-ivan')?.getAttribute('aria-checked')).toBe('true');
      expect(el('staff-scope-niko')?.getAttribute('aria-checked')).toBe('true');
      expect(
        el('staff-scope-ivan')
          ?.querySelector('.staff-scope__swatch')
          ?.getAttribute('data-barber-tone'),
      ).toBe('2');

      // Uncheck Niko → only Ivan selected.
      press('staff-scope-niko');
      expect(el('staff-scope-all')?.getAttribute('data-all-selected')).toBe(
        'false',
      );
      expect(fixture.componentInstance.picked).toEqual([]);

      press('staff-status-apply');
      expect(fixture.componentInstance.picked).toEqual([['ivan']]);

      // Reopen with Ivan already selected; applying unchanged emits nothing.
      fixture.componentInstance.open.set(true);
      fixture.componentInstance.selectedBarbersNow.set(['ivan']);
      fixture.detectChanges();
      press('staff-status-apply');
      expect(fixture.componentInstance.picked).toEqual([['ivan']]);
    });

    it('disables Apply when zero barbers are checked mid-selection', async () => {
      await mount();
      expect(el('staff-scope-all')?.textContent?.trim()).toBe(
        'staff.day.deselectAll',
      );
      press('staff-scope-all');
      expect(el('staff-scope-all')?.textContent?.trim()).toBe(EVERYONE.label);
      expect(el('staff-scope-all')?.getAttribute('data-all-selected')).toBe(
        'false',
      );
      expect(el<HTMLButtonElement>('staff-status-apply')?.disabled).toBe(true);

      press('staff-scope-ivan');
      expect(el<HTMLButtonElement>('staff-status-apply')?.disabled).toBe(false);
    });

    it('hides the barber tree when there is only one barber', async () => {
      await mount([EVERYONE, IVAN]);
      expect(el('staff-scope-group')).toBeNull();
      expect(el('staff-status-CANCELLED')).not.toBeNull();
    });
  });
});
