import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BarberStatus } from '@creativo/domains/team/components';
import type { Barber } from '@creativo/domains/team/entities';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  BarberId,
  LocalDate,
  Locale,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_NOW_UTC_MS,
  localDate,
} from '@creativo/domains/contracts/testing';
import { barberFixture } from '@creativo/domains/booking/testing';
import { principalFixture } from '@creativo/domains/identity/testing';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { TeamCatalogService } from '@creativo/features/catalog-browser';
import { AppTabs } from '@creativo/features/shell';
import { AnalyticsReminders } from './analytics-reminders';
import { analyticsRemindersVm } from './analytics-reminders.presenter';

/*
 * The last days to decide on, on top of «Анализи» (team onboarding D10;
 * owner ruling 2026-11-25, Q2):
 * the words, then the component over doubles of what it reads.
 */

const TODAY = localDate('2026-11-16');
const WORDS = {
  title: (name: string, date: string) => `Последният ден на ${name} е ${date}`,
  today: (name: string) => `Днес е последният ден на ${name}`,
  extend: 'Удължи',
};
const NBSP = ' ';
const ending = (id: string, name: string, last: string): Barber =>
  barberFixture({
    id: BarberId.of(id),
    name: { bg: name, en: name },
    barberStartsLocalDate: localDate('2026-01-01'),
    barberLastWorkingLocalDate: localDate(last),
  });

describe('analyticsRemindersVm', () => {
  it('words each last day on one line by the first name — «Днес» on the day itself — with «Удължи»', () => {
    const rows = analyticsRemindersVm({
      barbers: [
        ending('georgi', 'Георги Иванов', '2026-11-16'),
        ending('martin', 'Мартин Колев', '2026-11-20'),
      ],
      avatar: (id) => (id === 'georgi' ? 'georgi.jpg' : null),
      today: TODAY,
      locale: Locale.Bg,
      words: WORDS,
    });
    expect(
      rows.map((row) => ({ ...row, line: row.line.replaceAll(NBSP, ' ') })),
    ).toEqual([
      {
        barberId: 'georgi',
        name: 'Георги Иванов',
        avatarSrc: 'georgi.jpg',
        line: 'Днес е последният ден на Георги',
        action: 'Удължи',
        testId: 'analytics-reminder-georgi',
      },
      {
        barberId: 'martin',
        name: 'Мартин Колев',
        avatarSrc: null,
        line: 'Последният ден на Мартин е пт, 20.11',
        action: 'Удължи',
        testId: 'analytics-reminder-martin',
      },
    ]);
  });
});

describe('AnalyticsReminders', () => {
  async function render(options: {
    readonly barbers: readonly Barber[];
    readonly scope?: AccessScope;
    readonly today?: LocalDate | null;
  }) {
    TestBed.configureTestingModule({
      imports: [AnalyticsReminders],
      providers: [
        provideRouter([]),
        provideTransloco({
          config: {
            availableLangs: ['bg'],
            defaultLang: 'bg',
            missingHandler: { logMissingKey: false },
          },
          loader: class {
            getTranslation() {
              return of({
                admin: {
                  team: {
                    reminder: {
                      title: 'Последният ден на {{name}} е {{date}}',
                      today: 'Днес е последният ден на {{name}}',
                      extend: 'Удължи',
                    },
                  },
                },
              });
            }
          },
        }),
        {
          provide: TeamCatalogService,
          useValue: {
            teamKnown: signal(true),
            findTeamBarberVm: () => undefined,
            teamBarbers: signal(options.barbers),
          },
        },
        {
          provide: StaffAccessService,
          useValue: {
            scopeOf: () => options.scope ?? AccessScope.All,
            opens: () => true,
          },
        },
        {
          // The tab bar's own read of who is signed in (`AppTabs`).
          provide: AccountStateService,
          useValue: {
            principal: signal(principalFixture.staff(UserId.of('ivan'))),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AnalyticsReminders);
    fixture.componentRef.setInput(
      'today',
      options.today === undefined ? TODAY : options.today,
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host };
  }

  it('shows a compact notice for a last day within the week, and «Удължи» opens the record’s working period', async () => {
    const { host } = await render({
      barbers: [
        ending('georgi', 'Георги Иванов', LocalDate.addDays(TODAY, 3)),
        ending('far', 'Далеч Далечев', LocalDate.addDays(TODAY, 20)),
        barberFixture({ id: BarberId.of('open') }),
      ],
    });
    const notices = host.querySelectorAll('ui-notice');
    expect(notices).toHaveLength(1);
    expect(
      notices[0]
        ?.querySelector('ui-avatar[aria-hidden="true"]')
        ?.textContent?.trim(),
    ).toBe('ГИ');
    expect(notices[0]?.getAttribute('data-testid')).toBe(
      'analytics-reminder-georgi',
    );
    expect(notices[0]?.getAttribute('data-tone')).toBe('accent');
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="analytics-reminder-extend"]',
      )
      ?.click();
    expect(navigate).toHaveBeenCalledWith(['/admin/team/member', 'georgi'], {
      queryParams: { edit: 'period' },
    });
  });

  it('keeps the phone’s «Анализи» tab counting what it lists, once it knows', async () => {
    const soon = ending('georgi', 'Георги Иванов', LocalDate.addDays(TODAY, 3));
    await render({ barbers: [soon] });
    expect(TestBed.inject(AppTabs).analyticsPending()).toBe(1);
    TestBed.resetTestingModule();

    await render({ barbers: [soon], scope: AccessScope.None });
    expect(TestBed.inject(AppTabs).analyticsPending()).toBe(0);
    TestBed.resetTestingModule();

    // Before the shop's today is known it has nothing to say, so the tab
    // keeps what the schedule told it.
    const before = await render({ barbers: [soon], today: null });
    const tabs = TestBed.inject(AppTabs);
    tabs.reportAnalyticsPending(4);
    before.fixture.detectChanges();
    expect(tabs.analyticsPending()).toBe(4);
  });

  it('says nothing before the shop’s today is known', async () => {
    const soon = ending('georgi', 'Георги Иванов', LocalDate.addDays(TODAY, 3));
    const { host } = await render({ barbers: [soon], today: null });
    expect(host.querySelector('ui-notice')).toBeNull();
  });

  it('says nothing to someone who does not manage the team, nor of a record that has left', async () => {
    const soon = ending('georgi', 'Георги Иванов', LocalDate.addDays(TODAY, 3));
    const barber = await render({ barbers: [soon], scope: AccessScope.None });
    expect(barber.host.querySelector('ui-notice')).toBeNull();
    TestBed.resetTestingModule();

    const left = barberFixture(
      {
        id: BarberId.of('left'),
        barberLastWorkingLocalDate: LocalDate.addDays(TODAY, 3),
      },
      {
        barberStatus: BarberStatus.Departed,
        barberStatusChangedAtUtcMs: FIXTURE_NOW_UTC_MS,
        barberDepartedUserId: null,
        barberSessionsRevokedAtUtcMs: null,
        barberKeptAccessUserId: null,
        barberRehireStatus: BarberStatus.Public,
      },
    );
    const owner = await render({ barbers: [left] });
    expect(owner.host.querySelector('ui-notice')).toBeNull();
  });
});
