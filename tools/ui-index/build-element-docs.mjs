#!/usr/bin/env node
/**
 * The showcase's element pages — one per docs file beside an element of
 * `libs/ui`, so nobody composes a documentation page by hand.
 *
 *   node tools/ui-index/build-element-docs.mjs           # write the pages
 *   node tools/ui-index/build-element-docs.mjs --check   # exit 1 on a problem or a stale file
 *
 * What a person writes for one page:
 *
 *   libs/ui/<category>/<name>/<slug>.docs.ts
 *       `export const DOCS: ElementPageDocs` (`@creativo/ui/docs`): the
 *       overview, the practices, the anatomy's labels, the keys and the
 *       ordered list of examples. Plain data, type imports only.
 *   apps/showcase/src/app/examples/<library>/<slug>/<id>.example.ts
 *       one standalone component per example the docs file names.
 *
 * What is written from them, committed and held to them by `--check`:
 *
 *   catalog/element-pages.index.generated.ts     every page's path, title and elements
 *   catalog/element-pages.loaders.generated.ts   one lazy `import()` per page
 *   catalog/pages/<slug>.page.generated.ts       the page's record and its example components
 *
 * The shared page (`pages/element-docs`) lays every page out in one order
 * and prints the reference (API, slots, custom properties, state
 * attributes) from the element's own source, as `build-ui-index.mjs` reads
 * it.
 *
 * The check is also where the rule «a new element has documentation» lives:
 * every whole element of `libs/ui` is named by exactly one docs file, or by
 * the list of pages not converted yet (`legacy-pages.json`), which only
 * shrinks.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import prettier from 'prettier';
import { CATEGORIES, categoryOf, uiProject } from './category-map.mjs';
import ts from 'typescript';
import {
  LIBRARIES,
  collect as collectElements,
  customPropertiesInCode,
  decoratorOptions,
  inlineTemplate,
  optionString,
  selectorNames,
} from './build-ui-index.mjs';
import { LEGACY, legacyNames, readLegacy } from './legacy-pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = resolve(here, '..', '..');
export const EXAMPLES = 'apps/showcase/src/app/examples';
export const PAGES = 'apps/showcase/src/app/pages';
export const INDEX_OUTPUT =
  'apps/showcase/src/app/catalog/element-pages.index.generated.ts';
export const LOADERS_OUTPUT =
  'apps/showcase/src/app/catalog/element-pages.loaders.generated.ts';
export const PAGE_OUTPUTS = 'apps/showcase/src/app/catalog/pages';
/** The context sheet: the knobs each element takes in each context. */
export const CONTEXT_SHEET = uiProject('tokens').root + '/theme-contexts.css';

const DOCS_SUFFIX = '.docs.ts';
const EXAMPLE_SUFFIX = '.example.ts';
const PAGE_SUFFIX = '.page.generated.ts';
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** What an example may not import: the page's frame, which is generated. */
const FRAME_IMPORTS =
  /^@creativo\/showcase\/shared\/(?:page|section|demo|practice|do-dont|anatomy|keys|code|toc)$|^@angular\/router$/;
/** The fewest characters a piece of prose may be, by the field's last name. */
const FLOORS = {
  title: 2,
  abstract: 20,
  overview: 40,
  rule: 12,
  reason: 20,
  about: 20,
  does: 8,
  do: 10,
  dont: 10,
  label: 2,
};

