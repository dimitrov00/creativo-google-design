#!/usr/bin/env node
/**
 * The design system's element index — one searchable row per exported
 * element of `libs/ui`, generated from tags in each element's own docblock.
 *
 *   node tools/ui-index/build-ui-index.mjs           # write docs/ui-elements.md, the showcase catalogue and its change log
 *   node tools/ui-index/build-ui-index.mjs --check   # exit 1 on a missing tag or a stale file
 *
 * Why it exists: an agent once built its own dropdown look in a feature
 * because nothing it read named `ui-choice-menu`. The index is the one file
 * that answers "which element do I use for this?", by the words people
 * search with (select, dropdown, toggle, modal), and the check keeps it
 * complete: an exported element with no row fails CI.
 *
 * The tags, in the docblock above the `@Component` / `@Directive`:
 *
 *   @uiPurpose  one sentence: the job this element does            (required)
 *   @uiSwiftUI  the SwiftUI type and style it corresponds to, or
 *               `none` for a pattern of this app                    (required)
 *   @uiAliases  comma-separated words people search by             (required)
 *   @uiNotThis  when another element is the right one              (optional)
 *
 * A piece that only exists inside another element (a menu's item, a
 * headline's media slot) says so and needs nothing but its purpose:
 *
 *   @uiPartOf   the parent's name, e.g. `ui-menu`
 *   @uiPurpose  one sentence
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = resolve(here, '..', '..');
export const OUTPUT = 'docs/ui-elements.md';
/**
 * The same index as data, for the showcase: its search, its sidebar, each
 * page's header facts and its API table read this file. It carries what the
 * Markdown cannot: every public `input()`, `model()` and `output()` of an
 * element, with its type, default and docblock.
 */
export const CATALOG_OUTPUT =
  'apps/showcase/src/app/catalog/ui-elements.generated.ts';

/**
 * Each element's recent history, for its page's «Change log»: the last
 * commits that touched the element's folder. It is read from git, so it is
 * written by `pnpm ui:index` but never held to by `--check`: a commit to an
 * element would otherwise make its own index stale, and a shallow CI clone
 * reads a different history.
 */
export const CHANGELOG_OUTPUT =
  'apps/showcase/src/app/catalog/ui-changelog.generated.ts';
/** How many changes a page shows. */
export const CHANGELOG_DEPTH = 8;

/** The sub-libraries of `libs/ui` that export elements, in reading order. */
export const LIBRARIES = [
  'controls',
  'layout',
  'patterns',
  'modifiers',
  'charts',
  'icons',
];

const TAGS = ['uiPurpose', 'uiSwiftUI', 'uiAliases', 'uiNotThis', 'uiPartOf'];
const NO_COUNTERPART = 'none';

/**
 * The files a sub-library's barrel exports from its own `lib/` folder. A
 * re-export of another package (`@creativo/ui/layout`) belongs to that
 * package's own row set and is skipped here.
 */
export function exportedFiles(barrelText) {
  const files = [];
  const pattern = /export\s+(?:\*|\{[^}]*\})\s+from\s+'(\.\/[^']+)'/g;
  for (const match of barrelText.matchAll(pattern)) files.push(match[1]);
  return files;
}

function decoratorSelector(node) {
  for (const decorator of ts.getDecorators(node) ?? []) {
    const call = decorator.expression;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) {
      continue;
    }
    const kind = call.expression.text;
    if (kind !== 'Component' && kind !== 'Directive') continue;
    const [options] = call.arguments;
    if (!options || !ts.isObjectLiteralExpression(options)) continue;
    for (const property of options.properties) {
      if (
        ts.isPropertyAssignment(property) &&
        ts.isIdentifier(property.name) &&
        property.name.text === 'selector' &&
        (ts.isStringLiteral(property.initializer) ||
          ts.isNoSubstitutionTemplateLiteral(property.initializer))
      ) {
        return property.initializer.text;
      }
    }
  }
  return null;
}

