import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { UiButton } from '@creativo/ui/button';
import { UiAvatarGroup } from '../avatar-group/avatar-group';
import { UiChip } from '../chip/chip';
import { UiAvatar } from './avatar';

/*
 * A CONTROL'S SIZE REACHES WHAT IT HOLDS (docs/designs/contextual-styling.md
 * § 5.10): a face in a button is the button's size, a face in a chip one
 * rung under the chip's, a face in a group the group's — with nothing
 * written on the face. Its own size still wins.
 */

@Component({
  imports: [UiAvatar, UiAvatarGroup, UiButton, UiChip],
  template: `
    <button uiButton uiControlSize="large" class="large">
      <ui-avatar uiName="Ана Чек" />
    </button>
    <button uiButton uiControlSize="small" class="small">
      <ui-avatar uiName="Ана Чек" />
    </button>
    <button uiButton class="own">
      <ui-avatar uiName="Ана Чек" uiControlSize="small" />
    </button>
    <button uiChip class="chip-regular">
      <ui-avatar uiName="Ана Чек" />
      Ана
    </button>
    <button uiChip uiControlSize="large" class="chip-large">
      <ui-avatar uiName="Ана Чек" />
      Ана
    </button>
    <button uiChip class="chip-words">Ана</button>
    <button uiChip class="chip-group">
      <ui-avatar-group>
        <ui-avatar uiName="Ана Чек" />
        <ui-avatar uiName="Иван Колев" />
      </ui-avatar-group>
      Двама
    </button>
    <ui-avatar-group uiControlSize="large" class="group-large">
      <ui-avatar uiName="Ана Чек" />
    </ui-avatar-group>
    <ui-avatar-group class="group-plain">
      <ui-avatar uiName="Ана Чек" />
    </ui-avatar-group>
  `,
})
class Holders {}

function sizeIn(host: HTMLElement, holder: string): string | undefined {
  const avatar = host.querySelector<HTMLElement>(`${holder} ui-avatar`);
  return avatar?.dataset['controlSize'];
}

describe('ui-avatar · what holds it gives it its size', () => {
  function render(): HTMLElement {
    const fixture = TestBed.createComponent(Holders);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is the button’s size in a button, unless it says its own', () => {
    const host = render();
    expect(sizeIn(host, '.large')).toBe('large');
    expect(sizeIn(host, '.small')).toBe('small');
    expect(sizeIn(host, '.own')).toBe('small');
  });

  it('is one rung under the chip’s size in a chip, and the chip says it holds a face', () => {
    const host = render();
    expect(sizeIn(host, '.chip-regular')).toBe('small');
    expect(sizeIn(host, '.chip-large')).toBe('regular');
    for (const chip of ['.chip-regular', '.chip-large', '.chip-group']) {
      expect(host.querySelector(chip)?.hasAttribute('data-face')).toBe(true);
    }
    expect(host.querySelector('.chip-words')?.hasAttribute('data-face')).toBe(
      false,
    );
  });

  it('is the group’s size in a group, and a group takes the size where it stands', () => {
    const host = render();
    expect(sizeIn(host, '.group-large')).toBe('large');
    expect(sizeIn(host, '.group-plain')).toBe('regular');
    const inChip = host.querySelector<HTMLElement>(
      '.chip-group ui-avatar-group',
    );
    expect(inChip?.dataset['controlSize']).toBe('small');
    expect(sizeIn(host, '.chip-group ui-avatar-group')).toBe('small');
  });
});

/*
 * THE FIT (`--ui-avatar-fit`), READ AS IT IS WRITTEN: an inherited knob a
 * control that holds the face inset sets on itself; the three control
 * sizes read it in place of their own diameter, the display tiers do not.
 */
