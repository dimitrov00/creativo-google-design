import { SEARCH_FIELD_LOOKS } from '@creativo/ui/navigation-and-search';
import { contextTableOf, type ScContextLooks } from './context-table';

/** A row's cells as the table prints them, by its context. */
const cellsOf = (
  table: ReturnType<typeof contextTableOf>,
  context: string,
): readonly (string | undefined)[] =>
  (table.rows.find((row) => row.name === context)?.cells ?? []).map(
    (cell) => (cell as { code?: string }).code,
  );

describe('contextTableOf', () => {
  it('says a flag that is set by its name, and one that is not by nothing', () => {
    const table = contextTableOf(SEARCH_FIELD_LOOKS);
    expect(table.columns).toEqual(['Context', 'Look', 'Size']);
    // «true · true» would name neither the fill nor the glass.
    expect(cellsOf(table, 'floatingBar')).toEqual(['fill · glass', 'large']);
    // A place that sets no flag shows a dash: the cell is empty.
    expect(cellsOf(table, 'content')).toEqual([undefined, 'regular']);
  });

  it('names one flag alone when only it is set', () => {
    const looks = {
      content: { fill: false, glass: true },
    } as unknown as ScContextLooks;
    expect(cellsOf(contextTableOf(looks), 'content')).toEqual(['glass']);
  });

  it('prints a value as it is, and `null` as the page’s word for none', () => {
    const looks = {
      content: { headerStyle: null, controlSize: 'small' },
      list: { headerStyle: 'grouped', controlSize: 'regular' },
    } as unknown as ScContextLooks;
    const table = contextTableOf(looks, 'trio');
    expect(cellsOf(table, 'content')).toEqual(['trio', 'small']);
    expect(cellsOf(table, 'list')).toEqual(['grouped', 'regular']);
    // Unset, the word for none is a dash: an empty cell.
    expect(cellsOf(contextTableOf(looks), 'content')).toEqual([
      undefined,
      'small',
    ]);
  });
});
