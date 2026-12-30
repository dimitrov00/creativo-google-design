import { expect, test, type Locator, type Page } from '@playwright/test';

async function capture(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.activeViewTransition?.finished;
  });
  await page.screenshot({
    path: test.info().outputPath(name + '.png'),
    animations: 'disabled',
  });
}

type Bounds = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

function overlaps(a: Bounds, b: Bounds) {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

async function checkSeparate(items: Locator, count: number) {
  const boxes = await items.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
  expect(boxes).toHaveLength(count);
  for (const [index, box] of boxes.entries()) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(320);
    for (const other of boxes.slice(index + 1)) {
      expect(overlaps(box, other)).toBe(false);
    }
  }
}

/** The three ways into a guide: each takes a finger over 44 points, counting
 * the slop a small header action adds round its face, inside the page. */
async function checkGuideTargets(page: Page) {
  for (const id of [
    'client-rhythm-help',
    'loyalty-guide-points',
    'loyalty-guide-coupons',
  ]) {
    const target = await page.getByTestId(id).evaluate((node) => {
      node.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { left, right, top, bottom } = node.getBoundingClientRect();
      const middle = (left + right) / 2;
      const takes = (y: number) =>
        node.contains(document.elementFromPoint(middle, y));
      let height = bottom - top;
      for (let y = top - 1; takes(y) && height < 60; y--) height++;
      for (let y = bottom + 0.5; takes(y) && height < 60; y++) height++;
      return { left, right, width: right - left, height };
    });
    expect(target.width, id).toBeGreaterThanOrEqual(44);
    expect(target.height, id).toBeGreaterThanOrEqual(44);
    expect(target.left, id).toBeGreaterThanOrEqual(0);
    expect(target.right, id).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

function resizeButton(page: Page) {
  return page.getByRole('dialog').getByRole('button', {
    name: /^(Промени размера|Resize sheet)$/,
  });
}

// Measure the visible panel. The dialog host stretches across the scrim
// even at the medium stop. Wait for the panel to dock after each gesture.
async function checkSheet(
  page: Page,
  mode: 'initial' | 'expanded' | 'enlarged' = 'initial',
) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  const phone = (page.viewportSize()?.width ?? 0) <= 760;
  const expanded = mode !== 'initial';
  const expectedEdges = phone ? [expanded ? 4 : 52, 100] : [5, 95];
  const panel = dialog.locator('.ui-sheet__surface');
  await expect
    .poll(() =>
      panel.evaluate((node) => {
        const { top, bottom } = node.getBoundingClientRect();
        return [top, bottom].map((edge) =>
          Math.round((edge / window.innerHeight) * 100),
        );
      }),
    )
    .toEqual(expectedEdges);
  const resize = resizeButton(page);
  if (phone && mode !== 'enlarged') {
    await expect(resize).toBeInViewport();
    await expect(resize).toHaveAttribute('aria-expanded', String(expanded));
  } else {
    await expect(resize).toBeHidden();
  }
}

async function reflow(page: Page, checkGuides = false) {
  const size = await page.addStyleTag({
    content: 'html { font-size: 200% !important }',
  });
  if (await page.getByRole('dialog').isVisible()) {
    await checkSheet(page, 'enlarged');
  }
  if (await page.getByTestId('account-bar').isVisible()) {
    await capture(page, 'home-large-text');
    const followUps = page.getByTestId('account-upcoming-more');
    await followUps
      .locator('button')
      .first()
      .evaluate((node) =>
        node.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
    await capture(page, 'follow-up-large');
    const words = await followUps
      .locator('lib-staff-event-head')
      .evaluateAll((nodes) =>
        nodes.map(
          (node) =>
            node.getBoundingClientRect().width /
            parseFloat(getComputedStyle(document.documentElement).fontSize),
        ),
      );
    expect(Math.min(...words)).toBeGreaterThan(5);
    await page
      .getByTestId('account-same-again-book')
      .evaluate((node) =>
        node.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
    await capture(page, 'repeat-large');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
  await expect
    .poll(() =>
      page
        .locator(
          'html, ui-toolbar, [data-testid="client-loyalty-rhythm"] ui-card, [data-testid="account-rhythm"], [data-testid="account-book-else"], [data-testid="account-upcoming-section"], [data-testid="account-same-again-book"], [data-testid="client-rhythm-recent"], [data-testid="client-loyalty-summary"], [data-testid="companion-panel"], [data-testid="achievement-detail"], [data-testid="client-rhythm-details"]',
        )
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (node) =>
                node.clientWidth && node.scrollWidth > node.clientWidth + 1,
            )
            .map((node) => [
              node.getAttribute('data-testid') ?? node.nodeName,
              node.scrollWidth,
              node.clientWidth,
            ]),
        ),
    )
    .toEqual([]);
  if (checkGuides) {
    await capture(page, 'loyalty-large-text');
    await checkGuideTargets(page);
  }
  await size.evaluate((node) => node.remove());
}

test.use({ hasTouch: true });

for (const [lang, theme, width, height, reducedMotion] of [
  ['bg', 'light', 389, 853, 'no-preference'],
  ['en', 'dark', 768, 1024, 'reduce'],
  ['en', 'dark', 1280, 800, 'no-preference'],
] as const) {
  test(`From Home to loyalty guides and medal details at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion });
    await page.goto(
      `/frame?persona=client&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/account`,
    );
    const byId = (id: string) => page.getByTestId(id);
    const upcoming = byId('account-upcoming-section');
    await expect(upcoming.getByTestId('account-upcoming')).toBeInViewport();
    await expect(upcoming.getByTestId('account-upcoming-more')).toBeVisible();
    await expect(upcoming.getByTestId('account-upcoming-all')).toHaveAttribute(
      'href',
      /\/account\/appointments$/,
    );
    await expect(byId('account-book-else')).toHaveAttribute('href', /\/book$/);
    await expect(byId('account-book')).toHaveCount(0);
    await expect(byId('account-same-again-book')).toHaveAttribute(
      'uiPrimaryAction',
    );
    await expect(byId('account-same-again-book')).toHaveAttribute(
      'href',
      /\/book\?repeat=/,
    );
    const streak = byId('account-bar').getByTestId('account-rhythm');
    await expect(streak).toBeVisible();
    await expect(streak).toHaveText('24');
    await expect(streak).toHaveAccessibleName(
      lang === 'bg' ? 'Твоят ритъм · 24 посещения' : 'Your rhythm · 24 visits',
    );
    await expect(streak).toHaveRole('link');
    await expect(streak).toHaveAttribute('href', /\/account\/loyalty$/);
    await expect(streak).toHaveAccessibleDescription(
      lang === 'bg' ? 'Лоялност' : 'Loyalty',
    );
    const razor = 'ui-icon[data-name="loyalty.rhythm.active"] svg';
    await expect(streak.locator(razor)).toBeVisible();
    const symbol = streak.locator('ui-icon');
    // The bar's symbols stand in the same box. Only the live streak is orange.
    const look = (icon: Locator) =>
      icon.evaluate((node) => {
        const { width, height } = node.getBoundingClientRect();
        const { color } = getComputedStyle(node);
        const probe = document.createElement('i');
        probe.style.color = 'var(--sys-color-accent)';
        document.body.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return { width, height, accented: color === accent };
      });
    const bell = byId('account-notifications').locator('ui-icon');
    expect(await look(symbol)).toEqual({
      ...(await look(bell)),
      accented: true,
    });
    expect((await look(bell)).accented).toBe(false);
    await expect(symbol).toHaveCSS('animation-name', 'none');
    await capture(page, 'home');
    await reflow(page);
    await page.mouse.wheel(0, 495);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    await expect(byId('account-bar')).toBeInViewport({ ratio: 1 });
    await capture(page, 'home-scrolled');
    await expect(streak).toBeInViewport({ ratio: 1 });
    const details = byId('client-rhythm-details');
    const sheets = byId('client-loyalty-page').locator('ui-modal-sheet');
    await streak.tap();
    await expect(page).toHaveURL(/\/account\/loyalty$/);
    await expect(byId('client-loyalty-summary')).toBeVisible();
    await expect(byId('client-loyalty-rhythm')).toBeVisible();
    await expect(details).toHaveCount(0);
    await expect(sheets).toHaveCount(0);
    await expect(byId('client-loyalty-back')).toHaveAttribute(
      'href',
      /\/account$/,
    );
    await byId('client-loyalty-back').click();
    await expect(streak).toBeVisible();
    await expect(symbol).toHaveCSS('animation-name', 'none');
    await streak.press('Enter');
    await expect(byId('client-loyalty-summary')).toBeVisible();
    await expect(details).toHaveCount(0);
    await expect(sheets).toHaveCount(0);
    const help = byId('client-rhythm-help');
    await expect(help).toHaveAccessibleName(
      lang === 'bg'
        ? 'Подробности, Как работи ритъмът'
        : 'Details, How rhythm works',
    );
    await expect(byId('loyalty-guide-points')).toHaveAccessibleName(
      lang === 'bg' ? 'Как работят точките' : 'How points work',
    );
    await expect(byId('loyalty-guide-coupons')).toHaveAccessibleName(
      lang === 'bg' ? /^Как работят купоните/ : /^How coupons work/,
    );
    await expect(byId('client-loyalty-rhythm')).toContainText(
      lang === 'bg' ? 'Ела отново до' : 'Come back by',
    );
    await expect(byId('client-loyalty-rhythm').locator(razor)).toBeVisible();
    await expect(
      byId('client-loyalty-rhythm').locator('lib-rhythm-symbol'),
    ).toHaveCSS('animation-name', 'none');
    await expect(
      byId('client-loyalty-page').locator('ui-disclosure-group'),
    ).toHaveCount(0);
    await checkGuideTargets(page);
    await capture(page, 'loyalty');
    await reflow(page, true);

    await help.press('Enter');
    await expect(byId('client-rhythm-details')).toBeVisible();
    await checkSheet(page);
    await capture(page, 'client-rhythm-help');
    await reflow(page);
    const recent = byId('client-rhythm-recent');
    await expect(details).toContainText(lang === 'bg' ? '42 дни' : '42 days');
    await expect(details).toContainText(
      lang === 'bg' ? 'Всички услуги участват' : 'Any service is eligible',
    );
    await expect(recent.getByRole('heading')).toHaveText(
      lang === 'bg' ? 'История на ритъма' : 'Rhythm history',
    );
    await expect(recent.getByRole('button')).toHaveCount(0);
    const events = recent.getByRole('listitem');
    await expect(events.first()).toContainText(
      lang === 'bg' ? 'Посещение' : 'Visit',
    );
    await expect(events.last()).toContainText('2026');
    await events.last().scrollIntoViewIfNeeded();
    await checkSheet(page, 'expanded');
    await expect(events.last()).toBeInViewport({ ratio: 0.99 });
    await capture(page, 'rhythm-history');
    await reflow(page);
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
    await expect(sheets).toHaveCount(0);
    await expect(help).toBeFocused();
    await help.locator('ui-icon').tap();
    await expect(recent).toBeVisible();
    await checkSheet(page);
    await expect(events.first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
    await expect(sheets).toHaveCount(0);
    await expect(help).toBeFocused();

    for (const id of ['loyalty-guide-points', 'loyalty-guide-coupons']) {
      const content = byId(id + '-body');
      await byId(id).tap();
      await expect(content).toBeVisible();
      await expect(sheets).toHaveCount(1);
      await checkSheet(page);
      await capture(page, id);
      await reflow(page);
      await page.keyboard.press('Escape');
      await expect(content).toHaveCount(0);
      await expect(sheets).toHaveCount(0);
      await expect(byId(id)).toBeFocused();
    }
    await capture(page, 'loyalty-guide-return');
    await byId('loyalty-achievements').click();
    const medals = page.locator('button[data-achievement]');
    await expect(medals.first()).toBeVisible();
    await expect(byId('client-achievements-shelves')).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
    await capture(page, 'medals');
    await reflow(page);
    const visits = page.locator('button[data-achievement="series-visits"]');
    await visits.click();
    await expect(byId('achievement-requirement')).toBeVisible();
    await expect(byId('achievement-levels')).toBeVisible();
    await checkSheet(page);
    await capture(page, 'detail');
    await reflow(page);
    await page.keyboard.press('Escape');
    await expect(byId('achievement-detail')).toBeHidden();
    await expect(visits).toBeFocused();
    const back = byId('client-achievements-back');
    await page.keyboard.press('Shift+Tab');
    await expect(back).toBeFocused();
    await expect(back).toBeInViewport();
    await page.keyboard.press('Tab');
    await expect(visits).toBeFocused();
    await expect(visits).toBeInViewport();
    for (const medal of await page
      .locator(
        'button[data-achievement]:not([data-achievement="series-visits"])',
      )
      .all()) {
      await medal.press('Enter');
      await expect(byId('achievement-requirement')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(byId('achievement-detail')).toBeHidden();
      await expect(medal).toBeFocused();
    }
    await byId('client-achievements-back').click();
    await byId('client-loyalty-back').click();
    await byId('account-loyalty').click();
    await expect(byId('client-loyalty-summary')).toBeVisible();
    await byId('client-loyalty-back').click();
    await byId('account-notifications').click();
    await byId('notifications-back').click();
    await expect(byId('account-book-else')).toBeVisible();
  });
}

for (const [width, height, lang, theme, reducedMotion] of [
  [389, 853, 'bg', 'light', 'no-preference'],
  [320, 650, 'en', 'dark', 'reduce'],
  [768, 1024, 'en', 'dark', 'no-preference'],
] as const) {
  test(`Pip says the next thing on each tap and nothing moves at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion });
    await page.goto(
      `/frame?persona=client&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/account/loyalty`,
    );
    const byId = (id: string) => page.getByTestId(id);
    const pip = byId('client-pass-companion');
    const panel = byId('companion-panel');
    const said = panel.locator('[data-cue]');
    const words = said.locator('p');
    const spoken = byId('companion-spoken');
    await expect(pip).toHaveAccessibleName(
      lang === 'bg' ? 'Още от Пип · С мустак' : 'More from Pip · Moustache',
    );
    await expect(pip).toHaveAttribute('data-look', 'dapper');
    await expect(byId('client-pass-figure')).toHaveText('358');
    // The first line is the one worth most: what the points are for.
    await expect(said).toHaveAttribute('data-cue', 'REWARD_NEAR');
    await expect(said).toContainText('142');
    await expect(said.getByRole('meter')).toBeVisible();
    await expect(spoken).toBeEmpty();
    await expect(byId('client-loyalty-rhythm')).toBeVisible();
    await expect(page.locator('lib-loyalty-medals ui-medal')).toHaveCount(3);
    await capture(page, 'pip');

    // He stands on the panel: his box ends where it starts.
    const [stand, edge] = await Promise.all([
      pip.boundingBox(),
      panel.boundingBox(),
    ]);
    if (!stand || !edge) throw new Error('Missing Pip or his panel');
    expect(Math.abs(stand.y + stand.height - edge.y)).toBeLessThan(1);
    expect(stand.x + stand.width).toBeLessThanOrEqual(edge.x + edge.width);

    const first = (await words.innerText()).trim();
    const seen = new Set([first]);
    await pip.focus();
    for (let tap = 0; tap < 8; tap++) {
      const before = (await words.innerText()).trim();
      if (tap % 2) await pip.press('Enter');
      else await pip.tap();
      await expect(words).not.toHaveText(before);
      await expect(words).toBeVisible();
      const line = (await words.innerText()).trim();
      await expect(spoken).toHaveText(line);
      await expect(said).toHaveCount(1);
      expect(await panel.boundingBox()).toEqual(edge);
      if (line === first) break;
      seen.add(line);
    }
    expect(seen.size).toBeGreaterThan(1);
    await expect(said).toHaveAttribute('data-cue', 'REWARD_NEAR');
    await expect(pip).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(byId('client-pass-figure')).toHaveText('358');
    await reflow(page, true);
  });
}

