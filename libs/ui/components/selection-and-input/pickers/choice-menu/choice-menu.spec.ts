import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { UiMenuTrigger } from '@creativo/ui/menus-and-actions';
import { describe, expect, it } from 'vitest';
import {
  UiChoiceLeading,
  UiChoiceMenu,
  type UiChoiceOption,
} from './choice-menu';

@Component({
  imports: [UiChoiceMenu, UiChoiceLeading, UiMenuTrigger],
  template: `
    <ui-choice-menu
      [uiOptions]="options"
      [uiSelectedId]="selected()"
      uiLabel="Кой"
      [(uiPresented)]="open"
      (uiPicked)="picked.push($event); selected.set($event)"
      (uiToggled)="toggled.push($event)"
    >
      <button
        type="button"
        uiMenuTrigger
        data-testid="trigger"
        (click)="open.set(true)"
      >
        {{ selected() }}
      </button>
      @if (legend) {
        <ng-template uiChoiceLeading let-option>
          <i data-testid="legend">{{ option.id }}</i>
        </ng-template>
      }
    </ui-choice-menu>
  `,
})
class Host {
  options: readonly UiChoiceOption[] = [
    { id: 'ivan', label: 'Иван', avatarSrc: null, testId: 'pick-ivan' },
    { id: 'niko', label: 'Нико', avatarSrc: null, testId: 'pick-niko' },
    { id: 'off', label: 'Изключен', disabled: true, testId: 'pick-off' },
  ];
  readonly selected = signal<string | null>('ivan');
  readonly open = signal(false);
  legend = false;
  picked: string[] = [];
  toggled: { row: string; id: string }[] = [];
}

async function render(legend = false, options?: readonly UiChoiceOption[]) {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.legend = legend;
  if (options) fixture.componentInstance.options = options;
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const q = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  return { fixture, host, q };
}

