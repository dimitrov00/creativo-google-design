#!/usr/bin/env node
/**
 * The showcase's demo sources — for every `<sc-demo>` on every page, the
 * markup that drew it, so the page can offer «Preview | Code» without anyone
 * writing a snippet by hand (a hand-written one drifts from the demo above
 * it the first time the demo changes).
 *
 *   node tools/ui-index/build-demo-sources.mjs           # write the table
 *   node tools/ui-index/build-demo-sources.mjs --check   # exit 1 when it is stale
 *
 * What is taken: the demo's own content, as written in the page's template.
 * What is left out: the showcase's scaffolding around a sample, which is
 * not part of using the element — the `scAbout` text, the `sc-figure` /
 * `sc-figures` wrappers and every caption (`scCaption`). A demo written as
 * a loop shows its loop.
 *
 * Keys are `<route>#<anchor>`: the page's route (its folder under
 * `pages/`) and the demo's fragment, which `sc-demo` makes from its title
 * the same way (`anchorOf`, below, mirrors `shared/toc.ts`).
 *
 * A page written from a docs file (`build-element-docs.mjs`) has no
 * template of its own: each of its examples is a component, and the
 * example's inline template is the markup, less the same scaffolding. Its
 * key is the docs file's `path` and the example's `id`.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';
import {
  exampleClassName,
  examplesFolder,
  libraryOf,
  loadPages,
  parseExample,
  slugOf,
} from './build-element-docs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = resolve(here, '..', '..');
export const PAGES = 'apps/showcase/src/app/pages';
export const OUTPUT = 'apps/showcase/src/app/catalog/demo-sources.generated.ts';

/** A heading as a URL fragment — the same rule as `shared/toc.ts`. */
export function anchorOf(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Removes the common leading indent and the blank lines at both ends. */
export function dedent(text) {
  const lines = text.replace(/\t/g, '  ').split('\n');
  while (lines.length > 0 && lines[0].trim() === '') lines.shift();
  while (lines.length > 0 && lines.at(-1).trim() === '') lines.pop();
  const indent = Math.min(
    ...lines
      .filter((line) => line.trim() !== '')
      .map((line) => line.match(/^ */)[0].length),
  );
  return lines
    .map((line) => line.slice(Number.isFinite(indent) ? indent : 0))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

/**
 * A demo's content without the showcase's scaffolding: what someone would
 * write to get the same element on their own page.
 */
export function withoutScaffolding(inner) {
  return (
    inner
      // The words about the demo.
      .replace(/<ng-container\s+scAbout>[\s\S]*?<\/ng-container>/g, '')
      // Captions: the showcase's labels under a sample.
      .replace(/<(p|li|span)\b[^>]*\bscCaption\b[^>]*>[\s\S]*?<\/\1>/g, '')
      // Figure wrappers: their content is the sample.
      .replace(/<sc-figures?\b[^>]*>/g, '')
      .replace(/<\/sc-figures?>/g, '')
  );
}

/** Every `<sc-demo>` of one template, by its fragment. */
export function demosOf(template) {
  const demos = [];
  const pattern = /<sc-demo\b([^>]*)>([\s\S]*?)<\/sc-demo>/g;
  for (const [, attributes, inner] of template.matchAll(pattern)) {
    const title = attributes.match(/\bscTitle="([^"]*)"/)?.[1];
    // A bound title cannot be read here; such a demo simply offers no code.
    if (title === undefined) continue;
    const source = dedent(withoutScaffolding(inner));
    if (source.trim() === '') continue;
    demos.push({ anchor: anchorOf(title), source });
  }
  return demos;
}

function templatesUnder(folder) {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...templatesUnder(path));
    else if (entry.name.endsWith('.page.html')) found.push(path);
  }
  return found.sort();
}