const css = readFileSync(resolve(__dirname, 'avatar.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\(\s/g, '(')
  .replace(/\s\)/g, ')');

function body(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`avatar.css has no «${selector}»`);
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
}

describe('avatar.css · the fit a holder sets', () => {
  it('takes the fit at the control sizes, and the size’s own diameter without one', () => {
    for (const size of ['small', 'regular', 'large']) {
      expect(body(`.ui-avatar[data-control-size='${size}']`)).toContain(
        `--ui-avatar-disc: var(--ui-avatar-fit, var(--control-size-${size}));`,
      );
    }
    for (const tier of ['tile', 'extraLarge']) {
      expect(body(`.ui-avatar[data-control-size='${tier}']`)).not.toContain(
        '--ui-avatar-fit',
      );
    }
  });

  it('takes the display fit at the display tiers only, set on the avatar itself (the orbit’s portrait)', () => {
    for (const tier of ['tile', 'extraLarge']) {
      expect(body(`.ui-avatar[data-control-size='${tier}']`)).toContain(
        `--ui-avatar-disc: var(--ui-avatar-display-fit, var(--control-size-${tier}));`,
      );
    }
    for (const size of ['small', 'regular', 'large']) {
      expect(body(`.ui-avatar[data-control-size='${size}']`)).not.toContain(
        '--ui-avatar-display-fit',
      );
    }
  });
});

/*
 * THE FALLBACK PART centres what it holds itself, and sizes a glyph by the
 * disc through the icon's own inherited knob: the nearer ancestor, so a
 * button that holds the avatar (it sets its tier on itself) never wins.
 */
describe('avatar.css · the fallback part', () => {
  /** Every declaration block of one selector, joined. */
  function bodies(selector: string): string {
    const found: string[] = [];
    for (
      let start = css.indexOf(`${selector} {`);
      start >= 0;
      start = css.indexOf(`${selector} {`, start + 1)
    ) {
      found.push(
        css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start)),
      );
    }
    return found.join(' ');
  }

  it('fills the image’s placeholder box and centres the monogram or the glyph in it', () => {
    const part = bodies('.ui-avatar__fallback');
    for (const declaration of [
      'display: flex;',
      'align-items: center;',
      'justify-content: center;',
      'block-size: 100%;',
    ]) {
      expect(part).toContain(declaration);
    }
    // It reaches into nothing: the image's own parts and the glyph go
    // unnamed.
    expect(css).not.toContain('.ui-async-image');
    expect(css).not.toContain('.ui-icon');
  });

  it('sizes a glyph at 55% of the disc, or the step of the ladder a caller names', () => {
    expect(bodies('.ui-avatar__fallback')).toContain(
      '--ui-icon-size: var(--ui-avatar-glyph-size, calc(var(--ui-avatar-disc, var(--control-size-regular)) * 0.55));',
    );
  });

  it('draws the monogram in the type a caller says, and in its size’s role without one', () => {
    // The knob, falling back to inheriting: unset, the part takes the size's
    // role the host draws (each control size and display tier still names
    // its own), and the knob is read nowhere else.
    expect(bodies('.ui-avatar__fallback')).toContain(
      'font: var(--ui-avatar-monogram-font, inherit);',
    );
    expect(css.match(/--ui-avatar-monogram-font\b/g)).toHaveLength(1);
    for (const size of ['small', 'regular', 'large', 'tile', 'extraLarge']) {
      expect(body(`.ui-avatar[data-control-size='${size}']`)).toMatch(
        /font: var\(--sys-font-\w+\);/,
      );
    }
  });

  it('holds the glyph as the part’s own child, so nothing in a button stands nearer to it than the knob', () => {
    const fixture = TestBed.createComponent(Glyph);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const icon = host.querySelector('.ui-icon');
    expect(icon?.parentElement?.classList.contains('ui-avatar__fallback')).toBe(
      true,
    );
  });
});

@Component({
  imports: [UiAvatar, UiButton],
  template: `
    <button uiButton uiControlSize="large">
      <ui-avatar uiIcon="account.anonymous" />
    </button>
  `,
})
class Glyph {}
