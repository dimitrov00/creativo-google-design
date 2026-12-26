import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EXAMPLES,
  INDEX_OUTPUT,
  LOADERS_OUTPUT,
  PAGE_OUTPUTS,
  WORKSPACE_ROOT,
  collect,
  contextCell,
  contextTableFile,
  contextTableOf,
  describe as describePages,
  exampleClassName,
  exampleIdsOf,
  exampleSelector,
  examplesFolder,
  libraryOf,
  outputs,
  parseExample,
  pascal,
  printedLook,
  proseOf,
  readContextTable,
  render,
  sheetKnobsOf,
  slugOf,
  strayPages,
  validate,
} from './build-element-docs.mjs';
import {
  missingWords,
  parseElements,
  waivedNames,
  withReference,
} from './build-ui-index.mjs';
import { legacyNames } from './legacy-pages.mjs';

const MENU_FILE = 'libs/ui/components/menus-and-actions/menus/menu.ts';
const DOCS_FILE = 'libs/ui/components/menus-and-actions/menus/menu.docs.ts';
const FOLDER = `${EXAMPLES}/menus-and-actions/menu`;

const MENU = `
import { Component, Directive, input } from '@angular/core';

/**
 * @uiPartOf ui-menu
 * @uiPurpose One choice inside a menu.
 */
@Directive({ selector: 'button[uiMenuItem]' })
export class UiMenuItem {}

/**
 * @uiPurpose A list of actions that opens from a control.
 * @uiSwiftUI \`Menu\`
 * @uiAliases dropdown
 * @uiNotThis The choice is one value of a field: \`ui-choice-menu\`.
 * @uiSlot default The items, each a \`uiMenuItem\`.
 */
@Component({
  selector: 'ui-menu',
  template: '<ng-content select="[uiMenuTrigger]" /><ng-content />',
})
export class UiMenu {
  /** Whether the menu is open. */
  readonly uiPresented = input(false);
  readonly uiAlignment = input('leading');
}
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

/** The fixture's elements as `collect` hands them on: with their slots. */
const elements = () =>
  [
    ...parseElements(MENU, MENU_FILE),
    ...parseElements(
      CHOICE,
      'libs/ui/components/selection-and-input/pickers/choice-menu/choice-menu.ts',
    ),
  ].map((element) => withReference(element));

const EXAMPLE = (className, selector) => `
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiMenu } from '@creativo/ui/menus-and-actions';

