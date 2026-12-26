import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  afterRenderEffect,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import {
  UiIcon,
  type UiIconName,
  UiTextDirective,
} from '@creativo/ui/foundations';

import {
  CATALOG,
  CHAPTERS,
  type CatalogEntry,
  chapterPath,
} from '@creativo/showcase/catalog/navigation';
import { ElementDocs } from '@creativo/showcase/catalog/element-docs.service';
import { keptInView } from '@creativo/showcase/shared/toc';
import { filter } from 'rxjs';
import { JOURNEYS, journeyPath } from '../screens/journeys';
import { SCREEN_AREAS, screenPath, screensIn } from '../screens/screens';

/** One row of the navigation tree: a page, or a chapter that holds rows. */
interface TreeNode {
  readonly id: string;
  readonly label: string;
  /** Where the row goes; a chapter without a page of its own only opens. */
  readonly path: string | null;
  readonly icon: UiIconName | null;
  /** The page's catalogue entry, which the filter reads. */
  readonly entry: CatalogEntry | null;
  readonly children: readonly TreeNode[];
}

const OPEN_KEY = 'showcase-nav-open';

const page = (entry: CatalogEntry, label = entry.name): TreeNode => ({
  id: entry.path,
  label,
  path: entry.path,
  icon: entry.icon ?? null,
  entry,
  children: [],
});

const entryAt = (path: string): CatalogEntry | null =>
  CATALOG.flatMap((group) => group.entries).find(
    (entry) => entry.path === path,
  ) ?? null;

const pagesOf = (id: string): readonly TreeNode[] =>
  (CATALOG.find((group) => group.id === id)?.entries ?? []).map((entry) =>
    page(entry),
  );

/**
 * The catalogue as a tree, the way a reader looks for a page: the overview,
 * the foundations, then the components by chapter, then the reference. The
 * components index is the «Components» row itself.
 */
function treeOf(): readonly TreeNode[] {
  const overview = entryAt('/');
  const news = entryAt('/whats-new');
  const foundations = entryAt('/foundations');
  const index = entryAt('/controls');
  const reference = entryAt('/reference');
  const screens = entryAt('/screens');
  const journeys = entryAt('/journeys');
  return [
    ...(overview ? [page(overview)] : []),
    ...(news ? [page(news)] : []),
    {
      id: 'foundations',
      label: 'Foundations',
      path: foundations?.path ?? null,
      icon: null,
      entry: foundations,
      children: pagesOf('foundations'),
    },
    {
      id: 'components',
      label: 'Components',
      path: index?.path ?? null,
      icon: null,
      entry: index,
      children: CHAPTERS.map((group) => ({
        id: group.id,
        label: group.title,
        path: chapterPath(group.id),
        icon: group.icon ?? null,
        entry: null,
        children: group.entries.map((entry) => page(entry)),
      })),
    },
    {
      id: 'screens',
      label: 'Screens',
      path: screens?.path ?? null,
      icon: null,
      entry: screens,
      // The app's pages by area: a chapter each, with no page of its own;
      // then what people do across them, the journeys, under their own page.
      children: [
        ...SCREEN_AREAS.map((area) => ({
          id: `screens-${area.area}`,
          label: area.title,
          path: null,
          icon: null,
          entry: null,
          children: screensIn(area.area).flatMap((screen) => {
            const entry = entryAt(screenPath(screen.slug));
            return entry === null ? [] : [page(entry)];
          }),
        })),
        ...(journeys === null
          ? []
          : [
              {
                id: 'screens-journeys',
                label: 'Journeys',
                path: journeys.path,
                icon: null,
                entry: journeys,
                children: JOURNEYS.flatMap((journey) => {
                  const entry = entryAt(journeyPath(journey.slug));
                  return entry === null ? [] : [page(entry)];
                }),
              },
            ]),
      ],
    },
    ...(reference ? [page(reference, 'Reference')] : []),
  ];
}

/** The row that goes to `path`, at any depth. */
function nodeAt(nodes: readonly TreeNode[], path: string): TreeNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    const below = nodeAt(node.children, path);
    if (below !== null) return below;
  }
  return null;
}

/** The chapters above `path`, outermost first; empty for a page not listed. */
function trailTo(
  nodes: readonly TreeNode[],
  path: string,
  above: readonly string[] = [],
): readonly string[] | null {
  for (const node of nodes) {
    if (node.path === path) return above;
    const below = trailTo(node.children, path, [...above, node.id]);
    if (below !== null) return below;
  }
  return null;
}

/**
 * The site's navigation: the catalogue as a tree of chapters that open and
 * close, each chapter of components under its own mark. Only the chapters
 * above the page being read start open; what the reader opens stays open
 * across visits. The filter answers to a page's name, its elements and the
 * words people search by (typing «dropdown» keeps Menu), and opens whatever
 * it keeps.
 */
