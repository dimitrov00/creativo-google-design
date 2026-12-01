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
