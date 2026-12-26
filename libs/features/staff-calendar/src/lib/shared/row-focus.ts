import { ElementRef, Injector, afterNextRender, inject } from '@angular/core';

/** Hands focus on from a row about to leave; see `injectRowFocus`. */
export type RowFocus = (controls: string) => void;

/**
 * A ROW THAT LEAVES WITH FOCUS INSIDE IT hands focus on, never down to the
 * page (WCAG 2.4.3): once it is gone, to a control of the row that took its
 * place, as VoiceOver moves on to the next row when a List deletes one. A
 * row removed by its «−» and one removed by its swipe action both arrive
 * here with focus inside: the swipe action hands focus back to its row as
 * the row closes, before the removal runs.
 *
 * A plain function made in a field initialiser — Angular's `inject*` idiom.
 * Call what it returns BEFORE the removal, with the test-id PREFIXES of the
 * controls to look for, space-separated, in the order to try them. The row
 * is the list item that holds focus now. After the next render, if that row
 * is gone, the rows from its old place on are searched, each for the first
 * prefix it holds a control for: the next row's «−», say, and the list's
 * add row after the last one. Nothing happens when focus is in no row, or
 * when the row stayed (a tap that never focused the row it removed).
 */
export function injectRowFocus(): RowFocus {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  return (controls) => {
    const row = host.ownerDocument.activeElement?.closest('li');
    const list = row?.parentElement;
    if (!row || !list || !host.contains(row)) return;
    const at = Array.from(list.children).indexOf(row);
    afterNextRender(
      () => {
        if (row.isConnected) return;
        for (const next of Array.from(list.children).slice(at)) {
          for (const prefix of controls.split(' ')) {
            const control = next.querySelector<HTMLElement>(
              `[data-testid^="${prefix}"]`,
            );
            if (control !== null) {
              control.focus();
              return;
            }
          }
        }
      },
      { injector },
    );
  };
}
