import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BADGE_LOOKS, PROGRESS_VIEW_LOOKS } from '@creativo/ui/status';
import { BUTTON_LOOKS, MENU_LOOKS } from '@creativo/ui/menus-and-actions';
import { AVATAR_LOOKS } from '@creativo/ui/content';
import {
  CHIP_LOOKS,
  CHOICE_MENU_INSTEAD,
  CHOICE_MENU_LOOKS,
  DATE_PILL_INSTEAD,
  DATE_PILL_LOOKS,
  DATE_ROW_INSTEAD,
  SEGMENTED_CONTROL_INSTEAD,
  SEGMENTED_CONTROL_LOOKS,
  SWITCH_INSTEAD,
  TEXT_FIELD_LOOKS,
  VALUE_FIELD_LOOKS,
} from '@creativo/ui/selection-and-input';
import { SEARCH_FIELD_LOOKS } from '@creativo/ui/navigation-and-search';
import { UI_CONTEXTS, type UiContext } from '@creativo/ui/foundations';
import {
  SECTION_HEADER_LOOKS,
  LABEL_LOOKS,
  LIST_ROW_LOOKS,
} from '@creativo/ui/layout-and-organization';

import { ContextsPage } from './contexts.page';
import { SC_CONTEXT_ELEMENTS, type ScContextElement } from './context-sample';

/**
 * What each element of the second matrix prints in a cell after its
 * context, from its own table, in the order a reading prints stamps: null
 * where the table says it is not drawn.
 */
const READS: Readonly<
  Record<ScContextElement, (context: UiContext) => readonly string[] | null>
> = {
  textField: (c) => [
    TEXT_FIELD_LOOKS[c].textFieldStyle,
    TEXT_FIELD_LOOKS[c].controlSize,
  ],
  searchField: (c) => [
    SEARCH_FIELD_LOOKS[c].controlSize,
    ...(SEARCH_FIELD_LOOKS[c].fill ? ['fill'] : []),
    ...(SEARCH_FIELD_LOOKS[c].glass ? ['glass'] : []),
  ],
  unitField: (c) => [VALUE_FIELD_LOOKS[c].controlSize],
  timeField: (c) => [VALUE_FIELD_LOOKS[c].controlSize],
  switch: (c) => (SWITCH_INSTEAD[c] === null ? [] : null),
  chip: (c) => [
    ...(CHIP_LOOKS[c].tint === 'accent' ? ['accent'] : []),
    CHIP_LOOKS[c].controlSize,
  ],
  segmentedControl: (c) =>
    SEGMENTED_CONTROL_INSTEAD[c] === null
      ? [SEGMENTED_CONTROL_LOOKS[c].controlSize]
      : null,
  choiceMenu: (c) =>
    CHOICE_MENU_INSTEAD[c] === null
      ? [CHOICE_MENU_LOOKS[c].alignment, MENU_LOOKS[c].placement]
      : null,
  datePill: (c) =>
    DATE_PILL_INSTEAD[c] === null
      ? [DATE_PILL_LOOKS[c].controlSize, DATE_PILL_LOOKS[c].alignment]
      : null,
  dateRow: (c) => (DATE_ROW_INSTEAD[c] === null ? [] : null),
  menu: (c) => [MENU_LOOKS[c].placement],
};

/**
 * The page at its own route, so it finds its catalogue entry, drawn with
 * every probe's reading printed.
 */
async function render(): Promise<{
  page: HTMLElement;
  pick: (element: ScContextElement) => Promise<void>;
}> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'foundations/contexts', component: ContextsPage },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/foundations/contexts', ContextsPage);
  harness.detectChanges();
  await harness.fixture.whenStable();
  const component = harness.routeDebugElement?.componentInstance as
    ContextsPage | undefined;
  const pick = async (element: ScContextElement): Promise<void> => {
    component?.['pickElement'](element);
    harness.detectChanges();
    await harness.fixture.whenStable();
  };
  return { page: harness.routeNativeElement as HTMLElement, pick };
}

