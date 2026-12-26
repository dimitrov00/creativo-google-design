import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import { UiNotice } from '@creativo/ui/presentation';
import {
  chapterPath,
  pathOfElement,
  placeOf,
} from '@creativo/showcase/catalog/navigation';
import { ElementDocs } from '@creativo/showcase/catalog/element-docs.service';
import type {
  UiChange,
  UiElementDoc,
} from '@creativo/showcase/catalog/ui-element-doc';
import { ScApiTable } from './api-table';
import { ScCode } from './code';
import { ScInline } from './inline';
import {
  type ScReferenceSheet,
  ScReferenceTable,
  referenceSheets,
} from './reference-table';
import { ScSection } from './section';
import { ScToc, keptInView } from './toc';

/** How far under the bar a heading counts as the one being read. */
const READING_LINE = 140;

/**
 * The page frame — one shared shape for every showcase page: a breadcrumb,
 * the title, the projected lede ([scLede]), the elements the page documents,
 * the page's own sections (default projection), then what the catalogue
 * knows without being told: each element's facts and API table, and the
 * previous and next page. An «On this page» rail follows the reader.
 *
 * A page says nothing about where it lives: its route finds its entry in
 * `navigation.ts`, and the entry names its elements.
 */
@Component({
  selector: 'sc-page',
  imports: [
    RouterLink,
    ScApiTable,
    ScCode,
    ScInline,
    ScReferenceTable,
    ScSection,
    UiForegroundStyleDirective,
    UiIcon,
    UiInteractiveDirective,
    UiNotice,
    UiStack,
    UiTextDirective,
  ],
  providers: [ScToc],
  templateUrl: './page.html',
  styleUrl: './page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScPage {
  readonly scTitle = input.required<string>();
  /**
   * The elements to document, for a page the catalogue does not list (a
   * reference entry). A listed page takes them from its catalogue entry.
   */
  readonly scElements = input<readonly string[] | null>(null);
  /** The page in one sentence, when the catalogue has no line for it. */
  readonly scAbstract = input<string | null>(null);
  /** The line over the title, for a page the catalogue does not list. */
  readonly scEyebrow = input<string | null>(null);
  /** A wide page (an index of tiles) has no reading column and no rail. */
  readonly scWide = input(false);

  protected readonly toc = inject(ScToc);
  private readonly docs = inject(ElementDocs);
  private readonly document = inject(DOCUMENT);

  private readonly path =
    '/' +
    inject(ActivatedRoute)
      .snapshot.pathFromRoot.flatMap((route) => route.url)
      .map((segment) => segment.path)
      .join('/');

  protected readonly place = placeOf(this.path);
  protected readonly chapterPath = chapterPath;

  protected readonly elements = computed<readonly UiElementDoc[]>(() => {
    const names = this.scElements() ?? this.place?.entry.elements ?? [];
    return names
      .map((name) => this.docs.find(name))
      .filter((doc): doc is UiElementDoc => doc !== null);
  });

  /** The element the page is first about: its facts stand in the rail. */
  protected readonly primary = computed(() => this.elements()[0] ?? null);

  /**
   * The page in one sentence, set large under the title: the element's own
   * `@uiPurpose`, or the catalogue's line for a page of no element.
   */
  protected readonly abstract = computed(
    () =>
      this.scAbstract() ??
      this.primary()?.purpose ??
      this.place?.entry.summary ??
      null,
  );

  /** The entry points the page's elements are imported from. */
  protected readonly libraries = computed(() => [
    ...new Set(this.elements().map((element) => element.library)),
  ]);

  /**
   * The elements to reach for instead, read out of each element's «not this
   * when» note, without the page's own.
   */
  protected readonly related = computed(() => {
    const own = this.elements();
    const others: UiElementDoc[] = [];
    for (const element of own) {
      for (const other of this.docs.namedIn(element.notThis)) {
        if (!own.includes(other) && !others.includes(other)) {
          others.push(other);
        }
      }
    }
    return others.map((element) => ({
      element,
      path: pathOfElement(element.partOf ?? element.name),
    }));
  });

  /** The page's elements' recent commits as one list, newest first. */
  protected readonly changes = computed<readonly UiChange[]>(() => {
    const seen = new Set<string>();
    return this.elements()
      .flatMap((element) => this.docs.changesOf(element))
      .filter((change) => {
        const key = `${change.date} ${change.subject}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);
  });

  /** One import line per entry the page's elements come from. */
  protected readonly imports = computed(() => {
    const byEntry = new Map<string, string[]>();
    for (const element of this.elements()) {
      const names = byEntry.get(element.importFrom) ?? [];
      names.push(element.className);
      byEntry.set(element.importFrom, names);
    }
    return [...byEntry]
      .map(
        ([entry, names]) => `import { ${names.join(', ')} } from '${entry}';`,
      )
      .join('\n');
  });

  protected readonly showRail = computed(
    () => !this.scWide() && this.toc.items().length > 1,
  );

  /** The section the reader is in: the last heading above the reading line. */
  protected readonly current = signal<string | null>(null);

  private readonly rail = viewChild<ElementRef<HTMLElement>>('rail');

  constructor() {
    this.toc.route.set(this.path);
    // The rail scrolls in its own box when its list is longer than the
    // window (Modifiers lists 34 sections): the link of the section being
    // read is kept in that box, or the rail would mark a place no one sees.
    afterRenderEffect(() => {
      const id = this.current();
      const rail = this.rail()?.nativeElement;
      if (id === null || rail === undefined) return;
      const link = rail.querySelector('[aria-current]');
      if (link === null) return;
      const to = keptInView(
        rail.getBoundingClientRect(),
        link.getBoundingClientRect(),
        rail.scrollTop,
      );
      if (to !== rail.scrollTop) rail.scrollTop = to;
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const view = this.document.defaultView;
      if (view === null) return;
      const follow = () => {
        let reading: string | null = null;
        for (const item of this.toc.items()) {
          const heading = this.document.getElementById(item.id());
          if (heading === null) continue;
          if (heading.getBoundingClientRect().top > READING_LINE) break;
          reading = item.id();
        }
        this.current.set(reading ?? this.toc.items()[0]?.id() ?? null);
      };
      follow();
      view.addEventListener('scroll', follow, { passive: true });
      destroyRef.onDestroy(() => view.removeEventListener('scroll', follow));
    });
  }

  protected partsOf(element: UiElementDoc): readonly UiElementDoc[] {
    return this.docs.partsOf(element.name);
  }

  /**
   * The reference tables of each element on the page and of its parts
   * (slots, custom properties, state attributes), made once per set of
   * elements: the template asks for them by element.
   */
  private readonly sheets = computed(() => {
    const byName = new Map<string, readonly ScReferenceSheet[]>();
    for (const element of this.elements()) {
      for (const each of [element, ...this.docs.partsOf(element.name)]) {
        byName.set(each.name, referenceSheets(each));
      }
    }
    return byName;
  });

  protected sheetsOf(element: UiElementDoc): readonly ScReferenceSheet[] {
    return this.sheets().get(element.name) ?? [];
  }

  protected apiAnchor(element: UiElementDoc): string {
    return `api-${element.name.toLowerCase()}`;
  }

  protected importOf(element: UiElementDoc): string {
    return `import { ${element.className} } from '${element.importFrom}';`;
  }
}