test('Pip looks where the person does, and rests within five seconds', async ({
  page,
}) => {
  // A short viewport lets him leave the screen completely.
  await page.setViewportSize({ width: 389, height: 420 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=en&theme=light&acts=#/account/loyalty',
  );
  const pip = page.getByTestId('client-pass-companion');
  const animations = () =>
    pip.evaluate(
      (node) =>
        node
          .getAnimations({ subtree: true })
          .filter((animation) => animation.playState === 'running').length,
    );
  const direction = (axis: string) =>
    pip.evaluate(
      (node, property) =>
        parseFloat(getComputedStyle(node).getPropertyValue(property) || '0'),
      '--pip-' + axis,
    );
  await expect(pip).toBeVisible();
  // Nothing about him loops, so nothing needs a pause control.
  await expect.poll(animations, { timeout: 5_000 }).toBe(0);

  await page.mouse.move(12, 125);
  await expect.poll(() => direction('x')).toBeLessThan(0);
  await page.mouse.move(384, 325);
  await expect.poll(() => direction('x')).toBeGreaterThan(0);
  await expect.poll(() => direction('x')).toBe(0);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => direction('y')).not.toBe(0);

  await pip.scrollIntoViewIfNeeded();
  await pip.tap();
  await expect(pip).toHaveAttribute('data-hop', 'odd');
  await expect.poll(animations).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(pip).toBeVisible();
  expect(await animations()).toBe(0);
  await pip.tap();
  await expect(pip.locator('.ui-companion__eyes')).toHaveCount(0);
  expect(await animations()).toBe(0);
  await expect(pip.locator('.ui-companion__eyes')).toHaveCount(1);
});