@Component({
  selector: '${selector}',
  imports: [UiMenu],
  template: \`
    <ui-menu>
      <button uiMenuItem>Edit</button>
    </ui-menu>
  \`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ${className} {}
`;

const example = (id, source) => {
  const file = `${FOLDER}/${id}.example.ts`;
  return {
    file,
    ...parseExample(
      source ??
        EXAMPLE(exampleClassName('menu', id), exampleSelector('menu', id)),
      file,
    ),
  };
};

const docs = (over = {}) => ({
  path: '/controls/menu',
  title: 'Menu',
  elements: ['ui-menu'],
  overview:
    'Trigger and items are both projected, so the menu owns the anchoring.',
  practices: [
    {
      rule: 'Put a destructive command last.',
      reason: 'It is red and goes last, which is the menu convention.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about: 'A trigger and three items, the smallest whole menu.',
    },
  ],
  ...over,
});

/** A workspace where one page is written and nothing else is owed. */
const world = (over = {}) => ({
  pages: [{ file: DOCS_FILE, docs: docs(), error: null }],
  elements: elements(),
  examples: [example('usage')],
  legacy: { pages: {}, withoutPage: ['ui-choice-menu'] },
  handPages: [],
  customProperties: new Set(['--ui-menu-min-width']),
  markers: new Set(['uiMenuTrigger']),
  ...over,
});

const withDocs = (over) =>
  world({ pages: [{ file: DOCS_FILE, docs: docs(over), error: null }] });

describe('build-element-docs: the names', () => {
  it('makes the class, the selector and the folder of an example from the page and the id', () => {
    expect(pascal('styles-and-sizes')).toBe('StylesAndSizes');
    expect(slugOf('/controls/modal-sheet')).toBe('modal-sheet');
    expect(exampleClassName('modal-sheet', 'inline-title')).toBe(
      'ModalSheetInlineTitleExample',
    );
    expect(exampleSelector('modal-sheet', 'inline-title')).toBe(
      'sc-ex-modal-sheet-inline-title',
    );
    expect(libraryOf(MENU_FILE)).toBe('menus-and-actions');
    expect(examplesFolder('menus-and-actions', 'menu')).toBe(FOLDER);
  });

  it('lists every example a page draws once, the diagram and the pair first', () => {
    expect(
      exampleIdsOf(
        docs({
          anatomy: { example: 'anatomy', parts: [] },
          doDont: {
            do: 'x',
            doExample: 'usage',
            dont: 'y',
            dontExample: 'wrong',
          },
        }),
      ),
    ).toEqual(['anatomy', 'usage', 'wrong']);
  });

  it('reads what an example file declares', () => {
    const { imports, components } = example('usage');
    expect(imports).toEqual([
      '@angular/core',
      '@creativo/ui/menus-and-actions',
    ]);
    expect(components).toHaveLength(1);
    expect(components[0].className).toBe('MenuUsageExample');
    expect(components[0].selector).toBe('sc-ex-menu-usage');
    expect(components[0].template).toContain(
      '<button uiMenuItem>Edit</button>',
    );
  });

  it('walks every string of a record with the field that holds it', () => {
    expect(
      proseOf({ title: 'Menu', practices: [{ rule: 'A.', reason: 'B' }] }),
    ).toEqual([
      { field: 'title', text: 'Menu' },
      { field: 'practices[0].rule', text: 'A.' },
      { field: 'practices[0].reason', text: 'B' },
    ]);
  });
});

describe('build-element-docs: validate', () => {
  it('passes a page whose words, examples and elements agree', () => {
    expect(validate(world())).toEqual([]);
  });

  it('reports a docs file that cannot be loaded or exports no record', () => {
    expect(
      validate(
        world({
          pages: [{ file: DOCS_FILE, docs: null, error: 'x is not defined' }],
          legacy: { pages: {}, withoutPage: ['ui-choice-menu', 'ui-menu'] },
          examples: [],
        }),
      ),
    ).toEqual([
      `${DOCS_FILE}: cannot be read as data (x is not defined). A docs file imports types only and exports one \`DOCS\` record`,
    ]);
    expect(
      validate(
        world({
          pages: [{ file: DOCS_FILE, docs: null, error: null }],
          legacy: { pages: {}, withoutPage: ['ui-choice-menu', 'ui-menu'] },
          examples: [],
        }),
      )[0],
    ).toContain('exports no `DOCS` record');
  });

  it('holds the path to two kebab segments and the file to its slug', () => {
    expect(validate(withDocs({ path: '/controls/menu/extra' }))[0]).toContain(
      "a page's path is two kebab-case segments",
    );
    expect(validate(withDocs({ path: 'controls/menu' }))[0]).toContain(
      "a page's path is two kebab-case segments",
    );
    expect(
      validate(
        world({
          pages: [
            {
              file: 'libs/ui/components/menus-and-actions/menus/popover.docs.ts',
              docs: docs(),
              error: null,
            },
          ],
        }),
      ),
    ).toContain(
      'libs/ui/components/menus-and-actions/menus/popover.docs.ts: its `path` ends in `menu`, so the file is named `menu.docs.ts`',
    );
  });

  it('refuses an unknown element, a listed piece and an element on two pages', () => {
    expect(validate(withDocs({ elements: ['ui-menu', 'ui-nope'] }))).toContain(
      `${DOCS_FILE}: \`elements\` names \`ui-nope\`, which no exported element of libs/ui is indexed as`,
    );
    expect(
      validate(withDocs({ elements: ['ui-menu', 'uiMenuItem'] })),
    ).toContain(
      `${DOCS_FILE}: \`elements\` names \`uiMenuItem\`, a piece of \`ui-menu\`: it is documented under its parent and is not listed`,
    );
    const second = 'libs/ui/components/menus-and-actions/menus/other.docs.ts';
    expect(
      validate(
        world({
          pages: [
            { file: DOCS_FILE, docs: docs(), error: null },
            {
              file: second,
              docs: docs({ path: '/controls/other' }),
              error: null,
            },
          ],
        }),
      ),
    ).toContain(`${second}: \`ui-menu\` is already documented by ${DOCS_FILE}`);
  });

  it('wants the docs file beside the element the page is first about', () => {
    const elsewhere =
      'libs/ui/components/selection-and-input/buttons/menu.docs.ts';
    expect(
      validate(
        world({ pages: [{ file: elsewhere, docs: docs(), error: null }] }),
      ),
    ).toContain(
      `${elsewhere}: the page is first about \`ui-menu\`, which lives in libs/ui/components/menus-and-actions/menus: move the file beside it`,
    );
  });

  it('names the file to write for an example that has no component', () => {
    expect(validate(world({ examples: [] }))).toEqual([
      `${DOCS_FILE}: example \`usage\` has no component: write ${FOLDER}/usage.example.ts, exporting \`MenuUsageExample\` with the selector \`sc-ex-menu-usage\``,
    ]);
  });

  it('holds an example to its class, its selector and an inline template', () => {
    expect(
      validate(
        world({
          examples: [
            example('usage', EXAMPLE('MenuUsageExample', 'sc-menu-usage')),
          ],
        }),
      ),
    ).toEqual([
      `${FOLDER}/usage.example.ts: exports no component \`MenuUsageExample\` with the selector \`sc-ex-menu-usage\``,
    ]);
    const external = EXAMPLE('MenuUsageExample', 'sc-ex-menu-usage').replace(
      /template: `[^`]*`/,
      "templateUrl: './usage.example.html'",
    );
    expect(
      validate(world({ examples: [example('usage', external)] }))[0],
    ).toContain('has no inline `template`');
  });

  it("keeps the page's frame out of an example", () => {
    const framed = `import { ScDemo } from '@creativo/showcase/shared/demo';\nimport { RouterLink } from '@angular/router';\n${EXAMPLE('MenuUsageExample', 'sc-ex-menu-usage')}`;
    const problems = validate(world({ examples: [example('usage', framed)] }));
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('imports `@creativo/showcase/shared/demo`');
    expect(problems[1]).toContain('imports `@angular/router`');
  });

  it('reports an example file that no page draws', () => {
    expect(
      validate(world({ examples: [example('usage'), example('spare')] })),
    ).toEqual([
      `${FOLDER}/spare.example.ts: nothing in ${DOCS_FILE} draws it: add \`{ id: 'spare', … }\` to its \`examples\`, or delete the file`,
    ]);
    const lost = { ...example('usage'), file: `${EXAMPLES}/x/y/z.example.ts` };
    expect(
      validate(world({ examples: [example('usage'), lost] }))[0],
    ).toContain('belongs to no page');
  });

  it('refuses a page with no example, a repeated id and an id that is not kebab case', () => {
    expect(
      validate(world({ ...withDocs({ examples: [] }), examples: [] })),
    ).toContain(
      `${DOCS_FILE}: \`examples\` is empty; a page shows the element at least once`,
    );
    const twice = docs().examples.concat(docs().examples);
    expect(validate(withDocs({ examples: twice }))).toContain(
      `${DOCS_FILE}: example \`usage\` is listed twice`,
    );
    expect(
      validate(
        withDocs({ examples: [{ ...docs().examples[0], id: 'Usage_One' }] }),
      )[0],
    ).toContain('is not kebab case');
  });

  it('holds the anatomy to at least one piece and a share between 0 and 1', () => {
    const diagram = (parts) => ({
      ...withDocs({ anatomy: { example: 'usage', parts } }),
    });
    expect(validate(diagram([]))).toEqual([
      `${DOCS_FILE}: \`anatomy.parts\` is empty; a diagram names at least one piece`,
    ]);
    expect(
      validate(diagram([{ target: 'button', label: 'Item', at: 1.4 }])),
    ).toEqual([
      `${DOCS_FILE}: anatomy part \`Item\` has \`at: 1.4\`; it is a share of the piece, 0 to 1`,
    ]);
  });

  it('refuses a placeholder, a stub and a rule that is not a sentence', () => {
    expect(
      validate(withDocs({ overview: 'WRITE: what no tag already says' })),
    ).toEqual([
      `${DOCS_FILE}: \`overview\` still holds a \`WRITE:\` placeholder`,
    ]);
    expect(validate(withDocs({ overview: 'Too short.' }))).toEqual([
      `${DOCS_FILE}: \`overview\` is 10 characters long; say it in full (at least 40)`,
    ]);
    expect(
      validate(
        withDocs({
          practices: [
            {
              rule: 'Put a destructive command last',
              reason: 'It is red and goes last.',
            },
          ],
        }),
      ),
    ).toEqual([
      `${DOCS_FILE}: \`practices[0].rule\` is a rule, written as one sentence that ends in a full stop`,
    ]);
  });

  it('checks every name a sentence sets as code against the library', () => {
    const about = (text) =>
      validate(
        withDocs({ examples: [{ ...docs().examples[0], about: text }] }),
      );
    expect(
      about('The items are `uiMenuItem` rows inside one `ui-menu` element.'),
    ).toEqual([]);
    expect(
      about('Open it with `[(uiPresented)]` or `uiAlignment="trailing"`.'),
    ).toEqual([]);
    expect(
      about('Mark the trigger with `uiMenuTrigger` and nothing else.'),
    ).toEqual([]);
    expect(
      about('Widen it with `--ui-menu-min-width` when rows are long.'),
    ).toEqual([]);
    expect(about('It sits beside a `ui-popover` that does not exist.')).toEqual(
      [
        `${DOCS_FILE}: \`examples[0].about\` names \`ui-popover\`, which no exported element of libs/ui answers to`,
      ],
    );
    expect(
      about('Widen it with `--ui-menu-width` when rows are long.'),
    ).toEqual([
      `${DOCS_FILE}: \`examples[0].about\` names \`--ui-menu-width\`, a custom property nothing in libs/ui reads or sets`,
    ]);
    expect(about('Open it with `[uiOpen]` and close it with a press.')).toEqual(
      [
        `${DOCS_FILE}: \`examples[0].about\` names \`uiOpen\`, which nothing in libs/ui answers to: no element, no input, model or output of one, no slot`,
      ],
    );
  });

  it('refuses words the page already prints from the tags', () => {
    expect(
      validate(
        withDocs({
          overview:
            'It matches SwiftUI’s Menu, and both its trigger and items are projected.',
        }),
      )[0],
    ).toContain('`overview` names SwiftUI');
    expect(
      validate(
        withDocs({
          practices: [
            {
              rule: 'Use `ui-choice-menu` for the value of a field.',
              reason: 'A menu runs commands; it does not hold a value.',
            },
          ],
        }),
      )[0],
    ).toContain(
      "`practices[0].rule` sends the reader to `ui-choice-menu`, which the element's `@uiNotThis` already does",
    );
  });
});

