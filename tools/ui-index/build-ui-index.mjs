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
 *
 * The showcase's records also carry what the element's own source says
 * beyond its signal API (`extract-reference.mjs`): its slots, the custom
 * properties it offers and the `data-*` attributes it stamps on its host.
 * Three tags, one line each and as many lines as needed, give those their
 * words:
 *
 *   @uiSlot    a slot's `select` (or `default`), then what goes in it
 *   @uiCssVar  a custom property's name, then what it changes
 *   @uiState   a `data-*` attribute's name, then what it means
 *
 * An element whose page is written from a docs file (`build-element-docs.mjs`)
 * owes its reference its words: a doc comment on every public input, model
 * and output, an `@uiSlot` line per slot and an `@uiCssVar` line per custom
 * property. An element whose page is still written by hand
 * (`legacy-pages.json`) is waived until that page is converted.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';
import { CATEGORIES, CONTEXT_MODIFIERS, uiProject } from './category-map.mjs';

import ts from 'typescript';
import {
  customPropertiesInMarkup,
  customPropertiesInSource,
  cssVarsOf,
  hostAttrsOf,
  namedTag,
  slotTag,
  slotsOf,
} from './extract-reference.mjs';
import { legacyNames, readLegacy } from './legacy-pages.mjs';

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
 * commits that touched the element's folder, or its files where they lived
 * before (`changesOf`). It is read from git, so it is written by
 * `pnpm ui:index` but never held to by `--check`: a commit to an element
 * would otherwise make its own index stale, and a shallow CI clone reads a
 * different history.
 */
export const CHANGELOG_OUTPUT =
  'apps/showcase/src/app/catalog/ui-changelog.generated.ts';
/** How many changes a page shows. */
export const CHANGELOG_DEPTH = 8;

/** The sub-libraries of `libs/ui` that export elements, in reading order. */
export const LIBRARIES = CATEGORIES.filter((item) => item.elements).map(
  (item) => item.name,
);

const TAGS = ['uiPurpose', 'uiSwiftUI', 'uiAliases', 'uiNotThis', 'uiPartOf'];
/** The tags an element writes once per thing it describes. */
const LINE_TAGS = ['uiSlot', 'uiCssVar', 'uiState'];
const NO_COUNTERPART = 'none';

/**
 * The files a sub-library's barrel exports from its own `lib/` folder. A
 * re-export of another package (`@creativo/ui/layout-and-organization`) belongs to that
 * package's own row set and is skipped here.
 */
export function exportedFiles(barrelText) {
  const files = [];
  const pattern = /export\s+(?:\*|\{[^}]*\})\s+from\s+'(\.\/[^']+)'/g;
  for (const match of barrelText.matchAll(pattern)) files.push(match[1]);
  return files;
}

/** The options literal of a class's `@Component` or `@Directive`, if any. */
export function decoratorOptions(node) {
  for (const decorator of ts.getDecorators(node) ?? []) {
    const call = decorator.expression;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) {
      continue;
    }
    const kind = call.expression.text;
    if (kind !== 'Component' && kind !== 'Directive') continue;
    const [options] = call.arguments;
    if (options && ts.isObjectLiteralExpression(options)) return options;
  }
  return null;
}

/** One option of a decorator's literal, by name. */
function optionNode(options, name) {
  for (const property of options?.properties ?? []) {
    if (
      ts.isPropertyAssignment(property) &&
      ts.isIdentifier(property.name) &&
      property.name.text === name
    ) {
      return property.initializer;
    }
  }
  return null;
}

/** A string option as written, without its quotes; null for anything else. */
export function optionString(options, name) {
  const node = optionNode(options, name);
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}

/** An inline `template`, a template literal with holes included. */
export function inlineTemplate(options) {
  const node = optionNode(options, 'template');
  if (node === null) return null;
  return ts.isStringLiteralLike(node) ? node.text : node.getText();
}