describe('UiChoiceMenu', () => {
  it('is a menu of segmented rows: radio items, a portrait, and one accent check', async () => {
    const { q, host } = await render();
    const ivan = q('pick-ivan');
    expect(ivan?.getAttribute('role')).toBe('menuitemradio');
    expect(ivan?.getAttribute('aria-checked')).toBe('true');
    expect(q('pick-niko')?.getAttribute('aria-checked')).toBe('false');
    expect(ivan?.classList.contains('ui-list-row')).toBe(true);
    expect(ivan?.closest('ui-list-group')).not.toBeNull();
    expect(ivan?.querySelector('ui-avatar')).not.toBeNull();
    // Exactly one check, on the chosen row.
    expect(host.querySelectorAll('[data-name="checklist.done"]').length).toBe(
      1,
    );
    expect(ivan?.querySelector('[data-name="checklist.done"]')).not.toBeNull();
    expect((q('pick-off') as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens from the projected trigger, and a pick reports the id and closes', async () => {
    const { fixture, q } = await render();
    const menu = q('trigger')?.closest('ui-menu');
    expect(menu?.hasAttribute('data-open')).toBe(false);
    q('trigger')?.click();
    fixture.detectChanges();
    expect(menu?.hasAttribute('data-open')).toBe(true);
    q('pick-niko')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picked).toEqual(['niko']);
    expect(fixture.componentInstance.open()).toBe(false);
    expect(menu?.hasAttribute('data-open')).toBe(false);
    expect(q('pick-niko')?.getAttribute('aria-checked')).toBe('true');
  });

  it('opens on the chosen option, and ↓ / ↑ on the trigger open it from the keyboard (≙ a menu Picker)', async () => {
    const { fixture, q } = await render();
    fixture.componentInstance.selected.set('niko');
    fixture.detectChanges();
    q('trigger')?.focus();
    q('trigger')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(q('pick-niko'));

    fixture.componentInstance.open.set(false);
    fixture.componentInstance.selected.set('ivan');
    fixture.detectChanges();
    await fixture.whenStable();
    q('trigger')?.focus();
    q('trigger')?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowUp',
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    // ↑ opens on the last option that takes focus, not on the chosen
    // «Иван»: «Изключен» is disabled.
    expect(document.activeElement).toBe(q('pick-niko'));
  });

  it("takes the consumer's own leading rail over the portrait", async () => {
    const { q } = await render(true);
    expect(q('pick-ivan')?.querySelector('ui-avatar')).toBeNull();
    expect(
      q('pick-ivan')?.querySelector('[data-testid="legend"]')?.textContent,
    ).toBe('ivan');
  });

  it('states a detail at the trailing edge, muted on every row, and keeps the check column beside it', async () => {
    const { fixture, q } = await render(false, [
      { id: 'none', label: 'Няма', testId: 'pick-none' },
      { id: '5', label: '5%', detail: '1,40 €', testId: 'pick-5' },
      { id: '10', label: '10%', detail: '2,80 €', testId: 'pick-10' },
    ]);
    fixture.componentInstance.selected.set('10');
    fixture.detectChanges();
    const five = q('pick-5');
    const ten = q('pick-10');
    const detail = five?.querySelector('.ui-choice-menu__detail');
    expect(detail?.textContent?.trim()).toBe('1,40 €');
    expect(detail?.closest('[uitrailing]')).not.toBeNull();
    expect(detail?.getAttribute('data-foreground-style')).toBe('secondary');
    // The label is the label alone — the detail never folds into it.
    expect(five?.textContent).not.toContain('5% · 1,40');
    // The chosen row: the detail still muted, the accent check after it.
    expect(
      ten
        ?.querySelector('.ui-choice-menu__detail')
        ?.getAttribute('data-foreground-style'),
    ).toBe('secondary');
    expect(
      ten?.querySelector(
        'ui-icon[data-name="checklist.done"]:not(.ui-choice-menu__check-space)',
      ),
    ).not.toBeNull();
    // An unchosen row with a detail keeps the check's column empty…
    expect(five?.querySelector('.ui-choice-menu__check-space')).not.toBeNull();
    // …and a row without one reserves nothing.
    expect(
      q('pick-none')?.querySelector('.ui-choice-menu__check-space'),
    ).toBeNull();
  });
  it('parts the options into captioned sections at each change of group, each its own run', async () => {
    const { host } = await render(false, [
      {
        id: 'shop',
        label: 'Всички салони',
        group: 'Салони',
        testId: 'pick-shop',
      },
      { id: 'loc', label: 'Център', group: 'Салони', testId: 'pick-loc' },
      {
        id: 'ivan',
        label: 'Иван',
        avatarSrc: null,
        group: 'Екип',
        testId: 'pick-ivan',
      },
    ]);
    const groups = Array.from(host.querySelectorAll('ui-list-group'));
    expect(groups).toHaveLength(2);
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Салони',
      'Екип',
    ]);
    expect(groups.map((group) => group.getAttribute('role'))).toEqual([
      'group',
      'group',
    ]);
    expect(
      groups.map((group) => group.querySelectorAll('[uiMenuItem]').length),
    ).toEqual([2, 1]);
    const captions = Array.from(
      host.querySelectorAll('.ui-choice-menu__section'),
    );
    expect(captions.map((c) => c.textContent?.trim())).toEqual([
      'Салони',
      'Екип',
    ]);
    // The picker says which captions follow a run: every one but the
    // first, which its sheet parts from the run above.
    expect(captions.map((c) => c.hasAttribute('data-after-section'))).toEqual([
      false,
      true,
    ]);
  });

  it('holds a run’s leading column open as a rail while portraits are in it, and only then', async () => {
    const { host, q } = await render(false, [
      {
        id: 'any',
        label: 'Всеки',
        icon: 'nav.team',
        group: 'Екип',
        testId: 'pick-any',
      },
      {
        id: 'ivan',
        label: 'Иван',
        avatarSrc: null,
        group: 'Екип',
        testId: 'pick-ivan',
      },
      {
        id: 'loc',
        label: 'Център',
        icon: 'nav.visit',
        group: 'Салони',
        testId: 'pick-loc',
      },
    ]);
    const lead = (id: string) =>
      q(id)?.querySelector<HTMLElement>('.ui-choice-menu__leading');
    // A glyph beside a face keeps the face's column.
    expect(lead('pick-any')?.hasAttribute('uileading')).toBe(true);
    expect(lead('pick-any')?.hasAttribute('data-rail')).toBe(true);
    expect(lead('pick-ivan')?.hasAttribute('data-rail')).toBe(true);
    expect(lead('pick-ivan')?.querySelector('ui-avatar')).not.toBeNull();
    // A run of glyphs alone keeps no rail.
    expect(lead('pick-loc')?.hasAttribute('data-rail')).toBe(false);
    expect(host.querySelectorAll('.ui-choice-menu__leading')).toHaveLength(3);
  });

  it('rails every run when the consumer draws its own leading column', async () => {
    const { q } = await render(true, [
      { id: 'loc', label: 'Център', testId: 'pick-loc' },
    ]);
    expect(
      q('pick-loc')
        ?.querySelector('.ui-choice-menu__leading')
        ?.hasAttribute('data-rail'),
    ).toBe(true);
  });

  it('keeps one run with no caption when no option names a group', async () => {
    const { host } = await render();
    expect(host.querySelectorAll('ui-list-group')).toHaveLength(1);
    expect(host.querySelector('.ui-choice-menu__section')).toBeNull();
    expect(host.querySelector('ui-list-group')?.hasAttribute('role')).toBe(
      false,
    );
  });

  it('states a description under the label when an option carries one', async () => {
    const { q } = await render(false, [
      {
        id: 'code',
        label: 'Код',
        description: 'Промо код или ваучер',
        testId: 'pick-code',
      },
      { id: 'pct', label: 'Процент', testId: 'pick-pct' },
    ]);
    const code = q('pick-code');
    const description = code?.querySelector('.ui-choice-menu__description');
    expect(description?.textContent?.trim()).toBe('Промо код или ваучер');
    expect(description?.getAttribute('data-foreground-style')).toBe(
      'secondary',
    );
    expect(
      code?.querySelector('.ui-choice-menu__lines')?.textContent,
    ).toContain('Код');
    // Without one, the label stands alone.
    expect(
      q('pick-pct')?.querySelector('.ui-choice-menu__description'),
    ).toBeNull();
  });

  it('a submenu row is a filter: its name, its value under it and a chevron — no pick, no check; it opens tick boxes in its place, the «all» box in a run of its own; a toggle keeps the menu up, back returns', async () => {
    const options: readonly UiChoiceOption[] = [
      {
        id: 'team',
        label: 'Екип',
        description: 'Нико',
        icon: 'nav.team',
        testId: 'team',
        childrenTitle: 'Екип',
        children: [
          {
            id: 'all',
            label: 'Целият екип',
            all: true,
            checked: false,
            testId: 'box-all',
          },
          { id: 'ivan', label: 'Иван', checked: false, testId: 'box-ivan' },
          { id: 'niko', label: 'Нико', checked: true, testId: 'box-niko' },
        ],
      },
    ];
    const { fixture, q } = await render(false, options);
    q('trigger')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const row = q('team');
    expect(row?.getAttribute('role')).toBe('menuitem');
    expect(row?.getAttribute('aria-checked')).toBeNull();
    expect(row?.getAttribute('aria-haspopup')).toBe('menu');
    expect(row?.querySelector('.ui-choice-menu__value')?.textContent).toContain(
      'Нико',
    );
    expect(row?.querySelector('.ui-choice-menu__chevron')).not.toBeNull();

    row?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.picked).toEqual([]);
    expect(fixture.componentInstance.open()).toBe(true);
    expect(q('team')).toBeNull();
    expect(q('team-back')?.textContent).toContain('Екип');
    // «all» leads in a run of its own; the list's boxes follow.
    const runs = Array.from(
      fixture.nativeElement.ownerDocument.querySelectorAll(
        '.ui-choice-menu ui-list-group[role="group"]',
      ) as NodeListOf<HTMLElement>,
    ).map((group) =>
      Array.from(group.querySelectorAll('[data-testid]')).map((el) =>
        el.getAttribute('data-testid'),
      ),
    );
    expect(runs).toEqual([['box-all'], ['box-ivan', 'box-niko']]);
    const niko = q('box-niko');
    expect(niko?.getAttribute('role')).toBe('menuitemcheckbox');
    expect(niko?.getAttribute('aria-checked')).toBe('true');
    // The tick is the picker's own part, drawn only in a ticked box.
    expect(
      niko?.querySelector(
        '.ui-choice-menu__box[data-checked] > .ui-choice-menu__check',
      ),
    ).not.toBeNull();
    expect(q('box-ivan')?.querySelector('.ui-choice-menu__check')).toBeNull();
    expect(q('box-ivan')?.getAttribute('aria-checked')).toBe('false');

    q('box-ivan')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.toggled).toEqual([
      { row: 'team', id: 'ivan' },
    ]);
    expect(fixture.componentInstance.open()).toBe(true);

    q('team-back')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(q('team')).not.toBeNull();
  });

  it('opens on the top level again after it closed on a submenu', async () => {
    const options: readonly UiChoiceOption[] = [
      {
        id: 'team',
        label: 'Целият екип',
        testId: 'team',
        children: [{ id: 'ivan', label: 'Иван', checked: true }],
      },
    ];
    const { fixture, q } = await render(false, options);
    q('trigger')?.click();
    fixture.detectChanges();
    q('team')?.click();
    fixture.detectChanges();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(q('team')).not.toBeNull();
  });
});

