import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UI_CONTEXTS } from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { describe, expect, it } from 'vitest';
import { UiAvatar } from '../avatar/avatar';
import { UiAvatarGroup } from './avatar-group';

const css = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), './avatar-group.css'),
  'utf8',
);

/*
 * THE GROUND AND THE RING, GIVEN THROUGH THE AVATAR'S OWN KNOBS (≙ a
 * facepile writing `.background` and a ring overlay on each face it
 * stacks): the group sets them on itself, the faces inherit them, and no
 * rule here names the avatar.
 */
const folded = css
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\(\s/g, '(')
  .replace(/\s\)/g, ')');

function body(selector: string): string {
  const start = folded.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`avatar-group.css has no «${selector}»`);
  return folded.slice(
    folded.indexOf('{', start) + 1,
    folded.indexOf('}', start),
  );
}

@Component({
  imports: [UiAvatar, UiAvatarGroup],
  template: `
    <ui-avatar-group
      uiControlSize="small"
      [uiOverflow]="overflow"
      aria-label="Бръснар: Иван Колев, Клиент: Георги Петров"
    >
      <ui-avatar uiControlSize="small" uiName="Иван Колев" />
      <ui-avatar uiControlSize="small" uiName="Георги Петров" />
    </ui-avatar-group>
  `,
})
class Host {
  overflow = 0;
}

async function render(overflow: number) {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.overflow = overflow;
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).querySelector(
    'ui-avatar-group',
  );
}

describe('UiAvatarGroup', () => {
  it('is one mark to assistive tech — a named group of projected avatars, nothing more while everyone is shown', async () => {
    const group = await render(0);
    expect(group?.getAttribute('role')).toBe('group');
    expect(group?.getAttribute('aria-label')).toBe(
      'Бръснар: Иван Колев, Клиент: Георги Петров',
    );
    expect(group?.getAttribute('data-control-size')).toBe('small');
    expect(group?.querySelectorAll(':scope > ui-avatar').length).toBe(2);
    expect(group?.querySelector('.ui-avatar-group__more')).toBeNull();
  });

  it('counts the people it does not show, as decoration', async () => {
    TestBed.resetTestingModule();
    const group = await render(3);
    const more = group?.querySelector('.ui-avatar-group__more');
    expect(more?.textContent?.trim()).toBe('+3');
    expect(more?.getAttribute('aria-hidden')).toBe('true');
  });

  it('gives its faces the opaque ground and a 2px ring of it, so overlapping discs never bleed through a monogram', () => {
    const group = body('.ui-avatar-group');
    expect(group).toContain(
      '--ui-avatar-ground: var(--ui-avatar-group-ring, var(--sys-color-surface));',
    );
    expect(group).toContain(
      '--ui-avatar-ring: 0 0 0 2px var(--ui-avatar-ground);',
    );
    // The count is the group's own part: it lays the same film over the
    // same ground, and wears the same ring.
    const more = body('.ui-avatar-group__more');
    expect(more).toMatch(
      /background: linear-gradient\([\s\S]+?\), var\(--ui-avatar-ground\);/,
    );
    expect(more).toContain('box-shadow: var(--ui-avatar-ring);');
  });

  it('overlaps every disc after the first by its own size, and names no face to do it', () => {
    expect(body('.ui-avatar-group > * + *')).toContain(
      'margin-inline-start: calc(-1 * var(--ui-avatar-disc, var(--control-size-regular)) * var(--ui-avatar-group-overlap));',
    );
    expect(folded).not.toMatch(/\.ui-avatar(?![-_\w])/);
  });

  it('slides every face after the first, and the count, under its neighbour', async () => {
    TestBed.resetTestingModule();
    const group = await render(2);
    const run = [...(group?.querySelectorAll<HTMLElement>(':scope > *') ?? [])];
    // The faces and the count are the run the overlap rule reads.
    expect(run.map((disc) => disc.tagName.toLowerCase())).toEqual([
      'ui-avatar',
      'ui-avatar',
      'span',
    ]);
    expect(run.map((disc) => disc.matches('.ui-avatar-group > * + *'))).toEqual(
      [false, true, true],
    );
  });
});

/*
 * WHERE IT STANDS: with no size written on it or set around it, the group
 * is the size a lone face takes in the same place (the avatar's table) —
 * `small` in a menu's leading column, ≙ a menu sizing its rows' images —
 * and its faces take that size from it.
 */
describe('UiAvatarGroup · where it stands', () => {
  it('draws its faces at the size a lone face takes in every context', () => {
    const lone = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" />',
      imports: [UiAvatar],
    });
    const grouped = renderInEachContext({
      template:
        '<ui-avatar-group aria-label="Ана, Иван"><ui-avatar uiName="Ана Чек" /><ui-avatar uiName="Иван Колев" /></ui-avatar-group>',
      imports: [UiAvatar, UiAvatarGroup],
    });
    for (const context of UI_CONTEXTS) {
      const size = lone.at(context).dataset['controlSize'];
      const group = grouped.at(context);
      expect(group.dataset['controlSize'], context).toBe(size);
      for (const face of group.querySelectorAll<HTMLElement>('ui-avatar')) {
        expect(face.dataset['controlSize'], context).toBe(size);
      }
    }
    expect(grouped.at('menu').dataset['controlSize']).toBe('small');
    expect(grouped.at('content').dataset['controlSize']).toBe('regular');
  });

  it('sizes its count from the fit its faces read', () => {
    for (const size of ['small', 'regular', 'large']) {
      expect(
        body(
          `.ui-avatar-group[data-control-size='${size}'] > .ui-avatar-group__more`,
        ),
      ).toContain(
        `--ui-avatar-disc: var(--ui-avatar-fit, var(--control-size-${size}));`,
      );
    }
  });
});