function oneLine(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function docTags(node) {
  const tags = {};
  for (const tag of ts.getJSDocTags(node)) {
    const name = tag.tagName.text;
    if (!TAGS.includes(name)) continue;
    tags[name] = oneLine(ts.getTextOfJSDocComment(tag.comment) ?? '');
  }
  return tags;
}

const SIGNAL_KINDS = ['input', 'model', 'output'];

function literalType(node) {
  if (!node) return '';
  if (
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return 'boolean';
  }
  if (ts.isStringLiteralLike(node)) return 'string';
  if (ts.isNumericLiteral(node)) return 'number';
  return '';
}

function optionText(options, name) {
  if (!options || !ts.isObjectLiteralExpression(options)) return null;
  for (const property of options.properties) {
    if (
      ts.isPropertyAssignment(property) &&
      ts.isIdentifier(property.name) &&
      property.name.text === name
    ) {
      return property.initializer.getText();
    }
  }
  return null;
}

function memberDoc(member) {
  const [doc] = ts
    .getJSDocCommentsAndTags(member)
    .filter((entry) => ts.isJSDoc(entry));
  return doc ? oneLine(ts.getTextOfJSDocComment(doc.comment) ?? '') : '';
}

/**
 * What a named type stands for, when the element's own file declares it:
 * `UiButtonStyle` reads `'plain' | 'bordered' | …`. Empty for a type that
 * is declared elsewhere or is not a single name.
 */
function aliasValues(type, typeAliases) {
  const [name] = type.split('|').map((part) => part.trim());
  return typeAliases.get(name) ?? '';
}

/**
 * Source text without its comments: a doc line inside a type (a words
 * table's notes) is not one of its values. Read token by token, so a `//`
 * inside a string literal stays.
 */
function withoutComments(text) {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    text,
  );
  let out = '';
  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFileToken;
    token = scanner.scan()
  ) {
    const comment =
      token === ts.SyntaxKind.SingleLineCommentTrivia ||
      token === ts.SyntaxKind.MultiLineCommentTrivia;
    out += comment ? ' ' : scanner.getTokenText();
  }
  return out;
}

/** The `type X = …` declarations of one file, by name, on one line each. */
export function typeAliasesOf(source) {
  const aliases = new Map();
  for (const node of source.statements) {
    if (ts.isTypeAliasDeclaration(node)) {
      aliases.set(
        node.name.text,
        oneLine(withoutComments(node.type.getText())),
      );
    }
  }
  return aliases;
}

/**
 * The public signal API of one class: every `input()`, `input.required()`,
 * `model()` and `output()` property that is not private or protected, in
 * source order. A type the call does not spell out is read off a literal
 * default (`input(false)` is a boolean) and is otherwise left empty.
 */