/** The route a page's template is served at: its folder under `pages/`. */
export function routeOf(file, pagesRoot) {
  const parts = relative(pagesRoot, dirname(file)).split(sep);
  if (parts[0] === 'components')
    return ['/controls', ...parts.slice(2)].join('/');
  return `/${parts.join('/')}`;
}

/**
 * Lays a snippet out afresh. Taking the wrappers off leaves their children
 * a level too deep and a blank line where each wrapper stood; Prettier's
 * Angular parser sets the snippet as it would any template. A snippet it
 * cannot parse is kept as it was.
 */
export async function tidy(source) {
  try {
    const formatted = await prettier.format(source, {
      parser: 'angular',
      printWidth: 80,
    });
    return formatted.trim();
  } catch {
    return source;
  }
}

/** An example's markup as a reader would write it: its inline template. */
export function exampleSource(template) {
  return dedent(withoutScaffolding(template));
}

/**
 * The examples of every page written from a docs file under `root`, as
 * `<path>#<id>` → source. A docs file or an example that cannot be read
 * offers no code here; `build-element-docs.mjs` is what reports it.
 */
export async function exampleSources(root = WORKSPACE_ROOT) {
  const sources = {};
  for (const { file, docs } of await loadPages(root)) {
    if (docs === null || typeof docs.path !== 'string') continue;
    const slug = slugOf(docs.path);
    const folder = join(root, examplesFolder(libraryOf(file), slug));
    for (const example of Array.isArray(docs.examples) ? docs.examples : []) {
      const path = join(folder, `${example.id}.example.ts`);
      if (!existsSync(path)) continue;
      const component = parseExample(
        readFileSync(path, 'utf8'),
        path,
      ).components.find(
        (candidate) =>
          candidate.className === exampleClassName(slug, example.id),
      );
      const source = exampleSource(component?.template ?? '');
      if (source.trim() === '') continue;
      sources[`${docs.path}#${example.id}`] = await tidy(source);
    }
  }
  return sources;
}

/**
 * Reads every page under `root` and returns `<route>#<anchor>` → source:
 * the hand-written pages' demos, then the examples of the generated pages.
 */
export async function collect(root = WORKSPACE_ROOT) {
  const pagesRoot = join(root, PAGES);
  const sources = {};
  for (const file of templatesUnder(pagesRoot)) {
    const route = routeOf(file, pagesRoot);
    for (const demo of demosOf(readFileSync(file, 'utf8'))) {
      sources[`${route}#${demo.anchor}`] = await tidy(demo.source);
    }
  }
  return { ...sources, ...(await exampleSources(root)) };
}

export async function render(sources, root = WORKSPACE_ROOT) {
  const target = join(root, OUTPUT);
  const options = (await prettier.resolveConfig(target)) ?? {};
  return prettier.format(
    [
      '// GENERATED by tools/ui-index/build-demo-sources.mjs from the page',
      '// templates and the examples. Do not edit: change the demo and run',
      '// `pnpm showcase:code`.',
      '',
      `export const DEMO_SOURCES: Readonly<Record<string, string>> = ${JSON.stringify(sources, null, 2)};`,
      '',
    ].join('\n'),
    { ...options, filepath: target },
  );
}

async function main(argv) {
  const sources = await collect();
  const text = await render(sources);
  const target = join(WORKSPACE_ROOT, OUTPUT);
  if (!argv.includes('--check')) {
    writeFileSync(target, text);
    console.log(
      `demo-sources: wrote ${OUTPUT} (${Object.keys(sources).length} demos)`,
    );
    return 0;
  }
  const committed = existsSync(target) ? readFileSync(target, 'utf8') : '';
  if (committed !== text) {
    console.error(
      `demo-sources: ${OUTPUT} is out of date with the page templates and the examples. Run \`pnpm showcase:code\` and commit the result.`,
    );
    return 1;
  }
  console.log(`demo-sources: ${OUTPUT} is up to date`);
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = await main(process.argv.slice(2));
}
