import { expect, test } from '@playwright/test';

for (const [lang, theme, width, height] of [
  ['bg', 'light', 389, 853],
  ['en', 'dark', 1280, 800],
] as const) {
  test(`owner checks membership and personal permissions in ${lang} ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const button = (id: string) => page.getByTestId(id);
    await page.goto(
      `/frame?persona=owner&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/admin/team/permissions/barber`,
    );
    const viewer = button('level-viewer');
    await expect(
      button('admin-permission-level').locator('ui-sheet-headline ui-avatar'),
    ).toHaveCount(0);
    await expect(viewer).toContainText(lang === 'bg' ? 'Вие' : 'You');
    await expect(viewer.locator('ui-avatar')).toHaveCount(1);
    await expect(viewer.getByRole('button')).toHaveCount(0);
    const doubled = await page.addStyleTag({
      content: 'html { font-size: 200% !important }',
    });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const title = document.querySelector<HTMLElement>(
            'ui-sheet-header [uititle]',
          );
          const restore = document.querySelector<HTMLElement>(
            '[data-testid="admin-permission-level-restore"] > span',
          );
          return {
            titleOverflow: title
              ? Math.max(0, title.scrollWidth - title.clientWidth - 1)
              : null,
            restoreOverflow: restore
              ? Math.max(0, restore.scrollWidth - restore.clientWidth - 1)
              : null,
            pageOverflow: Math.max(
              0,
              document.documentElement.scrollWidth - innerWidth,
            ),
          };
        }),
      )
      .toEqual({ titleOverflow: 0, restoreOverflow: 0, pageOverflow: 0 });
    await doubled.evaluate((el) => el.remove());
    const action = page.locator('[data-testid^="level-actions-"]').first();
    await expect(action).toBeVisible();
    await action.click();
    await button('level-personal').filter({ visible: true }).click();
    await expect(button('policy-personal').locator('ui-avatar')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button('policy-sheet')).toHaveCount(0);
    await action.click();
    await button('level-remove').filter({ visible: true }).click();
    await expect(
      page.getByRole('alertdialog').locator('ui-avatar'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button('level-confirm')).toBeHidden();
    await expect(action).toBeEnabled();
    await button('level-add').click();
    await expect(button('team-barber-account-skip')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });

  test(`reception sees a single default and can pin or restore it in ${lang} ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const control = (id: string) => page.getByTestId('policy-' + id);
    const yes = lang === 'bg' ? 'Да' : 'Yes';
    const no = lang === 'bg' ? 'Не' : 'No';
    const defaultLabel = lang === 'bg' ? 'По подразбиране' : 'Default';
    await page.goto(
      `/frame?persona=owner&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/admin/team/permissions/receptionist`,
    );
    const open = async () => {
      await page.locator('[data-testid^="level-actions-"]').first().click();
      await page
        .getByTestId('level-personal')
        .filter({ visible: true })
        .click();
      await expect(control('value-REFUNDS')).toHaveText(yes);
    };
    const check = async () => {
      await control('value-REFUNDS').click();
      await expect(control('REFUNDS-ALL')).toHaveAccessibleName(
        yes + ' ' + defaultLabel,
      );
      await expect(control('REFUNDS-NONE')).toHaveText(no);
      await expect(page.getByTestId('inherit-REFUNDS')).toHaveCount(0);
    };
    await expect(
      page.getByTestId('admin-permission-level-title'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid^="level-actions-"]').first(),
    ).toBeVisible();
    await expect(page.getByTestId('tab-bar')).toBeVisible();
    await page.getByTestId('admin-permission-level-back').focus();
    for (const key of ['ANALYTICS', 'REFUNDS']) {
      const toggle = page.getByTestId('permission-switch-receptionist-' + key);
      for (
        let n = 0;
        n < 20 &&
        !(await toggle.evaluate((el) => el === document.activeElement));
        n++
      ) {
        await page.keyboard.press('Tab');
      }
      await expect(toggle).toBeFocused();
      await expect
        .poll(() =>
          toggle.evaluate((el) => {
            const { bottom, left, right } = el.getBoundingClientRect();
            const tabs = document
              .querySelector('[data-testid="tab-bar"]')
              ?.getBoundingClientRect();
            const overlaps = tabs && left < tabs.right && right > tabs.left;
            return (overlaps ? tabs.top : innerHeight) - bottom;
          }),
        )
        .toBeGreaterThan(4);
    }
    const largeText = await page.addStyleTag({
      content: 'html { font-size: 200% !important }',
    });
    await expect
      .poll(() =>
        page
          .locator('ui-sheet-header [uititle]')
          .first()
          .evaluate((el) => Math.max(0, el.scrollWidth - el.clientWidth - 1)),
      )
      .toBe(0);
    await largeText.evaluate((el) => el.remove());
    await open();
    await check();
    await page.keyboard.press('Escape');
    await expect(control('value-REFUNDS')).toBeFocused();
    const close = control('sheet').locator('button[uiRole="close"]');
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    const first = control('value-TIME_OFF');
    await expect(first).toBeFocused();
    await expect
      .poll(() =>
        first.evaluate((el) => {
          const row = el.getBoundingClientRect();
          const closeButton = el
            .closest('ui-modal-sheet')
            ?.querySelector('button[uiRole="close"]');
          return (
            !!closeButton &&
            row.top >= closeButton.getBoundingClientRect().bottom &&
            row.bottom <= innerHeight
          );
        }),
      )
      .toBe(true);
    await check();
    await control('REFUNDS-ALL').click();
    await expect(control('preview')).toBeDisabled();
    await check();
    await control('REFUNDS-NONE').click();
    await expect(control('value-REFUNDS')).toHaveText(no);
    await expect(control('hint-REFUNDS')).toHaveText(
      defaultLabel + ' · ' + yes,
    );
    await check();
    await control('REFUNDS-ALL').click();
    await expect(control('hint-REFUNDS')).toHaveCount(0);
    await expect(control('preview')).toBeDisabled();
    await check();
    await control('mode-REFUNDS').click();
    await expect(control('hint-REFUNDS')).toHaveText(
      lang === 'bg' ? 'Фиксирано право' : 'Fixed permission',
    );
    await control('preview').click();
    await control('save').click();
    await expect(control('sheet')).toHaveCount(0);
    await open();
    await check();
    await control('mode-REFUNDS').click();
    await control('preview').click();
    await expect(control('save')).toHaveText(
      lang === 'bg' ? 'Премахни изключението' : 'Remove override',
    );
    await control('back').click();
    await expect(control('hint-REFUNDS')).toHaveCount(0);
    await control('preview').click();
    await control('save').click();
    await expect(control('sheet')).toHaveCount(0);
    await open();
    await expect(control('hint-REFUNDS')).toHaveCount(0);
    await expect(control('preview')).toBeDisabled();
  });

  test(`owner manages empty roles, multiple people and personal overrides in ${lang} ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto(
      `/frame?persona=owner&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/admin/team/permissions`,
    );
    const control = (id: string) => page.getByTestId('policy-' + id);
    const save = async () => {
      await expect(control('review')).toBeVisible();
      await control('save').click();
      await expect(control('sheet')).toHaveCount(0);
    };
    const people = page.locator('[data-testid^="policy-individual-"]');
    await expect(people.first()).toBeVisible();
    await expect(
      page.getByTestId('staff-policy').getByRole('switch'),
    ).toHaveCount(0);
    await expect(people.first().locator('ui-avatar')).toHaveCount(1);
    await control('create-group').click();
    await expect(control('sheet').getByRole('dialog')).toBeVisible();
    await expect(control('name')).toBeFocused();
    await control('name').fill('.');
    await expect(control('name')).toHaveAttribute('aria-invalid', 'true');
    await control('name').fill('Evening desk');
    await expect(control('name')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(control('preview')).toBeDisabled();
    await control('value-HOURS').click();
    await control('HOURS-NONE').click();
    await control('preview').click();
    await control('back').click();
    await expect(control('name')).toHaveValue('Evening desk');
    await control('preview').click();
    await save();
    await expect(control('item')).toContainText(
      lang === 'bg' ? 'Без членове' : 'Unassigned',
    );
    await control('item').click();
    await expect(control('preview')).toBeDisabled();
    const members = control('sheet').locator('[data-testid^="policy-person-"]');
    await expect(members.first()).toHaveRole('checkbox');
    await expect(members.first().locator('ui-avatar')).toHaveCount(1);
    await members.first().click();
    await expect(control('all')).toHaveAttribute('aria-checked', 'mixed');
    await members.nth(1).click();
    await expect(members.first()).toBeChecked();
    await expect(members.nth(1)).toBeChecked();
    await control('value-TIME_OFF').click();
    await expect(control('inherited-TIME_OFF')).toBeVisible();
    await expect(
      control('inherited-TIME_OFF').locator('ui-avatar'),
    ).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(control('inherited-TIME_OFF')).toBeHidden();
    await expect(control('preview')).toBeEnabled();
    await control('preview').click();
    await expect(control('review').locator('ui-avatar')).toHaveCount(2);
    await save();
    await expect(control('item')).toContainText(
      lang === 'bg' ? '2 души' : '2 members',
    );
    await expect(control('item').locator('ui-avatar')).toHaveCount(0);
    await expect(
      page.getByTestId('admin-permissions-levels').locator('ui-avatar'),
    ).toHaveCount(0);
    await people.first().click();
    await expect(control('personal').locator('ui-avatar')).toHaveCount(1);
    await expect(control('sheet').getByRole('checkbox')).toHaveCount(0);
    await expect(control('value-HOURS')).toContainText(
      lang === 'bg' ? 'Не' : 'No',
    );
    await control('value-HOURS').click();
    await control('HOURS-ALL').click();
    await control('preview').click();
    await expect(control('review')).toContainText(
      lang === 'bg' ? 'На практика · Не' : 'Effective access · No',
    );
    await expect(control('sheet').locator('ui-avatar')).toHaveCount(1);
    await save();
    await expect(control('override')).toHaveCount(1);
    await people.first().click();
    await control('delete').click();
    await save();
    await expect(control('override')).toHaveCount(0);
    await control('item').click();
    await control('value-HOURS').click();
    await page.getByTestId('inherit-HOURS').click();
    await control('value-TIME_OFF').click();
    await control('TIME_OFF-NONE').click();
    await control('preview').click();
    await expect(control('cleared-HOURS')).toBeVisible();
    await expect(control('sheet').locator('ui-avatar')).toHaveCount(2);
    await save();
    await control('cleanup').click();
    await control('all').click();
    await control('preview').click();
    await save();
    await expect(control('item')).toContainText(
      lang === 'bg' ? 'Без членове' : 'Unassigned',
    );
    await control('item').click();
    await control('delete').click();
    await save();
    await expect(control('item')).toHaveCount(0);
    await expect(control('create-group')).toBeFocused();
    await control('create-group').click();
    await expect(control('name')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(control('sheet')).toHaveCount(0);
    await expect(control('create-group')).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}
