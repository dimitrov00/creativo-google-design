import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UI_CONTEXTS, type UiContext } from '@creativo/ui/environment';
import { ContextsPage } from './contexts.page';

/**
 * The contexts no design-system container gives yet: their column says so
 * and holds no probe. `form[uiForm]` arrives in Phase 6
 * (docs/designs/contextual-styling.md § 6); when it does, its column takes
 * a probe and leaves this list.
 */
const WITHOUT_CONTAINER: readonly UiContext[] = ['form'];

/**
 * The page at its own route, so it finds its catalogue entry, drawn with
 * every probe's reading printed.
 */
async function render(): Promise<HTMLElement> {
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
  return harness.routeNativeElement as HTMLElement;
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

  beforeEach(async () => {
    page = await render();
  });

  it('is titled', () => {
    expect(page.querySelector('h1')?.textContent?.trim()).toBe('Contexts');
  });

  it('gives every context of the environment a column, in its order', () => {
    const contexts = columnsOf(page).map((column) => column.dataset['context']);
    expect([...new Set(contexts)]).toEqual([...UI_CONTEXTS]);
  });

  it.each(
    UI_CONTEXTS.filter((context) => !WITHOUT_CONTAINER.includes(context)),
  )('reads %s in its own column, from the container there', (context) => {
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
  });

  it.each(WITHOUT_CONTAINER)('says %s has no container yet', (context) => {
    const column = columnsOf(page).find(
      (candidate) => candidate.dataset['context'] === context,
    );
    expect(column?.querySelectorAll('[data-reads]').length).toBe(0);
  });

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
      ].filter((stamp): stamp is string => stamp !== null);
      expect(button.getAttribute('data-button-style')).not.toBeNull();
      expect(reading?.querySelector('code')?.textContent?.trim()).toBe(
        look.join(' · '),
      );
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

  it('stands a row in a card, and the row’s accessory in the row', () => {
    const nested = sectionOf(page, 'contexts-inside-contexts');
    expect(readingOf(nested, 'row')).toBe('card');
    expect(readingOf(nested, 'accessory')).toBe('listRow');
  });
});