export function parseApi(classNode, typeAliases = new Map()) {
  const api = [];
  for (const member of classNode.members) {
    if (!ts.isPropertyDeclaration(member) || !member.initializer) continue;
    if (!ts.isIdentifier(member.name)) continue;
    const hidden = (ts.getModifiers(member) ?? []).some(
      (modifier) =>
        modifier.kind === ts.SyntaxKind.PrivateKeyword ||
        modifier.kind === ts.SyntaxKind.ProtectedKeyword,
    );
    if (hidden) continue;
    const call = member.initializer;
    if (!ts.isCallExpression(call)) continue;
    const callee = call.expression;
    const required =
      ts.isPropertyAccessExpression(callee) && callee.name.text === 'required';
    const root = required ? callee.expression : callee;
    if (!ts.isIdentifier(root) || !SIGNAL_KINDS.includes(root.text)) continue;
    const kind = root.text;
    const [first, second] = call.arguments;
    const options = kind === 'output' || required ? first : second;
    const fallback = kind === 'output' || required ? undefined : first;
    const alias = optionText(options, 'alias');
    const transform = optionText(options, 'transform');
    const typed = call.typeArguments?.[0]?.getText() ?? '';
    const type =
      typed ||
      (transform === 'booleanAttribute' ? 'boolean' : '') ||
      (transform === 'numberAttribute' ? 'number' : '') ||
      literalType(fallback) ||
      (kind === 'output' ? 'void' : '');
    api.push({
      name: alias ? alias.replace(/^['"`]|['"`]$/g, '') : member.name.text,
      apiKind: kind.toUpperCase(),
      valueType: oneLine(type),
      values: aliasValues(type, typeAliases),
      default: fallback ? oneLine(fallback.getText()) : null,
      required,
      doc: memberDoc(member),
    });
  }
  return api;
}

/**
 * Every exported class of one source file that Angular knows by a selector,
 * with its index tags. A class that is not exported is not part of the
 * library's surface and is left out.
 */
export function parseElements(sourceText, file) {
  const source = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
  );
  const elements = [];
  const typeAliases = typeAliasesOf(source);
  for (const node of source.statements) {
    if (!ts.isClassDeclaration(node) || !node.name) continue;
    const exported = (ts.getModifiers(node) ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) continue;
    const selector = decoratorSelector(node);
    if (selector === null) continue;
    elements.push({
      file,
      className: node.name.text,
      selector: oneLine(selector),
      tags: docTags(node),
      api: parseApi(node, typeAliases),
    });
  }
  return elements;
}

/**
 * The names one selector answers to: `ui-menu` for an element selector,
 * `uiButton` for `button[uiButton]`. The first is the row's name.
 */
export function selectorNames(selector) {
  const names = [];
  for (const part of selector.split(',')) {
    const text = part.trim();
    const attribute = text.match(/\[([A-Za-z][\w-]*)\]/);
    const name = attribute ? attribute[1] : text;
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/**
 * The entry an element is imported from, after `@creativo/ui/`: its
 * library's barrel, or the entry of its own it is exported through.
 */
export function entryOf(element, library) {
  return element.entry ?? library.name;
}

export function aliasesOf(element) {
  return (element.tags.uiAliases ?? '')
    .split(',')
    .map((alias) => alias.trim().toLowerCase())
    .filter((alias) => alias.length > 0);
}

/** Every reason the index cannot be trusted, one sentence each. */
export function validate(elements) {
  const problems = [];
  const known = new Set(elements.flatMap((e) => selectorNames(e.selector)));
  const where = (element) => `${element.file} (${element.className})`;

  for (const element of elements) {
    const { tags } = element;
    if (!tags.uiPurpose) {
      problems.push(`${where(element)}: missing @uiPurpose`);
    }
    if (tags.uiPartOf !== undefined) {
      const parent = tags.uiPartOf.replace(/`/g, '');
      if (!known.has(parent)) {
        problems.push(
          `${where(element)}: @uiPartOf names \`${parent}\`, which no exported element answers to`,
        );
      } else if (selectorNames(element.selector).includes(parent)) {
        problems.push(`${where(element)}: @uiPartOf names the element itself`);
      }
      continue;
    }
    if (!tags.uiSwiftUI) {
      problems.push(
        `${where(element)}: missing @uiSwiftUI (write \`${NO_COUNTERPART}\` for a pattern of this app)`,
      );
    }
    if (aliasesOf(element).length === 0) {
      problems.push(`${where(element)}: missing @uiAliases`);
    }
    for (const [mention] of (tags.uiNotThis ?? '').matchAll(
      /\bui-[a-z][a-z-]*[a-z]\b/g,
    )) {
      if (!known.has(mention)) {
        problems.push(
          `${where(element)}: @uiNotThis names \`${mention}\`, which no exported element answers to`,
        );
      }
    }
  }

  const seen = new Map();
  for (const element of elements) {
    const [name] = selectorNames(element.selector);
    if (seen.has(name)) {
      problems.push(
        `${where(element)}: \`${name}\` is already indexed from ${seen.get(name)}`,
      );
    }
    seen.set(name, element.file);
  }
  return problems;
}

function cell(text) {
  return text.replace(/\|/g, '\\|');
}

function code(text) {
  return `\`${text}\``;
}

function swiftUI(element) {
  const value = element.tags.uiSwiftUI ?? '';
  return value.toLowerCase() === NO_COUNTERPART ? 'App pattern' : value;
}

function byName(a, b) {
  return selectorNames(a.selector)[0].localeCompare(
    selectorNames(b.selector)[0],
  );
}

/** The index as Markdown, before Prettier lays the tables out. */
export function render(libraries) {
  const all = libraries.flatMap((library) => library.elements);
  const lines = [
    '# UI elements',
    '',
    '<!-- GENERATED by tools/ui-index/build-ui-index.mjs from the docblock tags',
    "     in libs/ui. Do not edit: change the element's tags and run",
    '     `pnpm ui:index`. -->',
    '',
    'Every element the design system exports, and what to reach for when.',
    'Look here before writing any control in a template. A feature never',
    'styles a native control or builds its own; a new element is added to',
    '`libs/ui` only when the owner asks for one.',
    '',
    '## Find by the word you would search',
    '',
    '| You are looking for | Use |',
    '| --- | --- |',
  ];

  const aliases = new Map();
  for (const element of all) {
    if (element.tags.uiPartOf !== undefined) continue;
    const [name] = selectorNames(element.selector);
    for (const alias of aliasesOf(element)) {
      aliases.set(alias, [...(aliases.get(alias) ?? []), name]);
    }
  }
  for (const alias of [...aliases.keys()].sort((a, b) => a.localeCompare(b))) {
    const names = aliases.get(alias).sort((a, b) => a.localeCompare(b));
    lines.push(`| ${cell(alias)} | ${names.map(code).join(', ')} |`);
  }

  for (const library of libraries) {
    const whole = library.elements
      .filter((element) => element.tags.uiPartOf === undefined)
      .sort(byName);
    const parts = library.elements
      .filter((element) => element.tags.uiPartOf !== undefined)
      .sort(byName);
    if (whole.length + parts.length === 0) continue;
    lines.push('', `## ${library.name}`, '');
    lines.push(`Import from \`@creativo/ui/${library.name}\`.`, '');
    // An element kept out of the barrel is imported from its own entry.
    for (const element of whole) {
      if (entryOf(element, library) === library.name) continue;
      lines.push(
        `${code(cell(element.selector))} is not in that barrel: import it from \`@creativo/ui/${entryOf(element, library)}\`.`,
        '',
      );
    }
    if (whole.length > 0) {
      lines.push(
        '| Element | What it is for | SwiftUI | Not this when |',
        '| --- | --- | --- | --- |',
      );
      for (const element of whole) {
        lines.push(
          `| ${code(cell(element.selector))} | ${cell(element.tags.uiPurpose ?? '')} | ${cell(swiftUI(element))} | ${cell(element.tags.uiNotThis ?? '')} |`,
        );
      }
    }
    if (parts.length > 0) {
      lines.push(
        '',
        '| Part | Belongs to | What it is for |',
        '| --- | --- | --- |',
      );
      for (const element of parts) {
        lines.push(
          `| ${code(cell(element.selector))} | ${code(element.tags.uiPartOf.replace(/`/g, ''))} | ${cell(element.tags.uiPurpose ?? '')} |`,
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The index as a TypeScript module for the showcase, before Prettier. One
 * record per exported element, parts included, in library then name order.
 */
export function renderCatalog(libraries) {
  const records = libraries.flatMap((library) =>
    [...library.elements].sort(byName).map((element) => {
      const names = selectorNames(element.selector);
      return {
        name: names[0],
        names,
        selector: element.selector,
        library: library.name,
        entry: entryOf(element, library),
        className: element.className,
        file: element.file,
        purpose: element.tags.uiPurpose ?? '',
        swiftUI: element.tags.uiPartOf !== undefined ? '' : swiftUI(element),
        aliases: aliasesOf(element),
        notThis: element.tags.uiNotThis ?? '',
        partOf:
          element.tags.uiPartOf === undefined
            ? null
            : element.tags.uiPartOf.replace(/`/g, ''),
        api: element.api ?? [],
      };
    }),
  );
  return [
    '// GENERATED by tools/ui-index/build-ui-index.mjs from the docblocks of',
    '// libs/ui. Do not edit: change the element and run `pnpm ui:index`.',
    "import type { UiElementDoc } from './ui-element-doc';",
    '',
    `export const UI_ELEMENTS: readonly UiElementDoc[] = ${JSON.stringify(records, null, 2)};`,
    '',
  ].join('\n');
}

