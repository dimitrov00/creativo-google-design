import { Injectable, computed, signal } from '@angular/core';
import type { UiChange, UiElementDoc } from './ui-element-doc';

/**
 * The generated element records, loaded on demand: they are some 200 kB of
 * text nobody needs to paint the shell, so they arrive as their own chunk
 * and every reader (the search, a page's header, the reference) waits on
 * the same signal.
 */
/** One change, and every element it touched. */
export interface UiTimelineEntry extends UiChange {
  readonly elements: readonly UiElementDoc[];
}

@Injectable({ providedIn: 'root' })
export class ElementDocs {
  private readonly loaded = signal<readonly UiElementDoc[]>([]);

  readonly elements = this.loaded.asReadonly();
  readonly ready = computed(() => this.loaded().length > 0);

  private readonly byName = computed(() => {
    const index = new Map<string, UiElementDoc>();
    for (const element of this.loaded()) {
      for (const name of element.names) index.set(name, element);
    }
    return index;
  });

  private readonly history = signal<
    Readonly<Record<string, readonly UiChange[]>>
  >({});

  constructor() {
    void import('./ui-elements.generated').then((module) =>
      this.loaded.set(module.UI_ELEMENTS),
    );
    void import('./ui-changelog.generated').then((module) =>
      this.history.set(module.UI_CHANGELOG),
    );
  }

  /**
   * Every change in the history, newest first, each with the elements it
   * touched: the site's «What's new».
   */
  readonly timeline = computed<readonly UiTimelineEntry[]>(() => {
    const byFile = new Map(
      this.loaded().map((element) => [element.file, element] as const),
    );
    const entries = new Map<
      string,
      UiTimelineEntry & { elements: UiElementDoc[] }
    >();
    for (const [file, changes] of Object.entries(this.history())) {
      const element = byFile.get(file);
      if (element === undefined) continue;
      for (const change of changes) {
        const key = `${change.date} ${change.subject}`;
        const entry = entries.get(key);
        if (entry === undefined) {
          entries.set(key, { ...change, elements: [element] });
        } else if (!entry.elements.includes(element)) {
          entry.elements.push(element);
        }
      }
    }
    return [...entries.values()].sort((a, b) => b.date.localeCompare(a.date));
  });

  /** The recent commits to an element's folder, newest first. */
  changesOf(element: UiElementDoc): readonly UiChange[] {
    return this.history()[element.file] ?? [];
  }

  /**
   * The elements a sentence names in backticks, in the order it names them:
   * how an element's «not this when» note becomes its page's «Related».
   */
  namedIn(sentence: string): readonly UiElementDoc[] {
    const found: UiElementDoc[] = [];
    for (const [, name] of sentence.matchAll(/`([^`]+)`/g)) {
      const element = name === undefined ? null : this.find(name);
      if (element !== null && !found.includes(element)) found.push(element);
    }
    return found;
  }

  find(name: string): UiElementDoc | null {
    return this.byName().get(name) ?? null;
  }

  /** The pieces that only exist inside `name` (a menu's items). */
  partsOf(name: string): readonly UiElementDoc[] {
    return this.loaded().filter((element) => element.partOf === name);
  }
}