test('The Companion page shows a tap, five looks and the list bust', async ({
  page,
}) => {
  await page.goto('/controls/companion');
  const line = page.locator('#usage .sc-companion-usage__line');
  const first = await line.innerText();
  await page.getByRole('button', { name: 'Pip. Show the next line' }).click();
  await expect(line).not.toHaveText(first);
  const looks = page.getByRole('button', { name: 'Show the next look' });
  const seen = new Set<string | null>();
  for (let tap = 0; tap < 5; tap++) {
    const look = await looks.getAttribute('data-look');
    seen.add(look);
    await looks.click();
    await expect(looks).not.toHaveAttribute('data-look', look ?? '');
  }
  expect([...seen].sort()).toEqual([
    'awake',
    'dapper',
    'golden',
    'sleeping',
    'styled',
  ]);
  await expect(
    page.locator('li ui-companion[data-thumbnail] .ui-companion__hands'),
  ).toHaveCount(0);
});

test('The referral guide and a friend’s progress reopen at the same medium height', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=en&theme=light&acts=#/account',
  );
  const help = page.getByTestId('referral-how');
  const friend = page.getByTestId('referral-friend').first();
  for (const trigger of [help, friend]) {
    await trigger.click();
    await checkSheet(page);
    await expect(page.getByTestId('referral-step').first()).toBeVisible();
    await resizeButton(page).press('Space');
    await checkSheet(page, 'expanded');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
});