/**
 * The last commits that touched `folder`, newest first, as «date ⇥ subject»
 * lines. Empty when git cannot answer (no repository, no history).
 */
export function gitLog(folder, root = WORKSPACE_ROOT) {
  try {
    return execFileSync(
      'git',
      [
        'log',
        `--max-count=${CHANGELOG_DEPTH}`,
        '--date=short',
        '--format=%ad%x09%s',
        '--',
        folder,
      ],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    )
      .split('\n')
      .filter((line) => line.length > 0);
  } catch {
    return [];
  }
}

/**
 * The change log as a TypeScript module, before Prettier: per element file,
 * its folder's recent commits. `readLog` is the history reader, a parameter
 * so the shape is tested without a repository.
 */
export function renderChangelog(libraries, readLog = gitLog) {
  const changes = {};
  for (const library of libraries) {
    for (const element of [...library.elements].sort(byName)) {
      if (changes[element.file] !== undefined) continue;
      changes[element.file] = readLog(dirname(element.file)).map((line) => {
        const [date, ...subject] = line.split('\t');
        return { date, subject: subject.join('\t') };
      });
    }
  }
  return [
    '// GENERATED by tools/ui-index/build-ui-index.mjs from the git history of',
    '// libs/ui. Do not edit: run `pnpm ui:index` to refresh it.',
    "import type { UiChange } from './ui-element-doc';",
    '',
    `export const UI_CHANGELOG: Readonly<Record<string, readonly UiChange[]>> = ${JSON.stringify(changes, null, 2)};`,
    '',
  ].join('\n');
}

