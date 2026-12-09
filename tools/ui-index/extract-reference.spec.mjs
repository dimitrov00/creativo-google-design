import ts from 'typescript';
import {
  CssVarAccess,
  cssDeclarations,
  cssReads,
  cssVarsOf,
  customPropertiesInMarkup,
  customPropertiesInSource,
  hostAttrsOf,
  namedTag,
  slotTag,
  slotsOf,
} from './extract-reference.mjs';
import {
  parseElements,
  validate,
  withPartSlots,
  withReference,
} from './build-ui-index.mjs';

describe('slots', () => {
  it('lists each ng-content once, the default slot as an empty select', () => {
    const template = `
      <header><ng-content select="[sheet-title]" /></header>
      @if (wide()) { <ng-content select='[sheet-title]'></ng-content> }
      <ng-content />
      <ng-content select="ui-list-row, [uiListRow]"/>
    `;
    expect(slotsOf(template)).toEqual([
      '[sheet-title]',
      '',
      'ui-list-row, [uiListRow]',
    ]);
  });

  it('leaves out a slot that is only in a comment', () => {
    expect(slotsOf('<!-- <ng-content select="[old]" /> --><p></p>')).toEqual(
      [],
    );
  });
});

describe('custom properties', () => {
  const SHEET = `
    @layer sys-components {
      /* --ui-comment-only: 1px; var(--ui-comment-only, 2px) */
      :root {
        --ui-bar-clearance: calc(var(--sys-space-compact) + 1rem);
      }
      .ui-bar {
        --ui-bar-gap: 4px;
        gap: var(--ui-bar-gap, 8px);
        padding-inline: var(--ui-sheet-inset, var(--sys-space-comfortable));
        background: var(--ui-bar-surface, var(--sys-color-surface));
        inline-size: var(--ui-bar-width);
        translate: 0 var(--ui-bar-drag-y, 0px);
      }
      .ui-bar[data-wide] {
        padding-inline: var(--ui-sheet-inset, 2rem);
      }
      @media (width > 40rem) {
        :root[data-density='compact'] {
          --ui-bar-dense: 1;
        }
      }
    }
  `;

  it('reads every declaration and whether it sits on a plain :root', () => {
    expect(cssDeclarations(SHEET)).toEqual([
      {
        name: '--ui-bar-clearance',
        value: 'calc(var(--sys-space-compact) + 1rem)',
        onRoot: true,
      },
      { name: '--ui-bar-gap', value: '4px', onRoot: false },
      { name: '--ui-bar-dense', value: '1', onRoot: false },
    ]);
  });

  it('reads every var() with its whole fallback, nested parentheses included', () => {
    expect(
      cssReads('a { b: var(--ui-x, calc(1px + var(--y, 2px))) var(--ui-z); }'),
    ).toEqual([
      { name: '--ui-x', fallback: 'calc(1px + var(--y, 2px))' },
      { name: '--ui-z', fallback: null },
    ]);
  });

  it('offers what a consumer sets and what the element publishes, and nothing it sets itself', () => {
    expect(cssVarsOf(SHEET, new Set(['--ui-bar-drag-y']))).toEqual([
      {
        name: '--ui-bar-clearance',
        cssVarAccess: CssVarAccess.Read,
        value: 'calc(var(--sys-space-compact) + 1rem)',
      },
      {
        name: '--ui-sheet-inset',
        cssVarAccess: CssVarAccess.Set,
        value: 'var(--sys-space-comfortable) / 2rem',
      },
      {
        name: '--ui-bar-surface',
        cssVarAccess: CssVarAccess.Set,
        value: 'var(--sys-color-surface)',
      },
    ]);
  });

  it('finds the names code writes, in strings and templates but not in comments', () => {
    const source = ts.createSourceFile(
      'bar.ts',
      `
      /** @uiCssVar --ui-bar-surface the fill */
      @Component({
        host: { '[style.--ui-bar-base]': 'base()' },
        template: \`<i style="--ui-bar-tick: \${tick}px"></i>\`,
      })
      export class Bar { move() { el.style.setProperty('--ui-bar-drag-y', '0'); } }
      `,
      ts.ScriptTarget.Latest,
      true,
    );
    expect([...customPropertiesInSource(source)].sort()).toEqual([
      '--ui-bar-base',
      '--ui-bar-drag-y',
      '--ui-bar-tick',
    ]);
    expect([
      ...customPropertiesInMarkup(
        '<!-- --ui-old --><i [style.--ui-bar-fill]="fill()"></i>',
      ),
    ]).toEqual(['--ui-bar-fill']);
  });
});