@Component({
  imports: [UiChoiceMenu, UiListGroup, UiListRow, UiMenuTrigger],
  template: `
    <ul uiListGroup>
      <li>
        <ui-choice-menu [uiOptions]="options" uiLabel="Стол">
          <button type="button" uiMenuTrigger uiListRow>Стол</button>
        </ui-choice-menu>
      </li>
    </ul>
    <ui-choice-menu [uiOptions]="options" uiLabel="Стол" class="loose">
      <button type="button" uiMenuTrigger>Стол</button>
    </ui-choice-menu>
  `,
})
class InList {
  readonly options: readonly UiChoiceOption[] = [{ id: 'a', label: 'А' }];
}

describe('UiChoiceMenu · standing in a list', () => {
  const ROW = ".ui-choice-menu[data-ui-context='list']";

  it('is the row: it and its own menu match the rule that fills the run, and only there', async () => {
    await TestBed.configureTestingModule({
      imports: [InList],
    }).compileComponents();
    const fixture = TestBed.createComponent(InList);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const [inList, loose] = Array.from(
      host.querySelectorAll<HTMLElement>('ui-choice-menu'),
    );
    expect(inList?.dataset['uiContext']).toBe('list');
    expect(inList?.matches(ROW)).toBe(true);
    const menu = inList?.querySelector(':scope > ui-menu');
    expect(menu?.classList.contains('ui-choice-menu__menu')).toBe(true);
    expect(menu?.matches(`${ROW} > .ui-choice-menu__menu`)).toBe(true);
    expect(loose?.matches(ROW)).toBe(false);
  });
});