/** `styles-and-sizes` → `StylesAndSizes`. */
export function pascal(kebab) {
  return kebab
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

/** A page's slug: the last segment of its path. */
export function slugOf(path) {
  return String(path).split('/').at(-1) ?? '';
}

export function exampleClassName(slug, id) {
  return `${pascal(slug)}${pascal(id)}Example`;
}

export function exampleSelector(slug, id) {
  return `sc-ex-${slug}-${id}`;
}

/** Where the examples of one page live: `…/examples/<library>/<slug>`. */
export function examplesFolder(library, slug) {
  return uiProject(library).exampleRoot + '/' + slug;
}

/** The sub-library a file of `libs/ui` belongs to: `menus-and-actions`. */
export function libraryOf(file) {
  return categoryOf(file, CATEGORIES)?.name ?? '';
}

/**
 * Every example a docs record draws, once each, in the order the page
 * shows them: the anatomy's, the do and the don't, the sections, then the
 * «In context» strip.
 */
export function exampleIdsOf(docs) {
  const ids = [
    docs.anatomy?.example,
    docs.doDont?.doExample,
    docs.doDont?.dontExample,
    ...(Array.isArray(docs.examples) ? docs.examples : []).map(
      (example) => example?.id,
    ),
    docs.contexts?.example,
  ].filter((id) => typeof id === 'string' && id !== '');
  return [...new Set(ids)];
}

/**
 * What one example file declares: its import specifiers and, per exported
 * class Angular knows as a component, the selector and the inline template.
 */
export function parseExample(sourceText, file) {
  const source = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
  );
  const imports = [];
  const components = [];
  for (const node of source.statements) {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      imports.push(node.moduleSpecifier.text);
    }
    if (!ts.isClassDeclaration(node) || !node.name) continue;
    const exported = (ts.getModifiers(node) ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    const options = decoratorOptions(node);
    if (!exported || options === null) continue;
    components.push({
      className: node.name.text,
      selector: optionString(options, 'selector'),
      template: inlineTemplate(options),
    });
  }
  return { imports, components };
}

/** Every string of a docs record, with the path of the field that holds it. */
export function proseOf(value, field = '') {
  if (typeof value === 'string') return [{ field, text: value }];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => proseOf(item, `${field}[${index}]`));
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      proseOf(item, field === '' ? key : `${field}.${key}`),
    );
  }
  return [];
}

/** The spans a sentence sets as code: the text between backticks. */
function codeSpans(text) {
  return text.split('`').filter((_, index) => index % 2 === 1);
}

/** The last name of a field path: `practices[2].reason` → `reason`. */
function lastName(field) {
  return (
    field
      .replace(/\[\d+\]$/, '')
      .split('.')
      .at(-1) ?? ''
  );
}

/**
 * Every reason the pages cannot be written or trusted, one sentence each.
 * Pure: everything it judges is handed to it.
 *
 *   pages       [{ file, docs, error }]            each docs file, loaded
 *   elements    the records of `build-ui-index.mjs`'s `collect`, flat
 *   examples    [{ file, imports, components }]    every example file on disk
 *   legacy      `legacy-pages.json`
 *   handPages   the hand-written page files that exist, workspace-relative
 *   customProperties  every `--ui-*` name libs/ui reads, sets or names
 *   markers     every attribute libs/ui looks for by name (`[uiLeading]`)
 */
