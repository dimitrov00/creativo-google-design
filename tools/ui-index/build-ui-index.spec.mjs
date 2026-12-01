import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CATALOG_OUTPUT,
  LIBRARIES,
  OUTPUT,
  WORKSPACE_ROOT,
  aliasesOf,
  collect,
  exportedFiles,
  format,
  formatCatalog,
  parseElements,
  render,
  renderCatalog,
  renderChangelog,
  selectorNames,
  validate,
} from './build-ui-index.mjs';

const MENU = `
import { Component, Directive } from '@angular/core';

/**
 * A row inside the menu.
 *
 * @uiPartOf ui-menu
 * @uiPurpose One choice inside a menu.
 */
@Directive({
  selector:
    'button[uiMenuItem], a[uiMenuItem]',
})
export class UiMenuItem {}

/**
 * Prose about the menu, with a \`code\` span.
 *
 * @uiPurpose A list of actions that opens from a control
 *   and closes on a pick.
 * @uiSwiftUI \`Menu\`
 * @uiAliases Dropdown, popover , context menu
 * @uiNotThis The choice is one value of a field: \`ui-choice-menu\`.
 */
@Component({ selector: 'ui-menu', template: '' })
export class UiMenu {}

@Component({ selector: 'ui-private', template: '' })
class NotExported {}

export class PlainClass {}
`;

const CHOICE = `
/**
 * @uiPurpose Choose one option from a list that opens on tap.
 * @uiSwiftUI none
 * @uiAliases select
 */
@Component({ selector: 'ui-choice-menu', template: '' })
export class UiChoiceMenu {}
`;

const elements = () => [
  ...parseElements(MENU, 'patterns/menu.ts'),
  ...parseElements(CHOICE, 'controls/choice-menu.ts'),
];

