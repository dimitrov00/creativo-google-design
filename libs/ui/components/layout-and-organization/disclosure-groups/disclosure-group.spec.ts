import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiIcon } from '@creativo/ui/foundations';
import { UiListGroup } from '../lists/list-group/list-group';
import { UiListRow } from '../lists/list-row/list-row';
import { UiDisclosureGroup } from './disclosure-group';

@Component({
  imports: [UiDisclosureGroup, UiIcon, UiListGroup],
  template: `
    <ui-list-group>
      <ui-disclosure-group
        uiLabel="Приложени"
        uiTestId="lines"
        [uiDisabled]="disabled()"
        [(uiExpanded)]="open"
      >
        <ui-icon uiLeading uiName="promo.percent" />
        <span uiTrailing data-testid="value">2 отстъпки</span>
        <button type="button" data-testid="inside">Премахни</button>
      </ui-disclosure-group>
    </ui-list-group>
    <ui-disclosure-group uiLabel="Още" uiTestId="loose">
      <p>Текст</p>
    </ui-disclosure-group>
  `,
})
class Host {
  readonly open = signal(false);
  readonly disabled = signal(false);
}

describe('UiDisclosureGroup', () => {
  let fixture: ComponentFixture<Host>;
  const q = (id: string): HTMLElement =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const group = (): HTMLElement =>
    fixture.nativeElement.querySelector('ui-disclosure-group');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  it('draws its label as a list row button, its glyph and value in the row’s slots, the unfold mark last', () => {
    const row = q('lines') as HTMLButtonElement;
    expect(row.tagName).toBe('BUTTON');
    expect(row.type).toBe('button');
    expect(row.classList).toContain('ui-list-row');
    expect(row.classList).toContain('ui-disclosure-group__label');
    expect(row.hasAttribute('data-interactive')).toBe(true);
    expect(row.querySelector(':scope > [uileading]')?.tagName).toBe('UI-ICON');
    expect(row.querySelector('.ui-list-row__label')?.textContent?.trim()).toBe(
      'Приложени',
    );
    const trailing = row.querySelector(':scope > [uitrailing]');
    expect(trailing?.classList).toContain('ui-disclosure-group__trailing');
    expect(trailing?.firstElementChild).toBe(q('value'));
    expect(trailing?.lastElementChild?.getAttribute('data-name')).toBe(
      'field.expand',
    );
    // The fold mark, never the push chevron the row draws for a router link.
    expect(row.querySelector('[data-name="nav.disclosure"]')).toBeNull();
  });

  it('stands where it stands: a segment in a list, nothing painted elsewhere', () => {
    const [inList, loose] = Array.from(
      fixture.nativeElement.querySelectorAll('ui-disclosure-group'),
    ) as HTMLElement[];
    expect(inList?.dataset['uiContext']).toBe('list');
    expect(inList?.dataset['groupBackground']).toBe('segment');
    expect(q('lines').dataset['rowBackground']).toBe('segment');
    expect(loose?.dataset['uiContext']).toBe('content');
    expect(loose?.dataset['groupBackground']).toBe('none');
  });

  it('is shut at first: the row says so, and the content is inert and hidden', () => {
    const row = q('lines');
    const content = q('lines-content');
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(row.getAttribute('aria-controls')).toBe(content.id);
    expect(content.id).toMatch(/^ui-disclosure-group-\d+$/);
    expect(content.hasAttribute('inert')).toBe(true);
    expect(content.getAttribute('aria-hidden')).toBe('true');
    expect(group().hasAttribute('data-expanded')).toBe(false);
    // Its content stays in the page, folded: a reader never meets it.
    expect(content.contains(q('inside'))).toBe(true);
  });

  it('opens on a press and shuts on the next, telling its caller both ways', () => {
    q('lines').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(q('lines').getAttribute('aria-expanded')).toBe('true');
    expect(q('lines-content').hasAttribute('inert')).toBe(false);
    expect(q('lines-content').hasAttribute('aria-hidden')).toBe(false);
    expect(group().hasAttribute('data-expanded')).toBe(true);

    q('lines').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(q('lines').getAttribute('aria-expanded')).toBe('false');
    expect(q('lines-content').hasAttribute('inert')).toBe(true);
  });

  it('opens when its caller opens it', () => {
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(q('lines').getAttribute('aria-expanded')).toBe('true');
    expect(group().hasAttribute('data-expanded')).toBe(true);
  });

  it('takes no press while disabled, and stays as it is', () => {
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    const row = q('lines') as HTMLButtonElement;
    expect(row.disabled).toBe(true);
    row.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('gives each group its own content id', () => {
    expect(q('lines-content').id).not.toBe(q('loose-content').id);
  });
});

/*
 * A LABEL OF ITS OWN (≙ `DisclosureGroup(isExpanded:content:label:)`): a
 * title over a secondary line stands in the row's label in place of the
 * string, and a label that stacks pads its lines as a stacked row does
 * (`uiAlignment`, the row's own), the value and the mark centred on it.
 */
@Component({
  imports: [UiDisclosureGroup, UiListGroup],
  template: `
    <ui-list-group>
      <ui-disclosure-group
        uiAlignment="leading"
        uiTestId="tip"
        [(uiExpanded)]="open"
      >
        <span uiDisclosureLabel data-testid="label">
          <span>Бакшиш</span>
          <span data-testid="line">Оставен от клиента</span>
        </span>
        <span uiTrailing data-testid="value">Без</span>
        <p data-testid="inside">Плочки</p>
      </ui-disclosure-group>
      <ui-disclosure-group uiLabel="Бележка" uiTestId="plain" />
    </ui-list-group>
  `,
})
class WithLabel {
  readonly open = signal(false);
}

describe('UiDisclosureGroup · a label of its own', () => {
  let fixture: ComponentFixture<WithLabel>;
  const q = (id: string): HTMLElement =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WithLabel],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(WithLabel);
    fixture.detectChanges();
  });

  it('stands the caller’s label in the row’s label, before the value and the mark', () => {
    const row = q('tip');
    const label = row.querySelector(':scope > .ui-list-row__label');
    expect(label?.contains(q('label'))).toBe(true);
    expect(label?.contains(q('line'))).toBe(true);
    // No string beside it: the caller's label is the whole of it.
    expect(label?.textContent?.trim()).toBe(q('label').textContent?.trim());
    // The value stays in the row's trailing slot, the content in the fold.
    expect(row.querySelector(':scope > [uitrailing]')?.firstElementChild).toBe(
      q('value'),
    );
    expect(q('tip-content').contains(q('inside'))).toBe(true);
    expect(row.contains(q('inside'))).toBe(false);
    // Named by what it holds (≙ a label view), the state its own.
    expect(row.hasAttribute('aria-label')).toBe(false);
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(row.getAttribute('aria-controls')).toBe(q('tip-content').id);
  });

  it('stands a stacked label as a stacked row, and a plain one centred', () => {
    expect(q('tip').dataset['alignment']).toBe('leading');
    expect(q('plain').dataset['alignment']).toBe('center');
  });

  it('opens and shuts as the string-labelled group does', () => {
    q('tip').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(q('tip').getAttribute('aria-expanded')).toBe('true');
    expect(q('tip-content').hasAttribute('inert')).toBe(false);
  });
});