export function validate({
  pages,
  elements,
  examples = [],
  legacy = { pages: {}, withoutPage: [] },
  handPages = [],
  customProperties = new Set(),
  markers = new Set(),
  contextFiles = [],
}) {
  function pageFile(path) {
    const slug = slugOf(path);
    if (path.startsWith('/controls/')) {
      const match = handPages.find(
        (file) =>
          file.startsWith(PAGES + '/components/') &&
          file.endsWith('/' + slug + '/' + slug + '.page.ts'),
      );
      if (match) return match;
      const primary = byName.get(legacy.pages[path]?.[0]);
      if (primary)
        return `${PAGES}/components/${libraryOf(primary.file)}/${slug}/${slug}.page.ts`;
    }
    return `${PAGES}${path}/${slug}.page.ts`;
  }
  const problems = [];
  const nameOf = (element) => selectorNames(element.selector)[0];
  const byName = new Map(elements.map((element) => [nameOf(element), element]));
  const everyName = new Set(
    elements.flatMap((element) => selectorNames(element.selector)),
  );
  /**
   * Every word a template can write on an element: a selector, a member, a
   * slot's attribute, or a marker the library looks for. In lower case: a
   * stylesheet and `querySelector` name an attribute as the DOM holds it.
   */
  const attributes = new Set(
    [
      ...everyName,
      ...markers,
      ...elements.flatMap((element) => [
        ...(element.api ?? []).map((row) => row.name),
        ...(element.slots ?? []).flatMap((slot) => selectorNames(slot.select)),
      ]),
    ].map((name) => name.toLowerCase()),
  );

  const loaded = [];
  const slugs = new Map();
  const documentedBy = new Map();

  for (const page of pages) {
    const { file } = page;
    if (page.error) {
      problems.push(
        `${file}: cannot be read as data (${page.error}). A docs file imports types only and exports one \`DOCS\` record`,
      );
      continue;
    }
    const docs = page.docs;
    if (docs === null || typeof docs !== 'object') {
      problems.push(
        `${file}: exports no \`DOCS\` record (\`export const DOCS: ElementPageDocs = { … }\`)`,
      );
      continue;
    }

    const path = typeof docs.path === 'string' ? docs.path : '';
    const [, section = '', slug = '', ...rest] = path.split('/');
    if (
      !path.startsWith('/') ||
      rest.length > 0 ||
      !KEBAB.test(section) ||
      !KEBAB.test(slug)
    ) {
      problems.push(
        `${file}: \`path\` is \`${path}\`; a page's path is two kebab-case segments, like \`/controls/button\``,
      );
      continue;
    }
    if (basename(file) !== `${slug}${DOCS_SUFFIX}`) {
      problems.push(
        `${file}: its \`path\` ends in \`${slug}\`, so the file is named \`${slug}${DOCS_SUFFIX}\``,
      );
    }
    if (slugs.has(slug)) {
      problems.push(
        `${file}: the page \`${slug}\` is already written by ${slugs.get(slug)}`,
      );
      continue;
    }
    slugs.set(slug, file);

    const names = Array.isArray(docs.elements) ? docs.elements : [];
    if (names.length === 0) {
      problems.push(
        `${file}: \`elements\` is empty; name the elements the page documents, the one it is first about first`,
      );
    }
    for (const name of names) {
      const element = byName.get(name);
      if (element === undefined) {
        problems.push(
          `${file}: \`elements\` names \`${name}\`, which no exported element of libs/ui is indexed as`,
        );
        continue;
      }
      if (element.tags.uiPartOf !== undefined) {
        problems.push(
          `${file}: \`elements\` names \`${name}\`, a piece of \`${element.tags.uiPartOf.replace(/`/g, '')}\`: it is documented under its parent and is not listed`,
        );
        continue;
      }
      if (documentedBy.has(name)) {
        problems.push(
          `${file}: \`${name}\` is already documented by ${documentedBy.get(name)}`,
        );
        continue;
      }
      documentedBy.set(name, file);
    }
    const primary = byName.get(names[0]);
    if (primary !== undefined && dirname(primary.file) !== dirname(file)) {
      problems.push(
        `${file}: the page is first about \`${names[0]}\`, which lives in ${dirname(primary.file)}: move the file beside it`,
      );
    }

    const handPage = pageFile(path);
    if (handPages.includes(handPage)) {
      problems.push(
        `${handPage}: \`${path}\` is generated from ${file} now: delete the hand-written page and its route`,
      );
    }

    loaded.push({ file, docs, slug, path, names });
  }

  // The examples: every one a docs file names exists, and every file that
  // exists is named.
  const exampleByFile = new Map(examples.map((entry) => [entry.file, entry]));
  const drawn = new Set();
  for (const { file, docs, slug, names } of loaded) {
    const primary = byName.get(names[0]);
    if (primary === undefined) continue;
    const folder = examplesFolder(libraryOf(primary.file), slug);
    const sections = Array.isArray(docs.examples) ? docs.examples : [];
    if (sections.length === 0) {
      problems.push(
        `${file}: \`examples\` is empty; a page shows the element at least once`,
      );
    }
    const seen = new Set();
    for (const example of sections) {
      if (seen.has(example?.id)) {
        problems.push(`${file}: example \`${example.id}\` is listed twice`);
      }
      seen.add(example?.id);
    }
    for (const id of exampleIdsOf(docs)) {
      if (!KEBAB.test(id)) {
        problems.push(
          `${file}: example id \`${id}\` is not kebab case (\`styles-and-sizes\`)`,
        );
        continue;
      }
      const exampleFile = `${folder}/${id}${EXAMPLE_SUFFIX}`;
      const className = exampleClassName(slug, id);
      const selector = exampleSelector(slug, id);
      drawn.add(exampleFile);
      const example = exampleByFile.get(exampleFile);
      if (example === undefined) {
        problems.push(
          `${file}: example \`${id}\` has no component: write ${exampleFile}, exporting \`${className}\` with the selector \`${selector}\``,
        );
        continue;
      }
      const component = example.components.find(
        (candidate) => candidate.className === className,
      );
      if (component === undefined || component.selector !== selector) {
        problems.push(
          `${exampleFile}: exports no component \`${className}\` with the selector \`${selector}\``,
        );
      } else if (component.template === null) {
        problems.push(
          `${exampleFile}: \`${className}\` has no inline \`template\`: an example's markup is written in its own file, where the page's code view reads it`,
        );
      }
      for (const specifier of example.imports) {
        if (FRAME_IMPORTS.test(specifier)) {
          problems.push(
            `${exampleFile}: imports \`${specifier}\`: an example draws the element only; sections, demos, practices and routes are the generated page's`,
          );
        }
      }
    }
    for (const part of docs.anatomy?.parts ?? []) {
      if (typeof part.at === 'number' && (part.at < 0 || part.at > 1)) {
        problems.push(
          `${file}: anatomy part \`${part.label}\` has \`at: ${part.at}\`; it is a share of the piece, 0 to 1`,
        );
      }
    }
    if (docs.anatomy !== undefined && (docs.anatomy.parts ?? []).length === 0) {
      problems.push(
        `${file}: \`anatomy.parts\` is empty; a diagram names at least one piece`,
      );
    }
    if (docs.contexts !== undefined && docs.contexts.gives !== true) {
      const table = contextTableFile(file, slug);
      if (!contextFiles.includes(table)) {
        problems.push(
          `${file}: \`contexts\` prints the element's context table, and there is none: write ${table}`,
        );
      }
    }
  }
  for (const example of examples) {
    if (drawn.has(example.file)) continue;
    const id = basename(example.file, EXAMPLE_SUFFIX);
    const owner = loaded.find(({ slug, names }) => {
      const primary = byName.get(names[0]);
      return (
        primary !== undefined &&
        dirname(example.file) === examplesFolder(libraryOf(primary.file), slug)
      );
    });
    problems.push(
      owner === undefined
        ? `${example.file}: belongs to no page: an example lives in ${EXAMPLES}/<library>/<slug>/, the folder of a docs file's page`
        : `${example.file}: nothing in ${owner.file} draws it: add \`{ id: '${id}', … }\` to its \`examples\`, or delete the file`,
    );
  }

  // The words.
  for (const { file, docs, names } of loaded) {
    const notThis = names
      .map((name) => byName.get(name)?.tags.uiNotThis ?? '')
      .join(' ');
    const sentAway = new Set(
      [...notThis.matchAll(/`([^`]+)`/g)]
        .map(([, span]) => span)
        .filter((span) => everyName.has(span)),
    );
    for (const { field, text } of proseOf(docs)) {
      if (text.includes('WRITE:')) {
        problems.push(
          `${file}: \`${field}\` still holds a \`WRITE:\` placeholder`,
        );
        continue;
      }
      const floor = FLOORS[lastName(field)];
      if (floor !== undefined && text.trim().length < floor) {
        problems.push(
          `${file}: \`${field}\` is ${text.trim().length} characters long; say it in full (at least ${floor})`,
        );
      }
      if (lastName(field) === 'rule' && !/[.!?]$/.test(text.trim())) {
        problems.push(
          `${file}: \`${field}\` is a rule, written as one sentence that ends in a full stop`,
        );
      }
      for (const span of codeSpans(text)) {
        if (/^ui-[a-z][a-z0-9-]*$/.test(span) && !everyName.has(span)) {
          problems.push(
            `${file}: \`${field}\` names \`${span}\`, which no exported element of libs/ui answers to`,
          );
        }
        if (/^--ui-[a-z0-9-]+$/.test(span) && !customProperties.has(span)) {
          problems.push(
            `${file}: \`${field}\` names \`${span}\`, a custom property nothing in libs/ui reads or sets`,
          );
        }
        const [, attribute] =
          span.match(/^[[(]*(ui[A-Z][A-Za-z0-9]*)[\])]*(?:=.*)?$/) ?? [];
        if (
          attribute !== undefined &&
          !attributes.has(attribute.toLowerCase())
        ) {
          problems.push(
            `${file}: \`${field}\` names \`${attribute}\`, which nothing in libs/ui answers to: no element, no input, model or output of one, no slot`,
          );
        }
      }
    }
    if (typeof docs.overview === 'string' && /swiftui/i.test(docs.overview)) {
      problems.push(
        `${file}: \`overview\` names SwiftUI: the page prints the element's \`@uiSwiftUI\` counterpart already, so the overview says only what no tag does`,
      );
    }
    (Array.isArray(docs.practices) ? docs.practices : []).forEach(
      (practice, index) => {
        const rule = typeof practice?.rule === 'string' ? practice.rule : '';
        const named = [...sentAway].find((name) =>
          new RegExp(`(^|[^\\w-])${name}([^\\w-]|$)`).test(rule),
        );
        if (named !== undefined) {
          problems.push(
            `${file}: \`practices[${index}].rule\` sends the reader to \`${named}\`, which the element's \`@uiNotThis\` already does (the page prints it as «Reach for something else when»): drop the practice`,
          );
        }
      },
    );
  }

  // Every whole element has exactly one home: a docs file, or the list.
  const listed = legacyNames(legacy);
  for (const element of elements) {
    if (element.tags.uiPartOf !== undefined) continue;
    const name = nameOf(element);
    const docsFile = documentedBy.get(name);
    if (docsFile !== undefined && listed.has(name)) {
      problems.push(
        `${LEGACY}: \`${name}\` is documented by ${docsFile} now: remove it from the list`,
      );
    }
    if (docsFile === undefined && !listed.has(name)) {
      problems.push(
        `${element.file} (${element.className}): \`${name}\` has no documentation: write ${dirname(element.file)}/<slug>${DOCS_SUFFIX} (\`export const DOCS: ElementPageDocs\`, from \`@creativo/ui/docs\`) with its examples under ${EXAMPLES}/${libraryOf(element.file)}/<slug>/, or name it in the \`elements\` of the docs file whose page it belongs on`,
      );
    }
  }

  // The list is exact: no entry for a page that is gone, no hand-written
  // component page that is not on it, no name that is not an element.
  const seenOnList = new Map();
  for (const [path, names] of Object.entries(legacy.pages)) {
    const handPage = pageFile(path);
    if (!handPages.includes(handPage)) {
      problems.push(
        `${LEGACY}: \`${path}\` has no hand-written page any more (${handPage}): remove the entry`,
      );
    }
    for (const name of names) {
      if (!byName.has(name)) {
        problems.push(
          `${LEGACY}: \`${path}\` names \`${name}\`, which no exported element of libs/ui is indexed as`,
        );
      }
      if (seenOnList.has(name)) {
        problems.push(
          `${LEGACY}: \`${name}\` is on two pages, \`${seenOnList.get(name)}\` and \`${path}\``,
        );
      }
      seenOnList.set(name, path);
    }
  }
  for (const name of legacy.withoutPage) {
    if (!byName.has(name)) {
      problems.push(
        `${LEGACY}: \`withoutPage\` names \`${name}\`, which no exported element of libs/ui is indexed as`,
      );
    }
  }
  for (const handPage of handPages) {
    // The component category is a physical directory only. Preview links
    // use the historic /controls/<slug> route.
    const [section, category, slug, name, ...deeper] = relative(
      PAGES,
      handPage,
    ).split(sep);
    if (section !== 'components' || !category || deeper.length > 0) continue;
    if (name !== `${slug}.page.ts`) continue;
    if (`/controls/${slug}` in legacy.pages || slugs.has(slug)) continue;
    problems.push(
      `${handPage}: a hand-written component page that is not on the list of pages still to convert (${LEGACY}). A new page is not written by hand: write a docs file beside its element (libs/ui/<category>/<name>/${slug}${DOCS_SUFFIX})`,
    );
  }

  return problems;
}