function sectionOf(page: HTMLElement, id: string): HTMLElement {
  const section = page.querySelector<HTMLElement>(`#${id}`);
  if (section === null) throw new Error(`no section #${id}`);
  return section;
}

/** Each column of the matrix, by the context it stands for. */
function columnsOf(page: HTMLElement): readonly HTMLElement[] {
  return Array.from(
    sectionOf(page, 'one-element-every-place').querySelectorAll<HTMLElement>(
      '[data-context]',
    ),
  );
}

/** What the probe of `label` in `scope` read, as the page printed it. */
function readingOf(scope: HTMLElement, label: string): string | null {
  return (
    scope.querySelector<HTMLElement>(`[data-probe="${label}"]`)?.dataset[
      'reads'
    ] ?? null
  );
}

describe('the Contexts page', () => {
  let page: HTMLElement;
  let pick: (element: ScContextElement) => Promise<void>;

  beforeEach(async () => {
    ({ page, pick } = await render());
  });

  it('is titled', () => {
    expect(page.querySelector('h1')?.textContent?.trim()).toBe('Contexts');
  });

  it('gives every context of the environment a column, in its order', () => {
    const contexts = columnsOf(page).map((column) => column.dataset['context']);
    expect([...new Set(contexts)]).toEqual([...UI_CONTEXTS]);
  });

  it.each(UI_CONTEXTS)(
    'reads %s in its own column, from the container there',
    (context) => {
      const columns = columnsOf(page).filter(
        (column) => column.dataset['context'] === context,
      );
      for (const column of columns) {
        // A trigger reads the context its menu stands in (below).
        const readings = Array.from(
          column.querySelectorAll<HTMLElement>(
            '[data-reads]:not([data-probe="trigger"])',
          ),
        ).map((reading) => reading.dataset['reads']);
        expect(readings.length).toBeGreaterThan(0);
        expect(readings).toEqual(readings.map(() => context));
      }
    },
  );

  it.each(SC_CONTEXT_ELEMENTS.map(({ id }) => id))(
    'puts %s in every place, and prints the look its table gives there',
    async (element) => {
      await pick(element);
      const cells = Array.from(
        page.querySelectorAll<HTMLElement>(
          '[data-testid="contexts-elements"] [data-context]',
        ),
      );
      expect(cells.map((cell) => cell.dataset['context'])).toEqual([
        ...UI_CONTEXTS,
      ]);
      for (const cell of cells) {
        const context = cell.dataset['context'] as UiContext;
        const expected = READS[element](context);
        const readings = Array.from(
          cell.querySelectorAll<HTMLElement>('[data-reads]'),
        );
        if (expected === null) {
          // Not drawn there: the cell says what stands instead.
          expect(readings).toHaveLength(0);
          expect(cell.textContent).toContain('Not drawn here');
          continue;
        }
        expect(readings).toHaveLength(1);
        expect(readings[0]?.querySelector('code')?.textContent?.trim()).toBe(
          [context, ...expected].join(' · '),
        );
      }
    },
  );

  it('prints the look each button stamps, read off its attributes', () => {
    const buttons = Array.from(
      page.querySelectorAll<HTMLElement>('.ui-button[data-sc-probe]'),
    );
    expect(buttons.length).toBeGreaterThan(10);
    for (const button of buttons) {
      const cell = button.closest<HTMLElement>('.sc-context-cell');
      const reading = cell?.querySelector<HTMLElement>(
        `[data-probe="${button.dataset['scProbe'] ?? ''}"]`,
      );
      const flag = (name: string, word: string): string | null =>
        button.hasAttribute(name) ? word : null;
      const look = [
        reading?.dataset['reads'] ?? null,
        button.getAttribute('data-button-style'),
        button.getAttribute('data-tint'),
        button.getAttribute('data-control-size'),
        flag('data-icon-only', 'icon-only'),
        button.getAttribute('data-role'),
        flag('data-primary-action', 'primary action'),
        flag('data-on-media', 'on media'),
      ].filter((stamp): stamp is string => stamp !== null);
      expect(button.getAttribute('data-button-style')).not.toBeNull();
      expect(reading?.querySelector('code')?.textContent?.trim()).toBe(
        look.join(' · '),
      );
    }
  });

  it('draws the one markup with each place’s look, as the button’s table says', () => {
    for (const column of columnsOf(page)) {
      const context = column.dataset['context'] as UiContext;
      const look = BUTTON_LOOKS[context];
      for (const button of Array.from(
        column.querySelectorAll<HTMLElement>(
          '.ui-button[data-sc-probe]:not([data-sc-probe="trigger"])',
        ),
      )) {
        expect(button.dataset['uiContext']).toBe(context);
        expect(button.dataset['buttonStyle']).toBe(look.buttonStyle);
        expect(button.dataset['tint'] ?? 'accent').toBe(look.tint);
        expect(button.dataset['controlSize']).toBe(look.controlSize);
      }
    }
    // Not one look everywhere: the places differ.
    const styles = new Set(
      Array.from(
        sectionOf(
          page,
          'one-element-every-place',
        ).querySelectorAll<HTMLElement>('.ui-button[data-sc-probe=""]'),
      ).map((button) => button.dataset['buttonStyle']),
    );
    expect(styles.size).toBeGreaterThan(1);
  });

  it('draws the action a place is for with the place’s primary look', () => {
    const section = sectionOf(page, 'the-action-a-place-is-for');
    const cells = Array.from(
      section.querySelectorAll<HTMLElement>('[data-context]'),
    );
    expect(cells.map((cell) => cell.dataset['context'])).toEqual([
      'content',
      'topBar',
      'floatingBar',
    ]);
    for (const cell of cells) {
      const look = BUTTON_LOOKS[cell.dataset['context'] as UiContext];
      const primary = cell.querySelector<HTMLElement>(
        '.ui-button[data-sc-probe="primary"]',
      );
      const other = cell.querySelector<HTMLElement>(
        '.ui-button[data-sc-probe="other"]',
      );
      expect(primary?.hasAttribute('data-primary-action')).toBe(true);
      expect(primary?.dataset['buttonStyle']).toBe(
        look.primaryActionButtonStyle,
      );
      expect(primary?.dataset['tint'] ?? 'accent').toBe(look.primaryActionTint);
      expect(other?.hasAttribute('data-primary-action')).toBe(false);
      expect(other?.dataset['buttonStyle']).toBe(look.buttonStyle);
    }
  });

  it('keeps a menu’s trigger in the context its menu stands in', () => {
    const [menu] = columnsOf(page).filter(
      (column) => column.dataset['context'] === 'menu',
    );
    if (menu === undefined) throw new Error('no menu column');
    expect(readingOf(menu, 'trigger')).toBe('content');
    expect(readingOf(menu, 'surface')).toBe('menu');

    const nested = sectionOf(page, 'contexts-inside-contexts');
    expect(readingOf(nested, 'trigger')).toBe('topBar');
    expect(readingOf(nested, 'surface')).toBe('menu');
  });

  describe('the badge, the avatar, the progress view and the heading', () => {
    const SECTION = 'badges-avatars-progress-and-headings';

    /** What `selector` in `scope` stamped, one entry per element. */
    const stampsOf = (scope: HTMLElement, selector: string, name: string) =>
      Array.from(
        scope.querySelectorAll<HTMLElement>(`${selector}[data-sc-probe]`),
      ).map((element) => element.getAttribute(name));

    it('reads each cell’s context, and draws each element with its table’s look there', () => {
      const cells = Array.from(
        sectionOf(page, SECTION).querySelectorAll<HTMLElement>(
          '[data-context]',
        ),
      );
      expect(cells.map((cell) => cell.dataset['context'])).toEqual([
        'content',
        'topBar',
        'card',
        'listRow',
        'menu',
      ]);
      for (const cell of cells) {
        const context = cell.dataset['context'] as UiContext;
        const readings = Array.from(
          cell.querySelectorAll<HTMLElement>('[data-reads]'),
        ).map((reading) => reading.dataset['reads']);
        expect(readings.length).toBeGreaterThan(0);
        expect(readings).toEqual(readings.map(() => context));

        for (const prominence of stampsOf(
          cell,
          '.ui-badge',
          'data-prominence',
        )) {
          expect(prominence).toBe(BADGE_LOOKS[context].prominence);
        }
        for (const tone of stampsOf(cell, '.ui-badge', 'data-tone')) {
          expect(tone).toBe(BADGE_LOOKS[context].tone);
        }
        for (const size of stampsOf(cell, '.ui-avatar', 'data-control-size')) {
          expect(size).toBe(AVATAR_LOOKS[context].controlSize);
        }
        for (const size of stampsOf(
          cell,
          '.ui-progress-view',
          'data-control-size',
        )) {
          expect(size).toBe(PROGRESS_VIEW_LOOKS[context].controlSize);
        }
        for (const prominence of stampsOf(
          cell,
          '.ui-section-header',
          'data-header-prominence',
        )) {
          expect(prominence).toBe(
            SECTION_HEADER_LOOKS[context].headerProminence,
          );
        }
      }
    });

    it('draws a list row’s count in the accent and a menu’s quiet: not one look everywhere', () => {
      const section = sectionOf(page, SECTION);
      const cell = (context: UiContext) =>
        section.querySelector<HTMLElement>(`[data-context="${context}"]`)!;
      expect(stampsOf(cell('listRow'), '.ui-badge', 'data-tone')).toEqual([
        'accent',
      ]);
      expect(stampsOf(cell('menu'), '.ui-badge', 'data-prominence')).toEqual([
        'decreased',
      ]);
      expect(stampsOf(cell('menu'), '.ui-avatar', 'data-control-size')).toEqual(
        ['small'],
      );
      expect(
        stampsOf(
          cell('content'),
          '.ui-section-header',
          'data-header-prominence',
        ),
      ).toEqual([null]);
    });

    /** The compositions of the matrix, each by what it holds. */
    const compositionHolding = (selector: string): HTMLElement => {
      const cells = Array.from(
        sectionOf(page, SECTION).querySelectorAll<HTMLElement>(
          '.sc-context-cell:not([data-context])',
        ),
      ).filter((cell) => cell.querySelector(selector) !== null);
      expect(cells).toHaveLength(1);
      return cells[0]!;
    };

    it('makes a heading the list label in a sheet’s body, which says so, where it stands', () => {
      const sheet = compositionHolding('[uiheaderprominence]');
      expect(readingOf(sheet, 'heading')).toBe('content');
      expect(
        stampsOf(sheet, '.ui-section-header', 'data-header-prominence'),
      ).toEqual(['standard']);
    });

    it('puts what a media card holds on its photograph, where the card stands', () => {
      const photo = compositionHolding('.ui-media-card');
      expect(readingOf(photo, 'badge')).toBe('content');
      expect(readingOf(photo, 'heading')).toBe('content');
      for (const selector of ['.ui-badge', '.ui-section-header']) {
        const element = photo.querySelector<HTMLElement>(
          `${selector}[data-sc-probe]`,
        );
        expect(element?.hasAttribute('data-on-media')).toBe(true);
      }
      // The reading says so too.
      expect(
        photo
          .querySelector('[data-probe="badge"] code')
          ?.textContent?.includes('on media'),
      ).toBe(true);
    });
  });

  describe('the list row', () => {
    const SECTION = 'a-row-every-place';

    it('reads each cell’s context, and draws its table’s look there: a segment in a list and a form, glass in a menu’s list', () => {
      const cells = Array.from(
        sectionOf(page, SECTION).querySelectorAll<HTMLElement>(
          '[data-context]',
        ),
      );
      expect(cells.map((cell) => cell.dataset['context'])).toEqual([
        'content',
        'card',
        'list',
        'form',
        'menu',
      ]);
      for (const cell of cells) {
        const context = cell.dataset['context'] as UiContext;
        const readings = Array.from(
          cell.querySelectorAll<HTMLElement>('[data-reads]'),
        ).map((reading) => reading.dataset['reads']);
        // A row in a menu stands in the menu's list, as in any list.
        const standsIn = context === 'menu' ? 'list' : context;
        expect(readings.length).toBeGreaterThan(0);
        expect(readings).toEqual(readings.map(() => standsIn));
        const look =
          context === 'menu'
            ? { ...LIST_ROW_LOOKS.list, background: 'glass' }
            : LIST_ROW_LOOKS[context];
        for (const row of Array.from(
          cell.querySelectorAll<HTMLElement>('.ui-list-row[data-sc-probe]'),
        )) {
          expect(row.dataset['rowBackground']).toBe(look.background);
          expect(row.dataset['rowLayout']).toBe(look.layout);
        }
      }
    });

    it('prints the look each row drew under its cell', () => {
      const list = sectionOf(page, SECTION).querySelector<HTMLElement>(
        '[data-context="list"]',
      )!;
      expect(
        list.querySelector('[data-probe="row"] code')?.textContent,
      ).toContain('segment');
    });
  });

  it('stands a row in a card, and the row’s accessory in the row', () => {
    const nested = sectionOf(page, 'contexts-inside-contexts');
    expect(readingOf(nested, 'row')).toBe('card');
    expect(readingOf(nested, 'accessory')).toBe('listRow');
  });

  it('draws the bar’s button as the glyph box its label asks for, and the content’s with its title', () => {
    for (const column of columnsOf(page)) {
      const context = column.dataset['context'] as UiContext;
      for (const button of Array.from(
        column.querySelectorAll<HTMLElement>(
          '.ui-button[data-sc-probe=""], .ui-button[data-sc-probe="surface"]',
        ),
      )) {
        const label = button.querySelector<HTMLElement>('ui-label');
        expect(label?.dataset['labelStyle']).toBe(
          LABEL_LOOKS[context].labelStyle,
        );
        expect(button.hasAttribute('data-icon-only')).toBe(
          LABEL_LOOKS[context].labelStyle === 'iconOnly',
        );
        // The title is the button's name wherever the glyph stands alone.
        expect(
          label?.querySelector('.ui-label__title')?.textContent?.trim(),
        ).toBe('Добави');
      }
    }
    const [topBar] = columnsOf(page).filter(
      (column) => column.dataset['context'] === 'topBar',
    );
    expect(
      topBar
        ?.querySelector('.ui-button[data-sc-probe=""]')
        ?.hasAttribute('data-icon-only'),
    ).toBe(true);
  });

  it('shows each label as the label’s table says where it stands, and prints it', () => {
    const section = sectionOf(page, 'a-label-every-place');
    const cells = Array.from(
      section.querySelectorAll<HTMLElement>('[data-context]'),
    );
    expect(cells.map((cell) => cell.dataset['context'])).toEqual([
      'content',
      'topBar',
      'bottomBar',
      'floatingBar',
      'listRow',
      'card',
      'alert',
    ]);
    for (const cell of cells) {
      const context = cell.dataset['context'] as UiContext;
      const style = LABEL_LOOKS[context].labelStyle;
      expect(readingOf(cell, '')).toBe(context);
      expect(
        cell
          .querySelector<HTMLElement>('[data-probe=""] code')
          ?.textContent?.trim(),
      ).toBe(`${context} · ${style}`);
      // The alert makes its label without projecting it: only its reading
      // shows.
      const label = cell.querySelector<HTMLElement>('ui-label[data-sc-probe]');
      if (context !== 'alert') expect(label?.dataset['labelStyle']).toBe(style);
    }
    // Not one style everywhere: a bar, an alert and content differ.
    expect(
      new Set(
        cells.map(
          (cell) =>
            LABEL_LOOKS[cell.dataset['context'] as UiContext].labelStyle,
        ),
      ).size,
    ).toBe(3);
  });
});