test('Rhythm expands before scrolling and resets on reopen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=en&theme=dark&acts=#/account/loyalty',
  );
  const help = page.getByTestId('client-rhythm-help');
  const dialog = page.getByRole('dialog', { name: 'How rhythm works' });
  const scroll = dialog.locator('.modal-sheet__scroll');
  const resize = resizeButton(page);
  await help.press('Enter');
  await checkSheet(page);
  await expect(resize).toHaveAccessibleName('Resize sheet');
  await expect(dialog.locator('.ui-sheet__surface')).toBeFocused();
  await resize.press('Enter');
  await checkSheet(page, 'expanded');
  await expect(resize).toBeFocused();
  await resize.press('ArrowDown');
  await checkSheet(page);
  await resize.press('ArrowUp');
  await checkSheet(page, 'expanded');
  await resize.tap();
  await checkSheet(page);

  const history = page
    .getByTestId('client-rhythm-recent')
    .getByRole('listitem')
    .last();
  await expect(history).toBeVisible();
  await scroll.hover();
  await page.mouse.wheel(0, 100);
  await checkSheet(page, 'expanded');
  await page.mouse.wheel(0, 1400);
  await expect(history).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(help).toBeFocused();
  await help.tap();
  await checkSheet(page);
  await expect(scroll).toHaveJSProperty('scrollTop', 0);
  await dialog.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(help).toBeFocused();
});

