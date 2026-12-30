import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  CATALOG_OUTPUT,
  LIBRARIES,
  OUTPUT,
  WORKSPACE_ROOT,
  aliasesOf,
  changesOf,
  collect,
  exportedFiles,
  format,
  formatCatalog,
  parseElements,
  parseHistory,
  readHistory,
  render,
  importOf,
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
      "export * from '@creativo/ui/foundations';",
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

  it('marks a required input and gives it no default', () => {
    expect(field.api[3]).toMatchObject({ required: true, default: null });
  });

  it('renders the catalogue as a typed module', () => {
    const module = renderCatalog([
      { name: 'selection-and-input', elements: [field] },
    ]);
    expect(module).toContain(
      'export const UI_ELEMENTS: readonly UiElementDoc[]',
    );
    expect(module).toContain('"name": "ui-field"');
    expect(module).toContain('"library": "selection-and-input"');
    expect(module).toContain(
      '"importFrom": "@creativo/ui/selection-and-input"',
    );
  });

  it('imports an element of an entry of its own from that entry', () => {
    expect(importOf('selection-and-input', 'index.ts')).toBe(
      '@creativo/ui/selection-and-input',
    );
    expect(importOf('selection-and-input', 'text-editors/index.ts')).toBe(
      '@creativo/ui/selection-and-input/text-editor',
    );
  });
});

describe('the change log', () => {
  const libraries = [{ name: 'patterns', elements: elements() }];

  /** A commit as `parseHistory` gives it: a path, or [from, to] for a move. */
  const commit = (subject, ...files) => ({
    date: '2026-12-26',
    subject,
    files: files.map((file) =>
      Array.isArray(file) ? { from: file[0], path: file[1] } : { path: file },
    ),
  });
  const subjects = (history, folder, depth) =>
    changesOf(history, folder, depth).map(({ subject }) => subject);

  it('keeps date and subject apart, and a moved file with where it was', () => {
    expect(
      parseHistory(
        '\0' +
          '2026-12-26\tfeat(ui): a subject\twith a tab\n\n' +
          'M\tnew/menu.css\nR098\told/menu.ts\tnew/menu.ts\n\0' +
          '2026-12-15\tan empty commit\n',
      ),
    ).toEqual([
      {
        date: '2026-12-26',
        subject: 'feat(ui): a subject\twith a tab',
        files: [
          { path: 'new/menu.css' },
          { path: 'new/menu.ts', from: 'old/menu.ts' },
        ],
      },
      { date: '2026-12-15', subject: 'an empty commit', files: [] },
    ]);
    expect(parseHistory('')).toEqual([]);
  });

  it('follows a folder through every move it made', () => {
    const history = [
      commit('edited after the move', 'c/menu/menu.ts'),
      commit('moved again', ['b/menu/menu.ts', 'c/menu/menu.ts']),
      commit('edited between', 'b/menu/menu.ts'),
      commit('another element', 'b/chip/chip.ts'),
      commit('moved', ['a/menu/menu.ts', 'b/menu/menu.ts']),
      commit('added', 'a/menu/menu.ts'),
    ];
    expect(subjects(history, 'c/menu')).toEqual([
      'edited after the move',
      'moved again',
      'edited between',
      'moved',
      'added',
    ]);
  });

  it('gives each part of a split folder its own files only', () => {
    const history = [
      commit(
        'split',
        ['all/font.ts', 'font/font.ts'],
        ['all/ink.ts', 'ink/ink.ts'],
      ),
      commit('ink alone', 'all/ink.ts'),
      commit('both', 'all/font.ts', 'all/ink.ts'),
    ];
    expect(subjects(history, 'font')).toEqual(['split', 'both']);
    expect(subjects(history, 'ink')).toEqual(['split', 'ink alone', 'both']);
  });

  it('leaves a path once its file has moved there from another', () => {
    const history = [
      commit('swapped in', ['old/menu.ts', 'menu/menu.ts']),
      commit(
        'took the name',
        ['old/list.ts', 'old/menu.ts'],
        ['old/menu.ts', 'old/popup.ts'],
      ),
      commit('the other file', 'old/menu.ts'),
      commit('this file', 'old/list.ts'),
    ];
    expect(subjects(history, 'menu')).toEqual([
      'swapped in',
      'took the name',
      'this file',
    ]);
  });

  it('does not take a folder whose name only starts the same', () => {
    expect(subjects([commit('a', 'menu-bar/bar.ts')], 'menu')).toEqual([]);
  });

  it('stops at the depth a page shows', () => {
    const history = [1, 2, 3].map((n) => commit(`change ${n}`, 'menu/menu.ts'));
    expect(subjects(history, 'menu', 2)).toEqual(['change 1', 'change 2']);
  });

  it('writes the changes of each element file, and none when git is silent', () => {
    const history = [commit('feat(ui): a menu', 'patterns/menu.ts')];
    const module = renderChangelog(libraries, history);
    expect(module).toContain('"date": "2026-12-26"');
    expect(module).toContain('"subject": "feat(ui): a menu"');
    expect(renderChangelog(libraries, [])).toContain('"patterns/menu.ts": []');
  });

  describe('read from a repository', () => {
    let root;
    const git = (...args) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args],
        { cwd: root, stdio: 'ignore' },
      );
    const write = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    const save = (subject) => {
      git('add', '--all');
      git('commit', '--no-verify', '--no-gpg-sign', '-m', subject);
    };

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'ui-index-'));
      git('init');
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('finds a file that a commit moved and edited, whatever git is set to', () => {
      const body = Array.from({ length: 20 }, (_, n) => `line ${n}\n`).join('');
      write('libs/ui/old/menu.ts', body);
      save('added');
      git('config', 'diff.renames', 'false');
      git('config', 'diff.renameLimit', '1');
      write('libs/ui/old/chip.ts', body.replaceAll('line', 'chip'));
      write('libs/ui/old/card.ts', body.replaceAll('line', 'card'));
      save('two more');
      // Three files moved, renamed and edited: git compares each with each
      // to pair them, which is past the limit set above.
      for (const name of ['menu', 'chip', 'card']) {
        const to = `libs/ui/new/${name}/ui-${name}.ts`;
        const text = readFileSync(join(root, `libs/ui/old/${name}.ts`), 'utf8');
        rmSync(join(root, `libs/ui/old/${name}.ts`));
        write(to, `${text}edited\n`);
      }
      save('moved');
      const history = readHistory(root);
      expect(subjects(history, 'libs/ui/new/menu')).toEqual(['moved', 'added']);
      expect(subjects(history, 'libs/ui/new/chip')).toEqual([
        'moved',
        'two more',
      ]);
    });

    it('has no history where git has none', () => {
      expect(readHistory(root)).toEqual([]);
    });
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
