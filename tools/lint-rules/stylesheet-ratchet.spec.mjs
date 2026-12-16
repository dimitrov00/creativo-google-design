import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ratchetProblems } from './stylesheet-ratchet.mjs';

/**
 * `stylesheet-ratchet.mjs --check`: the list stays exact (no sheet that is
 * gone, no selector a sheet no longer has, no reaching selector left off it)
 * and never grows past the base branch's. Each case is a small workspace of
 * its own, a git repository, as the check lists sheets through git.
 */

const ROW = 'libs/ui/patterns/src/lib/list-row/list-row.css';
const BAG = 'libs/features/client/booking/src/lib/bag-sheet/bag.css';
/** The icon's own sheet: without it the row's sheet, the one sheet naming
 *  `ui-icon`, would count as the icon's home. */
const ICON = 'libs/ui/icons/src/lib/icon/icon.css';

let root;

function workspace(files) {
  root = mkdtempSync(join(tmpdir(), 'stylesheet-ratchet-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  execFileSync('git', ['init', '-q'], { cwd: root });
  return root;
}

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

const list = (designSystem = {}, features = {}) => ({ designSystem, features });

describe('stylesheet-ratchet --check', () => {
  it('passes an exact list that has not grown', () => {
    const at = workspace({
      [ICON]: '.ui-icon { color: inherit; }\n',
      [ROW]: '.ui-list-row .ui-icon { color: red; }\n',
      [BAG]: '.bag .ui-button { color: red; }\n',
    });
    const ratchet = list(
      { [ROW]: ['.ui-list-row .ui-icon'] },
      { [BAG]: ['.bag .ui-button'] },
    );
    expect(ratchetProblems(ratchet, ratchet, at)).toEqual([]);
  });

  it('fails a listed sheet that is gone', () => {
    const at = workspace({ [ROW]: '.ui-list-row { color: red; }\n' });
    const problems = ratchetProblems(
      list({}, { [BAG]: ['.bag .ui-button'] }),
      null,
      at,
    );
    expect(problems).toEqual([`features: ${BAG} is gone: delete its entry.`]);
  });

  it('fails a listed selector its sheet no longer has', () => {
    const at = workspace({ [BAG]: '.bag { color: red; }\n' });
    const problems = ratchetProblems(
      list({}, { [BAG]: ['.bag .ui-button'] }),
      null,
      at,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('no longer has ".bag .ui-button"');
  });

  it('fails a reaching selector that is not listed', () => {
    const at = workspace({ [BAG]: '.bag [uiprimaryaction] { margin: 0; }\n' });
    const problems = ratchetProblems(list(), null, at);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(
      'reaches [uiprimaryaction] and is not listed',
    );
  });

  it('fails an entry the base list did not have: the list grew', () => {
    const at = workspace({
      [BAG]: '.bag .ui-button { color: red; }\n.bag .ui-icon { color: red; }\n',
    });
    const now = list({}, { [BAG]: ['.bag .ui-button', '.bag .ui-icon'] });
    const base = list({}, { [BAG]: ['.bag .ui-button'] });
    expect(ratchetProblems(now, base, at)).toEqual([
      `features: ${BAG} lists ".bag .ui-icon", which the base branch's list did not: the list only shrinks.`,
    ]);
  });

  it('lets the list shrink', () => {
    const at = workspace({ [BAG]: '.bag .ui-button { color: red; }\n' });
    const now = list({}, { [BAG]: ['.bag .ui-button'] });
    const base = list({}, { [BAG]: ['.bag .ui-button', '.bag .ui-icon'] });
    expect(ratchetProblems(now, base, at)).toEqual([]);
  });
});
