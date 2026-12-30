import {
  appointmentFixture,
  locationFixture,
} from '@creativo/domains/booking/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  BarberEdit,
  BarberLinkChange,
  TeamMemberNote,
} from '@creativo/domains/team/components';
import { E164 } from '@creativo/domains/foundation/components';
import { Role } from '@creativo/domains/identity/components';
import { GovernanceErrorCode } from '@creativo/domains/governance/errors';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  LocalDate,
  LocationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
} from '@creativo/domains/contracts/testing';
import { userFixture } from '@creativo/domains/identity/testing';
import { type TeamBedOptions, teamBed } from '../team-bed.spec-support';
import {
  GEORGI,
  IVAN,
  RECORDS,
  STEFAN,
  TEAM,
} from '../team.fixtures.spec-support';
import { AdminTeam } from './admin-team';

/*
 * «Екип» — the Team page: what it draws for whoever is looking, from the
 * rows `listTeam` answered.
 */

const NBSP = ' ';

async function render(options: TeamBedOptions = {}) {
  const bed = teamBed(options);
  await TestBed.configureTestingModule({
    imports: [AdminTeam],
    providers: bed.providers,
  }).compileComponents();
  const fixture = TestBed.createComponent(AdminTeam);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  const piece = (id: string) =>
    root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const text = (element: Element | null | undefined) =>
    (element?.textContent ?? '')
      .replaceAll(NBSP, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const type = async (id: string, value: string): Promise<void> => {
    const field = piece(id) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const press = async (id: string): Promise<void> => {
    piece(id)?.click();
    await settle();
  };
  /** A sheet's exit transition ends — no test browser runs it by itself. */
  const left = async (sheetId: string): Promise<void> => {
    const ended = new Event('transitionend');
    Object.defineProperty(ended, 'propertyName', { value: 'opacity' });
    document.getElementById(sheetId)?.dispatchEvent(ended);
    await settle();
  };
  return { fixture, root, piece, text, type, press, left, settle, ...bed };
}

describe('AdminTeam — «Екип»', () => {
  it('asks for the team once on arrival and draws the three runs, each person a name over one quiet line', async () => {
    const { root, piece, text, listed } = await render({ members: TEAM });

    expect(listed).toEqual([{}]);
    expect(piece('admin-team')?.getAttribute('data-load')).toBe('READY');
    expect(text(piece('admin-team-title'))).toBe('Екип');
    expect(text(piece('admin-team-lede'))).toBe(
      'Хората в екипа и как стои всеки.',
    );
    expect(
      [...root.querySelectorAll('h2')].map((heading) => text(heading)),
    ).toEqual(['Бръснари', 'Още в екипа', 'Напуснали', 'Достъп']);
    expect(text(piece('team-member-georgi'))).toContain('Георги Димов');
    expect(text(piece('team-member-georgi'))).toContain(
      'Приема записи · Последен ден: 31.12',
    );
    expect(text(piece('team-member-nikolay'))).toContain(
      'Подготовка · 3 от 5 · Без профил в приложението',
    );
    expect(text(piece('team-member-u-elena'))).toContain('Елена Василева');
    expect(text(piece('team-member-u-elena'))).toContain('Рецепция');
    expect(text(piece('team-member-stefan'))).toContain('Напусна на 30.09');
  });

  it('speaks every module heading as one: `uiHeaderProminence="increased"` on its modules reaches them', async () => {
    // ≙ `.headerProminence(.increased)` on a container: the page writes it once
    // on its modules, and every heading inside takes it.
    const { root } = await render();
    const headers = [
      ...root.querySelectorAll('.team-page__modules ui-section-header'),
    ];
    expect(headers.length).toBeGreaterThan(0);
    for (const header of headers) {
      expect(header.getAttribute('data-header-prominence')).toBe('increased');
    }
  });

  it('a barber record’s row leads to its page, and an account with no record to its own', async () => {
    const { root, piece } = await render({ members: TEAM });
    const rows = [
      ...root.querySelectorAll<HTMLElement>('[data-testid^="team-member-"]'),
    ];
    expect(rows).toHaveLength(8);
    expect(piece('team-member-nikolay')?.tagName).toBe('A');
    expect(piece('team-member-nikolay')?.getAttribute('href')).toBe(
      '/admin/team/member/nikolay',
    );
    expect(piece('team-member-stefan')?.getAttribute('href')).toBe(
      '/admin/team/member/stefan',
    );
    // A staff account with no record leads to its own page.
    expect(piece('team-member-u-elena')?.getAttribute('href')).toBe(
      '/admin/team/account/u-elena',
    );
  });

  it('ends every row that leads to a page in one chevron, the row’s own (≙ a NavigationLink in a List)', async () => {
    const { root } = await render({ members: TEAM });
    const links = [...root.querySelectorAll<HTMLElement>('a[uiListRow]')];
    // The eight people and «Права».
    expect(links).toHaveLength(9);
    for (const row of links) {
      const marks = row.querySelectorAll('ui-icon[data-name="nav.disclosure"]');
      expect(marks).toHaveLength(1);
      expect(marks[0]?.classList.contains('ui-list-row__disclosure')).toBe(
        true,
      );
    }
    // The page writes none of its own.
    expect(
      root.querySelectorAll(
        'ui-icon[data-name="nav.disclosure"]:not(.ui-list-row__disclosure)',
      ),
    ).toHaveLength(0);
  });

  it('whoever manages the team finds the ＋ in the bar; a content editor does not', async () => {
    const { piece, lookingAs, settle } = await render({ members: TEAM });
    expect(
      piece('admin-team-add')
        ?.querySelector('.ui-label__title')
        ?.textContent?.trim(),
    ).toBe('Добави човек в екипа');
    expect(piece('team-add-sheet')).toBeNull();

    lookingAs([Role.ContentManager]);
    await settle();
    expect(piece('admin-team-add')).toBeNull();
  });

  it('recovers the start day from the same shop when its individual read fails', async () => {
    const { piece, press, left, type } = await render({
      members: TEAM,
      locations: [locationFixture()],
      failedClockReads: 3,
    });
    await press('admin-team-add');
    await press('admin-team-add-barber');
    await press('team-barber-account-skip');
    await left('team-barber-account-sheet');
    await type('team-add-name', 'Ива');
    expect(piece('team-add-retry-clock')).toBeNull();
    expect((piece('team-add-save') as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps the name on a clock failure and only saves after a successful retry', async () => {
    const { piece, calls, press, left, type, settle } = await render({
      members: TEAM,
      failedClockReads: 2,
      locations: [locationFixture({ id: LocationId.of('another-shop') })],
    });
    await press('admin-team-add');
    await press('admin-team-add-barber');
    await press('team-barber-account-skip');
    await left('team-barber-account-sheet');
    await type('team-add-name', 'Ива');
    expect((piece('team-add-save') as HTMLButtonElement).disabled).toBe(true);
    expect(calls.adds).toHaveLength(0);
    await press('team-add-retry-clock');
    expect(piece('team-add-retry-clock')).toBeNull();
    expect((piece('team-add-name') as HTMLInputElement).value).toBe('Ива');
    await press('team-add-save');
    await settle();
    expect(calls.adds).toHaveLength(1);
    expect(calls.adds[0]).toMatchObject({
      barberStartsLocalDate: ZonedTimeSystem.shopNow(
        FIXTURE_NOW_UTC_MS,
        FIXTURE_TIME_ZONE,
      ).localDate,
    });
  });

  it('the ＋ asks for the account first; «Без профил» opens the add sheet: a name and «Добави» create the record, starting today, and its page opens', async () => {
    const { fixture, piece, calls, settle, left } = await render({
      members: TEAM,
    });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    // The owner's ＋ is a menu: a barber is its first answer — and the
    // account comes first (account first, A2).
    piece('admin-team-add')?.click();
    await settle();
    expect(piece('team-add-sheet')).toBeNull();
    piece('admin-team-add-barber')?.click();
    await settle();
    expect(piece('team-barber-account-sheet')).not.toBeNull();
    expect(piece('team-add-sheet')).toBeNull();
    piece('team-barber-account-skip')?.click();
    await settle();
    await left('team-barber-account-sheet');
    expect(piece('team-barber-account-sheet')).toBeNull();
    expect(piece('team-add-sheet')).not.toBeNull();
    expect(piece('team-add-account')).toBeNull();
    const save = piece('team-add-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    // «Копирай от»: the picker draws the row's value itself (≙ a menu
    // Picker in a Form row) — the chosen name and the design system's ⌃⌄ —
    // named for what it chooses.
    const copy = piece('team-add-copy') as HTMLButtonElement;
    expect(copy.classList.contains('ui-choice-menu__trigger')).toBe(true);
    expect(copy.closest('ui-choice-menu')?.getAttribute('data-trigger')).toBe(
      'rowValue',
    );
    expect(copy.getAttribute('aria-label')).toBe('Копирай цените от: Никого');
    expect(
      copy.querySelector(':scope > ui-icon')?.getAttribute('data-name'),
    ).toBe('field.popUp');
    expect(copy.disabled).toBe(false);

    const name = piece('team-add-name') as HTMLInputElement;
    name.value = 'Николай Стоянов';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(save.disabled).toBe(false);

    save.click();
    // While the add is saving the picker stands down (≙ `.disabled(_:)`).
    fixture.detectChanges();
    expect(copy.disabled).toBe(true);
    await settle();
    await settle();

    expect(calls.adds).toHaveLength(1);
    expect(calls.adds[0]).toMatchObject({
      name: { bg: 'Николай Стоянов', en: null },
      // Today, on the shop's own clock.
      barberStartsLocalDate: ZonedTimeSystem.shopNow(
        FIXTURE_NOW_UTC_MS,
        FIXTURE_TIME_ZONE,
      ).localDate,
      barberLastWorkingLocalDate: null,
    });
    // Nobody's prices were asked for: nothing is copied.
    expect(calls.offerings).toEqual([]);
    // The sheet leaves — its exit transition ends, which no test browser
    // runs by itself — and then the new record's page opens: the act's name
    // is the record's id.
    expect(navigate).not.toHaveBeenCalled();
    const ended = new Event('transitionend');
    Object.defineProperty(ended, 'propertyName', { value: 'opacity' });
    document.getElementById('team-add-sheet')?.dispatchEvent(ended);
    await settle();
    expect(piece('team-add-sheet')).toBeNull();
    expect(navigate).toHaveBeenCalledWith([
      '/admin/team/member',
      calls.adds[0]?.operationId,
    ]);
  });

  it('gives the owner the way to «Права», saying how far the shop is from the standard', async () => {
    const { piece, text, liveCells, settle } = await render({ members: TEAM });
    const row = piece('admin-team-permissions');
    expect(row?.getAttribute('href')).toBe('/admin/team/permissions');
    expect(text(piece('admin-team-permissions-value'))).toBe('Стандартни');

    liveCells({
      barberTimeOffScope: AccessScope.All,
      receptionistHoursScope: AccessScope.None,
    });
    await settle();
    expect(text(piece('admin-team-permissions-value'))).toBe('2 промени');
  });

  it('reviews a holiday with the weekly hours and discards an outdated preview after any edit', async () => {
    const shop = locationFixture();
    const { piece, press, type, hoursWrites } = await render({
      members: TEAM,
      locations: [shop],
    });
    await press('admin-team-hours');
    await press('hours-location-' + shop.id);
    await type('hours-from-0', '21:00');
    await press('hours-review');
    expect(piece('hours-message')).not.toBeNull();
    expect(hoursWrites).toEqual([]);
    await type('hours-from-0', '10:00');
    await press('hours-add');
    await press('hours-review');
    expect(hoursWrites[0]).toMatchObject({
      locationId: shop.id,
      closedDates: ['2026-09-28'],
      reviewDigest: null,
    });
    await press('hours-remove-2026-09-28');
    expect(piece('hours-save')).toBeNull();
    await press('hours-review');
    await press('hours-save');
    expect(hoursWrites[2]).toMatchObject({
      closedDates: [],
      reviewDigest: 'digest',
    });
    expect(piece('location-hours-saved')).not.toBeNull();
  });

  it('lets the owner open an affected appointment after pausing a day without moving it', async () => {
    const shop = locationFixture();
    const { id, localDate, startMinutes, endMinutes } = appointmentFixture();
    const { piece, press, hoursWrites } = await render({
      members: TEAM,
      locations: [shop],
      hoursAffected: [{ id, localDate, startMinutes, endMinutes }],
    });
    await press('admin-team-hours');
    await press('hours-location-' + shop.id);
    expect(piece('hours-pause-scope')).not.toBeNull();
    await press('hours-add');
    await press('hours-review');
    expect(piece('hours-attention')).toBeNull();
    await press('hours-save');
    expect(hoursWrites).toHaveLength(2);
    expect(piece('location-hours-saved')).not.toBeNull();
    expect(piece('hours-message')).toBeNull();
    expect(piece('hours-attention')?.getAttribute('href')).toContain(
      'visit=' + id,
    );
    expect(piece('hours-attention')?.getAttribute('href')).toContain(
      'day=' + localDate,
    );
  });

  it('does not present a shop pause to a support operator with staff roles but no shop admin role', async () => {
    const { piece } = await render({
      members: TEAM,
      roles: [Role.Sysadmin, Role.Receptionist],
    });
    expect(piece('admin-team-hours')).toBeNull();
  });

  it('validates, reviews and saves only the latest policy draft', async () => {
    const { piece, press, type, policyWrites, text } = await render({
      members: TEAM,
    });
    await press('admin-team-policy');
    await press('booking-policy-review');
    expect(piece('booking-policy-save')).toBeNull();
    await type('booking-policy-horizon', '0');
    await press('booking-policy-review');
    expect(piece('booking-policy-message')).not.toBeNull();
    expect(piece('booking-policy-save')).toBeNull();
    await type('booking-policy-horizon', '4');
    await press('booking-policy-review');
    expect(text(piece('booking-policy-preview'))).toContain('2 → 4');
    await type('booking-policy-party', '3');
    expect(piece('booking-policy-save')).toBeNull();
    await type('booking-policy-lead', '0');
    await type('booking-policy-window', '6');
    await press('booking-policy-review');
    expect(text(piece('booking-policy-preview'))).toContain('24 → 6');
    expect(policyWrites).toEqual([]);
    await press('booking-policy-save');
    expect(policyWrites).toEqual([
      {
        maxPartySize: 3,
        minLeadMinutes: 0,
        horizonMonths: 4,
        expectedMaxPartySize: 5,
        expectedMinLeadMinutes: 120,
        expectedHorizonMonths: 2,
        cancellationWindowHours: 6,
        expectedCancellationWindowHours: 24,
      },
    ]);
    expect(piece('booking-policy-saved')).not.toBeNull();
  });

  it('for a content editor: the records alone, the profiles’ lede and no «Права»', async () => {
    const { root, piece, text } = await render({
      roles: [Role.ContentManager],
      members: RECORDS,
    });

    expect(text(piece('admin-team-lede'))).toBe('Профилите на бръснарите.');
    expect(
      [...root.querySelectorAll('h2')].map((heading) => text(heading)),
    ).toEqual(['Бръснари', 'Напуснали']);
    expect(piece('admin-team-permissions')).toBeNull();
    expect(piece('admin-team-policy')).toBeNull();
    // No account was read for this person: no row speaks of one.
    expect(text(root)).not.toContain('Без профил');
  });

  it('says an empty shop in words', async () => {
    const { piece, text } = await render({ members: [] });
    expect(piece('admin-team')?.getAttribute('data-load')).toBe('EMPTY');
    expect(text(piece('admin-team-empty'))).toBe('Още няма никого в екипа.');
  });

  it('a refused read is said in the catalogue’s words, with a way to try again that reads once more', async () => {
    const refused = PipelineError.fromWire('functions/permission-denied', {
      errorCode: 'ACCESS_DENIED',
      staffCapability: 'TEAM_MANAGE',
    });
    const { piece, text, listed, listAnswers, settle } = await render({
      listRefusal: refused,
    });

    expect(piece('admin-team')?.getAttribute('data-load')).toBe('FAILED');
    expect(text(piece('admin-team-failed'))).toContain(
      'Нямаш право да управляваш екипа.',
    );
    // A refusal with a reason keeps its tone.
    expect(piece('admin-team-failed')?.getAttribute('data-tone')).toBe(
      'destructive',
    );

    listAnswers(TEAM);
    piece('admin-team-retry')?.click();
    await settle();
    expect(listed).toHaveLength(2);
    expect(piece('admin-team')?.getAttribute('data-load')).toBe('READY');
    expect(piece('admin-team-failed')).toBeNull();
  });

  it('a read that failed with no reason of its own says what did not load, as a fact, never a line that repeats its button', async () => {
    const { piece, text } = await render({
      listRefusal: PipelineError.bare(PipelineErrorCode.Unavailable),
    });

    const notice = piece('admin-team-failed');
    expect(notice?.getAttribute('data-tone')).toBe('neutral');
    expect(text(notice)).toContain('Екипът не се зареди.');
    expect(text(notice)).not.toContain('Нещо се обърка');
    expect(piece('admin-team-retry')).not.toBeNull();
  });
});

describe('AdminTeam — the ＋: a barber, or a role for a registered account («Добави в екипа»)', () => {
  /** A registered client the lookup finds. */
  const georgi = userFixture({
    id: UserId.of('u-georgi'),
    firstName: 'Георги',
    lastName: 'Иванов',
    phone: E164.of('+359881112233'),
  });
  /** The change was written; the person's sessions were not ended. */
  const UNREVOKED = PipelineError.fromWire('functions/aborted', {
    errorCode: GovernanceErrorCode.RolesSessionsNotRevoked,
  });
  /** The typing rests, and the index answers. */
  const rested = async (settle: () => Promise<void>): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 320));
    await settle();
  };

  it('is a menu for the owner: a barber, then the three roles an account can be given', async () => {
    const { root, piece, press, text } = await render({ members: TEAM });
    expect(piece('admin-team-add')?.getAttribute('aria-haspopup')).toBe('menu');

    await press('admin-team-add');

    expect(
      [
        ...root.querySelectorAll<HTMLElement>(
          '[data-testid^="admin-team-add-"]',
        ),
      ].map((option) => text(option)),
    ).toEqual(['Бръснар', 'Рецепция', 'Съдържание', 'Администратор']);
    // What to add is an act: each is the menu's command (≙ a Button in a
    // toolbar Menu), not a row of a list picked into a field.
    for (const option of root.querySelectorAll(
      '[data-testid^="admin-team-add-"]',
    )) {
      expect(option.getAttribute('data-menu-item-style')).toBe('row');
      expect(option.getAttribute('role')).toBe('menuitem');
    }
    // Nothing is open yet: the menu only asks which.
    expect(piece('team-add-sheet')).toBeNull();
    expect(piece('team-role-sheet')).toBeNull();
  });

  it('is the act itself for someone who manages the team and assigns no roles: no menu, the add sheet at once', async () => {
    const { root, piece, press } = await render({
      members: TEAM,
      roles: [Role.Receptionist],
      stored: { receptionistTeamManageScope: AccessScope.All },
    });
    expect(piece('admin-team-add')?.getAttribute('aria-haspopup')).toBeNull();
    expect(
      root.querySelectorAll('[data-testid^="admin-team-add-"]'),
    ).toHaveLength(0);

    await press('admin-team-add');

    // The one thing the ＋ adds: the account step at once, no menu.
    expect(piece('team-barber-account-sheet')).not.toBeNull();
  });

  it('a barber made from an account: the account step offers the team’s accounts with no record; the add sheet names the account and takes its name; «Добави» makes the record and links that account', async () => {
    const { piece, calls, settle, left, press, text } = await render({
      members: TEAM,
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await press('admin-team-add');
    await press('admin-team-add-barber');
    // The team's own accounts with no record: the front desk, the editor.
    const rows = [
      ...(piece('team-barber-account-list')?.querySelectorAll<HTMLElement>(
        '[data-testid^="team-barber-account-"]',
      ) ?? []),
    ].map((row) => row.dataset['testid']);
    expect(rows).toContain('team-barber-account-u-elena');
    await press('team-barber-account-u-elena');
    await left('team-barber-account-sheet');

    expect(text(piece('team-add-account'))).toContain('Елена Василева');
    expect((piece('team-add-name') as HTMLInputElement).value).toBe(
      'Елена Василева',
    );
    await press('team-add-save');
    await settle();
    await settle();
    expect(calls.adds).toHaveLength(1);
    expect(calls.roles.at(-1)).toMatchObject({
      targetUserId: 'u-elena',
      expectedRoles: [Role.Receptionist],
      expectedLinkedBarberId: null,
      barberLinkChange: BarberLinkChange.Set,
      linkedBarberId: calls.adds.length > 0 ? expect.any(String) : null,
    });
    expect(calls.roles.at(-1)?.roles).toContain(Role.Barber);
  });

  it('a role opens on the team’s own people who do not hold it — a barber somebody signs in as, a colleague under another role — never the owner, a leaver or a record with no account', async () => {
    const { piece, press, text, settle, root } = await render({
      members: TEAM,
    });
    await press('admin-team-add');
    await press('admin-team-add-receptionist');
    await settle();

    expect(piece('team-role-sheet')).not.toBeNull();
    expect(text(root)).toContain(
      'Избери чий профил получава роля „Рецепция“. Човекът влиза в приложението с него.',
    );
    expect(text(root)).toContain('От екипа');
    expect(text(piece('team-role-u-ivan'))).toContain('Иван Петров');
    expect(text(piece('team-role-u-ivan'))).toContain('Бръснар');
    expect(text(piece('team-role-u-maria'))).toContain('Съдържание');
    // Holds it already; the viewer; a leaver; nobody signs in as Nikolay.
    expect(piece('team-role-u-elena')).toBeNull();
    expect(piece('team-role-u-owner')).toBeNull();
    expect(piece('team-role-u-stefan')).toBeNull();
    expect(piece('team-role-u-nikolay')).toBeNull();
  });

  it('a colleague picked is asked about first; «Добави» sends the role beside what they hold, the list is read again, and their page opens', async () => {
    const { piece, press, left, text, settle, calls, listed } = await render({
      members: TEAM,
    });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    await press('admin-team-add');
    await press('admin-team-add-receptionist');
    await settle();
    const before = listed.length;

    await press('team-role-u-maria');
    expect(text(piece('team-role-question'))).toContain(
      'Да дам ли на Мария Ангелова роля „Рецепция“?',
    );
    expect(text(piece('team-role-question'))).toContain(
      'Мария ще трябва да влезе отново в приложението.',
    );
    expect(calls.roles).toEqual([]);

    await press('team-role-confirm');
    await settle();

    expect(calls.roles).toEqual([
      expect.objectContaining({
        targetUserId: 'u-maria',
        expectedRoles: [Role.ContentManager, Role.Client],
        expectedLinkedBarberId: null,
        roles: [Role.Client, Role.Receptionist, Role.ContentManager],
        barberLinkChange: BarberLinkChange.Keep,
      }),
    ]);
    expect(listed.length).toBeGreaterThan(before);
    // The sheet leaves, and then the account's own page opens.
    expect(navigate).not.toHaveBeenCalled();
    await left('team-role-sheet');
    expect(piece('team-role-sheet')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/admin/team/account', 'u-maria']);
  });

  it('a barber made an admin keeps the chair: the question says what an admin may do, and the barber’s page opens', async () => {
    const { piece, press, left, text, settle, calls } = await render({
      members: TEAM,
    });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    await press('admin-team-add');
    await press('admin-team-add-admin');
    await settle();

    await press('team-role-u-ivan');
    expect(text(piece('team-role-question'))).toContain(
      'Да дам ли на Иван Петров роля „Администратор“?',
    );
    expect(text(piece('team-role-question'))).toContain(
      'Иван ще може да променя всичко в салона, включително ролите и правата',
    );
    await press('team-role-confirm');
    await settle();

    expect(calls.roles).toEqual([
      expect.objectContaining({
        targetUserId: 'u-ivan',
        expectedRoles: IVAN.memberRoles,
        expectedLinkedBarberId: IVAN.barberId,
        roles: [Role.Barber, Role.Admin],
        barberLinkChange: BarberLinkChange.Keep,
      }),
    ]);
    await left('team-role-sheet');
    expect(navigate).toHaveBeenCalledWith([
      '/admin/team/member',
      IVAN.barberId,
    ]);
  });

  it('«Отказ» sends nothing and the sheet stays', async () => {
    const { piece, press, settle, calls } = await render({ members: TEAM });
    await press('admin-team-add');
    await press('admin-team-add-content_manager');
    await settle();
    await press('team-role-u-elena');
    await press('team-role-cancel');
    await settle();

    expect(calls.roles).toEqual([]);
    expect(piece('team-role-sheet')).not.toBeNull();
  });

  it('a lookup asks the index once the typing rests; a registered client found takes the role beside «client»', async () => {
    const { piece, press, left, type, text, settle, calls } = await render({
      members: TEAM,
      accounts: [georgi],
    });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    await press('admin-team-add');
    await press('admin-team-add-receptionist');
    await settle();

    await type('team-role-query', 'Георги');
    expect(calls.searched).toEqual([]);
    await rested(settle);

    expect(calls.searched).toEqual(['георги']);
    expect(text(piece('team-role-u-georgi'))).toContain('Георги Иванов');
    expect(text(piece('team-role-u-georgi'))).toContain('+359 88 111 2233');
    // The team's own people gave way to the lookup's answer.
    expect(piece('team-role-u-maria')).toBeNull();

    await press('team-role-u-georgi');
    await press('team-role-confirm');
    await settle();

    expect(calls.roles[0]).toMatchObject({
      targetUserId: 'u-georgi',
      expectedRoles: [Role.Client],
      expectedLinkedBarberId: null,
      roles: [Role.Client, Role.Receptionist],
      barberLinkChange: BarberLinkChange.Keep,
    });
    await left('team-role-sheet');
    expect(navigate).toHaveBeenCalledWith(['/admin/team/account', 'u-georgi']);
  });

  it('a refused change is said in the sheet, which stays; nothing opens', async () => {
    const { piece, press, text, settle, rolesRefuse } = await render({
      members: TEAM,
    });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    rolesRefuse(
      PipelineError.fromWire('functions/permission-denied', {
        errorCode: GovernanceErrorCode.RolesForbidden,
      }),
    );
    await press('admin-team-add');
    await press('admin-team-add-receptionist');
    await settle();
    await press('team-role-u-maria');
    await press('team-role-confirm');
    await settle();

    expect(piece('team-role-sheet')).not.toBeNull();
    expect(text(piece('team-role-refusal')).length).toBeGreaterThan(0);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a role that landed without ending the person’s sessions: the sheet leaves, the page says so and retries — and opens nothing', async () => {
    const { piece, press, left, text, settle, calls, rolesRefuse } =
      await render({ members: TEAM });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    rolesRefuse(UNREVOKED);
    await press('admin-team-add');
    await press('admin-team-add-receptionist');
    await settle();
    await press('team-role-u-maria');
    await press('team-role-confirm');
    await settle();
    await left('team-role-sheet');

    expect(piece('team-role-sheet')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(text(piece('admin-team-sessions-pending'))).toContain(
      'старите сесии на профила не бяха прекратени',
    );

    // «Опитай пак»: the same change again; the server ends them.
    rolesRefuse(null);
    await press('admin-team-sessions-retry');
    await settle();
    expect(calls.roles).toHaveLength(2);
    expect(calls.roles[1]).toMatchObject({
      targetUserId: 'u-maria',
      expectedRoles: [Role.Client, Role.Receptionist, Role.ContentManager],
      expectedLinkedBarberId: null,
      requireUnchanged: true,
      roles: [Role.Client, Role.Receptionist, Role.ContentManager],
      barberLinkChange: BarberLinkChange.Keep,
    });
    expect(piece('admin-team-sessions-pending')).toBeNull();
  });

  describe('the notices above the list (team onboarding D10)', () => {
    const TODAY = ZonedTimeSystem.shopNow(
      FIXTURE_NOW_UTC_MS,
      FIXTURE_TIME_ZONE,
    ).localDate;
    const soon = {
      ...GEORGI,
      barberLastWorkingLocalDate: LocalDate.addDays(TODAY, 3),
    };
    const owing = { ...STEFAN, teamMemberNote: TeamMemberNote.SessionsOwed };

    it('reminds whoever manages the team of a last day within the week, and «Удължи» opens that record’s working period', async () => {
      const { piece, text, press } = await render({
        members: [IVAN, soon, STEFAN],
      });
      const reminder = piece('team-reminder-georgi');
      expect(text(reminder?.querySelector('[uiNoticeTitle]'))).toMatch(
        /^Последният ден на Георги е /,
      );
      expect(text(reminder)).toContain(
        'След него напуска екипа. Ако остава, удължи работния период.',
      );
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigate')
        .mockResolvedValue(true);
      await press('team-reminder-extend');
      expect(navigate).toHaveBeenCalledWith(['/admin/team/member', 'georgi'], {
        queryParams: { edit: 'period' },
      });
    });

    it('reminds nobody who cannot extend a period, and nothing of a last day further off', async () => {
      const editor = await render({
        members: [IVAN, soon],
        roles: [Role.ContentManager],
      });
      expect(editor.piece('team-reminder-georgi')).toBeNull();
      TestBed.resetTestingModule();
      const far = await render({ members: [IVAN, GEORGI] });
      expect(far.piece('team-reminder-georgi')).toBeNull();
    });

    it('says a leaver’s account kept its roles, and «Роли» leads to that account', async () => {
      const kept = {
        ...STEFAN,
        teamMemberNote: TeamMemberNote.AccessKept,
        memberKeptUserId: UserId.of('u-stefan'),
      };
      const { piece, text } = await render({ members: [IVAN, kept] });
      const notice = piece('team-kept-stefan');
      expect(text(notice?.querySelector('[uiNoticeTitle]'))).toBe(
        'Профилът на Стефан запази достъпа си',
      );
      expect(text(piece('team-member-stefan'))).toContain(
        'Още е администратор',
      );
      expect(
        notice
          ?.querySelector('[data-testid="team-kept-roles"]')
          ?.getAttribute('href'),
      ).toBe('/admin/team/account/u-stefan');
    });

    it('says a leaver’s access is not stopped and «Опитай пак» ends the owed sessions — a refusal said in the notice', async () => {
      const { piece, text, press, settle, calls, refuses, listAnswers } =
        await render({ members: [IVAN, owing] });
      const notice = piece('team-owing-stefan');
      expect(text(notice?.querySelector('[uiNoticeTitle]'))).toBe(
        'Достъпът на Стефан не е спрян',
      );
      expect(text(piece('team-member-stefan'))).toContain(
        'Достъпът не е спрян',
      );

      refuses(
        'editBarber',
        PipelineError.fromWire('functions/unavailable', {
          errorCode: 'TEAM_SESSIONS_NOT_ENDED',
          barberId: 'stefan',
        }),
      );
      await press('team-owing-retry');
      await settle();
      expect(calls.edits.at(-1)).toMatchObject({
        barberEdit: BarberEdit.EndSessions,
        barberId: 'stefan',
      });
      expect(text(piece('team-owing-stefan'))).toContain(
        'Достъпът още не е спрян. Опитай пак след малко.',
      );

      refuses('editBarber', null);
      listAnswers([IVAN, STEFAN]);
      await press('team-owing-retry');
      await settle();
      expect(piece('team-owing-stefan')).toBeNull();
    });
  });
});
