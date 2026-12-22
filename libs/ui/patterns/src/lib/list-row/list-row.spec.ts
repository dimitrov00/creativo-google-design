import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, RouterLink } from '@angular/router';
import { UiContextStage } from '@creativo/ui/environment/testing';
import { UiIcon } from '@creativo/ui/icons';
import { UiForm } from '../form/form';
import { UiListGroup } from '../list-group/list-group';
import { UiListRow, type UiListRowRole } from './list-row';

/*
 * THE ROW'S SHEETS. Angular holds each component sheet to the 10 kB
 * `anyComponentStyle` budget by itself, so the row keeps its box, sizes,
 * variants, selection, segments, role and states in list-row.css and what
 * its slots hold in list-row.slots.css — appended in that `styleUrls`
 * order, which is the cascade's. A spec reading «after» reads them joined
 * in that order.
 */
const LIST_ROW_SHEETS = ['list-row.css', 'list-row.slots.css'] as const;

/** The row's styles as Angular appends them: every sheet, in order. */
function listRowStyles(): string {
  return LIST_ROW_SHEETS.map((name) =>
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the row's own sheets, named above.
    readFileSync(resolve(__dirname, name), 'utf8'),
  ).join('\n');
}

@Component({
  imports: [UiListRow],
  template: `
    <ui-list-row
      data-testid="row"
      [uiSize]="size()"
      [uiVariant]="variant()"
      [uiInteractive]="interactive()"
    >
      <span uiLeading>glyph</span>
      Label text
      <span uiTrailing>detail</span>
    </ui-list-row>
    <a uiListRow data-testid="anchor-row" href="#somewhere">Anchor label</a>
  `,
})
class HostComponent {
  size = signal<'regular' | 'large'>('large');
  variant = signal<'plain' | 'neutral' | 'prominent'>('plain');
  interactive = signal(false);
}

@Component({
  imports: [UiListRow],
  template: `
    <ui-list-row>
      <span uiLeading>glyph</span>
      Title
      <span uiSubtitle>Detail</span>
      <span uiTrailing>value</span>
    </ui-list-row>
  `,
})
class TwoLineHost {}

describe('UiListRow, two lines (owner, 2026-12-22)', () => {
  it('draws the subtitle after the title, inside the label', () => {
    const fixture = TestBed.createComponent(TwoLineHost);
    fixture.detectChanges();
    const label = (fixture.nativeElement as HTMLElement).querySelector(
      '.ui-list-row__label',
    );
    expect(label?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Title Detail',
    );
    expect(label?.lastElementChild?.hasAttribute('uisubtitle')).toBe(true);
  });

  it('owns the detail line’s type, gap and ink', () => {
    const css = listRowStyles();
    const at = css.indexOf('.ui-list-row__label > [uisubtitle] {');
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).toContain('margin-block-start: var(--sys-space-tight)');
    expect(rule).toContain('font: var(--sys-font-footnote)');
    // The ink stands apart, at a single type selector's weight, so a badge
    // in the slot keeps its own (badge.spec.ts holds every such rule).
    expect(rule).not.toMatch(/[^-]color:/);
    const ink = css.slice(css.indexOf('}', at));
    expect(ink.replace(/\s+/g, ' ')).toMatch(
      /^\} :where\( \.ui-list-row:not\(\[data-variant='prominent'\]\) > \.ui-list-row__label > \[uisubtitle\] \):not\(svg\) \{ color: var\(--ui-quiet-ink,/,
    );
  });
});

describe('UiListRow', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('stamps the host class and defaults to the large size, non-interactive', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="row"]',
    );
    expect(el.classList.contains('ui-list-row')).toBe(true);
    expect(el.getAttribute('data-size')).toBe('large');
    expect(el.getAttribute('data-variant')).toBe('plain');
    expect(el.getAttribute('data-interactive')).toBeNull();
  });

  it('stamps the prominent variant as data-variant (DS button vocabulary)', () => {
    fixture.componentInstance.variant.set('prominent');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="row"]',
    );
    expect(el.getAttribute('data-variant')).toBe('prominent');
    expect(el.classList.contains('ui-list-row')).toBe(true);
    // Styling hangs off the attribute alone — never a variant class.
    expect(Array.from(el.classList).some((c) => c.includes('prominent'))).toBe(
      false,
    );
  });

  /**
   * The middle rung, and the reason it exists: a stack that needs a second
   * standalone destination reaches for `neutral` instead of a second
   * `prominent`, which would be two competing primaries.
   *
   * It is deliberately NOT an accent wash — `[data-selected]` already owns
   * that fill, so a permanently-washed row would be indistinguishable from
   * a selected one.
   */
  it('stamps the neutral variant as data-variant', () => {
    fixture.componentInstance.variant.set('neutral');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="row"]',
    );
    expect(el.getAttribute('data-variant')).toBe('neutral');
    expect(Array.from(el.classList).some((c) => c.includes('neutral'))).toBe(
      false,
    );
  });

  it('writes size/interactive as data-* attributes, never as classes', () => {
    fixture.componentInstance.size.set('regular');
    fixture.componentInstance.interactive.set(true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="row"]',
    );
    expect(el.getAttribute('data-size')).toBe('regular');
    expect(el.getAttribute('data-interactive')).toBe('');
  });

  it('projects leading/trailing slots as siblings of the label wrapper', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="row"]',
    );
    expect(el.querySelector('[uiLeading]')?.textContent).toBe('glyph');
    expect(el.querySelector('[uiTrailing]')?.textContent).toBe('detail');
    expect(el.querySelector('.ui-list-row__label')?.textContent?.trim()).toBe(
      'Label text',
    );
  });

  it('attaches to native anchors via the attribute selector form', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="anchor-row"]',
    );
    expect(el.tagName).toBe('A');
    expect(el.classList.contains('ui-list-row')).toBe(true);
    expect(el.getAttribute('data-size')).toBe('large');
    expect(el.querySelector('.ui-list-row__label')?.textContent?.trim()).toBe(
      'Anchor label',
    );
  });

  it('carries no role by default', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector(
      '[data-testid="row"]',
    );
    expect(el.hasAttribute('data-role')).toBe(false);
  });
});

