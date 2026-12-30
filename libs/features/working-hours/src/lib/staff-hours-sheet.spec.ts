import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import { assert, describe, expect, it, vi } from 'vitest';
import { MinuteRange } from '@creativo/domains/foundation/components';
import {
  RosterBreak,
  ScheduleVersion,
  ShiftSegment,
} from '@creativo/domains/scheduling/components';
import type { BarberSchedule } from '@creativo/domains/scheduling/entities';
import {
  BarberId,
  LocationId,
  MinuteCount,
  Result,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import {
  endMinute,
  localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import { HOURS_DESK, type HoursDesk } from './hours-desk';
import { StaffHoursSheet, type HoursChair } from './staff-hours-sheet';
import { hoursWeekVm } from './staff-hours.presenter';

/*
 * The weekly hours sheet: the week read from the chair's roster, a weekday
 * edited on its own page and copied to others, and «Запази» sending the
 * whole week from «В сила от» as ONE roster write (`setRosterWeek`).
 */

const IVAN = BarberId.of('ivan');
const CENTER = LocationId.of('loc-center');
const TODAY = localDate('2026-11-06');
const LUNCH = MinuteRange.of(minute(780), endMinute(840));
const WORKDAYS = [
  Weekday.Mon,
  Weekday.Tue,
  Weekday.Wed,
  Weekday.Thu,
  Weekday.Fri,
];

const roster: BarberSchedule = {
  id: IVAN,
  turnaroundMinutes: MinuteCount.ZERO,
  writeOperationId: null,
  versions: ScheduleVersion.startingWith(
    WORKDAYS.map((day) =>
      ShiftSegment.of(day, CENTER, minute(540), endMinute(1080)),
    ),
    localDate('2026-01-01'),
    WORKDAYS.map((day) => RosterBreak.of(day, LUNCH)),
  ),
};

@Component({
  imports: [StaffHoursSheet],
  template: `@if (open()) {
    <lib-staff-hours-sheet
      [uiChairs]="choices()"
      [uiChairId]="chair"
      [uiToday]="today"
      [uiHomeOf]="home"
      (closed)="open.set(false)"
    />
  }`,
})
class Host {
  readonly open = signal(true);
  readonly chair = IVAN;
  readonly choices = signal<readonly HoursChair[]>([
    { id: IVAN, label: 'Иван' },
  ]);
  readonly today = TODAY;
  readonly home = () => CENTER;
}

describe('StaffHoursSheet', () => {
  let fixture: ComponentFixture<Host>;
  const setRosterWeek = vi.fn<HoursDesk['setRosterWeek']>(async () => true);

  async function mount(staged = false): Promise<void> {
    setRosterWeek.mockClear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        { provide: SHEET_STAGED, useValue: staged },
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
        {
          provide: HOURS_DESK,
          useValue: {
            rosterOf: () => of(Result.ok(roster)),
            setRosterWeek,
            absencePending: signal(false),
            absenceError: signal(null),
          } satisfies HoursDesk,
        },
      ],
    });
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const find = (testId: string) =>
    host().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const press = (testId: string) => {
    find(testId)?.click();
    fixture.detectChanges();
  };

  it('mounts the week after the sheet and retains its rows while editing a day', async () => {
    await mount(true);
    expect(find('staff-hours-sheet')).not.toBeNull();
    expect(find('staff-hours-week')).toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(find('staff-hours-day-3')).not.toBeNull();
    });
    const opener = find('staff-hours-day-3');
    press('staff-hours-day-3');
    expect(opener?.closest('[hidden]')).not.toBeNull();
    expect(find('staff-hours-page')?.hidden).toBe(false);
    press('staff-hours-back');
    expect(find('staff-hours-page')?.hidden).toBe(true);
    expect(find('staff-hours-day-3')).toBe(opener);
    expect(document.activeElement).toBe(opener);
  });

  it('pairs the chair with its portrait and switches to initials when the next barber has no photo', async () => {
    await mount();
    expect(find('staff-hours-chair')).toBeNull();
    fixture.componentInstance.choices.set([
      { id: IVAN, label: 'Иван', avatarSrc: 'ivan.jpg' },
      { id: BarberId.of('niko'), label: 'Нико Димов' },
    ]);
    fixture.detectChanges();
    const picker = find('staff-hours-chair');
    expect(
      picker
        ?.querySelector('ui-avatar[aria-hidden="true"] img')
        ?.getAttribute('src'),
    ).toBe('ivan.jpg');
    press('staff-hours-chair');
    await fixture.whenStable();
    const niko = document.querySelector<HTMLElement>(
      '[data-testid="staff-hours-chair-niko"]',
    );
    expect(
      niko?.querySelector('ui-avatar[aria-hidden="true"]')?.textContent?.trim(),
    ).toBe('НД');
    niko?.click();
    fixture.detectChanges();
    expect(picker?.querySelector('ui-avatar')?.textContent?.trim()).toBe('НД');
    expect(picker?.getAttribute('aria-label')).toContain('Нико Димов');
    expect(setRosterWeek).not.toHaveBeenCalled();
  });

  it('lists the week the roster holds, its breaks under each day', async () => {
    await mount();
    expect(find('staff-hours-day-1')?.getAttribute('aria-label')).toBe(
      'staff.hours.weekday.monday, staff.hours.breakLine, 09:00–18:00',
    );
    expect(find('staff-hours-day-7')?.textContent).toContain('staff.hours.off');
    expect((find('staff-hours-save') as HTMLButtonElement).disabled).toBe(true);
  });

  it("takes Wednesday's lunch off, copies the day to Thursday and saves the week once", async () => {
    await mount();
    press('staff-hours-day-3');
    expect(find('staff-hours-page')).not.toBeNull();
    press('staff-hours-breaks-0-remove');
    (
      host().querySelector(
        '[data-testid="staff-hours-copy-4"]',
      ) as HTMLElement | null
    )?.click();
    fixture.detectChanges();
    press('staff-hours-done');
    expect(find('staff-hours-day-3')?.getAttribute('aria-label')).toBe(
      'staff.hours.weekday.wednesday, 09:00–18:00',
    );
    press('staff-hours-save');
    await fixture.whenStable();
    expect(setRosterWeek).toHaveBeenCalledTimes(1);
    const week = setRosterWeek.mock.calls[0]?.[0];
    assert.isDefined(week);
    expect(week.fromLocalDate).toBe('2026-11-06');
    expect(week.breaks.map((entry) => entry.weekday)).not.toContain(
      Weekday.Wed,
    );
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('hides the shift fields on a day off and saves no shifts or breaks for it', async () => {
    await mount();
    press('staff-hours-day-3');
    const fields = find('staff-hours-shifts');
    expect(fields).not.toBeNull();
    press('staff-hours-working');
    expect(find('staff-hours-shifts')).toBe(fields);
    expect(fields?.closest('[hidden]')).not.toBeNull();
    press('staff-hours-done');
    press('staff-hours-save');
    await fixture.whenStable();
    expect(setRosterWeek).toHaveBeenCalledTimes(1);
    const week = setRosterWeek.mock.calls[0]?.[0];
    assert.isDefined(week);
    expect(
      week.segments.some((segment) => segment.weekday === Weekday.Wed),
    ).toBe(false);
    expect(week.breaks.some((entry) => entry.weekday === Weekday.Wed)).toBe(
      false,
    );
  });

  it.each(['back', 'done'])(
    'keeps focus in the sheet after %s so Escape discards the draft',
    async (action) => {
      await mount();
      find('staff-hours-day-3')?.focus();
      press('staff-hours-day-3');
      expect(document.activeElement).toBe(find('staff-hours-working'));
      press('staff-hours-working');
      const exit = 'staff-hours-' + action;
      find(exit)?.focus();
      press(exit);
      expect(document.activeElement).toBe(find('staff-hours-day-3'));
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      expect(fixture.componentInstance.open()).toBe(false);
      expect(setRosterWeek).not.toHaveBeenCalled();
    },
  );

  it('keeps the edited week open on refusal and cancels without another write', async () => {
    await mount();
    press('staff-hours-day-3');
    press('staff-hours-breaks-0-remove');
    press('staff-hours-done');
    setRosterWeek.mockResolvedValueOnce(false);
    press('staff-hours-save');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(setRosterWeek).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.open()).toBe(true);
    expect(find('staff-hours-day-3')?.getAttribute('aria-label')).toBe(
      'staff.hours.weekday.wednesday, 09:00–18:00',
    );

    const close = host().querySelector<HTMLButtonElement>(
      'button[uiRole="close"]',
    );
    expect(close?.textContent).toContain('staff.day.cancelDismiss');
    close?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(setRosterWeek).toHaveBeenCalledTimes(1);
  });

  it('turns a day off, and keeps a break inside the day', async () => {
    await mount();
    press('staff-hours-day-6');
    press('staff-hours-working');
    expect(find('staff-hours-shifts')).not.toBeNull();
    press('staff-hours-add-breaks');
    expect(find('staff-hours-breaks-0-start')).not.toBeNull();
    press('staff-hours-done');
    expect(find('staff-hours-day-6')?.getAttribute('aria-label')).toContain(
      '09:00–18:00',
    );
  });
});

describe('hoursWeekVm', () => {
  it('words each weekday: its shifts or «Почивен», and its breaks', () => {
    const words = {
      weekday: (day: Weekday) => `d${day}`,
      off: 'Почивен',
      breakLine: (ranges: string) => `Почивка ${ranges}`,
    };
    const days = hoursWeekVm(
      {
        segments: [
          ShiftSegment.of(Weekday.Mon, CENTER, minute(540), endMinute(780)),
          ShiftSegment.of(Weekday.Mon, CENTER, minute(840), endMinute(1440)),
        ],
        breaks: [RosterBreak.of(Weekday.Mon, LUNCH)],
      },
      words,
    );
    expect(days[0]).toEqual({
      weekday: Weekday.Mon,
      name: 'd1',
      hours: '09:00–13:00, 14:00–00:00',
      breaks: 'Почивка 13:00–14:00',
      off: false,
      accessibleName: 'd1, Почивка 13:00–14:00, 09:00–13:00, 14:00–00:00',
    });
    expect(days[6]?.hours).toBe('Почивен');
    expect(days[6]?.breaks).toBeNull();
  });
});