@Component({
  selector: 'sc-sidebar',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    UiIcon,
    UiSearchField,
    UiTextDirective,
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScSidebar {
  /** A page was opened: the drawer that holds the sidebar closes. */
  readonly scNavigate = output<void>();

  protected readonly query = signal('');
  private readonly field = viewChild.required(UiSearchField);
  private readonly nav = viewChild.required<ElementRef<HTMLElement>>('nav');

  private readonly docs = inject(ElementDocs);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly storage = this.document.defaultView?.localStorage;
  private readonly tree = treeOf();

  /** The page being read, without its query or fragment. */
  /* Read off the address first: the router has not finished its first
     navigation when this is made, and a chapter that waited for it would
     fold open in front of the reader on every load. */
  private readonly current = signal(
    this.pathOf(this.document.location?.pathname ?? this.router.url),
  );
  /** The chapters above it: they read as the trail to the page. */
  private readonly above = computed(() => trailTo(this.tree, this.current()));
  /** The chapters above the page, and the page itself when it is a chapter. */
  private readonly trail = computed(() => {
    const here = nodeAt(this.tree, this.current());
    return new Set([
      ...(this.above() ?? []),
      ...(here && here.children.length > 0 ? [here.id] : []),
    ]);
  });
  /** What the reader opened by hand: kept across visits. */
  private readonly opened = signal<ReadonlySet<string>>(this.stored());
  /** A chapter on the trail the reader shut: it stays shut until they move on. */
  private readonly shut = signal<ReadonlySet<string>>(new Set());

  /** The tree the filter leaves: every page that answers, under its chapters. */
  protected readonly nodes = computed(() => {
    const words = this.query().trim().toLowerCase();
    return words === '' ? this.tree : this.pruned(this.tree, words);
  });

  constructor() {
    // The tree scrolls in its own box, which is shorter than the tree in
    // most windows: the page being read is kept in that box, so a page
    // opened from an address (Medal, deep in Components) is not marked
    // under the fold. A page opened from another chapter folds that chapter
    // shut and its own open (`.sc-side__fold`, a transition that runs under
    // reduced motion too): the row's place is known only once the folds
    // settle, so it is kept again then.
    afterRenderEffect((onCleanup) => {
      this.current();
      const nav = this.nav().nativeElement;
      const keep = () => {
        const row = nav.querySelector('[data-current]');
        if (row === null) return;
        const to = keptInView(
          nav.getBoundingClientRect(),
          row.getBoundingClientRect(),
          nav.scrollTop,
        );
        if (to !== nav.scrollTop) nav.scrollTop = to;
      };
      keep();
      if (typeof nav.getAnimations !== 'function') return;
      const folds = nav
        .getAnimations({ subtree: true })
        .filter(
          (animation) =>
            (animation as CSSTransition).transitionProperty ===
            'grid-template-rows',
        );
      if (folds.length === 0) return;
      let moved = false;
      onCleanup(() => (moved = true));
      void Promise.allSettled(folds.map((fold) => fold.finished)).then(() => {
        if (!moved) keep();
      });
    });
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.current.set(this.pathOf(this.router.url));
        this.shut.set(new Set());
      });
  }

  /** The drawer opens on the filter: type, or Tab on into the tree. */
  focusFilter(): void {
    this.field().focus();
  }

  /**
   * A chapter is open when the filter is on, when the reader opened it, or
   * when the page being read is under it. The last is never remembered, so
   * reading around does not leave the whole tree open behind you.
   */
  protected isOpen(node: TreeNode): boolean {
    if (this.query().trim() !== '') return true;
    if (this.shut().has(node.id)) return false;
    return this.opened().has(node.id) || this.trail().has(node.id);
  }

  /** The page being read. */
  protected isCurrent(node: TreeNode): boolean {
    return node.path === this.current();
  }

  /** A row on the way to the page being read: it wears the ink too. */
  protected isOnTrail(node: TreeNode): boolean {
    if (this.trail().has(node.id) && node.path !== this.current()) return true;
    // A page under a listed one (a reference entry) keeps its parent lit.
    return (
      this.above() === null &&
      node.path !== null &&
      node.path !== '/' &&
      this.current().startsWith(`${node.path}/`)
    );
  }

  protected toggle(node: TreeNode): void {
    const opening = !this.isOpen(node);
    const opened = new Set(this.opened());
    const shut = new Set(this.shut());
    if (opening) {
      opened.add(node.id);
      shut.delete(node.id);
    } else {
      opened.delete(node.id);
      if (this.trail().has(node.id)) shut.add(node.id);
    }
    this.shut.set(shut);
    this.remember(opened);
  }

  private remember(open: ReadonlySet<string>): void {
    this.opened.set(open);
    try {
      this.storage?.setItem(OPEN_KEY, JSON.stringify([...open]));
    } catch {
      // Remembering is a convenience: a private window simply forgets.
    }
  }

  private stored(): ReadonlySet<string> {
    try {
      const kept = this.storage?.getItem(OPEN_KEY) ?? null;
      // A first visit opens the components, which is what most come for.
      if (kept === null) return new Set(['components']);
      const raw: unknown = JSON.parse(kept);
      return new Set(
        Array.isArray(raw)
          ? raw.filter((id): id is string => typeof id === 'string')
          : [],
      );
    } catch {
      return new Set();
    }
  }

  private pathOf(url: string): string {
    return url.split(/[?#]/)[0] || '/';
  }

  private pruned(
    nodes: readonly TreeNode[],
    words: string,
  ): readonly TreeNode[] {
    const kept: TreeNode[] = [];
    for (const node of nodes) {
      const children = this.pruned(node.children, words);
      if (children.length > 0) kept.push({ ...node, children });
      else if (node.children.length === 0 && this.answers(node, words)) {
        kept.push(node);
      }
    }
    return kept;
  }

  private answers(node: TreeNode, words: string): boolean {
    if (node.label.toLowerCase().includes(words)) return true;
    const entry = node.entry;
    if (entry?.keywords?.some((word) => word.includes(words)) === true) {
      return true;
    }
    if (entry?.summary?.toLowerCase().includes(words) === true) return true;
    return (entry?.elements ?? []).some((name) => {
      if (name.toLowerCase().includes(words)) return true;
      const aliases = this.docs.find(name)?.aliases ?? [];
      return aliases.some((alias) => alias.includes(words));
    });
  }
}