/**
 * THE EXITS (2026-09-28) — `uiRole="destructive"`, the name `uiButton`
 * already uses, promoted from the visit sheet's feature CSS so every sheet
 * reaches it; `data-armed` is the consumer's own stamp for the row that
 * has become its confirm.
 */
@Component({
  imports: [UiListRow],
  template: `
    <ul>
      <li>
        <button
          uiListRow
          type="button"
          data-testid="exit"
          [uiRole]="role()"
          [attr.data-armed]="armed() ? '' : null"
          [uiInteractive]="true"
        >
          <span uiLeading>glyph</span>
          Махни от посещението
        </button>
      </li>
    </ul>
  `,
})
class ExitHost {
  readonly role = signal<UiListRowRole | null>('destructive');
  readonly armed = signal(false);
}

describe('UiListRow · uiRole', () => {
  let fixture: ComponentFixture<ExitHost>;
  const exit = (): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid="exit"]');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExitHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(ExitHost);
    fixture.detectChanges();
  });

  it('stamps data-role, and drops it with the role', () => {
    expect(exit().getAttribute('data-role')).toBe('destructive');
    fixture.componentInstance.role.set(null);
    fixture.detectChanges();
    expect(exit().hasAttribute('data-role')).toBe(false);
  });

  it("keeps the consumer's data-armed beside the role", () => {
    fixture.componentInstance.armed.set(true);
    fixture.detectChanges();
    expect(exit().getAttribute('data-role')).toBe('destructive');
    expect(exit().getAttribute('data-armed')).toBe('');
  });

  it('reads in the destructive label ink, weightier when armed (the stylesheet)', () => {
    const css = listRowStyles()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const body = (selector: string): string | undefined =>
      // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
      new RegExp(
        `(?:^|[{};])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^{}]*)\\}`,
      ).exec(css)?.[1];

    expect(body(".ui-list-row[data-role='destructive']")).toContain(
      'color: var(--sys-color-destructive-label)',
    );
    expect(body(".ui-list-row[data-role='destructive'][data-armed]")).toContain(
      'font-weight: 600',
    );
    // A role outranks a variant's ink only by coming after it.
    expect(
      css.indexOf(".ui-list-row[data-role='destructive'] {"),
    ).toBeGreaterThan(css.indexOf(".ui-list-row[data-variant='prominent'] {"));
  });
});

/*
 * 2026-09-28 — the forms the client card's rows reached for by hand: a
 * trailing FIGURE in the label's ink, a label that wraps, and a bare
 * leading glyph on the ladder's 20.
 */