describe('build-element-docs: every element has one home', () => {
  it('names the file to write for an element with neither a docs file nor a place on the list', () => {
    expect(validate(world({ legacy: { pages: {}, withoutPage: [] } }))).toEqual(
      [
        'libs/ui/components/selection-and-input/pickers/choice-menu/choice-menu.ts (UiChoiceMenu): `ui-choice-menu` has no documentation: write libs/ui/components/selection-and-input/pickers/choice-menu/<slug>.docs.ts (`export const DOCS: ElementPageDocs`, from `@creativo/ui/docs`) with its examples under apps/showcase/src/app/examples/selection-and-input/<slug>/, or name it in the `elements` of the docs file whose page it belongs on',
      ],
    );
  });

  it('never asks a piece for a page of its own', () => {
    expect(
      validate(world()).filter((problem) => problem.includes('uiMenuItem')),
    ).toEqual([]);
  });

  it('refuses an element that is both documented and on the list', () => {
    expect(
      validate(
        world({
          legacy: { pages: {}, withoutPage: ['ui-choice-menu', 'ui-menu'] },
        }),
      ),
    ).toEqual([
      `tools/ui-index/legacy-pages.json: \`ui-menu\` is documented by ${DOCS_FILE} now: remove it from the list`,
    ]);
  });

  it('refuses the hand-written page of a slug a docs file writes', () => {
    const handPage =
      'apps/showcase/src/app/pages/components/menus-and-actions/menu/menu.page.ts';
    expect(validate(world({ handPages: [handPage] }))).toEqual([
      `${handPage}: \`/controls/menu\` is generated from ${DOCS_FILE} now: delete the hand-written page and its route`,
    ]);
  });

  it('keeps the list exact', () => {
    const handPage =
      'apps/showcase/src/app/pages/components/selection-and-input/choice-menu/choice-menu.page.ts';
    const listed = {
      pages: { '/controls/choice-menu': ['ui-choice-menu'] },
      withoutPage: [],
    };
    expect(validate(world({ legacy: listed, handPages: [handPage] }))).toEqual(
      [],
    );
    // The page is gone and the entry is not.
    expect(validate(world({ legacy: listed }))).toEqual([
      `tools/ui-index/legacy-pages.json: \`/controls/choice-menu\` has no hand-written page any more (${handPage}): remove the entry`,
    ]);
    // A name that is no element, and a name on two pages.
    expect(
      validate(
        world({
          legacy: {
            pages: {
              '/controls/choice-menu': ['ui-choice-menu', 'ui-gone'],
              '/controls/second': ['ui-choice-menu'],
            },
            withoutPage: ['ui-also-gone'],
          },
          handPages: [
            handPage,
            'apps/showcase/src/app/pages/components/menus-and-actions/second/second.page.ts',
          ],
        }),
      ),
    ).toEqual([
      'tools/ui-index/legacy-pages.json: `/controls/choice-menu` names `ui-gone`, which no exported element of libs/ui is indexed as',
      'tools/ui-index/legacy-pages.json: `ui-choice-menu` is on two pages, `/controls/choice-menu` and `/controls/second`',
      'tools/ui-index/legacy-pages.json: `withoutPage` names `ui-also-gone`, which no exported element of libs/ui is indexed as',
    ]);
  });

  it('refuses a new hand-written component page, and leaves the chapter index alone', () => {
    const fresh =
      'apps/showcase/src/app/pages/components/menus-and-actions/fresh/fresh.page.ts';
    const problems = validate(
      world({
        handPages: [
          fresh,
          'apps/showcase/src/app/pages/components/components.page.ts',
          'apps/showcase/src/app/pages/foundations/color/color.page.ts',
        ],
      }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(
      `${fresh}: a hand-written component page that is not on the list of pages still to convert`,
    );
    expect(problems[0]).toContain('fresh.docs.ts');
  });
});

describe('build-element-docs: the words an element owes', () => {
  it('asks a documented element for a description of every member and slot', () => {
    expect(missingWords(elements(), new Set(['ui-choice-menu']))).toEqual([
      `${MENU_FILE} (UiMenu): the input \`uiAlignment\` has no description: write a doc comment above it`,
      `${MENU_FILE} (UiMenu): the slot \`[uiMenuTrigger]\` has no description: add \`@uiSlot [uiMenuTrigger] <what goes in it>\` to the docblock`,
    ]);
  });

  it('waives an element on the list, and its pieces with it', () => {
    const legacy = {
      pages: { '/controls/menu': ['ui-menu'] },
      withoutPage: [],
    };
    expect(legacyNames(legacy)).toEqual(new Set(['ui-menu']));
    const waived = waivedNames(legacy, elements());
    expect(waived).toEqual(new Set(['ui-menu', 'uiMenuItem']));
    expect(missingWords(elements(), waived)).toEqual([]);
  });
});

describe('build-element-docs: what is written', () => {
  const described = () =>
    describePages(
      [
        {
          file: DOCS_FILE,
          docs: docs({
            doDont: {
              do: 'Keep it to commands.',
              doExample: 'usage',
              dont: 'Do not hold a value.',
              dontExample: 'dont-value',
            },
          }),
        },
      ],
      elements(),
    );

  it('describes a page by its slug, its examples folder and the examples it draws', () => {
    expect(described()).toMatchObject([
      {
        slug: 'menu',
        folder: FOLDER,
        importFrom: '@creativo/showcase/examples/menus-and-actions/menu',
        exampleIds: ['usage', 'dont-value'],
      },
    ]);
  });

  it('writes an index, the loaders and one file per page', () => {
    const files = new Map(render(described()));
    expect([...files.keys()]).toEqual([
      INDEX_OUTPUT,
      LOADERS_OUTPUT,
      `${PAGE_OUTPUTS}/menu.page.generated.ts`,
    ]);
    expect(files.get(INDEX_OUTPUT)).toContain(
      'export const ELEMENT_PAGE_SLUGS = ["menu"] as const;',
    );
    expect(files.get(LOADERS_OUTPUT)).toContain(
      `"menu": () => import('./pages/menu.page.generated').then((m) => m.PAGE),`,
    );
    const page = files.get(`${PAGE_OUTPUTS}/menu.page.generated.ts`);
    expect(page).toContain(
      "import { MenuUsageExample } from '@creativo/showcase/examples/menus-and-actions/menu/usage.example';",
    );
    expect(page).toContain(
      "import { MenuDontValueExample } from '@creativo/showcase/examples/menus-and-actions/menu/dont-value.example';",
    );
    expect(page).toContain('"dont-value": MenuDontValueExample,');
    expect(page).toContain('"rule": "Put a destructive command last."');
  });
});

describe('the committed element pages', () => {
  it('have nothing to report', async () => {
    expect(validate(await collect())).toEqual([]);
  });

  it('are up to date with the docs files and the examples', async () => {
    const files = await outputs(await collect());
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const [file, text] of files) {
      expect(readFileSync(join(WORKSPACE_ROOT, file), 'utf8'), file).toBe(text);
    }
    expect(strayPages(files)).toEqual([]);
  });

  it('leave every element of libs/ui with one home', async () => {
    const { pages, elements: all, legacy } = await collect();
    const documented = pages.flatMap((page) => page.docs?.elements ?? []);
    const listed = [...legacyNames(legacy)];
    expect(documented.filter((name) => listed.includes(name))).toEqual([]);
    expect(
      missingWords(all, waivedNames(legacy, all)),
      'a documented element owes its reference its words',
    ).toEqual([]);
  });
});

describe('build-element-docs: «In context»', () => {
  it('draws the strip after the sections', () => {
    expect(
      exampleIdsOf(
        docs({ contexts: { example: 'in-context', about: 'x'.repeat(20) } }),
      ),
    ).toEqual(['usage', 'in-context']);
  });

  it('asks a page that prints its contexts for a context table beside it', () => {
    const page = withDocs({
      contexts: {
        example: 'usage',
        about: 'Where the menu stands, and what it looks like there.',
      },
    });
    expect(validate(page)).toEqual([
      `${DOCS_FILE}: \`contexts\` prints the element's context table, and there is none: write ${contextTableFile(DOCS_FILE, 'menu')}`,
    ]);
    expect(
      validate({
        ...page,
        contextFiles: [contextTableFile(DOCS_FILE, 'menu')],
      }),
    ).toEqual([]);
  });

  it('asks a container that prints what it gives for no context table: it has none', () => {
    const page = withDocs({
      contexts: {
        example: 'usage',
        about: 'What the form gives the fields, toggles and pickers in it.',
        gives: true,
      },
    });
    expect(validate(page)).toEqual([]);
  });

  it('reads the one table a context file exports, and refuses a file that imports a value', () => {
    const source = `
      import type { UiContext } from '@creativo/ui/foundations';
      type Look = { readonly menuStyle: string; readonly controlSize: string };
      const QUIET: Look = { menuStyle: 'plain', controlSize: 'small' };
      export const MENU_LOOKS = { content: { menuStyle: 'bordered', controlSize: 'regular' }, topBar: QUIET } satisfies Partial<Record<UiContext, Look>>;
      export const NOT_A_TABLE = { a: 1 };
    `;
    expect(readContextTable(source, 'menu.context.ts')).toEqual({
      content: { menuStyle: 'bordered', controlSize: 'regular' },
      topBar: { menuStyle: 'plain', controlSize: 'small' },
    });
    expect(() =>
      readContextTable(
        "import { X } from './x'; export const T = { content: X };",
        'x.context.ts',
      ),
    ).toThrow(/must import types only/);
  });

  it('prints the knobs the context sheet sets on the element there, a narrowing first', () => {
    const sheet = `
      @layer sys-tokens {
        /* not this */
        .ui-button[data-ui-context='alert'] { --ui-button-radius: 0; --ui-button-ink: var(--sys-color-foreground); }
        .ui-button[data-ui-context='alert'][data-primary-action] { --ui-button-font-weight: var(--sys-font-weight-semibold); }
        .ui-badge[data-ui-context='alert'] { --ui-badge-x: 0; }
        .ui-button[data-ui-context='alertish'] { --ui-button-x: 0; }
      }
    `;
    expect(sheetKnobsOf(sheet, 'ui-button', 'alert')).toBe(
      '--ui-button-radius: 0; --ui-button-ink: var(--sys-color-foreground) · [data-primary-action] --ui-button-font-weight: var(--sys-font-weight-semibold)',
    );
    expect(sheetKnobsOf(sheet, 'ui-button', 'card')).toBe('');
  });

  it('prints a flag by its name when it is set, and nothing when it is not', () => {
    expect(printedLook('glass', true)).toBe('glass');
    expect(printedLook('glass', false)).toBe('');
    expect(printedLook('controlSize', 'large')).toBe('large');
    // The cell the table prints: set flags by name, unset ones not at all,
    // and never a dangling « · » where one was left out.
    expect(contextCell(['fill', 'glass'], { fill: true, glass: true })).toBe(
      'fill · glass',
    );
    expect(contextCell(['fill', 'glass'], { fill: false, glass: false })).toBe(
      '',
    );
    expect(contextCell(['fill', 'glass'], { fill: false, glass: true })).toBe(
      'glass',
    );
    expect(
      contextCell(['style', 'onMedia'], { style: 'bordered', onMedia: false }),
    ).toBe('bordered');
    expect(
      contextCell(['onMedia', 'style', 'fill'], {
        onMedia: false,
        style: 'glass',
        fill: false,
      }),
    ).toBe('glass');
    // Only the column's keys, in the column's order.
    expect(
      contextCell(['glass', 'controlSize'], {
        controlSize: 'large',
        fill: true,
        glass: true,
      }),
    ).toBe('glass · large');
  });

  it('prints the button’s table from its own files: every context, its look, its primary action and its size', () => {
    const table = contextTableOf(
      WORKSPACE_ROOT,
      'libs/ui/components/menus-and-actions/buttons/button.docs.ts',
      'button',
      'libs/ui/components/menus-and-actions/buttons/button.ts',
    );
    expect(table.columns).toEqual([
      'Context',
      'Look',
      'Primary action',
      'Size',
      'Context sheet',
    ]);
    const environment = readFileSync(
      join(WORKSPACE_ROOT, 'libs/ui/foundations/environment/environment.ts'),
      'utf8',
    );
    const contexts = [
      ...(
        /export type UiContext =([^;]*);/.exec(environment)?.[1] ?? ''
      ).matchAll(/'(\w+)'/g),
    ].map(([, name]) => name);
    expect(table.rows.map((row) => row.context)).toEqual(contexts);
    expect(table.rows.find((row) => row.context === 'topBar')?.cells).toEqual([
      'bordered · neutral',
      'borderedProminent · accent',
      'regular',
      '',
    ]);
    expect(
      table.rows.find((row) => row.context === 'sectionHeader')?.cells[3],
    ).toContain('--ui-button-font: var(--sys-font-subheadline)');
  });
});
