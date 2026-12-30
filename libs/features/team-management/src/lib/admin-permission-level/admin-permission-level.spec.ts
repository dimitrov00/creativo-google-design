import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Result } from '@creativo/domains/foundation/primitives';
import { STAFF_PERMISSIONS_PORTS } from '@creativo/infrastructure/ports';
import { Role } from '@creativo/domains/identity/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { PermissionsStore } from '../permissions.store';
import { type TeamBedOptions, teamBed } from '../team-bed.spec-support';
import {
  IVAN,
  NIKOLAY_RECORD,
  OWNER,
  TEAM,
} from '../team.fixtures.spec-support';
import { AdminPermissionLevel } from './admin-permission-level';

/*
 * A level's page: one question a row, a value or a switch, the changed row
 * marked, «Върни стандартните» and the save.
 */

async function render(level: string, options: TeamBedOptions = {}) {
  const bed = teamBed({ members: TEAM, ...options });
  await TestBed.configureTestingModule({
    imports: [AdminPermissionLevel],
    providers: [
      ...bed.providers,
      {
        provide: STAFF_PERMISSIONS_PORTS,
        useValue: { observeStaffDirectory: () => of(Result.ok(null)) },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(AdminPermissionLevel);
  fixture.componentRef.setInput('level', level);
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
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const all = (selector: string) => [
    ...root.querySelectorAll<HTMLElement>(selector),
  ];
  return {
    fixture,
    root,
    piece,
    text,
    all,
    settle,
    store: TestBed.inject(PermissionsStore),
    ...bed,
  };
}

describe('AdminPermissionLevel — a level’s page', () => {
  it('shows the signed-in Admin separately, with available profiles and no action on self', async () => {
    const { piece, text, all } = await render('barber', {
      barbers: [NIKOLAY_RECORD],
    });
    expect(text(piece('level-viewer'))).toContain(OWNER.memberAccountName);
    expect(piece('level-viewer')?.querySelector('ui-avatar')).toBeTruthy();
    expect(piece('level-viewer')?.querySelector('button')).toBeNull();
    expect(all('[data-testid^="level-holder-"]')).toHaveLength(3);
    expect(piece('level-actions-u-ivan')).toBeTruthy();
    expect(
      piece('level-link-nikolay')?.querySelector('ui-avatar'),
    ).toBeTruthy();
    expect(piece('level-link-stefan')).toBeNull();
    expect(piece('level-add')?.getAttribute('href')).toBe(
      '/admin/team?add=barber',
    );
  });

  it('keeps a linked Admin in the roster once, with access locked', async () => {
    const { piece, text } = await render('barber', {
      members: [
        {
          ...IVAN,
          memberUserId: OWNER.memberUserId,
          memberRoles: [Role.Barber, Role.Admin],
        },
      ],
    });
    expect(text(piece('level-holder-u-owner'))).toContain('Вие');
    expect(piece('level-viewer')).toBeNull();
    expect(piece('level-actions-u-owner')).toBeNull();
  });

  it('does not expose membership actions to non-admin staff', async () => {
    const { piece } = await render('barber', { roles: [Role.Receptionist] });
    expect(piece('level-members')).toBeNull();
  });

  it('«Бръснар»: ten settings across six groups with three switches', async () => {
    const { piece, text, all } = await render('barber');

    expect(piece('admin-permission-level')?.getAttribute('data-level')).toBe(
      'barber',
    );
    expect(text(piece('admin-permission-level-title'))).toBe('Бръснар');
    expect(text(piece('admin-permission-level-applies'))).toBe('3 души');
    expect(all('ui-sheet-headline ui-avatar')).toHaveLength(0);
    expect(text(all('ui-sheet-headline')[0])).not.toContain('Иван Петров');
    expect(all('[data-testid^="level-holder-"] ui-avatar')).toHaveLength(3);
    expect(all('h2').map((heading) => text(heading))).toEqual([
      'Членове',
      'Вашият профил',
      'Добавяне на бръснар',
      'График',
      'Клиенти',
      'Анализи',
      'Екип',
      'Посещения',
      'Наличности и каса',
    ]);
    expect(all('[data-testid^="permission-barber-"]')).toHaveLength(10);
    // The picker draws each value (its trigger, `uiTestId`; its words
    // `<id>-value` inside it).
    expect(all('button[data-testid^="permission-value-barber-"]')).toHaveLength(
      7,
    );
    expect(
      all('[data-testid^="permission-switch-barber-"]').map(
        (control) => control.dataset['testid'],
      ),
    ).toEqual([
      'permission-switch-barber-CLIENT_SEARCH',
      'permission-switch-barber-TEAM_MANAGE',
      'permission-switch-barber-INVENTORY',
    ]);
    // A value's control is named by its row and its answer.
    expect(
      piece('permission-value-barber-HOURS')?.getAttribute('aria-label'),
    ).toBe('Променя работното време: Само своите');
  });

  it('speaks its module heading as one: `uiHeaderProminence="increased"` on its modules reaches it', async () => {
    // ≙ `.headerProminence(.increased)` on a container: the page writes it once
    // on its modules, and every heading inside takes it.
    const { all } = await render('barber');
    const headers = all('ui-section-header');
    expect(headers.length).toBeGreaterThan(0);
    for (const header of headers) {
      expect(header.getAttribute('data-header-prominence')).toBe('increased');
    }
  });

  it('shows every value on entry and builds only the opened level menu', async () => {
    const { piece, settle } = await render('barber');
    expect(piece('permission-scope-barber-HOURS-ALL')).toBeNull();
    piece('permission-value-barber-HOURS')?.click();
    await settle();
    expect(piece('permission-scope-barber-HOURS-ALL')).not.toBeNull();
    expect(piece('permission-scope-barber-TIME_OFF-ALL')).toBeNull();
    piece('permission-scope-barber-HOURS-ALL')?.click();
    await settle();
    expect(piece('permission-value-barber-HOURS')?.textContent).toContain(
      'Всички',
    );
  });

  for (const [level, user] of [
    ['barber', 'u-ivan'],
    ['receptionist', 'u-elena'],
  ] as const) {
    it(
      'opens only the requested personal choices and their command for ' +
        level,
      async () => {
        const { piece, settle } = await render(level);
        const trigger = piece('level-actions-' + user);
        trigger?.click();
        await settle();
        trigger
          ?.closest('ui-menu')
          ?.querySelector<HTMLButtonElement>('[data-testid="level-personal"]')
          ?.click();
        await settle();
        expect(piece('policy-personal')).not.toBeNull();
        expect(piece('policy-value-TIME_OFF')).not.toBeNull();
        expect(piece('policy-value-HOURS')).not.toBeNull();
        expect(piece('policy-value-REFUNDS')).not.toBeNull();
        expect(piece('policy-mode-TIME_OFF')).toBeNull();
        expect(piece('policy-TIME_OFF-ALL')).toBeNull();
        piece('policy-value-TIME_OFF')?.click();
        await settle();
        expect(piece('policy-TIME_OFF-ALL')).not.toBeNull();
        expect(piece('policy-mode-TIME_OFF')).not.toBeNull();
        expect(piece('policy-HOURS-ALL')).toBeNull();
        expect(piece('policy-mode-HOURS')).toBeNull();
        piece('policy-mode-TIME_OFF')?.click();
        await settle();
        expect(piece('policy-hint-TIME_OFF')?.textContent).toContain(
          'Фиксирано право',
        );
        expect(piece('policy-preview')?.hasAttribute('disabled')).toBe(false);
      },
    );
  }

  it('«Рецепция»: every row a switch, on where the standard grants', async () => {
    const { all } = await render('receptionist');
    const switches = all('[data-testid^="permission-switch-receptionist-"]');
    expect(switches).toHaveLength(11);
    expect(
      switches.map((control) => control.getAttribute('aria-checked')),
    ).toEqual([
      'true',
      'true',
      'true',
      'false',
      'false',
      'false',
      'false',
      'true',
      'true',
      'true',
      'true',
    ]);
    expect(all('[data-testid^="permission-value-"]')).toHaveLength(0);
  });

  it('a flipped switch marks its row, says what the standard was, and brings «Запази»', async () => {
    const { piece, text, store, settle } = await render('receptionist');
    expect(piece('admin-permissions-save')).toBeNull();

    piece('permission-switch-receptionist-HOURS')?.click();
    await settle();

    const row = piece('permission-receptionist-HOURS');
    expect(row?.hasAttribute('data-changed')).toBe(true);
    expect(text(row)).toBe(
      'Променено. Променя работното време Стандартно: включено',
    );
    expect(
      StaffPermissions.scopeOf(
        store.next(),
        Role.Receptionist,
        StaffCapability.Hours,
      ),
    ).toBe(AccessScope.None);
    expect(text(piece('admin-permissions-save'))).toBe('Запази');
  });

  it('a picked value is the row’s answer; one the cell does not offer is not', async () => {
    const { piece, text, fixture, settle } = await render('barber');
    const page = fixture.componentInstance as unknown as {
      pick: (
        level: 'barber',
        staffCapability: StaffCapability,
        picked: string,
      ) => void;
    };

    page.pick('barber', StaffCapability.Hours, AccessScope.All);
    await settle();
    expect(text(piece('permission-value-barber-HOURS'))).toBe('Всички');
    expect(text(piece('permission-barber-HOURS'))).toContain(
      'Стандартно: Само своите',
    );

    page.pick('barber', StaffCapability.Hours, 'EVERYONE');
    await settle();
    expect(text(piece('permission-value-barber-HOURS'))).toBe('Всички');
  });

  it('«Върни стандартните» has nothing to do on a standard level, and puts a changed one back', async () => {
    const { piece, all, settle } = await render('barber', {
      stored: {
        barberTimeOffScope: AccessScope.All,
        barberTeamOfferingsScope: AccessScope.Own,
      },
    });
    const restore = piece(
      'admin-permission-level-restore',
    ) as HTMLButtonElement;
    expect(all('[data-changed]')).toHaveLength(2);
    expect(restore.disabled).toBe(false);

    restore.click();
    await settle();

    expect(all('[data-changed]')).toHaveLength(0);
    expect(restore.disabled).toBe(true);
    // Back to the standard is itself a change to save.
    expect(piece('admin-permissions-save')).not.toBeNull();
  });

  it('«Запази» sends the draft and the dock goes', async () => {
    const { piece, saves, settle } = await render('receptionist');
    piece('permission-switch-receptionist-HOURS')?.click();
    await settle();

    piece('admin-permissions-save')?.click();
    await settle();

    expect(saves).toHaveLength(1);
    expect(saves[0]?.changes).toEqual([
      {
        staffCapability: StaffCapability.Hours,
        role: Role.Receptionist,
        accessScope: AccessScope.None,
      },
    ]);
    expect(piece('admin-permissions-save')).toBeNull();
    // The saved row stays as saved while the listener catches up.
    expect(
      piece('permission-switch-receptionist-HOURS')?.getAttribute(
        'aria-checked',
      ),
    ).toBe('false');
  });

  it('a word that is no editable level is no page: nothing to edit, said plainly', async () => {
    for (const word of ['admin', 'sysadmin', 'client', 'nobody']) {
      TestBed.resetTestingModule();
      const { piece, text, all } = await render(word);
      expect(text(piece('admin-permission-level-unknown'))).toBe(
        'Няма такова ниво.',
      );
      expect(all('[data-testid^="permission-"]')).toHaveLength(0);
      expect(piece('admin-permission-level-restore')).toBeNull();
    }
  });
});