describe('UiListRow · figure, wrapping label, leading glyph', () => {
  @Component({
    imports: [UiListRow],
    template: `
      <ui-list-row
        data-testid="figure-row"
        [uiTrailingProminence]="prominence()"
        [uiLabelWraps]="wraps()"
      >
        Безплатно подстригване
        <span uiTrailing>250 т.</span>
      </ui-list-row>
    `,
  })
  class FigureHost {
    prominence = signal<'secondary' | 'primary'>('primary');
    wraps = signal(true);
  }

  // Folded: no comments, one space, none inside a bracket's edges — so a
  // selector reads the same however the formatter broke its lines.
  const css = listRowStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  const body = (selector: string): string | undefined =>
    // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
    new RegExp(
      `(?:^|[{};])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^{}]*)\\}`,
    ).exec(css)?.[1];

  /** `uiTrailingWraps`' clamp: on a child of the run that holds only words… */
  const CLAMP_ON_A_CHILD =
    ':where(.ui-list-row[data-trailing-wraps] > [uitrailing] > :not(:has(> *)))';
  /** …or on the run itself, when it holds only words. */
  const CLAMP_ON_THE_SLOT =
    '.ui-list-row[data-trailing-wraps] > [uitrailing]:not(:has(> *))';

  it('stamps the trailing prominence and the wrap only when asked', async () => {
    await TestBed.configureTestingModule({
      imports: [FigureHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(FigureHost);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="figure-row"]',
    ) as HTMLElement;
    expect(row.getAttribute('data-trailing-prominence')).toBe('primary');
    expect(row.hasAttribute('data-label-wraps')).toBe(true);
    fixture.componentInstance.prominence.set('secondary');
    fixture.componentInstance.wraps.set(false);
    fixture.detectChanges();
    expect(row.hasAttribute('data-trailing-prominence')).toBe(false);
    expect(row.hasAttribute('data-label-wraps')).toBe(false);
  });

  /*
   * THE TRAILING DETAIL'S INK (2026-12-16): one rule, the quiet ink — the
   * row's `--ui-quiet-ink` on a fill (a glass segment, 4.20:1 in dark on
   * the plain ink), else the plain secondary — on every row but those
   * whose slot takes the row's own ink: a prominent row (on-primary), a
   * chosen row (the wash) and a FIGURE (`uiTrailingProminence="primary"`).
   * It weighs one type selector, so an element in the slot that draws its
   * own ink (a control, a badge, a stamp) keeps it, and it names none.
   */
  const TRAILING_INK =
    ":where(.ui-list-row:not([data-variant='prominent'], [data-selected], [data-trailing-prominence='primary']) > [uitrailing]):not(svg)";

  it('draws the trailing detail in the quiet ink, the one a fill writes where the row paints one', () => {
    expect(body(TRAILING_INK)).toContain(
      'color: var(--ui-quiet-ink, var(--sys-color-secondary-label))',
    );
  });

  it('keeps a primary figure, a prominent row’s and a chosen row’s trailing in the row’s own ink: one rule leaves them out, none restates an ink', () => {
    const rules = [
      ...css.matchAll(/(?<=^|[{};])\s*([^{};]+)\{([^{}]*)\}/g),
    ].map(([, selector = '', declarations = '']) => ({
      selector: selector.trim(),
      declarations,
    }));
    const trailingInks = rules
      .filter(({ selector }) => selector.includes('[uitrailing]'))
      .filter(({ declarations }) => /(?:^|;)\s*color:/.test(declarations))
      .map(({ selector }) => selector);
    expect(trailingInks).toEqual([TRAILING_INK]);
  });

  /*
   * THE DISCLOSURE'S INK (R2, owner, 2026-12-16; ≙ iOS's grey disclosure
   * indicator, which the cell tints): every `nav.disclosure` a row ends in
   * — its own, one a caller wrote as the slot or directly in it — in the
   * tertiary ink, on every row but a prominent one. The row says it as a
   * knob, `--ui-disclosure-ink`, on its own disclosure and on its trailing
   * slot; `ui-icon` reads it on a chevron in its own sheet (icon.spec.ts),
   * so the row's sheet names no glyph and sets no chevron's `color`. One
   * level only, as the glyph box: a child of the slot that holds more than
   * its drawing gives the knob back.
   */
  const DISCLOSURE_INK =
    ":where(.ui-list-row:not([data-variant='prominent'])) > .ui-list-row__disclosure, :where(.ui-list-row:not([data-variant='prominent']) > [uitrailing])";
  const ONE_LEVEL =
    ':where(:where(.ui-list-row > [uileading], .ui-list-row > [uitrailing]) > :has(> :not(svg)))';
  /** The glyph box's give-back: one level down, but never inside a slot
   *  that is itself a control. */
  const GIVE_BACK =
    ':where(:where(.ui-list-row > [uileading]:not(button, a), .ui-list-row > [uitrailing]:not(button, a)) > :has(> :not(svg)))';

  it('says the tertiary ink to every disclosure a row ends in, through the knob a chevron reads, a prominent row’s aside', () => {
    const said = body(DISCLOSURE_INK) ?? '';
    expect(said).toContain(
      '--ui-disclosure-ink: var(--sys-color-tertiary-label)',
    );
    // A knob, never a chevron's `color`: the glyph's sheet draws it.
    expect(said).not.toMatch(/(?:^|;)\s*color:/);
    const row = document.createElement('a');
    row.className = 'ui-list-row';
    const own = document.createElement('ui-icon');
    own.className = 'ui-list-row__disclosure';
    const slot = document.createElement('ui-icon');
    slot.setAttribute('uitrailing', '');
    slot.setAttribute('data-name', 'nav.disclosure');
    const run = document.createElement('span');
    run.setAttribute('uitrailing', '');
    const inRun = document.createElement('ui-icon');
    inRun.setAttribute('data-name', 'nav.disclosure');
    const other = document.createElement('ui-icon');
    other.setAttribute('data-name', 'nav.explore');
    run.append(inRun, other);
    row.append(own, slot, run);
    for (const variant of [null, 'plain', 'neutral']) {
      if (variant === null) row.removeAttribute('data-variant');
      else row.setAttribute('data-variant', variant);
      row.toggleAttribute('data-selected', variant === 'neutral');
      // The row's own disclosure, a chevron that is the slot, and the slot
      // a chevron stands directly in (which hands the knob to its child).
      expect(own.matches(DISCLOSURE_INK)).toBe(true);
      expect(slot.matches(DISCLOSURE_INK)).toBe(true);
      expect(run.matches(DISCLOSURE_INK)).toBe(true);
      // A glyph in the run is not the row's to name.
      expect(inRun.matches(DISCLOSURE_INK)).toBe(false);
      expect(other.matches(DISCLOSURE_INK)).toBe(false);
    }
    row.setAttribute('data-variant', 'prominent');
    for (const mark of [own, slot, run]) {
      expect(mark.matches(DISCLOSURE_INK)).toBe(false);
    }
  });

  it('gives the disclosure’s ink back one level down, as it does the glyph box', () => {
    expect(body(ONE_LEVEL)).toContain('--ui-disclosure-ink: initial');
    const row = document.createElement('div');
    row.className = 'ui-list-row';
    // «Ежеседмично ›»: the chevron stands directly in the slot, holds only
    // its drawing, and keeps the knob…
    const run = document.createElement('span');
    run.setAttribute('uitrailing', '');
    const chevron = document.createElement('ui-icon');
    chevron.append(
      document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    );
    run.append(chevron);
    // …while a button in the slot, which holds a chevron of its own, gives
    // it back: that › keeps the button's ink.
    const slot = document.createElement('span');
    slot.setAttribute('uitrailing', '');
    const button = document.createElement('button');
    button.append(document.createElement('ui-icon'));
    slot.append(button);
    row.append(run, slot);
    expect(chevron.matches(ONE_LEVEL)).toBe(false);
    expect(button.matches(ONE_LEVEL)).toBe(true);
  });

  it('names no other element: the slot rules key on the row and its slots alone', () => {
    for (const reach of [
      '.ui-icon',
      '.ui-button',
      '.ui-menu',
      '.ui-list-group',
    ]) {
      expect(css).not.toContain(reach);
    }
  });

  it('lets a wrapping label break onto more lines, and clip nothing it holds', () => {
    const wraps = body('.ui-list-row[data-label-wraps] > .ui-list-row__label');
    expect(wraps).toContain('white-space: normal');
    expect(wraps).toContain('overflow-wrap: break-word');
    // ≙ a SwiftUI row, which never clips its content: a wrapping label has
    // no ellipsis to clip for, so a focus ring or a press capsule inside it
    // (a bag line's remove button) paints whole.
    expect(wraps).toContain('overflow: visible');
  });

  it('keeps a pop-up trigger in the label unclipped, keyed on what the trigger says it does', () => {
    expect(body('.ui-list-row__label:has([aria-haspopup])')).toContain(
      'overflow: visible',
    );
  });

  it('lets a value row’s trailing run give way: shrinks to a cap, wraps two lines at the trailing edge, never shrinks its glyph', async () => {
    @Component({
      imports: [UiListRow],
      template: `
        <button
          uiListRow
          type="button"
          data-testid="value-row"
          [uiTrailingWraps]="wraps()"
        >
          Приложени
          <span uiTrailing
            ><span>Безплатно подстригване (17,50 €)</span><i class="ui-icon"></i
          ></span>
        </button>
      `,
    })
    class ValueHost {
      wraps = signal(true);
    }
    await TestBed.configureTestingModule({
      imports: [ValueHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(ValueHost);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="value-row"]',
    ) as HTMLElement;
    expect(row.hasAttribute('data-trailing-wraps')).toBe(true);
    fixture.componentInstance.wraps.set(false);
    fixture.detectChanges();
    expect(row.hasAttribute('data-trailing-wraps')).toBe(false);

    const run = body('.ui-list-row[data-trailing-wraps] > [uitrailing]');
    expect(run).toContain('flex-shrink: 1');
    expect(run).toContain('min-inline-size: 0');
    expect(run).toContain('max-inline-size: 60%');
    expect(run).toContain('text-align: end');
    // The clamp at zero weight on the run's WORDS: the slot when it holds
    // only words, else each child that holds only words. A child that
    // holds anything else (a glyph's drawing, a badge, a control) keeps
    // its own box, paint and focus ring.
    const words = body(`${CLAMP_ON_A_CHILD}, ${CLAMP_ON_THE_SLOT}`);
    expect(words).toContain('line-clamp: 2');
    expect(words).toContain('white-space: normal');
    expect(words).toContain('text-wrap: balance');
    // It outranks the default «never shrink» by coming after it.
    expect(
      css.indexOf('.ui-list-row[data-trailing-wraps] > [uitrailing] {'),
    ).toBeGreaterThan(css.indexOf('.ui-list-row > [uitrailing] {'));
  });

  it('clamps only the run’s words: never a glyph, a badge or a control a caller puts in the slot', () => {
    const stage = document.createElement('ul');
    stage.innerHTML = `
      <li class="ui-list-row" data-trailing-wraps>
        Приложени
        <span uitrailing data-testid="run"
          ><span data-testid="value">Безплатно подстригване (17,50 €)</span
          ><span data-testid="glyph"><i data-drawing></i></span
          ><span data-testid="badge"><span data-testid="glyph-in-badge"><i data-drawing></i></span>3</span
          ><button type="button" data-testid="control"><span>Махни</span></button
        ></span>
      </li>
      <li class="ui-list-row" data-trailing-wraps>
        Сума
        <span uitrailing data-testid="bare-run">17,50 €</span>
      </li>
    `;
    // A glyph's drawing, made as the icon element makes it (the icon check
    // keeps a hand-written one out of the source).
    for (const placeholder of stage.querySelectorAll('[data-drawing]')) {
      placeholder.replaceWith(
        document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      );
    }
    document.body.append(stage);
    const clamped = (testId: string): boolean => {
      const element = stage.querySelector(
        `[data-testid="${testId}"]`,
      ) as HTMLElement;
      return (
        element.matches(CLAMP_ON_A_CHILD) || element.matches(CLAMP_ON_THE_SLOT)
      );
    };
    try {
      expect(clamped('value')).toBe(true);
      expect(clamped('bare-run')).toBe(true);
      for (const kept of [
        'run',
        'glyph',
        'badge',
        'glyph-in-badge',
        'control',
      ]) {
        expect([kept, clamped(kept)]).toEqual([kept, false]);
      }
    } finally {
      stage.remove();
    }
  });

  it('gives its slots the ladder’s 20 through the knob a glyph reads, one level deep', () => {
    // One box for every glyph in a row (2026-11-06): a glyph that is a
    // slot or stands directly in one — the leading glyph, bare or wrapped,
    // and the trailing mark. Said as `--ui-icon-size` at zero weight, so a
    // button in a slot keeps its own tier and an explicit step still wins.
    expect(
      body(':where(.ui-list-row > [uileading], .ui-list-row > [uitrailing])'),
    ).toContain('--ui-icon-size: var(--ui-icon-medium)');
    // …and gives it back below: a child of a slot that holds anything but
    // its own drawing (a badge, a trigger, a stepper, an avatar) lets what
    // it holds ride its own font. A glyph holds only its svg, so it keeps
    // the step.
    expect(body(GIVE_BACK)).toContain('--ui-icon-size: initial');
  });

  it('leads its words wherever it stands, not only as a link or a button (≙ a List row)', () => {
    expect(body('.ui-list-row')).toContain('text-align: start');
  });

  it('never gives the glyph size back inside a slot that is itself a control', () => {
    // A `button uiTrailing uiButton` (a reorder handle, a weekday's «−»)
    // says its tier on itself; the row's give-back must not land on its
    // label, or its glyph falls to the font's 13 beside the row's 20.
    const stage = document.createElement('ul');
    stage.innerHTML = `
      <li class="ui-list-row">
        <span uileading><span data-testid="wrapped"><span>3</span></span></span>
        Понеделник
        <button uitrailing type="button"><span data-testid="label"><i></i>Махни</span></button>
        <a uitrailing href="/x"><span data-testid="link-label"><i></i>Виж</span></a>
      </li>
    `;
    document.body.append(stage);
    const at = (testId: string) =>
      stage.querySelector(`[data-testid="${testId}"]`) as HTMLElement;
    try {
      expect(at('wrapped').matches(GIVE_BACK)).toBe(true);
      expect(at('label').matches(GIVE_BACK)).toBe(false);
      expect(at('link-label').matches(GIVE_BACK)).toBe(false);
      // The disclosure's ink still stops one level down, in a control too.
      expect(at('label').matches(ONE_LEVEL)).toBe(true);
    } finally {
      stage.remove();
    }
  });

  it('drops a value under its label when the two cannot share a line (uiTrailingDrops ≙ ViewThatFits)', async () => {
    @Component({
      imports: [UiListRow],
      template: `
        <button
          uiListRow
          type="button"
          data-testid="drop-row"
          [uiTrailingDrops]="drops()"
        >
          Редактира профил на бръснар
          <span uiTrailing>Само своите</span>
        </button>
      `,
    })
    class DropHost {
      drops = signal(true);
    }
    await TestBed.configureTestingModule({
      imports: [DropHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(DropHost);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="drop-row"]',
    ) as HTMLElement;
    expect(row.hasAttribute('data-trailing-drops')).toBe(true);
    fixture.componentInstance.drops.set(false);
    fixture.detectChanges();
    expect(row.hasAttribute('data-trailing-drops')).toBe(false);

    const wraps = body('.ui-list-row[data-trailing-drops]');
    expect(wraps).toContain('flex-wrap: wrap');
    expect(wraps).toContain('row-gap: var(--sys-space-tight)');
    const label = body(
      '.ui-list-row[data-trailing-drops] > .ui-list-row__label',
    );
    expect(label).toContain('flex: 1 1 auto');
    expect(label).toContain('white-space: normal');
    const value = body('.ui-list-row[data-trailing-drops] > [uitrailing]');
    expect(value).toContain('margin-inline-start: auto');
    expect(value).toContain('white-space: nowrap');
    // After the wrapping label, so its basis wins on a row that says both.
    expect(
      css.indexOf('.ui-list-row[data-trailing-drops] > .ui-list-row__label {'),
    ).toBeGreaterThan(
      css.indexOf('.ui-list-row[data-label-wraps] > .ui-list-row__label {'),
    );
  });

  it('drops the value in a form too: the input said wins over the columns the place lays out', async () => {
    @Component({
      imports: [UiForm, UiListRow],
      template: `
        <form uiForm>
          <ui-list-row data-testid="form-drop-row" uiTrailingDrops>
            Кой може да записва
            <span uiTrailing>Всички</span>
          </ui-list-row>
        </form>
      `,
    })
    class FormDropHost {}
    await TestBed.configureTestingModule({
      imports: [FormDropHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(FormDropHost);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="form-drop-row"]',
    ) as HTMLElement;
    // The place lays the row out in columns, and the row says it drops.
    expect(row.getAttribute('data-row-layout')).toBe('columns');
    expect(row.hasAttribute('data-trailing-drops')).toBe(true);

    // A form's column gives the value a zero basis, which fits on any line,
    // so it would never drop and its one line would run into the label. The
    // drop gives it back its own width, and says so after the column at the
    // same weight.
    const columns = ".ui-list-row[data-row-layout='columns'] > [uitrailing]";
    const drops = '.ui-list-row[data-trailing-drops] > [uitrailing]';
    expect(body(columns)).toContain('flex: 1 1 0');
    expect(body(drops)).toContain('flex: 0 0 auto');
    expect(css.indexOf(`${drops} {`)).toBeGreaterThan(
      css.indexOf(`${columns} {`),
    );
    // …and the label its own basis over the column's 40%.
    const columnLabel =
      ".ui-list-row[data-row-layout='columns'] > .ui-list-row__label";
    const dropLabel = '.ui-list-row[data-trailing-drops] > .ui-list-row__label';
    expect(body(columnLabel)).toContain('flex: 0 0 40%');
    expect(css.indexOf(`${dropLabel} {`)).toBeGreaterThan(
      css.indexOf(`${columnLabel} {`),
    );
  });

  it('rings the option a field’s aria-activedescendant names (uiActive), inside its edge, in the house ring', async () => {
    @Component({
      imports: [UiListRow],
      template: `
        <ui-list-row
          data-testid="option"
          role="option"
          [uiInteractive]="true"
          [uiActive]="active()"
        >
          България
        </ui-list-row>
      `,
    })
    class OptionHost {
      active = signal(true);
    }
    await TestBed.configureTestingModule({
      imports: [OptionHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const fixture = TestBed.createComponent(OptionHost);
    fixture.detectChanges();
    const row = fixture.nativeElement.querySelector(
      '[data-testid="option"]',
    ) as HTMLElement;
    expect(row.hasAttribute('data-active')).toBe(true);
    // Paint only: the field owns the focus and the ARIA that names it.
    expect(row.hasAttribute('tabindex')).toBe(false);
    expect(row.hasAttribute('aria-selected')).toBe(false);
    fixture.componentInstance.active.set(false);
    fixture.detectChanges();
    expect(row.hasAttribute('data-active')).toBe(false);

    const ring = body('.ui-list-row[data-active]');
    expect(ring).toContain(
      'outline: var(--sys-focus-ring-width) solid var(--sys-color-ring)',
    );
    expect(ring).toContain(
      'outline-offset: calc(-1 * var(--sys-focus-ring-width))',
    );
  });
});

/*
 * DISABLED ≙ `.disabled(true)` on a List row's Button (2026-12-16): the
 * words go to the tertiary ink, the ink of a disabled control's words
 * (docs/styling-conventions.md); a «Върни стандартните» with nothing to
 * restore drew in full ink, as if it could be tapped. A menu draws its own
 * disabled commands, and a prominent row keeps its on-primary ink.
 */
describe('UiListRow · disabled', () => {
  const css = listRowStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  const DISABLED =
    ".ui-list-row:not([data-ui-context='menu'], [data-row-background='glass'], [data-variant='prominent']):is(:disabled, [aria-disabled='true'])";

  it('draws a disabled row’s words in the tertiary ink, after the role', () => {
    const at = css.indexOf(`${DISABLED} {`);
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, css.indexOf('}', at))).toContain(
      'color: var(--sys-color-tertiary-label)',
    );
    // A disabled destructive row dims as well: the rule comes after the role.
    expect(at).toBeGreaterThan(
      css.indexOf(".ui-list-row[data-role='destructive'] {"),
    );
    // …and after the native forms' `color: inherit`, which it outweighs.
    expect(at).toBeGreaterThan(
      css.indexOf('a.ui-list-row, button.ui-list-row {'),
    );
  });

  /*
   * …AND DRAWN WHOLE (≙ `\.isEnabled`, which dims all a disabled row
   * holds): its quiet lines read the same tertiary ink through the channel
   * they read, so a trailing › or a secondary line never reads darker than
   * the title (a disabled «Свържи профил» kept its › secondary).
   */
  it('points the quiet channel at the same tertiary ink, so its detail and its quiet lines dim with its words', () => {
    const at = css.indexOf(`${DISABLED} {`);
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).toContain('--ui-quiet-ink: var(--sys-color-tertiary-label)');
    // The trailing detail reads that channel: nothing restates its ink.
    expect(css).toContain(
      'color: var(--ui-quiet-ink, var(--sys-color-secondary-label))',
    );
    // Outweighs a chosen row's channel (the wash's secondary ink for a fill)
    // by its own weight, and comes after it.
    expect(at).toBeGreaterThan(css.indexOf('.ui-list-row[data-selected] {'));
  });
});

/*
 * THE ACCESSORY RIDES THE FLOOR (2026-12-16): the trailing slot gives back
 * the row's block padding, so a 51×31 switch or a 36 chip sits inside a 44
 * row instead of pushing it taller (≙ a cell's accessory, centred and
 * unpadded). The row's structure, not the control's: switch.spec holds
 * that switch.css keys nothing on where it stands. A value row's value and
 * a form's column are content, and keep their padding.
 */
describe('UiListRow · the accessory and the floor', () => {
  const css = listRowStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  const GIVE_BACK =
    ":where(.ui-list-row:not([data-trailing-wraps], [data-trailing-drops], [data-row-layout='columns']) > [uitrailing])";

  it('gives the row’s block padding back from its trailing slot, at zero weight', () => {
    const at = css.indexOf(`${GIVE_BACK} {`);
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, css.indexOf('}', at))).toContain(
      'margin-block: calc(-1 * var(--sys-space-compact))',
    );
  });

  /*
   * What the row tells a control that rides its floor (a picker's row
   * value): the padding still standing round its trailing slot — none
   * where the slot gave it back, the compact step where the slot keeps it.
   */
  it('tells its trailing control the padding still standing round the slot', () => {
    const at = css.indexOf(':where(.ui-list-row > [uitrailing]) {');
    expect(css.slice(at, css.indexOf('}', at))).toContain(
      '--ui-list-row-accessory-padding: 0px',
    );
    const kept =
      ":where(.ui-list-row:is([data-trailing-wraps], [data-trailing-drops], [data-row-layout='columns']) > [uitrailing])";
    const keptAt = css.indexOf(`${kept} {`);
    expect(keptAt).toBeGreaterThan(at);
    expect(css.slice(keptAt, css.indexOf('}', keptAt))).toContain(
      '--ui-list-row-accessory-padding: var(--sys-space-compact)',
    );
    const row = document.createElement('div');
    row.className = 'ui-list-row';
    const slot = document.createElement('span');
    slot.setAttribute('uitrailing', '');
    row.append(slot);
    // Kept exactly where the slot does not give it back.
    expect(slot.matches(kept)).toBe(slot.matches(GIVE_BACK) === false);
    for (const [name, value] of [
      ['data-trailing-wraps', ''],
      ['data-trailing-drops', ''],
      ['data-row-layout', 'columns'],
    ] as const) {
      row.setAttribute(name, value);
      expect(slot.matches(kept)).toBe(true);
      expect(slot.matches(GIVE_BACK)).toBe(false);
      row.removeAttribute(name);
    }
  });

  it('leaves a value row’s value and a form’s column their padding', () => {
    const row = document.createElement('div');
    row.className = 'ui-list-row';
    const slot = document.createElement('span');
    slot.setAttribute('uitrailing', '');
    row.append(slot);
    expect(slot.matches(GIVE_BACK)).toBe(true);
    for (const [name, value] of [
      ['data-trailing-wraps', ''],
      ['data-trailing-drops', ''],
      ['data-row-layout', 'columns'],
    ] as const) {
      row.setAttribute(name, value);
      expect(slot.matches(GIVE_BACK)).toBe(false);
      row.removeAttribute(name);
    }
  });
});

/*
 * THE PRESS MORPH'S CORNERS (2026-12-16): a pressed segment rounds to the
 * prominent rung, corner pair by corner pair, through knobs a caller sets
 * on a row whose segment continues past it (a fold beneath it), as it sets
 * the pair at rest — so the edge it shares stays square while pressed.
 */
describe('UiListRow · its sheets', () => {
  it('lists them in list-row.ts in the cascade’s order', () => {
    const source = readFileSync(resolve(__dirname, 'list-row.ts'), 'utf8');
    const urls = /styleUrls: \[([^\]]*)\]/.exec(source)?.[1] ?? '';
    expect([...urls.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1])).toEqual([
      ...LIST_ROW_SHEETS,
    ]);
    expect(source).not.toMatch(/styleUrl:/);
  });

  it('keeps the row’s states ahead of nothing they tie with: no slot rule writes the row’s own ink or ring', () => {
    const slots = readFileSync(resolve(__dirname, 'list-row.slots.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    // A rule on the row itself (no descendant step) in the slots' sheet
    // sets only its value-row layout: the disabled row's colour and the
    // active row's outline, which list-row.css now writes before it, never
    // meet one here.
    const onRow = [...slots.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
      ([, selector]) => /^\s*\.ui-list-row\[[^\]]+\]\s*$/.test(selector ?? ''),
    );
    expect(onRow.length).toBeGreaterThan(0);
    for (const [, , body] of onRow) {
      expect(body).not.toMatch(/(^|;)\s*(color|outline|--ui-quiet-ink)\s*:/);
    }
  });
});

describe('UiListRow · the press morph', () => {
  const css = listRowStyles()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  const PRESSED =
    ".ui-list-row[data-interactive]:is([data-row-background='segment'], [data-row-background='glass']):not(:disabled, [aria-disabled='true'], [data-disabled]):active";

  it('reads the pressed corner knobs, falling back to the prominent rung', () => {
    const at = css.indexOf(`${PRESSED} {`);
    expect(at).toBeGreaterThan(-1);
    const morph = css.slice(at, css.indexOf('}', at));
    for (const [corner, knob] of [
      ['border-start-start-radius', '--ui-list-row-press-start-radius'],
      ['border-start-end-radius', '--ui-list-row-press-start-radius'],
      ['border-end-start-radius', '--ui-list-row-press-end-radius'],
      ['border-end-end-radius', '--ui-list-row-press-end-radius'],
    ]) {
      expect(morph).toContain(
        `${corner}: var(${knob}, var(--control-radius-prominent))`,
      );
    }
    expect(morph).not.toMatch(/(?:^|[{;\s])border-radius:/);
  });
});

/*
 * `uiSelected` IS PAINT (2026-12-01). It stamps `data-selected` and says
 * nothing to assistive tech — which ARIA state is true depends on what the
 * row is, and the row's consumer knows that (the input's docblock lists
 * the pairs). A button row that picks carries `aria-pressed` from the same
 * signal; the client's time sheet shipped without one, a picker a screen
 * reader could not read.
 */
@Component({
  imports: [UiListRow],
  template: `
    <button
      uiListRow
      type="button"
      data-testid="pick"
      [uiSelected]="chosen()"
      [attr.aria-pressed]="chosen()"
    >
      10:30
    </button>
    <button uiListRow type="button" data-testid="bare" [uiSelected]="chosen()">
      11:00
    </button>
  `,
})
class PickHost {
  readonly chosen = signal(false);
}

describe('UiListRow · uiSelected', () => {
  let fixture: ComponentFixture<PickHost>;
  const row = (id: string): HTMLElement =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PickHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(PickHost);
    fixture.detectChanges();
  });

  it('stamps the paint hook alone: no ARIA state is the row’s to guess', () => {
    fixture.componentInstance.chosen.set(true);
    fixture.detectChanges();

    expect(row('bare').hasAttribute('data-selected')).toBe(true);
    for (const state of [
      'aria-pressed',
      'aria-selected',
      'aria-checked',
      'aria-current',
    ]) {
      expect(row('bare').hasAttribute(state)).toBe(false);
    }
  });

  it('leaves the consumer’s aria-pressed beside it, told both ways from the one signal', () => {
    expect(row('pick').hasAttribute('data-selected')).toBe(false);
    expect(row('pick').getAttribute('aria-pressed')).toBe('false');

    fixture.componentInstance.chosen.set(true);
    fixture.detectChanges();

    expect(row('pick').hasAttribute('data-selected')).toBe(true);
    expect(row('pick').getAttribute('aria-pressed')).toBe('true');
  });
});