/**
 * Content made of rows (≙ a DisclosureGroup whose content is rows, in a
 * Form): the group finds rows folded directly in it and says so on its
 * host; a list nested in its content, or content that is not rows, is not
 * rows of the group's own.
 */
@Component({
  imports: [UiDisclosureGroup, UiListGroup, UiListRow],
  template: `
    <ui-list-group>
      <ui-disclosure-group uiLabel="Подготовка и почистване" uiTestId="rows">
        <ui-list-row data-testid="setup">Подготовка</ui-list-row>
        @if (cleanup()) {
          <ui-list-row data-testid="cleanup">Почистване</ui-list-row>
        }
      </ui-disclosure-group>
      <ui-disclosure-group uiLabel="Салон" uiTestId="nested">
        <ul uiListGroup>
          <li uiListRow>Център</li>
        </ul>
      </ui-disclosure-group>
      <ui-disclosure-group uiLabel="Бележка" uiTestId="words">
        <p>Текст</p>
      </ui-disclosure-group>
    </ui-list-group>
  `,
})
class WithRows {
  readonly cleanup = signal(true);
}

describe('UiDisclosureGroup · content made of rows', () => {
  let fixture: ComponentFixture<WithRows>;
  const host = (id: string): HTMLElement =>
    fixture.nativeElement
      .querySelector(`[data-testid="${id}"]`)
      .closest('ui-disclosure-group');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WithRows],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(WithRows);
    fixture.detectChanges();
  });

  it('says its content is rows when rows are folded in it, a row in a block included', () => {
    expect(host('rows').getAttribute('data-content')).toBe('rows');
    fixture.componentInstance.cleanup.set(false);
    fixture.detectChanges();
    expect(host('rows').getAttribute('data-content')).toBe('rows');
  });

  it('says nothing of a list nested in its content, or of words', () => {
    expect(host('nested').hasAttribute('data-content')).toBe(false);
    expect(host('words').hasAttribute('data-content')).toBe(false);
  });
});