/**
 * The pages ready to write: each loaded record with what the generator
 * adds to it. Only called on pages `validate` found no fault in.
 */
export function describe(pages, elements, root = WORKSPACE_ROOT) {
  const byName = new Map(
    elements.map((element) => [selectorNames(element.selector)[0], element]),
  );
  return pages
    .map(({ file, docs }) => {
      const slug = slugOf(docs.path);
      const primary = byName.get(docs.elements[0]);
      const library = libraryOf(primary.file);
      return {
        file,
        docs,
        slug,
        folder: examplesFolder(library, slug),
        importFrom: `@creativo/showcase/examples/${library}/${slug}`,
        exampleIds: exampleIdsOf(docs),
        contexts:
          docs.contexts === undefined || docs.contexts.gives === true
            ? null
            : contextTableOf(root, file, slug, primary.file),
      };
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

// ── «In context» ─────────────────────────────────────────────────────

/** The element's context table beside its docs file: `<slug>.context.ts`. */
export function contextTableFile(docsFile, slug) {
  return `${dirname(docsFile)}/${slug}.context.ts`;
}

/**
 * The table a context file exports: the one record keyed by every context
 * (`content` first), each entry a flat look. The file imports types only,
 * so it runs once transpiled, as the lint and the census read it
 * (`tools/lint-rules/ui-contexts.mjs`).
 */
export function readContextTable(sourceText, file) {
  const { outputText } = ts.transpileModule(sourceText, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    require: (name) => {
      throw new Error(`${file} must import types only (it imported ${name})`);
    },
  });
  const tables = Object.values(module.exports).filter(
    (value) =>
      value !== null &&
      typeof value === 'object' &&
      Object.keys(value)[0] === 'content' &&
      Object.values(value).every(
        (look) => look !== null && typeof look === 'object',
      ),
  );
  if (tables.length !== 1) {
    throw new Error(
      `${file}: exports ${tables.length} context tables; the «In context» table reads exactly one`,
    );
  }
  return tables[0];
}

/** A look's field, as a column of the table names it. */
const PRIMARY_ACTION = /^primaryAction(.)(.*)$/;

/**
 * The columns of the table, from the fields of a look: the look itself
 * (every field but the size and the primary action's), the primary
 * action's look (`primaryAction*`), the size (`controlSize`).
 */
function contextColumnsOf(look) {
  const keys = Object.keys(look);
  const own = keys.filter(
    (key) => key !== 'controlSize' && !PRIMARY_ACTION.test(key),
  );
  const primary = keys.filter((key) => PRIMARY_ACTION.test(key));
  return [
    { title: 'Look', keys: own },
    ...(primary.length > 0 ? [{ title: 'Primary action', keys: primary }] : []),
    ...(keys.includes('controlSize')
      ? [{ title: 'Size', keys: ['controlSize'] }]
      : []),
  ];
}

/**
 * What the context sheet sets on an element in one context: each block on
 * `.<class>[data-ui-context='<context>']`, its narrowing attributes first
 * (`[data-primary-action]`), as `knob: value` pairs.
 */
export function sheetKnobsOf(sheet, className, context) {
  const css = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
  const head = `.${className}[data-ui-context='${context}']`;
  const said = [];
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(',').map((one) => one.trim())) {
      if (!selector.startsWith(head)) continue;
      const narrowing = selector.slice(head.length);
      const knobs = body
        .split(';')
        .map((declaration) => declaration.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      said.push(
        narrowing === ''
          ? knobs.join('; ')
          : `${narrowing} ${knobs.join('; ')}`,
      );
    }
  }
  return said.join(' · ');
}

/** The «In context» table of a page, as `ElementPageContent.contexts`. */
export function contextTableOf(root, docsFile, slug, elementFile) {
  const file = contextTableFile(docsFile, slug);
  const table = readContextTable(readFileSync(join(root, file), 'utf8'), file);
  const className = /class: '(ui-[a-z0-9-]+)'/.exec(
    readFileSync(join(root, elementFile), 'utf8'),
  )?.[1];
  const sheet = existsSync(join(root, CONTEXT_SHEET))
    ? readFileSync(join(root, CONTEXT_SHEET), 'utf8')
    : '';
  const columns = contextColumnsOf(Object.values(table)[0]);
  return {
    columns: [
      'Context',
      ...columns.map((column) => column.title),
      'Context sheet',
    ],
    rows: Object.entries(table).map(([context, look]) => ({
      context,
      cells: [
        ...columns.map((column) => contextCell(column.keys, look)),
        className === undefined ? '' : sheetKnobsOf(sheet, className, context),
      ],
    })),
  };
}

/**
 * One cell of the table: the fields `keys` of a look, printed
 * (`printedLook`) and joined with « · ». A flag that is not set prints
 * nothing and leaves no separator behind, so a context whose flags are all
 * unset has an empty cell, never « · ».
 */
export function contextCell(keys, look) {
  return keys
    .map((key) => printedLook(key, look[key]))
    .filter((value) => value !== '')
    .join(' · ');
}

/**
 * A look's value as the table prints it, as the showcase's hand pages do
 * (`apps/showcase/src/app/shared/context-table.ts`): a flag says its name
 * when it is set and nothing when it is not («fill · glass» in a floating
 * bar), since «true · true» would name neither.
 */
export function printedLook(key, value) {
  if (typeof value === 'boolean') return value ? key : '';
  return String(value);
}

const HEADER = (from) => [
  `// GENERATED by tools/ui-index/build-element-docs.mjs from ${from}.`,
  '// Do not edit: change the docs file or the example and run `pnpm ui:docs`.',
];

/** Every page's place and elements: what the routes and the catalogue read. */
export function renderIndex(described) {
  const index = Object.fromEntries(
    described.map(({ slug, docs }) => [
      slug,
      { path: docs.path, title: docs.title, elements: docs.elements },
    ]),
  );
  return [
    ...HEADER('the docs files of libs/ui'),
    "import type { ElementPageEntry } from './element-page';",
    '',
    '/** The pages written from a docs file, by slug, in name order. */',
    `export const ELEMENT_PAGE_SLUGS = ${JSON.stringify(described.map(({ slug }) => slug))} as const;`,
    '',
    'export type ElementPageSlug = (typeof ELEMENT_PAGE_SLUGS)[number];',
    '',
    `export const ELEMENT_PAGE_INDEX: Readonly<Record<ElementPageSlug, ElementPageEntry>> = ${JSON.stringify(index, null, 2)};`,
    '',
  ].join('\n');
}

/** One lazy import per page: a page's words and examples load with it. */
export function renderLoaders(described) {
  return [
    ...HEADER('the docs files of libs/ui'),
    "import type { ElementPageContent } from './element-page';",
    "import type { ElementPageSlug } from './element-pages.index.generated';",
    '',
    'export const ELEMENT_PAGE_LOADERS: Readonly<Record<ElementPageSlug, () => Promise<ElementPageContent>>> = {',
    ...described.map(
      ({ slug }) =>
        `  ${JSON.stringify(slug)}: () => import('./pages/${slug}.page.generated').then((m) => m.PAGE),`,
    ),
    '};',
    '',
  ].join('\n');
}

/** One page: its record as written, and the component of each example. */
export function renderPage({
  file,
  docs,
  slug,
  folder,
  importFrom,
  exampleIds,
  contexts = null,
}) {
  return [
    ...HEADER(
      contexts === null
        ? `${file} and ${folder}`
        : `${file}, ${folder}, ${contextTableFile(file, slug)} and ${CONTEXT_SHEET}`,
    ),
    ...exampleIds.map(
      (id) =>
        `import { ${exampleClassName(slug, id)} } from '${importFrom}/${id}.example';`,
    ),
    "import type { ElementPageContent } from '../element-page';",
    '',
    'export const PAGE: ElementPageContent = {',
    `  docs: ${JSON.stringify(docs, null, 2)},`,
    '  examples: {',
    ...exampleIds.map(
      (id) => `    ${JSON.stringify(id)}: ${exampleClassName(slug, id)},`,
    ),
    '  },',
    ...(contexts === null
      ? []
      : [`  contexts: ${JSON.stringify(contexts, null, 2)},`]),
    '};',
    '',
  ].join('\n');
}

/** Every file the generator owns, with its text before Prettier. */
export function render(described) {
  return [
    [INDEX_OUTPUT, renderIndex(described)],
    [LOADERS_OUTPUT, renderLoaders(described)],
    ...described.map((page) => [
      `${PAGE_OUTPUTS}/${page.slug}${PAGE_SUFFIX}`,
      renderPage(page),
    ]),
  ];
}

async function format(file, source, root) {
  const target = join(root, file);
  const options = (await prettier.resolveConfig(target)) ?? {};
  return prettier.format(source, { ...options, filepath: target });
}

function filesUnder(folder, suffix) {
  if (!existsSync(folder)) return [];
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...filesUnder(path, suffix));
    else if (entry.name.endsWith(suffix)) found.push(path);
  }
  return found.sort();
}

