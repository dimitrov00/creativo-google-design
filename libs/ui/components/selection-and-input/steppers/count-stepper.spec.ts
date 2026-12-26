import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiCountStepper } from './count-stepper';

@Component({
  imports: [UiCountStepper],
  template: `
    <button type="button" class="elsewhere">Elsewhere</button>
    <ui-count-stepper
      [uiValue]="value()"
      [uiMax]="max()"
      uiLabel="Фейд"
      uiAddLabel="Добави"
      uiRemoveLabel="Премахни"
      (uiValueChange)="value.set($event); seen.push($event)"
    />
  `,
})
class Host {
  readonly value = signal(0);
  readonly max = signal<number | null>(null);
  seen: number[] = [];
}

async function render(value = 0) {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.value.set(value);
  // Focus only lands on an element that is in the document.
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    q: (sel: string) => host.querySelector<HTMLElement>(sel),
  };
}

/** Past the ✓ beat, redrawn, with whatever was queued for after the draw. */
async function afterBeat(fixture: {
  detectChanges(): void;
  whenStable(): Promise<unknown>;
}): Promise<void> {
  await new Promise((done) => setTimeout(done, 650));
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('UiCountStepper', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is one square at zero, that names the thing it adds', async () => {
    const { q, host } = await render();
    expect(q('.ui-count-stepper__add')?.getAttribute('aria-label')).toBe(
      'Добави Фейд',
    );
    expect(host.querySelector('.ui-count-stepper__group')).toBeNull();
  });

  it('turns to a check on the first press, then opens into − n +', async () => {
    const { fixture, q, host } = await render();
    q('.ui-count-stepper__add')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.seen).toEqual([1]);
    // The beat: still the square, now added.
    expect(q('.ui-count-stepper__add')?.hasAttribute('data-added')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 650));
    fixture.detectChanges();
    expect(host.querySelector('.ui-count-stepper__add')).toBeNull();
    expect(q('.ui-count-stepper__count')?.textContent?.trim()).toBe('1');
    expect(q('.ui-count-stepper__group')?.getAttribute('aria-label')).toBe(
      'Фейд',
    );
  });

  it('counts up and down, and folds back into the square at zero', async () => {
    const { fixture, q, host } = await render(2);
    const steps = host.querySelectorAll<HTMLButtonElement>(
      '.ui-count-stepper__step',
    );
    steps[1]?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.seen).toEqual([3]);
    steps[0]?.click();
    fixture.detectChanges();
    steps[0]?.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.ui-count-stepper__step')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.seen).toEqual([3, 2, 1, 0]);
    expect(q('.ui-count-stepper__add')).not.toBeNull();
  });

  it('keeps the square focusable through the ✓ beat, and refuses a second press', async () => {
    const { fixture, q } = await render();
    const square = q('.ui-count-stepper__add') as HTMLButtonElement;
    square.focus();
    square.click();
    fixture.detectChanges();
    // A natively disabled button would drop the keyboard here.
    expect(square.disabled).toBe(false);
    expect(square.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(square);
    square.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.seen).toEqual([1]);
  });

  it('hands the focus to the + of the group the square opens into', async () => {
    const { fixture, q, host } = await render();
    const square = q('.ui-count-stepper__add') as HTMLButtonElement;
    square.focus();
    square.click();
    fixture.detectChanges();
    await afterBeat(fixture);
    const steps = host.querySelectorAll('.ui-count-stepper__step');
    expect(steps.length).toBe(2);
    expect(document.activeElement).toBe(steps[1]);
  });

  it('hands the focus to the − when the + stands at its ceiling', async () => {
    const { fixture, q, host } = await render();
    fixture.componentInstance.max.set(1);
    fixture.detectChanges();
    const square = q('.ui-count-stepper__add') as HTMLButtonElement;
    square.focus();
    square.click();
    fixture.detectChanges();
    await afterBeat(fixture);
    const steps = host.querySelectorAll('.ui-count-stepper__step');
    expect(document.activeElement).toBe(steps[0]);
  });

  it('hands the focus back to the square when the group folds at zero', async () => {
    const { fixture, q } = await render(1);
    const remove = q('.ui-count-stepper__step') as HTMLButtonElement;
    remove.focus();
    remove.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(q('.ui-count-stepper__add'));
  });

  it('leaves the focus alone when it was somewhere else', async () => {
    const { fixture, q } = await render();
    const elsewhere = q('.elsewhere') as HTMLButtonElement;
    elsewhere.focus();
    // The row that holds the stepper put the thing on the list itself.
    fixture.componentInstance.value.set(1);
    fixture.detectChanges();
    await afterBeat(fixture);
    expect(q('.ui-count-stepper__group')).not.toBeNull();
    expect(document.activeElement).toBe(elsewhere);
  });
});

