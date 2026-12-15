import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../assets/i18n/en.json';

/**
 * Catalogue coverage: every key the app names as a literal is in the
 * catalogue, as a string. A key that is not renders as its raw path —
 * `booking.confirmed.done` stood under «You're booked!» — and the parity
 * spec beside this one cannot see it, since it is missing from both
 * languages alike. Parity then carries the English answer to Bulgarian.
 *
 * It reads the same sources the app is built from: `libs/**` and
 * `apps/web/src/**` (the `test` inputs in this project's `project.json`
 * name them, so a cached pass is never replayed over a changed template).
 * A key built at run time (`'staff.day.visitCount.' + form`) is out of its
 * sight; so is a feature's own `t` helper over a prefix, which is why only
 * templates may call `t`.
 */

const WORKSPACE = resolve(__dirname, '../../../../..');
const ROOTS = ['libs', 'apps/web/src'];
const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.angular', 'testing']);
const SKIPPED_FILE = /\.(?:spec|type-spec|spec-support)\.ts$/;

/*
 * A literal key is `'([\w.-]+)'` in each pattern: dotted, one quantifier,
 * its empty segments refused after the match (`isKey`).
 */
/** A template's `t('…')` (the `*transloco="let t"` variable) and pipe. */
const IN_TEMPLATE = [
  /\bt\(\s*'([\w.-]+)'\s*[,)]/g,
  /'([\w.-]+)'\s*\|\s*transloco\b/g,
];
/** Code's `transloco.translate('…')` / `selectTranslate('…')`. */
const IN_CODE = [/\b(?:translate|selectTranslate)\(\s*'([\w.-]+)'\s*[,)]/g];
const INLINE_TEMPLATE = /template:\s*`([^`]*)`/g;

const isKey = (key: string): boolean =>
  key.includes('.') &&
  !key.startsWith('.') &&
  !key.endsWith('.') &&
  !key.includes('..');

/**
 * Comments hold examples (`* [uiLabel]="t('careers.empty.title')"`), never
 * calls. Only comments that open a line: a `/*` inside a string (`'media/**'`)
 * is not one.
 */
const withoutTsComments = (source: string): string =>
  source.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const withoutHtmlComments = (source: string): string =>
  source.replace(/<!--[\s\S]*?-->/g, '');

function sourceFiles(dir: string, out: string[] = []): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- this workspace's own folders, found by listing it.
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name))
        sourceFiles(join(dir, entry.name), out);
    } else if (
      /\.(?:ts|html)$/.test(entry.name) &&
      !SKIPPED_FILE.test(entry.name)
    ) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

interface KeyUse {
  readonly key: string;
  readonly file: string;
}

/** Every literal key one file names, from its template and from its code. */
function keyUsesIn(file: string, source: string): KeyUse[] {
  const chunks: [string, readonly RegExp[]][] = [];
  if (file.endsWith('.html')) {
    chunks.push([withoutHtmlComments(source), IN_TEMPLATE]);
  } else {
    const code = withoutTsComments(source);
    chunks.push([code, IN_CODE]);
    for (const inline of code.matchAll(INLINE_TEMPLATE)) {
      chunks.push([withoutHtmlComments(inline[1] ?? ''), IN_TEMPLATE]);
    }
  }
  const uses: KeyUse[] = [];
  for (const [text, patterns] of chunks) {
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const key = match[1] ?? '';
        if (isKey(key)) uses.push({ key, file });
      }
    }
  }
  return uses;
}

function valueAt(catalogue: unknown, key: string): unknown {
  let node = catalogue;
  for (const segment of key.split('.')) {
    if (
      node === null ||
      typeof node !== 'object' ||
      !Object.hasOwn(node, segment)
    ) {
      return undefined;
    }
    // eslint-disable-next-line security/detect-object-injection -- an own key, checked just above.
    node = (node as Record<string, unknown>)[segment];
  }
  return node;
}

describe('catalogue coverage', () => {
  it('reads a template call, a pipe, a code call and an inline template, and skips comments', () => {
    expect(
      keyUsesIn(
        'a.html',
        `{{ t('a.b', { n }) }} {{ 'c.d' | transloco }} <!-- {{ t('x.y') }} -->`,
      ).map((use) => use.key),
    ).toEqual(['a.b', 'c.d']);
    expect(
      keyUsesIn(
        'a.ts',
        "/** t('x.y') */\nthis.transloco.translate('e.f');\n// translate('x.z')\n@Component({ template: `{{ t('g.h') }}` })",
      ).map((use) => use.key),
    ).toEqual(['e.f', 'g.h']);
    expect(
      keyUsesIn('a.html', `{{ t('a.' + form) }} {{ t('plain') }}`),
    ).toEqual([]);
  });

  it('finds every literal key the app names in the catalogue, as words', () => {
    const uses = ROOTS.flatMap((root) =>
      sourceFiles(join(WORKSPACE, root)),
    ).flatMap((file) =>
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- this workspace's own files, found by listing it.
      keyUsesIn(file, readFileSync(file, 'utf8')),
    );
    // A floor, so a scan that silently stops matching cannot pass.
    expect(uses.length).toBeGreaterThan(1000);

    const missing = uses
      .filter(({ key }) => typeof valueAt(en, key) !== 'string')
      .map(({ key, file }) => `${key}  (${relative(WORKSPACE, file)})`);
    expect([...new Set(missing)]).toEqual([]);
  });
});
