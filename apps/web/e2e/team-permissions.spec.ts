import { type Page, expect, test } from '@playwright/test';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { suiteDay } from './support/suite-clock';
import { Role } from '@creativo/domains/identity/components';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';
import { attemptKey } from './support/attempt-key';
import {
  readBarberLink,
  removeAddedBarber,
  readStoredBody,
  removeAppointment,
  removeSeedCustomerRecord,
  removeUserProfile,
  seedRetailDesk,
  seedUpcomingAppointment,
  resetStaffPermissions,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/*
 * «Екип» and «Права» (staff permissions, stage T) against the emulators.
 *
 * The cases share ONE document — `settings/staffPermissions` is the whole
 * shop's — so they run one after another and each puts the standard back
 * when it is done: every other spec's staff sessions read the same cells.
 */
test.describe('«Екип» and «Права» — staff permissions', () => {
  test.describe.configure({ mode: 'serial' });

  test.afterEach(async () => {
    await resetStaffPermissions();
  });

  test('the owner links a barber, edits a personal rule and removes just one role at a time', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const key = attemptKey(test.info());
    const owner = 'e2e-members-owner-' + key;
    const person = 'e2e-members-dual-' + key;
    let chair: string | null = null;
    const btn = (id: string) => page.getByTestId(id);
    const open = async (action: string) => {
      await btn('level-actions-' + person).click();
      await btn('level-' + action)
        .filter({ visible: true })
        .click();
    };
    await seedUserProfile(owner, {
      firstName: 'Админ',
      lastName: 'Тест',
      roles: [Role.Admin],
    });
    await seedUserProfile(person, {
      firstName: 'Елена',
      lastName: 'Стол',
      roles: [Role.Receptionist],
    });
    try {
      await signInAs(page, owner, ['admin']);
      await page.goto('/admin/team/permissions/barber');
      await expect(btn('level-viewer')).toContainText('Вие', {
        timeout: 30_000,
      });
      await expect(btn('level-viewer').locator('ui-avatar')).toHaveCount(1);
      await expect(btn('level-actions-' + owner)).toHaveCount(0);
      await btn('level-add').click();
      await btn('team-barber-account-skip').click();
      await btn('team-add-name').fill(('Стол Елена ' + key).slice(0, 40));
      await btn('team-add-save').click();
      await expect(page).toHaveURL(/\/admin\/team\/member\/[^/]+$/, {
        timeout: 30_000,
      });
      chair = decodeURIComponent(
        new URL(page.url()).pathname.split('/').at(-1) ?? '',
      );
      await page.goto('/admin/team/permissions/barber');
      await btn('level-link-' + chair).click();
      await btn('member-link-' + person).click();
      await expect(
        btn('member-link-question').locator('ui-avatar'),
      ).toBeVisible();
      await btn('member-link-confirm').click();
      await expect(btn('level-holder-' + person)).toBeVisible({
        timeout: 20_000,
      });
      expect(await readBarberLink(chair)).toBe(person);
      await open('personal');
      await btn('policy-value-HOURS').click();
      await btn('policy-HOURS-NONE').click();
      await btn('policy-preview').click();
      await btn('policy-save').click();
      await expect(btn('policy-sheet')).toHaveCount(0, { timeout: 20_000 });
      await page.reload();
      await expect(btn('level-holder-' + person)).toContainText('Лично', {
        timeout: 30_000,
      });
      await open('remove');
      await btn('level-cancel').click();
      expect(await readBarberLink(chair)).toBe(person);
      await open('remove');
      await btn('level-confirm').click();
      await expect(btn('level-link-' + chair)).toBeVisible({ timeout: 20_000 });
      expect(await readBarberLink(chair)).toBeNull();
      const roles = async () =>
        (await readStoredBody(Collections.Users, person))?.['roles'];
      expect(await roles()).toEqual([Role.Receptionist]);
      await page.goto('/admin/team/permissions/content_manager');
      await btn('level-add').click();
      await btn('team-role-' + person).click();
      await btn('team-role-confirm').click();
      await expect(btn('level-holder-' + person)).toBeVisible({
        timeout: 20_000,
      });
      expect(await roles()).toContain(Role.ContentManager);
      await open('remove');
      await btn('level-confirm').click();
      await expect(btn('level-holder-' + person)).toHaveCount(0, {
        timeout: 20_000,
      });
      expect(await roles()).toEqual([Role.Receptionist]);
    } finally {
      if (chair) await removeAddedBarber(chair);
      await removeUserProfile(person);
      await removeUserProfile(owner);
    }
  });

  /** The ＋ menu's row for a chair's weekly hours. */
  const hoursRow = (page: Page) => page.getByTestId('staff-add-hours');

  test('an owner takes the weekly hours away from the front desk: an open front-desk session loses «Работно време» without signing in again, and gets it back', async ({
    page: desk,
    browser,
  }) => {
    test.setTimeout(180_000);
    const key = attemptKey(test.info());
    const ownerUid = `e2e-perm-owner-${key}`;
    const deskUid = `e2e-perm-desk-${key}`;
    // Both calls judge the STORED account: the owner's save and the front
    // desk's roster calls alike.
    await seedUserProfile(ownerUid, {
      firstName: 'Собственик',
      lastName: 'Права',
      roles: [Role.Admin],
    });
    await seedUserProfile(deskUid, {
      firstName: 'Рецепция',
      lastName: 'Права',
      roles: [Role.Receptionist],
    });

    // The front desk's own browser, on the schedule, with the ＋ open.
    await signInAs(desk, deskUid, ['receptionist']);
    // Follow the signed-in staff link so the same session and permission
    // listener stay alive from sign-in through both changes in the open menu.
    const schedule = desk.getByTestId('site-home-face');
    await expect(schedule).toHaveAttribute('href', '/staff/schedule');
    await schedule.click();
    await expect(desk).toHaveURL(/\/staff\/schedule(?:[?#]|$)/);
    await desk.getByTestId('staff-add-trigger').click();
    await expect(hoursRow(desk)).toBeVisible({ timeout: 30_000 });
    await expect(desk.getByTestId('staff-add-block')).toBeVisible();

    // The owner, in a browser of their own.
    const ownerContext = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
    });
    try {
      const owner = await ownerContext.newPage();
      await signInAs(owner, ownerUid, ['admin']);
      await owner.goto('/admin/team/permissions/receptionist', {
        waitUntil: 'commit',
      });
      const hours = owner.getByTestId('permission-switch-receptionist-HOURS');
      await expect(hours).toHaveAttribute('aria-checked', 'true', {
        timeout: 30_000,
      });
      await expect(owner.getByTestId('admin-permissions-save')).toHaveCount(0);

      await hours.click();
      await expect(
        owner.getByTestId('permission-receptionist-HOURS'),
      ).toContainText('Стандартно: включено');
      await owner.getByTestId('admin-permissions-save').click();
      await expect(owner.getByTestId('admin-permissions-save')).toHaveCount(0, {
        timeout: 20_000,
      });
      await expect
        .poll(
          async () =>
            (
              await readStoredBody(Collections.Settings, STAFF_PERMISSIONS_DOC)
            )?.['receptionistHoursScope'],
          { timeout: 20_000 },
        )
        .toBe('NONE');

      // THE FRONT DESK, with no reload and no new sign-in: the row is gone
      // from the menu it had open, and blocked time — another row of
      // «Права» — is still there.
      await expect(hoursRow(desk)).toHaveCount(0, { timeout: 20_000 });
      await expect(desk.getByTestId('staff-add-block')).toBeVisible();

      // The owner puts the standard back: the row returns the same way.
      await owner.getByTestId('admin-permission-level-restore').click();
      await owner.getByTestId('admin-permissions-save').click();
      await expect(owner.getByTestId('admin-permissions-save')).toHaveCount(0, {
        timeout: 20_000,
      });
      await expect(hoursRow(desk)).toBeVisible({ timeout: 20_000 });
    } finally {
      await ownerContext.close();
    }
  });

  test('a custom role and individual restriction change an open desk without changing its sign-in role', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const key = attemptKey(test.info());
    const owner = 'e2e-policy-owner-' + key;
    const desk = 'e2e-policy-desk-' + key;
    await seedUserProfile(owner, {
      firstName: 'Админ',
      lastName: 'Салон',
      roles: [Role.Admin],
    });
    await seedUserProfile(desk, {
      firstName: 'Рецепция',
      lastName: 'Салон',
      roles: [Role.Receptionist],
    });
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
    });
    try {
      const session = await context.newPage();
      await signInAs(session, desk, ['receptionist']);
      await session.goto('/staff/schedule');
      await session.getByTestId('staff-add-trigger').click();
      await expect(hoursRow(session)).toBeVisible({ timeout: 25_000 });
      await signInAs(page, owner, ['admin']);
      await page.goto('/admin/team/permissions');
      const control = (id: string) => page.getByTestId('policy-' + id);
      const save = async () => {
        await expect(control('review')).toBeVisible();
        await control('save').click();
        await expect(control('sheet')).toHaveCount(0, { timeout: 20_000 });
      };
      const choose = async (scope: string) => {
        await control('value-HOURS').click();
        await control('HOURS-' + scope).click();
        await control('preview').click();
      };
      await control('create-group').click();
      await control('name').fill('Evening desk');
      await choose('ALL');
      await save();
      await expect(control('item')).toContainText('Без членове');
      await control('item').click();
      await expect(control('person-' + desk)).toHaveRole('checkbox');
      await control('person-' + desk).click();
      await control('preview').click();
      await save();
      await expect(control('item')).toContainText('Evening desk');
      await control('individual-' + desk).click();
      await choose('NONE');
      await expect(hoursRow(session)).toBeVisible();
      await save();
      await expect(hoursRow(session)).toHaveCount(0, { timeout: 25_000 });
      await expect(session.getByTestId('staff-add-block')).toBeVisible();
      await page.reload();
      await expect(control('override')).toHaveCount(1);
      await control('individual-' + desk).click();
      await control('delete').click();
      await save();
      await expect(hoursRow(session)).toBeVisible({ timeout: 25_000 });
      await expect(control('override')).toHaveCount(0);
      await control('item').click();
      await control('delete').click();
      await save();
      await expect(control('item')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('a personal restriction withdraws changes, cancellations, stock and returns in the open desk', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const key = attemptKey(test.info());
    const owner = 'ops-owner-' + key;
    const desk = 'ops-desk-' + key;
    const client = 'ops-client-' + key;
    const visit = 'ops-visit-' + key;
    const date = LocalDate.addDays(suiteDay(), 113);
    await seedUserProfile(owner, { roles: [Role.Admin] });
    await seedUserProfile(desk, { roles: [Role.Receptionist] });
    await seedUserProfile(client, { firstName: 'Ива', lastName: 'Петрова' });
    const shelf = await seedRetailDesk(
      key,
      client,
      LocalDate.addDays(suiteDay(), -14),
    );
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
    });
    const control = (id: string) => page.getByTestId('policy-' + id);
    const save = async () => {
      await expect(control('review')).toBeVisible();
      await control('save').click();
      await expect(control('sheet')).toHaveCount(0, { timeout: 20_000 });
    };
    const restrict = async (...keys: string[]) => {
      await control('individual-' + desk).click();
      for (const action of keys) {
        await control('value-' + action).click();
        if (action === 'REFUNDS') {
          await expect(control('REFUNDS-ALL')).toContainText('По подразбиране');
          await expect(page.getByTestId('inherit-REFUNDS')).toHaveCount(0);
        }
        await control(action + '-NONE').click();
        if (action === 'REFUNDS') {
          await expect(control('hint-REFUNDS')).toHaveText(
            'По подразбиране · Да',
          );
        }
      }
      await control('preview').click();
      await save();
    };
    const restore = async () => {
      await control('individual-' + desk).click();
      await control('delete').click();
      await save();
      await expect(control('override')).toHaveCount(0);
    };
    try {
      await seedUpcomingAppointment(visit, client, date + 'T10:00:00', 'ivan');
      const session = await context.newPage();
      await signInAs(session, desk, [Role.Receptionist]);
      await session.goto(
        '/staff/schedule?day=' + date + '&view=agenda&barber=ivan',
      );
      await session
        .locator(
          '[data-testid="staff-visit-row"][data-row-id="' + visit + '#ivan"]',
        )
        .click({ timeout: 30_000 });
      const editor = session.getByTestId('staff-visit-sheet');
      const cancel = editor.getByTestId('staff-visit-cancel');
      await expect(cancel).toBeVisible();
      await signInAs(page, owner, [Role.Admin]);
      await page.goto('/admin/team/permissions');
      await restrict('APPOINTMENT_CANCEL');
      await expect(cancel).toHaveCount(0, { timeout: 20_000 });
      await expect(editor.getByTestId('staff-visit-add-note')).toBeVisible();
      await restore();
      await expect(cancel).toBeVisible({ timeout: 20_000 });
      await editor.getByTestId('staff-visit-add-note').click();
      await editor.getByTestId('staff-visit-note-field').fill('Do not save');
      await expect(editor.getByTestId('staff-visit-save')).toBeVisible();
      await restrict('APPOINTMENT_EDIT');
      await expect(editor.getByTestId('staff-visit-read-only')).toBeVisible({
        timeout: 20_000,
      });
      await expect(editor.getByTestId('staff-visit-save')).toHaveCount(0);
      await expect(cancel).toBeVisible();
      await restore();
      await expect(editor.getByTestId('staff-visit-add-note')).toBeVisible({
        timeout: 20_000,
      });
      expect(
        await readStoredBody(Collections.AppointmentNotes, visit),
      ).toBeNull();

      await session.goto(
        '/staff/schedule?day=' +
          shelf.date +
          '&view=agenda&barber=' +
          shelf.barberId,
      );
      const till = session.getByTestId('staff-till');
      const bill = session.locator(
        '[data-testid="staff-till-item"][data-appointment-id="' +
          shelf.visitId +
          '"]',
      );
      const correction = session.getByTestId('staff-till-undo');
      await till.click({ timeout: 30_000 });
      await expect(bill).toHaveAttribute('data-paid', 'false', {
        timeout: 20_000,
      });
      await bill.click();
      await session.getByTestId('staff-till-card').click();
      await expect(bill).toHaveAttribute('data-paid', 'true', {
        timeout: 20_000,
      });
      const paid = await shelf.drawer();
      expect(paid).toMatchObject({ changes: 1 });
      await bill.click();
      await expect(correction).toBeVisible();
      await restrict('REFUNDS');
      await expect(bill).toBeDisabled({ timeout: 20_000 });
      await expect(correction).toHaveCount(0);
      expect(await shelf.drawer()).toEqual(paid);
      // Selecting the marked default clears the last personal rule on review.
      await control('individual-' + desk).click();
      await control('value-REFUNDS').click();
      await control('REFUNDS-ALL').click();
      await control('preview').click();
      await expect(bill).toBeDisabled();
      await save();
      await expect(control('override')).toHaveCount(0);
      await expect(bill).toBeEnabled({ timeout: 20_000 });
      await bill.click();
      await correction.click();
      await expect(bill).toHaveAttribute('data-paid', 'false', {
        timeout: 20_000,
      });
      expect(await shelf.drawer()).toMatchObject({ changes: 2, cardCents: 0 });
      await till.click();

      const retail = (id: string) => session.getByTestId('retail-' + id);
      await session.getByTestId('staff-retail').click({ timeout: 30_000 });
      await retail('register').click();
      await retail('register-' + shelf.locationId + '-EUR').click();
      await expect(retail('register-value')).toContainText('Тестова каса');
      await expect(retail('empty')).toBeVisible();
      await retail('code').fill('POMADE');
      await retail('price').fill('10');
      await retail('units').fill('3');
      await retail('review').click();
      await expect(retail('confirm')).toBeVisible();
      await restrict('INVENTORY', 'REFUNDS');
      // Check the saved assignment as well as the open sheet. Bring the
      // operator back to the same tab, without navigation or signing in.
      const assignment = () =>
        readStoredBody(
          Collections.Settings,
          [STAFF_PERMISSIONS_DOC, Collections.MemberScopes, desk].join('/'),
        );
      await expect.poll(assignment).toMatchObject({
        receptionistInventoryScope: 'NONE',
        receptionistRefundsScope: 'NONE',
      });
      await session.bringToFront();
      await expect(retail('confirm')).toHaveCount(0, { timeout: 20_000 });
      await expect(retail('price')).toHaveCount(0);
      await retail('mode').click();
      await expect(retail('sell')).toBeVisible();
      await expect(retail('return')).toHaveCount(0);
      await expect(retail('count')).toHaveCount(0);
      await retail('sell').click();
      await restore();
      await expect.poll(assignment).toBeNull();
      await session.bringToFront();
      await retail('mode').click();
      await expect(retail('return')).toBeVisible({ timeout: 20_000 });
      await expect(retail('count')).toBeVisible();
      await retail('receive').click();
      await expect(retail('price')).toHaveValue('');
      await expect(retail('confirm')).toHaveCount(0);
      expect(await shelf.movements()).toHaveLength(0);
    } finally {
      await context.close();
      await removeAppointment(visit);
      await shelf.cleanup();
      await removeSeedCustomerRecord(client);
      for (const user of [owner, desk, client]) await removeUserProfile(user);
    }
  });

  test('the owner reaches «Права» from the Team list and sees the barber defaults', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const uid = `e2e-perm-list-${attemptKey(test.info())}`;
    await seedUserProfile(uid, {
      firstName: 'Собственик',
      lastName: 'Екип',
      roles: [Role.Admin],
    });
    await signInAs(page, uid, ['admin']);

    await page.goto('/admin/team', { waitUntil: 'commit' });
    await expect(page.getByTestId('admin-team')).toHaveAttribute(
      'data-load',
      'READY',
      { timeout: 30_000 },
    );
    // The seeded chairs, and the owner's own account among the others.
    await expect(
      page.locator('[data-testid^="team-member-"]').first(),
    ).toBeVisible();
    await expect(page.getByTestId(`team-member-${uid}`)).toContainText(
      'Собственик Екип',
    );
    await expect(page.getByTestId('admin-team-permissions-value')).toHaveText(
      'Стандартни',
    );

    await page.getByTestId('admin-team-permissions').click();
    await expect(page).toHaveURL(/\/admin\/team\/permissions$/);
    await expect(page.getByTestId('permissions-level-admin')).toContainText(
      'Може всичко, винаги',
    );

    await page.getByTestId('permissions-level-barber').click();
    await expect(page).toHaveURL(/\/admin\/team\/permissions\/barber$/);
    await expect(
      page.locator('[data-testid^="permission-barber-"]'),
    ).toHaveCount(10);
    await expect(
      page.locator('button[data-testid^="permission-value-barber-"]'),
    ).toHaveCount(7);
    await expect(
      page.getByTestId('permission-switch-barber-TEAM_MANAGE'),
    ).toHaveAttribute('aria-checked', 'false');
    // «Вижда всички клиенти»: on until the owner closes it.
    await expect(
      page.getByTestId('permission-switch-barber-CLIENT_SEARCH'),
    ).toHaveAttribute('aria-checked', 'true');
  });

  test('a content editor reaches the Team list for the profiles and sees no accounts; a barber is turned away', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const key = attemptKey(test.info());
    const editorUid = `e2e-perm-editor-${key}`;
    await seedUserProfile(editorUid, {
      firstName: 'Редактор',
      lastName: 'Съдържание',
      roles: [Role.ContentManager],
    });
    await signInAs(page, editorUid, ['content_manager']);

    await page.goto('/admin/team', { waitUntil: 'commit' });
    await expect(page.getByTestId('admin-team')).toHaveAttribute(
      'data-load',
      'READY',
      { timeout: 30_000 },
    );
    await expect(page.getByTestId('admin-team-lede')).toHaveText(
      'Профилите на бръснарите.',
    );
    await expect(
      page.locator('[data-testid^="team-member-"]').first(),
    ).toBeVisible();
    // The records alone: no account is read for this person, so none is
    // listed, none is noted as missing, and «Права» is not theirs.
    await expect(page.getByTestId(`team-member-${editorUid}`)).toHaveCount(0);
    await expect(page.getByTestId('admin-team')).not.toContainText(
      'Без профил',
    );
    await expect(page.getByTestId('admin-team-permissions')).toHaveCount(0);
    await page.goto('/admin/team/permissions', { waitUntil: 'commit' });
    await expect(page).toHaveURL(/\/forbidden$/, { timeout: 30_000 });

    const barberUid = `e2e-perm-barber-${key}`;
    await seedUserProfile(barberUid, {
      firstName: 'Бръснар',
      lastName: 'Екип',
      roles: [Role.Barber],
    });
    await signInAs(page, barberUid, ['barber']);
    await page.goto('/admin/team', { waitUntil: 'commit' });
    await expect(page).toHaveURL(/\/forbidden$/, { timeout: 30_000 });
  });
});