/*
 * A ROW THAT PUSHES (≙ a `NavigationLink` in a `List` or a `Form`, which
 * draws its chevron by itself): a router link that is a cell of a grouped
 * list ends in `nav.disclosure`, once — never beside one its caller wrote,
 * never on a standalone row, an in-page anchor, a button or a menu's glass,
 * and never where the caller hid it (≙
 * `.navigationLinkIndicatorVisibility(.hidden)`).
 */
@Component({
  imports: [UiContextStage, UiForm, UiIcon, UiListGroup, UiListRow, RouterLink],
  template: `
    <ul uiListGroup>
      <li>
        <a uiListRow routerLink="/a" data-testid="pushes">Профил</a>
      </li>
      <li>
        <a uiListRow routerLink="/b" data-testid="with-detail">
          Известия
          <span uiTrailing>3</span>
        </a>
      </li>
      <li>
        <a uiListRow routerLink="/c" data-testid="caller-drew">
          Часове
          <ui-icon uiTrailing uiName="nav.disclosure" />
        </a>
      </li>
      <li>
        <a uiListRow href="#anchor" data-testid="anchor">Помощ</a>
      </li>
      <li>
        <button uiListRow type="button" data-testid="button">Език</button>
      </li>
    </ul>
    <a uiListRow uiVariant="prominent" routerLink="/d" data-testid="standalone"
      >Запази час</a
    >
    <ui-list-group>
      <a
        uiListRow
        routerLink="/e"
        uiLinkIndicatorVisibility="hidden"
        data-testid="hidden"
        >Известия</a
      >
    </ui-list-group>
    <form uiForm>
      <a uiListRow routerLink="/f" data-testid="in-form">Работно време</a>
    </form>
    <ui-context-stage uiContext="menu" uiBackdrop="material">
      <ui-list-group>
        <a uiListRow routerLink="/g" data-testid="on-menu">Профил</a>
      </ui-list-group>
    </ui-context-stage>
  `,
})
class PushHost {}

