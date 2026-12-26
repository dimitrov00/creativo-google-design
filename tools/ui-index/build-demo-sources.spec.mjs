import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  OUTPUT,
  WORKSPACE_ROOT,
  anchorOf,
  collect,
  dedent,
  demosOf,
  exampleSource,
  exampleSources,
  render,
  routeOf,
  tidy,
  withoutScaffolding,
} from './build-demo-sources.mjs';

const PAGE = `
<sc-page scTitle="Chip">
  <sc-demo scTitle="Selected × Size">
    <ng-container scAbout>
      Both states across the <code>ladder</code>.
    </ng-container>
    <sc-figures class="chip__figures">
      @for (size of sizes; track size) {
        <sc-figure [scCaption]="'Selected, ' + size" scCode="x">
          <button uiChip [uiSelected]="true" [uiControlSize]="size">
            Chip
          </button>
        </sc-figure>
      }
    </sc-figures>
  </sc-demo>

  <sc-demo scTitle="Live filter row">
    <button uiChip (click)="toggle()">Fade</button>
    <p scCaption scLive>selected: {{ picked() }}</p>
  </sc-demo>

  <sc-demo [scTitle]="bound">
    <span>never read</span>
  </sc-demo>
</sc-page>
`;

describe('build-demo-sources', () => {
  it('makes a fragment from a title the way the page does', () => {
    expect(anchorOf('Selected × Size')).toBe('selected-size');
    expect(anchorOf('  Loading · disabled  ')).toBe('loading-disabled');
  });

  it('dedents to the shallowest line and trims the ends', () => {
    expect(dedent('\n      <a>\n        <b />\n      </a>\n\n')).toBe(
      '<a>\n  <b />\n</a>',
    );
  });

  it('drops the about text, the captions and the figure wrappers, and keeps the sample', () => {
    const [first] = demosOf(PAGE);
    expect(first.anchor).toBe('selected-size');
    expect(first.source).not.toMatch(/scAbout|sc-figure|scCaption|ladder/);
    expect(first.source).toContain('@for (size of sizes; track size) {');
    expect(first.source).toContain(
      '<button uiChip [uiSelected]="true" [uiControlSize]="size">',
    );
  });

  it('drops a caption paragraph, live or not', () => {
    const [, second] = demosOf(PAGE);
    expect(second.source).toBe(
      '<button uiChip (click)="toggle()">Fade</button>',
    );
    expect(withoutScaffolding('<p scCaption>x</p><i></i>')).toBe('<i></i>');
  });

  it('lays the snippet out afresh once the wrappers are gone', async () => {
    const [first] = demosOf(PAGE);
    expect(await tidy(first.source)).toBe(
      [
        '@for (size of sizes; track size) {',
        '  <button uiChip [uiSelected]="true" [uiControlSize]="size">Chip</button>',
        '}',
      ].join('\n'),
    );
    expect(await tidy('<a><b')).toBe('<a><b');
  });

  it('skips a demo whose title is bound', () => {
    expect(demosOf(PAGE).map((demo) => demo.anchor)).toEqual([
      'selected-size',
      'live-filter-row',
    ]);
  });

  it('reads a page route off its folder', () => {
    expect(
      routeOf('/x/pages/components/status/chip/chip.page.html', '/x/pages'),
    ).toBe('/controls/chip');
    expect(routeOf('/x/pages/tokens/tokens.page.html', '/x/pages')).toBe(
      '/tokens',
    );
  });
});

describe('build-demo-sources: the examples of a page written from a docs file', () => {
  it("reads an example's markup off its inline template, less the captions", () => {
    expect(
      exampleSource(`
    <sc-figures class="grid">
      <sc-figure scCaption="Bordered">
        <button uiButton>Book</button>
      </sc-figure>
    </sc-figures>
    <p scCaption scLive>pressed: {{ count() }}</p>
  `),
    ).toBe('<button uiButton>Book</button>');
  });

  it('keys each example by its page path and its id', async () => {
    const sources = await exampleSources();
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(18);
    expect(sources['/controls/button#usage']).toContain('uiButton');
    for (const key of Object.keys(sources)) {
      expect(key).toMatch(/^\/[a-z0-9-]+\/[a-z0-9-]+#[a-z0-9-]+$/);
    }
  });
});

describe('the committed demo sources', () => {
  it('are up to date with the page templates and the examples', async () => {
    const committed = readFileSync(join(WORKSPACE_ROOT, OUTPUT), 'utf8');
    expect(await render(await collect())).toBe(committed);
  });
});
