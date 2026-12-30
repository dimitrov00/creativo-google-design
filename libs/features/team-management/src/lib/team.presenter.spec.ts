import { describe, expect, it } from 'vitest';
import { Role } from '@creativo/domains/identity/components';
import {
  type StaffLevel,
  StaffPermissions,
  TeamMemberNote,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  BarberId,
  Locale,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { TeamRosterSystem } from '@creativo/domains/team/systems';
import { deepFreeze, localDate } from '@creativo/domains/contracts/testing';
import { catalogueTranslate } from './catalogue.spec-support';
import {
  ELENA,
  GEORGI,
  IVAN,
  MARIA,
  MARTIN,
  NIKOLAY,
  OWNER,
  RECORDS,
  STEFAN,
  TEAM,
} from './team.fixtures.spec-support';
import {
  levelPageVm,
  levelsVm,
  memberFaceVm,
  teamAddMenuVm,
  teamPageVm,
} from './team.presenter';
import { TeamRun } from './team.vm';
import { teamWordsOf } from './team.words';

/*
 * The Team screens' presenters (Law 10): their words, pinned in both
 * languages from fixed inputs and the app's real catalogue.
 */

const BG = teamWordsOf(catalogueTranslate('bg'));
const EN = teamWordsOf(catalogueTranslate('en'));
const TODAY = localDate('2026-11-14');
const NBSP = ' ';
const { None, Own, All } = AccessScope;
const portraits = new Map([[IVAN.barberId, 'https://example.test/ivan.jpg']]);

/** A quiet line as it is read: the no-break spaces as plain ones. */
const read = (line: string): string => line.replaceAll(NBSP, ' ');

const page = (
  members = TEAM,
  over: Partial<Parameters<typeof teamPageVm>[0]> = {},
) =>
  teamPageVm({
    sections: TeamRosterSystem.sectionsOf(members),
    managesTeam: true,
    avatars: new Map([[BarberId.of('ivan'), 'https://example.test/ivan.jpg']]),
    words: BG,
    locale: Locale.Bg,
    today: TODAY,
    reminders: [],
    owing: [],
    kept: [],
    ...over,
  });

describe('teamPageVm — the Team list', () => {
  it('words the three runs in the list’s order, each row a name over one quiet line', () => {
    const vm = page();
    expect(vm.lede).toBe('Хората в екипа и как стои всеки.');
    expect(vm.runs.map((run) => [run.teamRun, run.title])).toEqual([
      [TeamRun.Barbers, 'Бръснари'],
      [TeamRun.Others, 'Още в екипа'],
      [TeamRun.Departed, 'Напуснали'],
    ]);
    const lines = vm.runs.map((run) =>
      run.rows.map((row) => [row.name, read(row.line)]),
    );
    expect(lines).toEqual([
      [
        ['Иван Петров', 'Приема записи'],
        ['Георги Димов', 'Приема записи · Последен ден: 31.12'],
        ['Мартин Колев', 'Само за екипа'],
        ['Николай Стоянов', 'Подготовка · 3 от 5 · Без профил в приложението'],
      ],
      [
        ['Александър Тодоров', 'Администратор'],
        ['Елена Василева', 'Рецепция'],
        // A client's role is no staff level: it is not named.
        ['Мария Ангелова', 'Съдържание'],
      ],
      [['Стефан Илиев', 'Напусна на 30.09']],
    ]);
  });

  it('words a last day within the week as a reminder with «Удължи» — «Днес» on the day itself', () => {
    const georgi = {
      ...GEORGI,
      barberLastWorkingLocalDate: localDate('2026-11-20'),
    };
    const today = { ...IVAN, barberLastWorkingLocalDate: TODAY };
    const vm = page(TEAM, { reminders: [today, georgi] });
    expect(
      vm.reminders.map((notice) => ({
        ...notice,
        title: read(notice.title),
      })),
    ).toEqual([
      {
        barberId: 'ivan',
        title: 'Днес е последният ден на Иван',
        body: 'След него напуска екипа. Ако остава, удължи работния период.',
        action: 'Удължи',
        testId: 'team-reminder-ivan',
      },
      {
        barberId: 'georgi',
        title: 'Последният ден на Георги е пт, 20.11',
        body: 'След него напуска екипа. Ако остава, удължи работния период.',
        action: 'Удължи',
        testId: 'team-reminder-georgi',
      },
    ]);
    expect(page().reminders).toEqual([]);
  });

  it('words a leaver whose access is not stopped as a notice with «Опитай пак», and notes the row', () => {
    const owing = { ...STEFAN, teamMemberNote: TeamMemberNote.SessionsOwed };
    const vm = page([owing], { owing: [owing] });
    expect(vm.owing).toEqual([
      {
        barberId: 'stefan',
        title: 'Достъпът на Стефан не е спрян',
        body: 'Напусна екипа, но профилът още е отворен на някое устройство.',
        action: 'Опитай пак',
        testId: 'team-owing-stefan',
      },
    ]);
    expect(read(vm.runs[0]?.rows[0]?.line ?? '')).toBe(
      'Напусна на 30.09 · Достъпът не е спрян',
    );
  });

  it('words a leaver whose account kept its roles as a notice with «Роли» on that account, and notes the row', () => {
    const kept = {
      ...STEFAN,
      teamMemberNote: TeamMemberNote.AccessKept,
      memberKeptUserId: UserId.of('u-stefan'),
    };
    const vm = page([kept], { kept: [kept] });
    expect(vm.kept).toEqual([
      {
        barberId: 'stefan',
        accountUserId: 'u-stefan',
        title: 'Профилът на Стефан запази достъпа си',
        body: 'Напусна екипа, но профилът е на администратор и ролите му останаха. В „Роли“ махни „Бръснар“, а и „Администратор“, ако вече не управлява салона.',
        action: 'Роли',
        testId: 'team-kept-stefan',
      },
    ]);
    expect(read(vm.runs[0]?.rows[0]?.line ?? '')).toBe(
      'Напусна на 30.09 · Още е администратор',
    );
  });

  it('keeps each fact one word to the line breaker, the «·» on the line it ends', () => {
    const row = page().runs[0]?.rows[1];
    expect(row?.line).toBe(
      `Приема${NBSP}записи${NBSP}· Последен${NBSP}ден:${NBSP}31.12`,
    );
  });

  it('says a day’s year only outside the shop’s today’s, and always while today is unknown', () => {
    const leaver = (today: Parameters<typeof teamPageVm>[0]['today']) =>
      read(page([STEFAN], { today }).runs[0]?.rows[0]?.line ?? '');
    expect(leaver(TODAY)).toBe('Напусна на 30.09');
    expect(leaver(localDate('2027-01-02'))).toBe('Напусна на 30.09.2026 г.');
    expect(leaver(null)).toBe('Напусна на 30.09.2026 г.');
  });

  it('a leaver with no last day on record says only that they left', () => {
    const vm = page([{ ...STEFAN, barberLastWorkingLocalDate: null }]);
    expect(vm.runs[0]?.rows[0]?.line).toBe('Напусна');
  });

  it('gives a record its portrait where the catalogue has one, and a row its test id', () => {
    const rows = page().runs[0]?.rows ?? [];
    expect(rows[0]?.avatarSrc).toBe('https://example.test/ivan.jpg');
    expect(rows[1]?.avatarSrc).toBeNull();
    expect(rows[0]?.testId).toBe('team-member-ivan');
    expect(page().runs[1]?.rows[0]?.testId).toBe('team-member-u-owner');
    // A row leads to a record's page or to an account's, never both.
    expect([rows[0]?.barberId, rows[0]?.accountUserId]).toEqual(['ivan', null]);
    expect([
      page().runs[1]?.rows[0]?.barberId,
      page().runs[1]?.rows[0]?.accountUserId,
    ]).toEqual([null, 'u-owner']);
  });

  it('for someone who reaches the records alone: the profiles’ lede, no accounts and no note about one', () => {
    const vm = page(RECORDS, { managesTeam: false });
    expect(vm.lede).toBe('Профилите на бръснарите.');
    expect(vm.runs.map((run) => run.teamRun)).toEqual([
      TeamRun.Barbers,
      TeamRun.Departed,
    ]);
    expect(read(vm.runs[0]?.rows[3]?.line ?? '')).toBe('Подготовка · 3 от 5');
  });

  it('leaves an empty run out — an empty shop has no runs at all', () => {
    expect(page([IVAN, ELENA]).runs.map((run) => run.teamRun)).toEqual([
      TeamRun.Barbers,
      TeamRun.Others,
    ]);
    expect(page([]).runs).toEqual([]);
  });

  it('words the same rows in English', () => {
    const vm = page(TEAM, { words: EN, locale: Locale.En });
    expect(vm.lede).toBe('Everyone on the team and where each one stands.');
    expect(vm.runs.map((run) => run.title)).toEqual([
      'Barbers',
      'Also on the team',
      'Left',
    ]);
    expect(vm.runs[0]?.rows.map((row) => [row.name, read(row.line)])).toEqual([
      ['Ivan Petrov', 'Taking bookings'],
      ['Georgi Dimov', 'Taking bookings · Last day: Dec 31'],
      ['Martin Kolev', 'Team only'],
      ['Nikolay Stoyanov', 'Setting up · 3 of 5 · No account in the app'],
    ]);
    expect(vm.runs[1]?.rows.map((row) => row.line)).toEqual([
      'Admin',
      'Front desk',
      'Content',
    ]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const input = deepFreeze({
      sections: TeamRosterSystem.sectionsOf(TEAM),
      managesTeam: true,
      avatars: new Map<BarberId, string | null>(),
      words: BG,
      locale: Locale.Bg,
      today: TODAY,
      reminders: [GEORGI],
      owing: [STEFAN],
      kept: [],
    });
    expect(teamPageVm(input)).toEqual(teamPageVm(input));
  });
});

const holders = (members = TEAM) =>
  new Map(
    StaffPermissions.LEVELS.map((level) => [
      level,
      TeamRosterSystem.holdersOf(members, level),
    ]),
  );

describe('teamAddMenuVm — what the ＋ adds', () => {
  it('words each offer by its role’s own name, in the order it was handed', () => {
    expect(
      teamAddMenuVm(
        [Role.Barber, Role.Receptionist, Role.ContentManager, Role.Admin],
        BG,
      ),
    ).toEqual([
      { role: Role.Barber, label: 'Бръснар', testId: 'admin-team-add-barber' },
      {
        role: Role.Receptionist,
        label: 'Рецепция',
        testId: 'admin-team-add-receptionist',
      },
      {
        role: Role.ContentManager,
        label: 'Съдържание',
        testId: 'admin-team-add-content_manager',
      },
      {
        role: Role.Admin,
        label: 'Администратор',
        testId: 'admin-team-add-admin',
      },
    ]);
    expect(teamAddMenuVm([], BG)).toEqual([]);
  });

  it('words them in English', () => {
    expect(
      teamAddMenuVm([Role.Barber, Role.Admin], EN).map(
        (option) => option.label,
      ),
    ).toEqual(['Barber', 'Admin']);
  });
});

describe('memberFaceVm — the same person in permissions and Team', () => {
  it('uses the localized name with the barber record’s portrait', () => {
    expect(memberFaceVm(IVAN, Locale.Bg, portraits)).toEqual({
      id: 'barber/ivan',
      name: 'Иван Петров',
      avatarSrc: 'https://example.test/ivan.jpg',
    });
    expect(memberFaceVm(IVAN, Locale.En, portraits).name).toBe('Ivan Petrov');
  });

  it('keeps names for initials without a photo or a barber record', () => {
    expect(memberFaceVm(GEORGI, Locale.En, portraits)).toMatchObject({
      name: 'Georgi Dimov',
      avatarSrc: null,
    });
    expect(memberFaceVm(ELENA, Locale.Bg, portraits)).toEqual({
      id: 'account/u-elena',
      name: 'Елена Василева',
      avatarSrc: null,
    });
  });
});

describe('levelsVm — «Права»', () => {
  it('an untouched shop: every level on the standard, with its member count', () => {
    const vm = levelsVm({
      next: StaffPermissions.UNSET,
      unsaved: new Set(),
      holders: holders(),
      words: BG,
    });
    expect(
      vm.levels.map((row) => [row.name, row.holders, row.value, row.unsaved]),
    ).toEqual([
      ['Бръснар', '3 души', 'Стандартни', false],
      ['Рецепция', '1 човек', 'Стандартни', false],
      ['Съдържание', '1 човек', 'Стандартни', false],
    ]);
    expect([vm.adminTitle, vm.adminLine]).toEqual([
      'Администратор',
      'Може всичко, винаги',
    ]);
    expect(vm.levels.map((row) => row.testId)).toEqual([
      'permissions-level-barber',
      'permissions-level-receptionist',
      'permissions-level-content_manager',
    ]);
  });

  it('counts a level’s departures as the page would save them, and marks the levels not saved yet', () => {
    const vm = levelsVm({
      next: StaffPermissions.read({
        barberTimeOffScope: All,
        barberTeamOfferingsScope: Own,
        receptionistHoursScope: None,
      }),
      unsaved: new Set<StaffLevel>([Role.Receptionist]),
      holders: holders(),
      words: BG,
    });
    expect(vm.levels.map((row) => [row.value, row.unsaved])).toEqual([
      ['2 промени', false],
      ['1 промяна', true],
      ['Стандартни', false],
    ]);
  });

  it('counts all members, distinguishes an empty team and waits for loaded data', () => {
    const many = [
      IVAN,
      GEORGI,
      { ...NIKOLAY, memberRoles: [Role.Barber] },
      { ...OWNER, memberRoles: [Role.Admin, Role.Barber] },
      { ...ELENA, memberRoles: [Role.Receptionist, Role.Barber] },
    ];
    const row = (members: typeof TEAM | null) =>
      levelsVm({
        next: StaffPermissions.UNSET,
        unsaved: new Set(),
        holders: members === null ? null : holders(members),
        words: BG,
      }).levels;
    expect(row(many)[0]?.holders).toBe('5 души');
    expect(row([IVAN])[1]?.holders).toBe('Никой няма това ниво засега');
    expect(row(null).map((level) => level.holders)).toEqual(['', '', '']);
  });

  it('words the list in English', () => {
    const vm = levelsVm({
      next: StaffPermissions.read({ barberTimeOffScope: All }),
      unsaved: new Set(),
      holders: holders([IVAN, GEORGI, MARIA]),
      words: EN,
    });
    expect(vm.levels.map((row) => [row.name, row.holders, row.value])).toEqual([
      ['Barber', '2 members', '1 change'],
      ['Front desk', 'Nobody holds this level yet', 'Standard'],
      ['Content', '1 member', 'Standard'],
    ]);
    expect(vm.adminLine).toBe('May do everything, always');
  });
});

describe('levelPageVm — a level’s page', () => {
  const barberPage = (stored: Record<string, unknown> = {}, words = BG) =>
    levelPageVm({
      level: Role.Barber,
      next: StaffPermissions.read(stored),
      holders: [IVAN, GEORGI, MARTIN, NIKOLAY],
      words,
    });

  it('groups the capabilities as the catalogue does, each with its label', () => {
    const vm = barberPage();
    expect(vm.name).toBe('Бръснар');
    expect(vm.applies).toBe('4 души');
    expect(
      vm.groups.map((group) => [
        group.title,
        group.rows.map((row) => row.label),
      ]),
    ).toEqual([
      ['График', ['Блокира време', 'Променя работното време']],
      ['Клиенти', ['Вижда всички клиенти']],
      ['Анализи', ['Вижда анализи']],
      [
        'Екип',
        [
          'Редактира профил на бръснар',
          'Определя услуги и цени',
          'Управлява екипа',
        ],
      ],
      ['Посещения', ['Променя посещения', 'Отменя посещения']],
      ['Наличности и каса', ['Управлява наличностите']],
    ]);
  });

  it('«Съдържание» has no «Клиенти»: the clientele takes working the book, so there is nothing to choose', () => {
    const vm = levelPageVm({
      level: Role.ContentManager,
      next: StaffPermissions.UNSET,
      holders: [MARIA],
      words: BG,
    });
    expect(vm.groups.map((group) => group.title)).toEqual([
      'График',
      'Анализи',
      'Екип',
    ]);
  });

  it('a value where the cell offers «Само своите», a switch where it does not', () => {
    const rows = barberPage().groups.flatMap((group) => group.rows);
    const hours = rows.find(
      (row) => row.staffCapability === StaffCapability.Hours,
    );
    expect(hours).toMatchObject({
      isSwitch: false,
      accessScope: Own,
      changed: false,
      key: 'barber-HOURS',
    });
    expect(hours?.options).toEqual([
      { id: None, label: 'Не', testId: 'permission-scope-barber-HOURS-NONE' },
      {
        id: Own,
        label: 'Само своите',
        testId: 'permission-scope-barber-HOURS-OWN',
      },
      {
        id: All,
        label: 'Всички',
        testId: 'permission-scope-barber-HOURS-ALL',
      },
    ]);
    const manage = rows.find(
      (row) => row.staffCapability === StaffCapability.TeamManage,
    );
    expect(manage).toMatchObject({ isSwitch: true, on: false });
    // The front desk has no «own»: every row a switch.
    const desk = levelPageVm({
      level: Role.Receptionist,
      next: StaffPermissions.UNSET,
      holders: [ELENA],
      words: BG,
    });
    const deskRows = desk.groups.flatMap((group) => group.rows);
    expect(deskRows.every((row) => row.isSwitch)).toBe(true);
    expect(deskRows.map((row) => row.on)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(desk.applies).toBe('1 човек');
  });

  it('a changed row is marked and says what the standard was — a value’s scope, a switch’s state', () => {
    const vm = barberPage({
      barberTimeOffScope: All,
      barberTeamOfferingsScope: Own,
      barberTeamManageScope: All,
    });
    const rows = vm.groups.flatMap((group) => group.rows);
    expect(
      rows
        .filter((row) => row.changed)
        .map((row) => [
          row.staffCapability,
          row.options.find((option) => option.id === row.accessScope)?.label,
          row.standardWas,
        ]),
    ).toEqual([
      [StaffCapability.TimeOff, 'Всички', 'Стандартно: Само своите'],
      [StaffCapability.TeamOfferings, 'Само своите', 'Стандартно: Не'],
      [StaffCapability.TeamManage, 'Всички', 'Стандартно: изключено'],
    ]);
    expect(vm.departs).toBe(true);
    expect(barberPage().departs).toBe(false);

    // A switch whose standard is on.
    const desk = levelPageVm({
      level: Role.Receptionist,
      next: StaffPermissions.read({ receptionistHoursScope: None }),
      holders: [],
      words: BG,
    });
    const cut = desk.groups
      .flatMap((group) => group.rows)
      .find((row) => row.changed);
    expect(cut?.standardWas).toBe('Стандартно: включено');
    expect(cut?.on).toBe(false);
    expect(desk.applies).toBe('Никой няма това ниво засега');
  });

  it('says nothing of who it applies to while the team has not loaded', () => {
    expect(
      levelPageVm({
        level: Role.Barber,
        next: StaffPermissions.UNSET,
        holders: null,
        words: BG,
      }).applies,
    ).toBe('');
  });

  it('words the page in English', () => {
    const vm = barberPage({ barberTimeOffScope: All }, EN);
    expect(vm.name).toBe('Barber');
    expect(vm.applies).toBe('4 members');
    expect(vm.groups.map((group) => group.title)).toEqual([
      'Schedule',
      'Clients',
      'Analytics',
      'Team',
      'Visits',
      'Stock and till',
    ]);
    const blocked = vm.groups[0]?.rows[0];
    expect([
      blocked?.options.find((option) => option.id === blocked.accessScope)
        ?.label,
      blocked?.standardWas,
    ]).toEqual(['Everyone', 'Standard: Own only']);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const input = deepFreeze({
      level: Role.Barber,
      next: StaffPermissions.read({ barberTimeOffScope: All }),
      holders: [IVAN, GEORGI],
      words: BG,
    } as const);
    expect(levelPageVm(input)).toEqual(levelPageVm(input));
  });
});