/*
 * THE STATES, READ FROM THE STYLESHEET (jsdom has no pointer and cascades
 * no layers).
 */
describe('count-stepper.css', () => {
  const css = readFileSync(resolve(__dirname, 'count-stepper.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');

  it('sizes its own glyphs by its own font, so a row’s slot never reaches them', () => {
    const start = css.indexOf('.ui-count-stepper {');
    expect(start).toBeGreaterThan(-1);
    expect(css.slice(start, css.indexOf('}', start))).toContain(
      '--ui-icon-size: 1em;',
    );
  });

  it('keeps every hover behind the hover query, with an ungated press beside it', () => {
    const gated = Array.from(
      css.matchAll(/@media \(hover: hover\) \{ ([^{}]+) \{/g),
      (match) => (match[1] as string).trim(),
    );
    expect(gated).toEqual([
      '.ui-count-stepper__add:hover:not([data-added])',
      '.ui-count-stepper__step:hover:not(:disabled)',
    ]);
    const ungated = css.replace(
      /@media \(hover: hover\) \{[^{}]+\{[^{}]+\} \}/g,
      '',
    );
    expect(ungated).not.toContain(':hover');
    expect(ungated).toContain(
      '.ui-count-stepper__add:active:not([data-added])',
    );
    expect(ungated).toContain('.ui-count-stepper__step:active:not(:disabled)');
  });

  it('reaches the 44 floor around the square and above and below each half', () => {
    expect(css).toContain(
      ".ui-count-stepper__add::before { content: ''; position: absolute; inset: calc(var(--ui-count-stepper-slop) * -1); }",
    );
    expect(css).toContain(
      ".ui-count-stepper__step::before { content: ''; position: absolute; inset: calc(var(--ui-count-stepper-slop) * -1) 0; }",
    );
    // The group's clip stands outside the capsule, or it would cut both the
    // halves' slop and their focus ring.
    expect(css).toContain(
      'clip-path: inset(calc(var(--ui-count-stepper-slop) * -1) round var(--control-radius-capsule));',
    );
  });

  it('lays the + and the ✓ in one cell by its own parts, and stills them under reduced motion', () => {
    expect(css).toContain(
      '.ui-count-stepper__plus, .ui-count-stepper__check { grid-area: 1 / 1;',
    );
    const reduced = css.slice(
      css.indexOf('@media (prefers-reduced-motion: reduce) {'),
    );
    expect(reduced).toContain(
      '.ui-count-stepper__plus, .ui-count-stepper__check,',
    );
    // The icon is never named: the stepper styles only itself.
    expect(css).not.toContain('.ui-icon');
  });

  it('rings a focused half or square at the house width and offset', () => {
    expect(css).toContain(
      '.ui-count-stepper__add:focus-visible, .ui-count-stepper__step:focus-visible { outline: var(--sys-focus-ring-width) solid var(--sys-color-accent); outline-offset: var(--sys-focus-ring-offset); }',
    );
  });
});