test('A touch swipe in the Rhythm content expands it without moving Loyalty', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light&acts=#/account/loyalty',
  );
  const help = page.getByTestId('client-rhythm-help');
  await help.tap();
  await checkSheet(page);
  const scroll = page.getByRole('dialog').locator('.modal-sheet__scroll');
  const box = await scroll.boundingBox();
  if (!box) throw new Error('Missing sheet content');
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.8;
  const before = await page.evaluate(() => window.scrollY);
  // Playwright's touchscreen API only taps. Native touch input also tests
  // browser scrolling and any touch-action restrictions on the sheet body.
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }],
    });
    for (let distance = 25; distance <= 200; distance += 25) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - distance }],
      });
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } finally {
    await session.detach();
  }
  await checkSheet(page, 'expanded');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
});

test('Dragging a medal up and down expands, collapses and dismisses in order', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light&acts=#/account/achievements',
  );
  const visits = page.locator('button[data-achievement="series-visits"]');
  const detail = page.getByTestId('achievement-detail');
  await visits.tap();
  await checkSheet(page);
  const resize = resizeButton(page);
  await expect(resize).toHaveAccessibleName('Промени размера');
  const drag = async (delta: number) => {
    const box = await resize.boundingBox();
    if (!box) throw new Error('Missing resize control');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + delta, { steps: 10 });
    await page.mouse.up();
  };
  await drag(-260);
  await checkSheet(page, 'expanded');
  await expect(page.getByTestId('achievement-levels')).toBeVisible();
  await drag(260);
  await checkSheet(page);
  await expect(detail).toBeVisible();
  await drag(260);
  await expect(detail).toBeHidden();
  await expect(visits).toBeFocused();
  await visits.press('Enter');
  await checkSheet(page);
  await page.keyboard.press('Escape');
  await expect(visits).toBeFocused();
});

test('Home actions stay separate at 320px with normal and enlarged text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=dark&acts=#/account',
  );
  const bar = page.getByTestId('account-bar');
  const streak = bar.getByTestId('account-rhythm');
  await expect(streak).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const scale of [100, 200]) {
    await page.addStyleTag({
      content: `html { font-size: ${scale}% !important }`,
    });
    await capture(page, 'home-' + scale);
    const appointments = page.getByTestId('account-upcoming-section');
    await expect(
      appointments.getByTestId('account-upcoming-more'),
    ).toBeVisible();
    for (const appointment of await appointments.locator('button').all()) {
      await checkSeparate(appointment.locator('ui-date-tile, ui-avatar'), 2);
    }
    await checkSeparate(bar.locator('h1, button, a'), 3);
    await expect(streak).toBeInViewport({ ratio: 1 });
    await page
      .getByTestId('account-same-again-book')
      .evaluate((node) =>
        node.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
    await capture(page, 'book-' + scale);
    const card = await page
      .getByTestId('account-same-again')
      .evaluate((node) => node.getBoundingClientRect().right);
    const button = await page
      .getByTestId('account-same-again-book')
      .evaluate((node) => node.getBoundingClientRect().right);
    expect(button).toBeLessThanOrEqual(card);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
});