describe('build-ui-index', () => {
  it('reads the local files a barrel exports and skips other packages', () => {
    const barrel = [
      "export * from './lib/button/button';",
      "export * from '@creativo/ui/icons';",
      'export {',
      '  A,',
      "} from './lib/material/material';",
    ].join('\n');
    expect(exportedFiles(barrel)).toEqual([
      './lib/button/button',
      './lib/material/material',
    ]);
  });

  it('indexes exported decorated classes only, with their tags on one line', () => {
    const parsed = parseElements(MENU, 'patterns/menu.ts');
    expect(parsed.map((e) => e.className)).toEqual(['UiMenuItem', 'UiMenu']);
    expect(parsed[0].selector).toBe('button[uiMenuItem], a[uiMenuItem]');
    expect(parsed[0].tags).toEqual({
      uiPartOf: 'ui-menu',
      uiPurpose: 'One choice inside a menu.',
    });
    expect(parsed[1].tags.uiPurpose).toBe(
      'A list of actions that opens from a control and closes on a pick.',
    );
    expect(parsed[1].tags.uiSwiftUI).toBe('`Menu`');
  });

  it('names a selector by its tag or its attribute', () => {
    expect(selectorNames('ui-card, a[uiCard], button[uiCard]')).toEqual([
      'ui-card',
      'uiCard',
    ]);
    expect(selectorNames('ng-template[uiChoiceLeading]')).toEqual([
      'uiChoiceLeading',
    ]);
    expect(selectorNames('[uiPadding], [uiPaddingHorizontal]')).toEqual([
      'uiPadding',
      'uiPaddingHorizontal',
    ]);
  });

  it('lower-cases and trims aliases', () => {
    expect(aliasesOf(elements()[1])).toEqual([
      'dropdown',
      'popover',
      'context menu',
    ]);
  });

  it('accepts a fully tagged set', () => {
    expect(validate(elements())).toEqual([]);
  });

  it('refuses an element with no tags, naming each missing one', () => {
    const bare = parseElements(
      "@Component({ selector: 'ui-bare', template: '' })\nexport class UiBare {}",
      'controls/bare.ts',
    );
    expect(validate(bare)).toEqual([
      'controls/bare.ts (UiBare): missing @uiPurpose',
      'controls/bare.ts (UiBare): missing @uiSwiftUI (write `none` for a pattern of this app)',
      'controls/bare.ts (UiBare): missing @uiAliases',
    ]);
  });

  it('refuses a part whose parent is unknown or is itself', () => {
    const withParent = (parent) => [
      ...parseElements(
        MENU.replace('@uiPartOf ui-menu', `@uiPartOf ${parent}`),
        'patterns/menu.ts',
      ),
      ...parseElements(CHOICE, 'controls/choice-menu.ts'),
    ];
    const orphan = withParent('ui-nowhere');
    expect(validate(orphan)).toEqual([
      'patterns/menu.ts (UiMenuItem): @uiPartOf names `ui-nowhere`, which no exported element answers to',
    ]);
    const self = withParent('uiMenuItem');
    expect(validate(self)).toEqual([
      'patterns/menu.ts (UiMenuItem): @uiPartOf names the element itself',
    ]);
  });

  it('refuses a @uiNotThis that points at an element that does not exist', () => {
    // The menu alone: its note names ui-choice-menu, which is not in the set.
    expect(validate(parseElements(MENU, 'patterns/menu.ts'))).toEqual([
      'patterns/menu.ts (UiMenu): @uiNotThis names `ui-choice-menu`, which no exported element answers to',
    ]);
  });

  it('refuses two elements that answer to one name', () => {
    const twice = [
      ...parseElements(CHOICE, 'controls/a.ts'),
      ...parseElements(CHOICE, 'controls/b.ts'),
    ];
    expect(validate(twice)).toEqual([
      'controls/b.ts (UiChoiceMenu): `ui-choice-menu` is already indexed from controls/a.ts',
    ]);
  });

  it('renders an alias table, a table per library and the parts beside it', () => {
    const [item, menu, choice] = elements();
    const markdown = render([
      { name: 'controls', elements: [choice] },
      { name: 'patterns', elements: [menu, item] },
      { name: 'charts', elements: [] },
    ]);
    expect(markdown).toContain('| dropdown | `ui-menu` |');
    expect(markdown).toContain('| select | `ui-choice-menu` |');
    expect(markdown).toContain(
      '| `ui-choice-menu` | Choose one option from a list that opens on tap. | App pattern |  |',
    );
    expect(markdown).toContain(
      '| `button[uiMenuItem], a[uiMenuItem]` | `ui-menu` | One choice inside a menu. |',
    );
    expect(markdown).not.toContain('## charts');
    // A part has no aliases of its own: it is found through its parent.
    expect(markdown).not.toContain('`uiMenuItem` |');
  });

  it('renders the same text for the same input, whatever the order', () => {
    const [item, menu, choice] = elements();
    const one = render([{ name: 'patterns', elements: [menu, item, choice] }]);
    const two = render([{ name: 'patterns', elements: [choice, item, menu] }]);
    expect(one).toBe(two);
  });
});

const FIELD = `
export type UiFieldSize = 'small' | 'regular';

/**
 * @uiPurpose A field.
 * @uiSwiftUI none
 * @uiAliases field
 */
@Component({ selector: 'ui-field', template: '' })
export class UiField {
  private readonly host = inject(ElementRef);
  /** How tall the field stands. */
  readonly uiSize = input<UiFieldSize>('regular');
  readonly uiBusy = input(false);
  readonly uiPinned = input(false, { transform: booleanAttribute });
  readonly uiLabel = input.required<string>();
  readonly value = model('', { alias: 'uiValue' });
  readonly uiSubmit = output<KeyboardEvent>();
  protected readonly open = input(false);
}
`;