/*
 * AS A ROW'S VALUE (≙ a `Picker` with `.pickerStyle(.menu)` in a `Form` or
 * `List` row): no trigger projected, the picker draws the chosen option's
 * label and the ⌃⌄ itself, opens on a press, and names itself.
 */
@Component({
  imports: [UiChoiceMenu, UiListGroup, UiListRow],
  template: `
    <ui-list-group>
      <li uiListRow uiSize="regular" uiTrailingDrops data-testid="row">
        Брои се
        <ui-choice-menu
          uiTrailing
          uiLabel="Брои се"
          uiTestId="qualifier"
          [uiLazyOptions]="lazy"
          uiPlaceholder="Избери"
          [uiOptions]="options()"
          [uiSelectedId]="chosen()"
          [(uiPresented)]="open"
          (uiPicked)="chosen.set($event)"
        />
      </li>
    </ui-list-group>
  `,
})
class AsRowValue {
  lazy = false;
  readonly options = signal<readonly UiChoiceOption[]>([
    { id: 'visit', label: 'Всяко посещение', testId: 'pick-visit' },
    { id: 'paid', label: 'Платено посещение', testId: 'pick-paid' },
  ]);
  readonly chosen = signal('visit');
  readonly open = signal(false);
}

describe('UiChoiceMenu · as a row’s value', () => {
  async function renderRow(lazy = false) {
    await TestBed.configureTestingModule({
      imports: [AsRowValue],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(AsRowValue);
    fixture.componentInstance.lazy = lazy;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const q = (id: string) =>
      host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { fixture, host, q };
  }

  it('keeps the name and current value before lazy rows mount and reuses the rows after closing', async () => {
    const { fixture, q } = await renderRow(true);
    expect(q('pick-visit')).toBeNull();
    expect(q('qualifier')?.getAttribute('aria-label')).toBe(
      'Брои се: Всяко посещение',
    );
    fixture.componentInstance.chosen.set('paid');
    fixture.detectChanges();
    expect(q('qualifier-value')?.textContent).toBe('Платено посещение');
    expect(q('pick-paid')).toBeNull();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const row = q('pick-paid');
    expect(row?.getAttribute('aria-checked')).toBe('true');
    q('pick-visit')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(q('pick-paid')).toBe(row);
    q('qualifier')?.click();
    fixture.detectChanges();
    expect(q('pick-visit')?.getAttribute('aria-checked')).toBe('true');
    expect(q('pick-paid')).toBe(row);
  });

  it('names the prompt on the trigger alone until there is a matching choice', async () => {
    const { fixture, q, host } = await renderRow();
    fixture.componentInstance.chosen.set('');
    fixture.detectChanges();
    expect(q('qualifier-value')?.textContent).toBe('Избери');
    expect(q('qualifier')?.getAttribute('aria-label')).toBe('Брои се: Избери');
    q('qualifier')?.click();
    fixture.detectChanges();
    expect(host.querySelector('[role="menu"]')?.textContent).not.toContain(
      'Избери',
    );
    q('pick-paid')?.click();
    fixture.detectChanges();
    expect(q('qualifier-value')?.textContent).toBe('Платено посещение');
  });

  it('keeps the selected person visible, using just the name for initials and the whole label for speech', async () => {
    const { fixture, q } = await renderRow();
    fixture.componentInstance.options.set([
      {
        id: 'visit',
        label: '11:00 · Нина Тодорова',
        avatarName: 'Нина Тодорова',
        avatarSrc: null,
      },
      { id: 'other', label: 'Друг час' },
    ]);
    fixture.detectChanges();
    const face = q('qualifier')?.querySelector('ui-avatar');
    expect(face?.textContent?.trim()).toBe('НТ');
    expect(face?.getAttribute('aria-hidden')).toBe('true');
    expect(q('qualifier')?.getAttribute('aria-label')).toBe(
      'Брои се: 11:00 · Нина Тодорова',
    );
    fixture.componentInstance.chosen.set('other');
    fixture.detectChanges();
    expect(q('qualifier')?.querySelector('ui-avatar')).toBeNull();
  });

  it('draws the chosen label and the ⌃⌄ as its own trigger, named for what it chooses', async () => {
    const { q } = await renderRow();
    const trigger = q('qualifier') as HTMLButtonElement;
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.type).toBe('button');
    expect(trigger.classList).toContain('ui-choice-menu__trigger');
    expect(trigger.hasAttribute('uimenutrigger')).toBe(true);
    expect(trigger.hasAttribute('data-interactive')).toBe(true);
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-label')).toBe('Брои се: Всяко посещение');
    expect(q('qualifier-value')?.textContent).toBe('Всяко посещение');
    expect(
      trigger.querySelector(':scope > ui-icon')?.getAttribute('data-name'),
    ).toBe('field.popUp');
  });

  it('opens on a press, and a pick re-words it', async () => {
    const { fixture, q } = await renderRow();
    q('qualifier')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(q('qualifier')?.getAttribute('aria-expanded')).toBe('true');
    q('pick-paid')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.chosen()).toBe('paid');
    expect(fixture.componentInstance.open()).toBe(false);
    expect(q('qualifier-value')?.textContent).toBe('Платено посещение');
    expect(q('qualifier')?.getAttribute('aria-label')).toBe(
      'Брои се: Платено посещение',
    );
  });

  it('keeps the glyph’s column blank on a row without one in a run of glyphs, so every label starts on one edge', async () => {
    const { fixture, q } = await renderRow();
    fixture.componentInstance.options.set([
      { id: 'none', label: 'Без икона', testId: 'pick-none' },
      {
        id: 'cut',
        label: 'Ножица',
        icon: 'service.placeholder',
        testId: 'pick-cut',
      },
    ]);
    fixture.componentInstance.chosen.set('none');
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const space = q('pick-none')?.querySelector<HTMLElement>(
      ':scope > .ui-choice-menu__glyph-space',
    );
    expect(space?.hasAttribute('uileading')).toBe(true);
    expect(space?.getAttribute('aria-hidden')).toBe('true');
    expect(
      q('pick-cut')?.querySelector('.ui-choice-menu__glyph-space'),
    ).toBeNull();
    // A run with no glyph at all keeps no blank column.
    fixture.componentInstance.options.set([
      { id: 'none', label: 'Без икона', testId: 'pick-none' },
      { id: 'cut', label: 'Ножица', testId: 'pick-cut' },
    ]);
    fixture.detectChanges();
    expect(
      q('pick-none')?.querySelector('.ui-choice-menu__glyph-space'),
    ).toBeNull();
  });
});