const BUTTON = `
type UiButtonStyle = 'plain' | 'bordered';
/**
 * @uiPurpose A button.
 * @uiSwiftUI \`Button\`
 * @uiAliases button
 * @uiSlot default The label, with an optional \`ui-icon\` before it.
 * @uiSlot \`[uiBadge], ui-badge\` A count over the trailing edge.
 * @uiCssVar --ui-button-min-width The narrowest the button gets.
 * @uiState data-state \`loading\` while the spinner turns.
 */
@Component({
  selector: 'button[uiButton]',
  template: \`<ng-content /><ng-content select="[uiBadge], ui-badge" />\`,
  styleUrl: './button.css',
  host: {
    class: 'ui-button',
    'data-slot': 'control',
    'data-testid': 'button',
    '[attr.data-button-style]': 'uiButtonStyle()',
    '[attr.data-role]': 'uiRole() ?? null',
    '[attr.data-state]': 'uiLoading() ? "loading" : null',
    '[attr.data-spread]': "spread() ? '' : null",
    '[attr.data-pressed]': "pressed() ? '' : null",
    '[attr.aria-busy]': 'uiLoading() || null',
  },
})
export class UiButton {
  readonly uiButtonStyle = input<UiButtonStyle>('plain');
  readonly uiRole = input<'destructive' | undefined>(undefined);
  readonly uiLoading = input(false);
  readonly spread = input(false, { alias: 'uiSpread' });
  protected readonly pressed = signal(false);
}
`;

const CSS = `.ui-button { min-inline-size: var(--ui-button-min-width, 4rem); }`;

describe('host attributes', () => {
  const [button] = parseElements(BUTTON, 'controls/button.ts');

  it('lists the data attributes of the host, with their values and the inputs they follow', () => {
    expect(button.hostAttrs).toEqual([
      { name: 'data-slot', values: "'control'", inputs: [] },
      {
        name: 'data-button-style',
        values: "'plain' | 'bordered'",
        inputs: ['uiButtonStyle'],
      },
      {
        name: 'data-role',
        values: "'destructive' | undefined",
        inputs: ['uiRole'],
      },
      { name: 'data-state', values: "'loading'", inputs: ['uiLoading'] },
      { name: 'data-spread', values: '', inputs: ['uiSpread'] },
      { name: 'data-pressed', values: '', inputs: [] },
    ]);
  });

  it('reads nothing from a decorator with no host', () => {
    expect(hostAttrsOf(null)).toEqual([]);
  });
});

describe('the tags that give the reference its words', () => {
  const [parsed] = parseElements(BUTTON, 'controls/button.ts');
  const button = withReference(parsed, { css: CSS });

  it('reads a slot line by its select, ticked when it holds a space', () => {
    expect(slotTag('default The label.')).toEqual({
      select: '',
      doc: 'The label.',
    });
    expect(slotTag('`[a], [b]` Either mark.')).toEqual({
      select: '[a], [b]',
      doc: 'Either mark.',
    });
    expect(slotTag('[a], [b] Either mark.', ['[a], [b]', '[a]'])).toEqual({
      select: '[a], [b]',
      doc: 'Either mark.',
    });
    expect(namedTag('`--ui-x` The gap.')).toEqual({
      name: '--ui-x',
      doc: 'The gap.',
    });
  });

  it('puts each sentence on the slot, the property and the attribute it names', () => {
    expect(button.slots).toEqual([
      {
        select: '',
        doc: 'The label, with an optional `ui-icon` before it.',
      },
      {
        select: '[uiBadge], ui-badge',
        doc: 'A count over the trailing edge.',
      },
    ]);
    expect(button.cssVars).toEqual([
      {
        name: '--ui-button-min-width',
        cssVarAccess: CssVarAccess.Set,
        value: '4rem',
        doc: 'The narrowest the button gets.',
      },
    ]);
    expect(
      button.hostAttrs.find((entry) => entry.name === 'data-state').doc,
    ).toBe('`loading` while the spinner turns.');
    expect(validate([button])).toEqual([]);
  });

  it('refuses a line that names a slot, a property or an attribute the element does not have', () => {
    const [stray] = parseElements(
      BUTTON.replace('@uiSlot default', '@uiSlot [gone]')
        .replace('--ui-button-min-width The', '--ui-button-gap The')
        .replace('@uiState data-state', '@uiState data-busy'),
      'controls/button.ts',
    );
    expect(validate([withReference(stray, { css: CSS })])).toEqual([
      'controls/button.ts (UiButton): @uiSlot names `[gone]`, which its template does not project',
      'controls/button.ts (UiButton): @uiCssVar names `--ui-button-gap`, which is not a custom property this element offers (one its stylesheet reads with a fallback and never sets, or one it publishes on `:root`)',
      'controls/button.ts (UiButton): @uiState names `data-busy`, which its host does not stamp',
    ]);
  });

  it('gives a slot that takes one of the element’s parts that part’s purpose', () => {
    const menu = `
      /**
       * @uiPartOf ui-menu
       * @uiPurpose Marks the control that opens the menu.
       */
      @Directive({ selector: '[uiMenuTrigger]' })
      export class UiMenuTrigger {}
      /**
       * @uiPurpose A menu.
       * @uiSwiftUI \`Menu\`
       * @uiAliases menu
       */
      @Component({
        selector: 'ui-menu',
        template: '<ng-content select="[uiMenuTrigger]" /><ng-content />',
      })
      export class UiMenu {}
    `;
    const described = withPartSlots(
      parseElements(menu, 'patterns/menu.ts').map((element) =>
        withReference(element),
      ),
    );
    expect(described[1].slots).toEqual([
      {
        select: '[uiMenuTrigger]',
        doc: 'Marks the control that opens the menu.',
      },
      { select: '', doc: '' },
    ]);
  });
});