describe('disclosure-group.css', () => {
  const css = readFileSync(resolve(__dirname, 'disclosure-group.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no rule «${selector}»`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  it('paints the row’s segment itself, with the run’s corners, so the content unfolds inside it', () => {
    const segment = rule(
      ".ui-disclosure-group:is([data-group-background='segment'], [data-group-background='glass'])",
    );
    expect(segment).toContain(
      'background: var(--ui-list-row-fill, var(--sys-color-surface-secondary))',
    );
    expect(segment).toContain(
      'border-start-start-radius: var(--ui-list-row-start-radius, var(--control-radius-subtle))',
    );
    expect(segment).toContain(
      'border-end-end-radius: var(--ui-list-row-end-radius, var(--control-radius-subtle))',
    );
    const label = rule('.ui-disclosure-group__label');
    expect(label).toContain('--ui-list-row-fill: transparent');
    expect(
      rule('.ui-disclosure-group[data-expanded] > .ui-disclosure-group__label'),
    ).toContain('--ui-list-row-end-radius: 0');
  });

  it('unfolds rows as segments of the same run under the label, one step in', () => {
    const rows =
      ".ui-disclosure-group[data-group-background='segment'][data-content='rows']";
    // The group paints no segment; the label row paints its own again.
    expect(rule(rows)).toContain('background: none');
    expect(rule(`${rows} > .ui-disclosure-group__label`)).toContain(
      '--ui-list-row-fill: inherit',
    );
    // Open, the label ends on a seam's corners, not squared off.
    const open = rule(`${rows}[data-expanded] > .ui-disclosure-group__label`);
    expect(open).toContain(
      '--ui-list-row-end-radius: var(--control-radius-subtle)',
    );
    expect(open).toContain(
      '--ui-list-row-press-end-radius: var(--control-radius-subtle)',
    );
    // The list's half-unit seam between the rows and under the label.
    const body = rule(`${rows} .ui-disclosure-group__body`);
    expect(body).toContain('gap: calc(var(--sys-space-unit) / 2)');
    expect(body).toContain('padding: calc(var(--sys-space-unit) / 2) 0 0');
    // The subtle rung between; the run's end corners reach the last row.
    const row = rule(`${rows} .ui-disclosure-group__body > *`);
    expect(row).toContain(
      '--ui-list-row-start-radius: var(--control-radius-subtle)',
    );
    expect(row).toContain('--ui-list-row-indent: var(--sys-space-regular)');
    expect(
      rule(`${rows} .ui-disclosure-group__body > :not(:last-child)`),
    ).toContain('--ui-list-row-end-radius: var(--control-radius-subtle)');
  });

  it('grows the fold from nothing to the content’s height on the fold’s job, and clips it meanwhile', () => {
    const fold = rule('.ui-disclosure-group__fold');
    expect(fold).toContain('grid-template-rows: 0fr');
    // «Motion by job» row 5: at most the deliberate step, the standard ease.
    expect(fold).toContain(
      'transition: grid-template-rows var(--sys-motion-duration-deliberate) var(--sys-motion-ease-standard)',
    );
    expect(
      rule('.ui-disclosure-group[data-expanded] > .ui-disclosure-group__fold'),
    ).toContain('grid-template-rows: 1fr');
    const content = rule('.ui-disclosure-group__content');
    expect(content).toContain(
      'opacity var(--sys-motion-duration-deliberate) var(--sys-motion-ease-standard)',
    );
    expect(content).toContain('translate var(--sys-motion-spring-snappy)');
    expect(content).toContain('min-block-size: 0');
    expect(content).toContain('min-inline-size: 0');
    expect(content).toContain('overflow: clip');
    expect(
      rule(
        '.ui-disclosure-group[data-expanded] > .ui-disclosure-group__fold > .ui-disclosure-group__content',
      ),
    ).toContain('translate: none');
    // The padding sits inside the clipped box, so a shut fold is 0 tall.
    expect(content).not.toContain('padding');
    expect(rule('.ui-disclosure-group__body')).toContain(
      'padding: 0 var(--sys-space-regular) var(--sys-space-regular)',
    );
    // Leading-aligned like the row, whatever its place centres.
    expect(rule('.ui-disclosure-group__body')).toContain('text-align: start');
  });

  /*
   * Reduced motion is the global switch's (`libs/ui/support/tokens/reduced-motion.css`,
   * THE one place it is honoured): it cuts every duration, so the fold
   * snaps and the state stays. The group opts out of nothing.
   */
  it('leaves reduced motion to the global switch, and opts out of nothing', () => {
    expect(css).not.toContain('prefers-reduced-motion');
    expect(css).not.toContain('data-motion-essential');
    const killSwitch = readFileSync(
      resolve(__dirname, '../../../support/tokens/reduced-motion.css'),
      'utf8',
    );
    expect(killSwitch).toContain('transition-duration: 1ms !important');
  });

  it('names no other element: only its own parts', () => {
    expect(css).not.toMatch(/\.ui-(?!disclosure-group)[a-z]/);
  });
});
