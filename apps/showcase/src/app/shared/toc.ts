import {
  DestroyRef,
  Injectable,
  type Signal,
  computed,
  inject,
  signal,
} from '@angular/core';

export interface ScTocItem {
  /** The section's element id, which is also its URL fragment. */
  readonly id: Signal<string>;
  readonly title: Signal<string>;
}

/**
 * The sections of one page, in the order they were made. `sc-page` provides
 * it, every `sc-section` under that page adds itself, and the page's «On
 * this page» rail reads the list.
 */
@Injectable()
export class ScToc {
  /** The route of the page these sections are on: `/controls/button`. */
  readonly route = signal('');

  private readonly list = signal<readonly ScTocItem[]>([]);
  /** The sections whose titles are known, in template order. */
  readonly items = computed(() =>
    this.list().filter((item) => item.id() !== ''),
  );

  add(item: ScTocItem): void {
    this.list.update((items) => [...items, item]);
  }

  remove(item: ScTocItem): void {
    this.list.update((items) => items.filter((other) => other !== item));
  }
}

/**
 * Lists a section in its page's rail, from the section's constructor: the
 * rail then keeps the order the template was written in. A constructor runs
 * before its required inputs are bound, so the entry reads empty until the
 * returned function is called (from `ngOnInit`), and the rail skips it
 * until then.
 */
export function listInToc(
  id: Signal<string>,
  title: Signal<string>,
): () => void {
  const toc = inject(ScToc, { optional: true });
  if (toc === null) return () => undefined;
  const bound = signal(false);
  const item: ScTocItem = {
    id: computed(() => (bound() ? id() : '')),
    title: computed(() => (bound() ? title() : '')),
  };
  toc.add(item);
  inject(DestroyRef).onDestroy(() => toc.remove(item));
  return () => bound.set(true);
}

/** A heading as a URL fragment: «Style × Size» reads `style-size`. */
export function anchorOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The room kept around a link that a list is scrolled to. */
const IN_VIEW_MARGIN = 24;

/**
 * Where a list that scrolls in its own box (the page's «On this page»
 * rail, the site's navigation) scrolls to so the link of where the reader
 * is stands inside it, with room to spare: from the box and the link (both
 * in the window's coordinates) and the box's `scrollTop` now. A link
 * already in view leaves the box where the reader put it, so a row clicked
 * in a scrolled list stays under the pointer. A link out of view that the
 * box can show from its head brings the head back; any other is scrolled
 * to by the least. Only the box scrolls, never the page around it.
 */
export function keptInView(
  box: { readonly top: number; readonly bottom: number },
  link: { readonly top: number; readonly bottom: number },
  scrollTop: number,
): number {
  const above = link.top < box.top + IN_VIEW_MARGIN;
  const below = link.bottom > box.bottom - IN_VIEW_MARGIN;
  if (!above && !below) return scrollTop;
  const fromHead = link.bottom - box.top + scrollTop;
  if (fromHead <= box.bottom - box.top - IN_VIEW_MARGIN) return 0;
  if (above) {
    return Math.max(0, scrollTop - (box.top + IN_VIEW_MARGIN - link.top));
  }
  return scrollTop + (link.bottom - (box.bottom - IN_VIEW_MARGIN));
}