export async function formatCatalog(source, root = WORKSPACE_ROOT) {
  const target = join(root, CATALOG_OUTPUT);
  const options = (await prettier.resolveConfig(target)) ?? {};
  return prettier.format(source, { ...options, filepath: target });
}

/** Reads `libs/ui` under `root` and returns its elements by sub-library. */
export function collect(root = WORKSPACE_ROOT) {
  return LIBRARIES.map((name) => {
    const source = join(root, 'libs/ui', name, 'src');
    // The barrel, and every entry of its own beside it (an element kept
    // out of the barrel so only the screens that mount it load it —
    // `rich-text-editor.ts`).
    const entries = readdirSync(source)
      .filter(
        (file) =>
          file.endsWith('.ts') &&
          !file.endsWith('.spec.ts') &&
          file !== 'test-setup.ts',
      )
      .sort((a, b) =>
        a === 'index.ts' ? -1 : b === 'index.ts' ? 1 : a.localeCompare(b),
      );
    const elements = entries.flatMap((entry) => {
      // What the element is imported from: the barrel is the library's own
      // name, an entry beside it adds its file's (`controls/rich-text-editor`).
      const from =
        entry === 'index.ts'
          ? name
          : `${name}/${entry.slice(0, -'.ts'.length)}`;
      return exportedFiles(readFileSync(join(source, entry), 'utf8')).flatMap(
        (specifier) => {
          const file = join(source, `${specifier}.ts`);
          if (!existsSync(file)) return [];
          return parseElements(
            readFileSync(file, 'utf8'),
            relative(root, file),
          ).map((element) => ({ ...element, entry: from }));
        },
      );
    });
    return { name, elements };
  });
}

export async function format(markdown, root = WORKSPACE_ROOT) {
  const target = join(root, OUTPUT);
  const options = (await prettier.resolveConfig(target)) ?? {};
  return prettier.format(markdown, { ...options, filepath: target });
}

async function main(argv) {
  const check = argv.includes('--check');
  const libraries = collect();
  const problems = validate(libraries.flatMap((library) => library.elements));
  if (problems.length > 0) {
    console.error(
      `ui-index: ${problems.length} problem(s) in the element tags of libs/ui:\n`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(
      '\nEvery exported element needs @uiPurpose, @uiSwiftUI and @uiAliases in',
      '\nits docblock (or @uiPartOf and @uiPurpose). See the head of',
      '\ntools/ui-index/build-ui-index.mjs.',
    );
    return 1;
  }

  const outputs = [
    [OUTPUT, await format(render(libraries))],
    [CATALOG_OUTPUT, await formatCatalog(renderCatalog(libraries))],
  ];
  if (!check) {
    const count = libraries.reduce((sum, l) => sum + l.elements.length, 0);
    for (const [file, text] of outputs) {
      writeFileSync(join(WORKSPACE_ROOT, file), text);
      console.log(`ui-index: wrote ${file} (${count} elements)`);
    }
    const changelog = join(WORKSPACE_ROOT, CHANGELOG_OUTPUT);
    const options = (await prettier.resolveConfig(changelog)) ?? {};
    writeFileSync(
      changelog,
      await prettier.format(renderChangelog(libraries), {
        ...options,
        filepath: changelog,
      }),
    );
    console.log(`ui-index: wrote ${CHANGELOG_OUTPUT} (from git, not checked)`);
    return 0;
  }
  let stale = 0;
  for (const [file, text] of outputs) {
    const target = join(WORKSPACE_ROOT, file);
    const committed = existsSync(target) ? readFileSync(target, 'utf8') : '';
    if (committed !== text) {
      console.error(
        `ui-index: ${file} is out of date with the elements. Run \`pnpm ui:index\` and commit the result.`,
      );
      stale += 1;
    } else {
      console.log(`ui-index: ${file} is up to date`);
    }
  }
  return stale > 0 ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = await main(process.argv.slice(2));
}