describe('the element API', () => {
  const [field] = parseElements(FIELD, 'controls/field.ts');

  it('lists public inputs, models and outputs in source order', () => {
    expect(field.api.map((entry) => `${entry.apiKind} ${entry.name}`)).toEqual([
      'INPUT uiSize',
      'INPUT uiBusy',
      'INPUT uiPinned',
      'INPUT uiLabel',
      'MODEL uiValue',
      'OUTPUT uiSubmit',
    ]);
  });

  it('reads the type, its values, the default and the docblock', () => {
    expect(field.api[0]).toEqual({
      name: 'uiSize',
      apiKind: 'INPUT',
      valueType: 'UiFieldSize',
      values: "'small' | 'regular'",
      default: "'regular'",
      required: false,
      doc: 'How tall the field stands.',
    });
  });

  it('infers a type from a literal default or a transform', () => {
    expect(field.api[1].valueType).toBe('boolean');
    expect(field.api[2].valueType).toBe('boolean');
    expect(field.api[4].valueType).toBe('string');
  });

  it('prints a named type without the comments inside it', () => {
    const [host] = parseElements(
      `
export type UiWords = {
  /** The toolbar's name. */
  readonly toolbar: string;
  // The address field's hint: 'https://…'.
  readonly hint: 'https://creativo.bg' | string;
};

/**
 * @uiPurpose Words.
 * @uiSwiftUI none
 * @uiAliases words
 */
@Component({ selector: 'ui-words', template: '' })
export class UiWordsHost {
  readonly uiWords = input.required<UiWords>();
}
`,
      'controls/words.ts',
    );
    expect(host.api[0].values).toBe(
      "{ readonly toolbar: string; readonly hint: 'https://creativo.bg' | string; }",
    );
  });

  it('marks a required input and gives it no default', () => {
    expect(field.api[3]).toMatchObject({ required: true, default: null });
  });

  it('renders the catalogue as a typed module', () => {
    const module = renderCatalog([{ name: 'controls', elements: [field] }]);
    expect(module).toContain(
      'export const UI_ELEMENTS: readonly UiElementDoc[]',
    );
    expect(module).toContain('"name": "ui-field"');
    expect(module).toContain('"library": "controls"');
    // In the barrel: imported from the library itself.
    expect(module).toContain('"entry": "controls"');
  });

  it('names the entry of an element kept out of its library’s barrel', () => {
    const apart = { ...field, entry: 'controls/field' };
    const library = [{ name: 'controls', elements: [apart] }];
    const module = renderCatalog(library);
    expect(module).toContain('"library": "controls"');
    expect(module).toContain('"entry": "controls/field"');
    expect(render(library)).toContain(
      '`ui-field` is not in that barrel: import it from `@creativo/ui/controls/field`.',
    );
  });
});

describe('the change log', () => {
  const libraries = [{ name: 'patterns', elements: elements() }];

  it('reads each element folder once and keeps date and subject apart', () => {
    const asked = [];
    const module = renderChangelog(libraries, (folder) => {
      asked.push(folder);
      return ['2026-11-27\tfeat(ui): a subject\twith a tab'];
    });
    expect(asked).toEqual(['controls', 'patterns']);
    expect(module).toContain('"date": "2026-11-27"');
    expect(module).toContain('"subject": "feat(ui): a subject\\twith a tab"');
  });

  it('writes an empty history when git has nothing to say', () => {
    const module = renderChangelog(libraries, () => []);
    expect(module).toContain('"patterns/menu.ts": []');
  });
});

describe('the committed index', () => {
  const libraries = collect();
  const all = libraries.flatMap((library) => library.elements);

  it('covers every sub-library of libs/ui', () => {
    expect(libraries.map((library) => library.name)).toEqual(LIBRARIES);
    expect(all.length).toBeGreaterThan(90);
  });

  it('has every exported element tagged', () => {
    expect(validate(all)).toEqual([]);
  });

  it('reads an element from the entry that exports it', () => {
    const entryOfElement = (selector) =>
      all.find((element) => element.selector === selector)?.entry;
    expect(entryOfElement('ui-rich-text-editor')).toBe(
      'controls/rich-text-editor',
    );
    expect(entryOfElement('ui-code-field')).toBe('controls');
  });

  it('is up to date with the tags', async () => {
    const committed = readFileSync(join(WORKSPACE_ROOT, OUTPUT), 'utf8');
    expect(await format(render(libraries))).toBe(committed);
  });

  it('has the showcase catalogue up to date with the elements', async () => {
    const committed = readFileSync(
      join(WORKSPACE_ROOT, CATALOG_OUTPUT),
      'utf8',
    );
    expect(await formatCatalog(renderCatalog(libraries))).toBe(committed);
  });

  it('answers the words the dropdown incident was searched by', () => {
    const names = (alias) =>
      all
        .filter((element) => aliasesOf(element).includes(alias))
        .map((element) => selectorNames(element.selector)[0]);
    expect(names('select')).toContain('ui-choice-menu');
    expect(names('dropdown')).toContain('ui-choice-menu');
  });
});
