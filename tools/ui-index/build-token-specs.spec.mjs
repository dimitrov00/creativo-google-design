import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  OUTPUT,
  WORKSPACE_ROOT,
  collect,
  declarationsOf,
  groupOf,
  merge,
  render,
  scopeOf,
} from './build-token-specs.mjs';

const SHEET = `
@layer sys-tokens {
  :root {
    /* A block comment above a token is a note to its editor. */
    --sys-space-regular: calc(var(--sys-space-unit) * 4); /* 16px */
    --sys-color-surface: #ffffff;
    --control-radius-capsule: 9999px;
    --sys-color-fill: color-mix(
      in srgb,
      var(--sys-color-foreground) 6%,
      transparent
    );
  }
  :root[data-theme='dark'] {
    --sys-color-surface: #171717;
    --sys-color-only-dark: #000;
  }
  :root[data-density='compact'] {
    --sys-density: 0.92;
  }
  @supports not (transition-timing-function: linear(0, 1)) {
    :root {
      --sys-space-regular: 1px;
    }
  }
  .ui-thing {
    --ui-thing-ink: red;
  }
}
`;

describe('build-token-specs', () => {
  it('tells the scopes apart, and skips a selector that is not one', () => {
    expect(scopeOf(':root')).toBe('base');
    expect(scopeOf(":root[data-theme='dark']")).toBe('dark');
    expect(scopeOf(":root[data-density='spacious']")).toBe('spacious');
    expect(scopeOf('.ui-thing')).toBeNull();
  });

  it('files a token under its family', () => {
    expect(groupOf('--sys-space-tight')).toBe('space');
    expect(groupOf('--sys-color-accent')).toBe('color');
    expect(groupOf('--control-size-large')).toBe('size');
    expect(groupOf('--control-radius-capsule')).toBe('radius');
    expect(groupOf('--ui-thing-ink')).toBe('other');
  });

  it('reads a value on one line, with the note beside it and not the block above', () => {
    const [space] = declarationsOf(SHEET);
    expect(space).toEqual({
      name: '--sys-space-regular',
      scope: 'base',
      value: 'calc(var(--sys-space-unit) * 4)',
      note: '16px',
    });
  });

  it('folds a value written over several lines', () => {
    const fill = declarationsOf(SHEET).find(
      (entry) => entry.name === '--sys-color-fill',
    );
    expect(fill.value).toBe(
      'color-mix( in srgb, var(--sys-color-foreground) 6%, transparent )',
    );
  });

  it('leaves out an older browser’s fallback and a component’s own knob', () => {
    const names = declarationsOf(SHEET).map((entry) => entry.name);
    expect(names.filter((name) => name === '--sys-space-regular')).toHaveLength(
      1,
    );
    expect(names).not.toContain('--ui-thing-ink');
  });

  it('gives a token its dark value beside its own, and drops one with no base', () => {
    const tokens = merge(declarationsOf(SHEET));
    const surface = tokens.find(
      (token) => token.name === '--sys-color-surface',
    );
    expect(surface).toMatchObject({ value: '#ffffff', dark: '#171717' });
    expect(tokens.map((token) => token.name)).not.toContain(
      '--sys-color-only-dark',
    );
  });
});

describe('the committed token specifications', () => {
  it('are up to date with libs/ui/support/tokens', async () => {
    const committed = readFileSync(join(WORKSPACE_ROOT, OUTPUT), 'utf8');
    expect(await render(collect())).toBe(committed);
  });

  it('carry both themes of the accent, which is one value in both', () => {
    const accent = collect().find(
      (token) => token.name === '--sys-color-accent',
    );
    expect(accent.value).toBe(accent.dark ?? accent.value);
  });
});