describe('UiListRow · a row that pushes', () => {
  let fixture: ComponentFixture<PushHost>;
  const marks = (id: string): NodeListOf<Element> =>
    fixture.nativeElement.querySelectorAll(
      `[data-testid="${id}"] [data-name="nav.disclosure"]`,
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PushHost],
      providers: [provideRouter([])],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(PushHost);
    fixture.detectChanges();
  });

  it('ends a router link in a list in its own disclosure, after its trailing slot', () => {
    expect(marks('pushes')).toHaveLength(1);
    expect(marks('pushes')[0]?.classList).toContain('ui-list-row__disclosure');
    const row = fixture.nativeElement.querySelector(
      '[data-testid="with-detail"]',
    ) as HTMLElement;
    expect(marks('with-detail')).toHaveLength(1);
    expect(row.lastElementChild?.classList).toContain(
      'ui-list-row__disclosure',
    );
    expect(row.lastElementChild?.previousElementSibling?.textContent).toBe('3');
  });

  it('draws one disclosure, the caller’s, where the caller wrote one', () => {
    expect(marks('caller-drew')).toHaveLength(1);
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="caller-drew"] .ui-list-row__disclosure',
      ),
    ).toBeNull();
  });

  it('draws none on an in-page anchor, a button or a standalone row', () => {
    for (const id of ['anchor', 'button', 'standalone']) {
      expect(marks(id)).toHaveLength(0);
    }
  });

  it('draws it in a form, whose rows are a grouped list’s cells too', () => {
    expect(marks('in-form')).toHaveLength(1);
  });

  it('draws none on a menu’s glass, where a row is the menu’s item', () => {
    const row = fixture.nativeElement.querySelector(
      '[data-testid="on-menu"]',
    ) as HTMLElement;
    expect(row.getAttribute('data-row-background')).toBe('glass');
    expect(marks('on-menu')).toHaveLength(0);
  });

  it('draws none where the caller hid it (uiLinkIndicatorVisibility)', () => {
    expect(marks('hidden')).toHaveLength(0);
  });
});
