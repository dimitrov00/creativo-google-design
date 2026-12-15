import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { BookingStatus } from '@core/primitives';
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

@Component({
  imports: [StaffStatusFilterSheet],
  template: `@if (open()) {
    <lib-staff-status-filter-sheet
      [barbers]="barbers()"
      [scopeNow]="scopeNow()"
      (scopePicked)="picked.push($event)"
      (closed)="open.set(false)"
    />
  }`,
})
class Host {
  readonly open = signal(true);
  readonly barbers = signal<readonly ScopeChoiceVm[]>([EVERYONE, IVAN]);
  readonly scopeNow = signal<string>(SCOPE_ALL);
  readonly picked: string[] = [];
}

describe('StaffStatusFilterSheet', () => {
  let fixture: ComponentFixture<Host>;

  afterEach(() => localStorage.clear());

  async function mount(
    barbers: readonly ScopeChoiceVm[] = [EVERYONE, IVAN],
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

  it('greys «Нулирай» until something is hidden, and resets the draft only', async () => {
    const filter = await mount();
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(true);
    press('staff-status-NO_SHOW');
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(false);

    press('staff-status-reset');
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(true);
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
    expect(el<HTMLButtonElement>('staff-status-reset')?.disabled).toBe(false);
  });

  describe('whose day (2026-12-14)', () => {
    it('leads with the chairs: everyone with the any-glyph, each barber in their colour, the one shown marked', async () => {
      await mount();
      expect(el('staff-scope-all')?.getAttribute('aria-pressed')).toBe('true');
      expect(el('staff-scope-ivan')?.getAttribute('aria-pressed')).toBe(
        'false',
      );
      expect(el('staff-scope-all')?.querySelector('.staff-scope__swatch')).toBe(
        null,
      );
      expect(
        el('staff-scope-ivan')
          ?.querySelector('.staff-scope__swatch')
          ?.getAttribute('data-barber-tone'),
      ).toBe('2');
      // Before the states, as the toolbar read: whose day, then what of it.
      const group = el('staff-scope-group');
      const states = el('staff-status-CANCELLED');
      expect(
        group !== null &&
          states !== null &&
          (group.compareDocumentPosition(states) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
            0,
      ).toBe(true);
    });

    it('sends a new chair on «Приложи», and nothing for the chair already shown', async () => {
      await mount();
      press('staff-scope-ivan');
      expect(el('staff-scope-ivan')?.getAttribute('aria-pressed')).toBe('true');
      expect(fixture.componentInstance.picked).toEqual([]);
      press('staff-status-apply');
      expect(fixture.componentInstance.picked).toEqual(['ivan']);

      fixture.componentInstance.open.set(true);
      fixture.componentInstance.scopeNow.set('ivan');
      fixture.detectChanges();
      press('staff-status-apply');
      expect(fixture.componentInstance.picked).toEqual(['ivan']);
    });

    it('«Нулирай» resets what is hidden, not whose day it is', async () => {
      await mount();
      press('staff-scope-ivan');
      press('staff-status-NO_SHOW');
      press('staff-status-reset');
      expect(el('staff-scope-ivan')?.getAttribute('aria-pressed')).toBe('true');
    });

    it('has no chairs to pick in a shop of one', async () => {
      await mount([EVERYONE]);
      expect(el('staff-scope-group')).toBeNull();
      expect(el('staff-status-CANCELLED')).not.toBeNull();
    });
  });
});