/**
 * A docs file as data. It is transpiled alone and imported from memory: a
 * file that imports a value (anything but a type) cannot load, which is
 * the rule (`creativo/docs-data-only` says it in the editor).
 */
export async function loadDocs(file) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      verbatimModuleSyntax: false,
    },
  });
  try {
    // A docs file of this repository, transpiled just above — not user
    // input (the same exemption as tools/icons/load-ts.mjs).
    // eslint-disable-next-line no-unsanitized/method
    const module = await import(
      `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
    );
    return { docs: module.DOCS ?? null, error: null };
  } catch (error) {
    return {
      docs: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Every docs file under `libs/ui`, loaded: `[{ file, docs, error }]`. */
export async function loadPages(root = WORKSPACE_ROOT) {
  const pages = [];
  for (const library of LIBRARIES) {
    for (const file of filesUnder(
      join(root, uiProject(library).root),
      DOCS_SUFFIX,
    )) {
      pages.push({ file: relative(root, file), ...(await loadDocs(file)) });
    }
  }
  return pages;
}

/** Everything `validate` judges, read from the workspace at `root`. */
export async function collect(root = WORKSPACE_ROOT) {
  const customProperties = new Set(customPropertiesInCode(root));
  const markers = new Set();
  const library = join(root, 'libs/ui');
  for (const file of [
    ...filesUnder(library, '.css'),
    ...filesUnder(library, '.html'),
    ...filesUnder(library, '.ts').filter((path) => !path.endsWith('.spec.ts')),
  ]) {
    const text = readFileSync(file, 'utf8');
    if (file.endsWith('.css')) {
      for (const [name] of text.matchAll(/--ui-[a-z0-9-]+/g)) {
        customProperties.add(name);
      }
    }
    for (const [, name] of text.matchAll(/\[(ui[a-z0-9]+)[\]=~|^$*]/gi)) {
      markers.add(name);
    }
  }
  return {
    pages: await loadPages(root),
    elements: collectElements(root).flatMap((each) => each.elements),
    examples: filesUnder(join(root, EXAMPLES), EXAMPLE_SUFFIX).map((file) => ({
      file: relative(root, file),
      ...parseExample(readFileSync(file, 'utf8'), file),
    })),
    legacy: readLegacy(root),
    handPages: filesUnder(join(root, PAGES), '.page.ts').map((file) =>
      relative(root, file),
    ),
    customProperties,
    markers,
    contextFiles: filesUnder(library, '.context.ts').map((file) =>
      relative(root, file),
    ),
  };
}

/** The generated files as they should be: `[file, text]`, Prettier-set. */
export async function outputs(collected, root = WORKSPACE_ROOT) {
  const described = describe(collected.pages, collected.elements, root);
  return Promise.all(
    render(described).map(async ([file, source]) => [
      file,
      await format(file, source, root),
    ]),
  );
}

/** The generated page files on disk that no docs file writes any more. */
export function strayPages(files, root = WORKSPACE_ROOT) {
  const owned = new Set(files.map(([file]) => file));
  return filesUnder(join(root, PAGE_OUTPUTS), PAGE_SUFFIX)
    .map((file) => relative(root, file))
    .filter((file) => !owned.has(file));
}

async function main(argv) {
  const check = argv.includes('--check');
  const collected = await collect();
  const problems = validate(collected);
  if (problems.length > 0) {
    console.error(
      `element-docs: ${problems.length} problem(s) in the element documentation:\n`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(
      '\nAn element is documented by a docs file beside it and by the examples',
      '\nthat file names. See the head of tools/ui-index/build-element-docs.mjs.',
    );
    return 1;
  }

  const files = await outputs(collected);
  const stray = strayPages(files);
  if (!check) {
    mkdirSync(join(WORKSPACE_ROOT, PAGE_OUTPUTS), { recursive: true });
    for (const [file, text] of files) {
      writeFileSync(join(WORKSPACE_ROOT, file), text);
    }
    for (const file of stray) rmSync(join(WORKSPACE_ROOT, file));
    console.log(
      `element-docs: wrote ${files.length - 2} page(s) under ${PAGE_OUTPUTS}, their index and their loaders`,
    );
    return 0;
  }
  let stale = 0;
  for (const [file, text] of files) {
    const target = join(WORKSPACE_ROOT, file);
    const committed = existsSync(target) ? readFileSync(target, 'utf8') : '';
    if (committed !== text) {
      console.error(
        `element-docs: ${file} is out of date with the docs files. Run \`pnpm ui:docs\` and commit the result.`,
      );
      stale += 1;
    }
  }
  for (const file of stray) {
    console.error(
      `element-docs: ${file} is written by no docs file any more. Run \`pnpm ui:docs\` and commit the result.`,
    );
    stale += 1;
  }
  if (stale === 0) {
    console.log(
      `element-docs: ${files.length - 2} page(s), their index and their loaders are up to date`,
    );
  }
  return stale > 0 ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = await main(process.argv.slice(2));
}