/** The stylesheets a decorator names: `styleUrl`, or each of `styleUrls`. */
function styleUrlsOf(options) {
  const one = optionString(options, 'styleUrl');
  if (one !== null) return [one];
  const many = optionNode(options, 'styleUrls');
  if (many === null || !ts.isArrayLiteralExpression(many)) return [];
  return many.elements.filter(ts.isStringLiteralLike).map((node) => node.text);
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

/** Every line of each `LINE_TAGS` tag, in the order the docblock writes them. */
function docTagLines(node) {
  const lines = Object.fromEntries(LINE_TAGS.map((name) => [name, []]));
  for (const tag of ts.getJSDocTags(node)) {
    const name = tag.tagName.text;
    if (!LINE_TAGS.includes(name)) continue;
    lines[name].push(oneLine(ts.getTextOfJSDocComment(tag.comment) ?? ''));
  }
  return lines;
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

/** The `type X = …` declarations of one file, by name, on one line each. */
export function typeAliasesOf(source) {
  const aliases = new Map();
  for (const node of source.statements) {
    if (ts.isTypeAliasDeclaration(node)) {
      aliases.set(node.name.text, oneLine(node.type.getText()));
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
  return parseApiMembers(classNode, typeAliases).map(({ row }) => row);
}

/**
 * The same rows, each beside the class property that declares it: a host
 * binding calls the property (`uiSelected()`), whatever alias the template
 * writes.
 */
export function parseApiMembers(classNode, typeAliases = new Map()) {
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
      member: member.name.text,
      row: {
        name: alias ? alias.replace(/^['"`]|['"`]$/g, '') : member.name.text,
        apiKind: kind.toUpperCase(),
        valueType: oneLine(type),
        values: aliasValues(type, typeAliases),
        default: fallback ? oneLine(fallback.getText()) : null,
        required,
        doc: memberDoc(member),
      },
    });
  }
  return api;
}

/**
 * Every exported class of one source file that Angular knows by a selector,
 * with its index tags. A class that is not exported is not part of the
 * library's surface and is left out.
 *
 * What the reference needs from files beside this one is named, not read:
 * `templateUrl` and `styleUrls` are the paths as the decorator writes them
 * (`collect` reads them and `withReference` turns them into records).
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
    const options = decoratorOptions(node);
    const selector = optionString(options, 'selector');
    if (selector === null) continue;
    const members = parseApiMembers(node, typeAliases);
    elements.push({
      file,
      className: node.name.text,
      selector: oneLine(selector),
      tags: docTags(node),
      api: members.map(({ row }) => row),
      tagLines: docTagLines(node),
      template: inlineTemplate(options),
      templateUrl: optionString(options, 'templateUrl'),
      styleUrls: styleUrlsOf(options),
      hostAttrs: hostAttrsOf(
        optionNode(options, 'host'),
        new Map(members.map(({ member, row }) => [member, row])),
      ),
    });
  }
  return elements;
}

/**
 * One element with its reference: its slots, the custom properties it
 * offers and its host attributes, each with the sentence its docblock
 * gives it. Pure: `template` and `css` are the texts of the files the
 * element names, `namedInCode` every `--ui-*` name the library's code
 * mentions.
 */
export function withReference(
  element,
  { template = '', css = '', namedInCode = new Set() } = {},
) {
  const lines = element.tagLines ?? {};
  const selects = slotsOf(element.template ?? template);
  const slotLines = (lines.uiSlot ?? []).map((line) => slotTag(line, selects));
  const cssVarLines = (lines.uiCssVar ?? []).map(namedTag);
  const stateLines = (lines.uiState ?? []).map(namedTag);
  const wordsFor = (tagged, name) =>
    tagged.find((line) => line.name === name)?.doc ?? '';
  return {
    ...element,
    slots: selects.map((select) => ({
      select,
      doc: slotLines.find((line) => line.select === select)?.doc ?? '',
    })),
    cssVars: cssVarsOf(css, namedInCode).map((entry) => ({
      ...entry,
      doc: wordsFor(cssVarLines, entry.name),
    })),
    hostAttrs: (element.hostAttrs ?? []).map((entry) => ({
      ...entry,
      doc: wordsFor(stateLines, entry.name),
    })),
    tagged: {
      slots: slotLines.map((line) => line.select),
      cssVars: cssVarLines.map((line) => line.name),
      states: stateLines.map((line) => line.name),
    },
  };
}

/**
 * A slot that takes one of the element's own parts needs no sentence of
 * its own: the menu's `[uiMenuTrigger]` slot says what `uiMenuTrigger`
 * says. Fills those in, across every library at once.
 */
export function withPartSlots(elements) {
  const parts = elements.filter((element) => element.tags.uiPartOf);
  return elements.map((element) => {
    if (!(element.slots ?? []).some((slot) => slot.doc === '')) return element;
    const names = selectorNames(element.selector);
    const own = parts.filter((part) =>
      names.includes(part.tags.uiPartOf.replace(/`/g, '')),
    );
    return {
      ...element,
      slots: element.slots.map((slot) => {
        if (slot.doc !== '' || slot.select === '') return slot;
        const taken = selectorNames(slot.select);
        const part = own.find((candidate) =>
          selectorNames(candidate.selector).some((name) =>
            taken.includes(name),
          ),
        );
        return part ? { ...slot, doc: part.tags.uiPurpose ?? '' } : slot;
      }),
    };
  });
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

  for (const element of elements) {
    const tagged = element.tagged ?? { slots: [], cssVars: [], states: [] };
    for (const select of tagged.slots) {
      if (!(element.slots ?? []).some((slot) => slot.select === select)) {
        problems.push(
          `${where(element)}: @uiSlot names \`${select || 'default'}\`, which its template does not project`,
        );
      }
    }
    for (const name of tagged.cssVars) {
      if (!(element.cssVars ?? []).some((entry) => entry.name === name)) {
        problems.push(
          `${where(element)}: @uiCssVar names \`${name}\`, which is not a custom property this element offers (one its stylesheet reads with a fallback and never sets, or one it publishes on \`:root\`)`,
        );
      }
    }
    for (const name of tagged.states) {
      if (!(element.hostAttrs ?? []).some((entry) => entry.name === name)) {
        problems.push(
          `${where(element)}: @uiState names \`${name}\`, which its host does not stamp`,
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

/**
 * The names of the elements that do not owe their reference its words yet:
 * every element on the list of hand-written pages, and the pieces of one.
 */
export function waivedNames(legacy, elements) {
  const waived = legacyNames(legacy);
  for (const element of elements) {
    if (element.tags.uiPartOf === undefined) continue;
    const parent = elements.find((candidate) =>
      selectorNames(candidate.selector).includes(
        element.tags.uiPartOf.replace(/`/g, ''),
      ),
    );
    if (parent && waived.has(selectorNames(parent.selector)[0])) {
      waived.add(selectorNames(element.selector)[0]);
    }
  }
  return waived;
}

/**
 * Every row of the reference that has no words, one sentence each, for the
 * elements that owe them (all but `waived`). A slot that takes a piece of
 * the element already has that piece's purpose (`withPartSlots`).
 */
export function missingWords(elements, waived = new Set()) {
  const problems = [];
  const where = (element) => `${element.file} (${element.className})`;
  for (const element of elements) {
    if (waived.has(selectorNames(element.selector)[0])) continue;
    for (const row of element.api ?? []) {
      if (row.doc !== '') continue;
      problems.push(
        `${where(element)}: the ${row.apiKind.toLowerCase()} \`${row.name}\` has no description: write a doc comment above it`,
      );
    }
    for (const slot of element.slots ?? []) {
      if (slot.doc !== '') continue;
      problems.push(
        `${where(element)}: the ${slot.select === '' ? 'default slot' : `slot \`${slot.select}\``} has no description: add \`@uiSlot ${slot.select || 'default'} <what goes in it>\` to the docblock`,
      );
    }
    for (const entry of element.cssVars ?? []) {
      if (entry.doc !== '') continue;
      problems.push(
        `${where(element)}: the custom property \`${entry.name}\` has no description: add \`@uiCssVar ${entry.name} <what it changes>\` to the docblock`,
      );
    }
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
    for (const element of whole) {
      if (importFrom(library, element) === `@creativo/ui/${library.name}`) {
        continue;
      }
      lines.push(
        `${code(cell(element.selector))} has an entry of its own: import it from \`${importFrom(library, element)}\`.`,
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

/** The specifier an element is imported by; the barrel's when none is known. */
function importFrom(library, element) {
  return element.importFrom ?? `@creativo/ui/${library.name}`;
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
        importFrom: importFrom(library, element),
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
        slots: element.slots ?? [],
        cssVars: element.cssVars ?? [],
        hostAttrs: (element.hostAttrs ?? []).map((entry) => ({
          ...entry,
          doc: entry.doc ?? '',
        })),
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
 * What `git log` prints per commit: a NUL (no subject or path holds one),
 * then «date ⇥ subject» on the commit's first line. `--name-status` puts its
 * files on the lines after it.
 */
const COMMIT_FORMAT = '%x00%ad%x09%s';

/**
 * The commits of a `git log` in `COMMIT_FORMAT`, in the order git gave them.
 * A file a commit moved carries the path it had before as `from`.
 */
export function parseHistory(log) {
  return log
    .split('\0')
    .slice(1)
    .map((block) => {
      const [head, ...lines] = block.split('\n');
      const [date, ...subject] = head.split('\t');
      const files = lines
        .filter((line) => line.length > 0)
        .map((line) => {
          const [status, path, movedTo] = line.split('\t');
          return status.startsWith('R')
            ? { path: movedTo, from: path }
            : { path };
        });
      return { date, subject: subject.join('\t'), files };
    });
}

/**
 * The history of `libs/ui`, newest first, with the files each commit touched
 * and moved. Empty when git cannot answer (no repository, no history).
 *
 * `-l0` lifts git's limit on the renames it looks for: a commit that moves
 * the whole library is past the default, and git then reports a moved and
 * edited file as one deleted and one added. The buffer is set because the
 * default (1 MB) would fail a longer history, and that reads as no history.
 */
export function readHistory(root = WORKSPACE_ROOT) {
  try {
    return parseHistory(
      execFileSync(
        'git',
        [
          '-c',
          'core.quotePath=false',
          'log',
          '--find-renames',
          '-l0',
          '--name-status',
          '--date=short',
          `--format=${COMMIT_FORMAT}`,
          '--',
          'libs/ui',
        ],
        {
          cwd: root,
          encoding: 'utf8',
          maxBuffer: 256 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore'],
        },
      ),
    );
  } catch {
    return [];
  }
}

/**
 * The last commits of `history` (newest first) that touched `folder`, or one
 * of its files at a path it had before it moved there.
 *
 * It follows files, not folders: a folder that was split up (every modifier
 * once lived in one) would otherwise give each part the whole one's history.
 */
export function changesOf(history, folder, depth = CHANGELOG_DEPTH) {
  /** Where the folder's files lived, as of the commit being read. */
  const earlier = new Set();
  const changes = [];
  for (const { date, subject, files } of history) {
    if (changes.length === depth) break;
    const touched = files.filter(
      ({ path }) => path.startsWith(`${folder}/`) || earlier.has(path),
    );
    if (touched.length === 0) continue;
    changes.push({ date, subject });
    // Both passes in this order: a commit may move one file to the path
    // another one leaves.
    const moved = touched.filter(({ from }) => from !== undefined);
    for (const { path } of moved) earlier.delete(path);
    for (const { from } of moved) earlier.add(from);
  }
  return changes;
}

/**
 * The change log as a TypeScript module, before Prettier: per element file,
 * its folder's recent commits out of `history`.
 */
export function renderChangelog(libraries, history) {
  const changes = {};
  for (const library of libraries) {
    for (const element of [...library.elements].sort(byName)) {
      changes[element.file] ??= changesOf(history, dirname(element.file));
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

function sourceFilesUnder(folder) {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...sourceFilesUnder(path));
    else if (/\.html$|(?<!\.spec)\.ts$/.test(entry.name)) found.push(path);
  }
  return found;
}

/**
 * Every `--ui-*` name the code of `libs/ui` mentions (its TypeScript and
 * its templates, specs left out): a custom property an element writes
 * itself is not one a consumer sets.
 */
export function customPropertiesInCode(root = WORKSPACE_ROOT) {
  const names = new Set();
  const folder = join(root, 'libs/ui');
  if (!existsSync(folder)) return names;
  for (const file of sourceFilesUnder(folder)) {
    const text = readFileSync(file, 'utf8');
    const found = file.endsWith('.html')
      ? customPropertiesInMarkup(text)
      : customPropertiesInSource(
          ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
        );
    for (const name of found) names.add(name);
  }
  return names;
}

/** A stylesheet with the relative sheets it imports, as one text. */
export function readStylesheet(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return '';
  seen.add(file);
  const text = readFileSync(file, 'utf8');
  const imported = [
    ...text.matchAll(/@import\s+(?:url\()?\s*['"](\.[^'"]+)['"]/g),
  ].map(([, specifier]) =>
    readStylesheet(resolve(dirname(file), specifier), seen),
  );
  return [...imported, text].join('\n');
}

/**
 * The specifier an entry of a sub-library is imported by: the barrel is
 * `@creativo/ui/<library>`, an entry of its own beside it adds its name
 * (`@creativo/ui/selection-and-input/text-editor`).
 */
export function importOf(library, entry) {
  const record = uiProject(library).entries.find((item) => item.file === entry);
  if (!record)
    throw new Error('Unregistered UI entry ' + library + '/' + entry);
  return record.alias;
}

/** Reads `libs/ui` under `root` and returns its elements by sub-library. */
export function collect(root = WORKSPACE_ROOT) {
  const namedInCode = customPropertiesInCode(root);
  const libraries = LIBRARIES.map((name) => {
    const project = uiProject(name);
    const source = join(root, project.root);
    const specifiers = project.entries
      .filter((entry) => !entry.testing)
      .flatMap(({ file, alias }) => {
        const barrel = join(source, file);
        return exportedFiles(readFileSync(barrel, 'utf8')).map((specifier) => ({
          file: join(dirname(barrel), specifier + '.ts'),
          importFrom: alias,
        }));
      });
    const elements = specifiers.flatMap(({ file, importFrom }) => {
      if (
        name === 'foundations' &&
        relative(source, file) === CONTEXT_MODIFIERS
      )
        return [];
      if (!existsSync(file)) return [];
      const beside = (path) => resolve(dirname(file), path);
      return parseElements(
        readFileSync(file, 'utf8'),
        relative(root, file),
      ).map((element) =>
        withReference(
          { ...element, importFrom },
          {
            template:
              element.templateUrl !== null &&
              existsSync(beside(element.templateUrl))
                ? readFileSync(beside(element.templateUrl), 'utf8')
                : '',
            css: element.styleUrls
              .map((path) => readStylesheet(beside(path)))
              .join('\n'),
            namedInCode,
          },
        ),
      );
    });
    return { name, elements };
  });
  const described = withPartSlots(
    libraries.flatMap((library) => library.elements),
  );
  let next = 0;
  return libraries.map((library) => ({
    name: library.name,
    elements: library.elements.map(() => described[next++]),
  }));
}

export async function format(markdown, root = WORKSPACE_ROOT) {
  const target = join(root, OUTPUT);
  const options = (await prettier.resolveConfig(target)) ?? {};
  return prettier.format(markdown, { ...options, filepath: target });
}

async function main(argv) {
  const check = argv.includes('--check');
  const libraries = collect();
  const elements = libraries.flatMap((library) => library.elements);
  const problems = [
    ...validate(elements),
    ...missingWords(
      elements,
      waivedNames(readLegacy(WORKSPACE_ROOT), elements),
    ),
  ];
  if (problems.length > 0) {
    console.error(
      `ui-index: ${problems.length} problem(s) in the element tags of libs/ui:\n`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(
      '\nEvery exported element needs @uiPurpose, @uiSwiftUI and @uiAliases in',
      '\nits docblock (or @uiPartOf and @uiPurpose), and an element with a docs',
      '\nfile needs a description on every row of its reference. See the head',
      '\nof tools/ui-index/build-ui-index.mjs.',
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
      await prettier.format(renderChangelog(libraries, readHistory()), {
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