/*
 * DISABLED (≙ `.disabled(_:)` on a Picker): the trigger it draws takes no
 * press, the menu never opens — and one open when the picker turns
 * disabled closes, so it does not spring open when it is enabled again.
 */
@Component({
  imports: [UiChoiceMenu, UiListGroup, UiListRow],
  template: `
    <ui-list-group>
      <li uiListRow uiSize="regular" uiTrailingDrops>
        Копирай от
        <ui-choice-menu
          uiTrailing
          uiLabel="Копирай от"
          uiTestId="copy"
          [uiDisabled]="busy()"
          [uiOptions]="options"
          [uiSelectedId]="chosen()"
          [(uiPresented)]="open"
          (uiPicked)="chosen.set($event)"
        />
      </li>
    </ui-list-group>
  `,
})
class Disabled {
  readonly options: readonly UiChoiceOption[] = [
    { id: '', label: 'Никого', testId: 'pick-none' },
    { id: 'ivan', label: 'Иван Колев', testId: 'pick-ivan' },
  ];
  readonly chosen = signal('');
  readonly open = signal(false);
  readonly busy = signal(true);
}

describe('UiChoiceMenu · disabled', () => {
  async function renderDisabled() {
    await TestBed.configureTestingModule({
      imports: [Disabled],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(Disabled);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const q = (id: string) =>
      host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { fixture, host, q };
  }

  it('takes no press: the trigger it draws is disabled, and the menu never opens', async () => {
    const { fixture, host, q } = await renderDisabled();
    const trigger = q('copy') as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    // Still named for what it chooses, and its value still reads.
    expect(trigger.getAttribute('aria-label')).toBe('Копирай от: Никого');
    trigger.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    // Opened from outside, the menu stays shut, and the model reads closed.
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(host.querySelector('ui-menu[data-open]')).toBeNull();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('opens again once enabled, and stands an open menu down when it turns disabled', async () => {
    const { fixture, q } = await renderDisabled();
    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    const trigger = q('copy') as HTMLButtonElement;
    expect(trigger.disabled).toBe(false);
    trigger.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
  });
});

/*
 * AS A ROW'S LABEL (≙ a menu `Picker` with `.labelsHidden()` written as a
 * row's label): the caller says it (`uiRowLabel`), and the picker draws its
 * trigger in the label's place — the chosen words, the ⌃⌄ quiet — and hangs
 * its menu from its leading edge.
 */
@Component({
  imports: [UiChoiceMenu, UiListGroup, UiListRow],
  template: `
    <ui-list-group>
      <li uiListRow uiSize="regular" data-testid="row">
        <ui-choice-menu
          uiRowLabel
          uiLabel="Времетраене или край"
          uiTestId="timing"
          [uiOptions]="options"
          [uiSelectedId]="chosen()"
          [(uiPresented)]="open"
          (uiPicked)="chosen.set($event)"
        />
        <span uiTrailing>45 мин</span>
      </li>
    </ui-list-group>
  `,
})
class AsRowLabel {
  readonly options: readonly UiChoiceOption[] = [
    { id: 'duration', label: 'Времетраене', testId: 'pick-duration' },
    { id: 'end', label: 'Край', testId: 'pick-end' },
  ];
  readonly chosen = signal('duration');
  readonly open = signal(false);
}

describe('UiChoiceMenu · as a row’s label', () => {
  async function renderLabel() {
    await TestBed.configureTestingModule({
      imports: [AsRowLabel],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(AsRowLabel);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const q = (id: string) =>
      host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { fixture, host, q };
  }

  it('draws its trigger in the label’s place: the chosen words, the ⌃⌄ in the quiet ink', async () => {
    const { host, q } = await renderLabel();
    const picker = host.querySelector('ui-choice-menu') as HTMLElement;
    expect(picker.dataset['trigger']).toBe('rowLabel');
    expect(picker.closest('.ui-list-row__label')).not.toBeNull();
    const trigger = q('timing') as HTMLButtonElement;
    expect(trigger.classList).toContain('ui-choice-menu__trigger');
    expect(trigger.getAttribute('aria-label')).toBe(
      'Времетраене или край: Времетраене',
    );
    expect(q('timing-value')?.textContent).toBe('Времетраене');
    // The words take the label's ink; the ⌃⌄ alone is quiet.
    expect(q('timing-value')?.hasAttribute('data-foreground-style')).toBe(
      false,
    );
    const glyph = trigger.querySelector(':scope > ui-icon');
    expect(glyph?.getAttribute('data-name')).toBe('field.popUp');
    expect(glyph?.getAttribute('data-foreground-style')).toBe('secondary');
  });

  it('hangs its menu from its leading edge, where its trigger stands', async () => {
    const { host } = await renderLabel();
    const picker = host.querySelector('ui-choice-menu') as HTMLElement;
    expect(picker.dataset['uiContext']).toBe('listRow');
    expect(picker.dataset['alignment']).toBe('leading');
  });

  it('opens on a press, and a pick re-words the title', async () => {
    const { fixture, q } = await renderLabel();
    q('timing')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    q('pick-end')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.chosen()).toBe('end');
    expect(q('timing-value')?.textContent).toBe('Край');
  });

  it('draws the row’s value as before where the caller says nothing', async () => {
    await TestBed.configureTestingModule({
      imports: [AsRowValue],
    }).compileComponents();
    const fixture = TestBed.createComponent(AsRowValue);
    fixture.detectChanges();
    const picker = (fixture.nativeElement as HTMLElement).querySelector(
      'ui-choice-menu',
    ) as HTMLElement;
    expect(picker.dataset['trigger']).toBe('rowValue');
    expect(
      picker
        .querySelector('.ui-choice-menu__trigger > ui-icon')
        ?.hasAttribute('data-foreground-style'),
    ).toBe(false);
  });
});

/*
 * THE TICK BOX, READ FROM THE STYLESHEET (jsdom resolves no tokens). Its edge
 * is the only thing that says an unticked box is there.
 */
describe('choice-menu.css', () => {
  const css = readFileSync(resolve(__dirname, 'choice-menu.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}» in choice-menu.css`);
    return css
      .slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
      .trim();
  }

  it('sizes its own glyphs by its own font, so a row’s slot never reaches into the picker', () => {
    expect(rule('.ui-choice-menu')).toContain('--ui-icon-size: 1em;');
  });

  it('draws the unticked box in the secondary ink, which clears 3:1', () => {
    const box = rule('.ui-choice-menu__box');
    expect(box).toContain(
      'box-shadow: inset 0 0 0 1.5px var(--sys-color-secondary-label);',
    );
    expect(box).not.toContain('--sys-color-tertiary-label');
  });

  it('inks the tick white on the accent, on the picker’s own part', () => {
    expect(rule('.ui-choice-menu__check')).toBe(
      'color: var(--sys-color-on-accent);',
    );
  });

  it('shrinks the picker with its column, and makes it the row in a list', () => {
    expect(rule('.ui-choice-menu')).toBe(
      'display: inline-block; max-inline-size: 100%; --ui-icon-size: 1em;',
    );
    expect(
      rule(
        ".ui-choice-menu[data-ui-context='list'], .ui-choice-menu[data-ui-context='list'] > .ui-choice-menu__menu",
      ),
    ).toBe('display: block;');
  });

  it('holds the rail open at the regular disc, and parts later sections', () => {
    expect(rule('.ui-choice-menu__leading[data-rail]')).toBe(
      'inline-size: var(--control-size-regular); block-size: var(--control-size-regular);',
    );
    expect(rule('.ui-choice-menu__section[data-after-section]')).toBe(
      'margin-block-start: var(--sys-space-tight);',
    );
  });

  it('draws the row’s value on the small rung, a 44 target past it, and rides the row’s floor', () => {
    const trigger = rule('.ui-choice-menu__trigger');
    expect(trigger).toContain('min-block-size: var(--control-size-small);');
    expect(trigger).toContain('border-radius: var(--control-radius-capsule);');
    // The padding its row still keeps round the slot, given back once.
    expect(trigger).toContain(
      'margin-block: calc(-1 * var(--ui-list-row-accessory-padding, 0px));',
    );
    // The ⌃⌄ ends where the row's content ends.
    expect(trigger).toContain(
      'margin-inline-end: calc(-1 * var(--sys-space-compact));',
    );
    expect(trigger).toContain('padding-inline: var(--sys-space-compact);');
    expect(trigger).toContain('--ui-icon-size: var(--ui-icon-medium);');
    // No cap of its own: one at 100% of its box would undo the overhang;
    // in a narrow row it shrinks as the menu's item, its words in «…».
    expect(trigger).not.toContain('max-inline-size');
    expect(trigger).toContain('min-inline-size: 0;');
    expect(rule('.ui-choice-menu__trigger-value')).toContain(
      'text-overflow: ellipsis;',
    );
    // No ink of its own: the row's trailing slot decides it.
    expect(trigger).not.toMatch(/(?:^|;)\s*color:/);
    expect(rule('.ui-choice-menu__trigger::before')).toBe(
      "content: ''; position: absolute; inset: calc((var(--control-size-small) - var(--control-size-regular)) / 2) 0;",
    );
  });

  it('stands as a row’s label on the label’s edge: its leading padding hung into the row’s inset, its face inside the row’s floor, its words from the start, no ink of its own', () => {
    const label = rule(
      ".ui-choice-menu[data-trigger='rowLabel'] > .ui-choice-menu__menu > .ui-choice-menu__trigger",
    );
    // The face gives back the slop its 44 target reaches past it (the
    // `::before`'s inset), so the target spans a `regular` row's 44 and the
    // row keeps its floor: a 36 face laid out as 28, in 44 less 8 + 8.
    expect(label).toBe(
      'margin-block: calc((var(--control-size-small) - var(--control-size-regular)) / 2); margin-inline: calc(-1 * var(--sys-space-compact)) 0; text-align: start;',
    );
  });

  it('reads disabled as a disabled row’s value does: the tertiary ink, the quiet channel with it, never opacity', () => {
    expect(rule('.ui-choice-menu__trigger:disabled')).toBe(
      'color: var(--sys-color-tertiary-label); --ui-quiet-ink: var(--sys-color-tertiary-label);',
    );
    expect(css).not.toContain('opacity');
  });

  it('leaves the submenu row’s chevron to the row’s disclosure ink', () => {
    expect(css).not.toContain('.ui-choice-menu__chevron');
  });

  it('names no other element: only the picker’s own parts and attributes', () => {
    expect(css).not.toMatch(/\.ui-(?!choice-menu)[a-z]/);
    expect(css).not.toContain('[data-popover-surface]');
  });
});
