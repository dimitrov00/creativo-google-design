import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import {
  UiSegmentedControl,
  type UiSegment,
} from '@creativo/ui/selection-and-input';
import {
  UiIcon,
  UiLogo,
  UiMaterialDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiLabel, UiSpacer } from '@creativo/ui/layout-and-organization';

import type { UiDensity } from '@creativo/ui/foundations/tokens';
import { SampleLanguage } from './catalog/sample-language.service';
import { DesignSystemPreferences } from './design-system-preferences.service';
import { ScCommandPalette } from './shell/command-palette';
import { ScSidebar } from './shell/sidebar';

interface ShellTab {
  readonly label: string;
  readonly path: string;
}

/** The top-level place a route belongs to: one of the tabs' own paths. */
function sectionOf(url: string): string {
  const path = url.split(/[?#]/)[0] ?? '/';
  if (path === '/' || path === '' || path === '/whats-new') return '/';
  if (path.startsWith('/foundations')) return '/foundations';
  if (path.startsWith('/reference')) return '/reference';
  if (path.startsWith('/screens') || path.startsWith('/journeys')) {
    return '/screens';
  }
  // Chapters, component pages and compositions are all «Components».
  return '/controls';
}

const DENSITIES: readonly UiDensity[] = ['compact', 'regular', 'spacious'];

/** The touch listener's body: it only has to exist. */
const NO_OP = (): void => undefined;

/**
 * The site's frame: a sticky bar (brand, the top-level places, the search,
 * density and theme), the navigation beside the page, and the page. Under
 * 64rem the navigation is a drawer the bar's menu button opens.
 */
@Component({
  selector: 'cr-root',
  imports: [
    RouterLink,
    RouterOutlet,
    ScCommandPalette,
    ScSidebar,
    UiButton,
    UiIcon,
    UiLabel,
    UiLogo,
    UiMaterialDirective,
    UiSegmentedControl,
    UiSpacer,
    UiTextDirective,
    UiToolbar,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: {
    '(document:keydown.escape)': 'closeDrawer()',
    '(window:resize)': 'onResize()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly preferences = inject(DesignSystemPreferences);
  protected readonly samples = inject(SampleLanguage);
  protected readonly drawerOpen = signal(false);
  protected readonly palette = viewChild.required(ScCommandPalette);

  protected readonly tabs: readonly ShellTab[] = [
    { label: 'Overview', path: '/' },
    { label: 'Foundations', path: '/foundations' },
    { label: 'Components', path: '/controls' },
    { label: 'Screens', path: '/screens' },
    { label: 'Reference', path: '/reference' },
  ];

  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly sidebar = viewChild.required(ScSidebar);
  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** The tab the page being read stands under. */
  protected readonly section = computed(() => sectionOf(this.url()));

  constructor() {
    // iOS Safari shows `:active` on a tap only while a touch listener is
    // registered, so every press mirror would stay blank on an iPhone
    // without this one (docs/styling-conventions.md, «Mobile press
    // parity»). Passive and empty: it never delays a scroll. Never removed,
    // because the root component lives as long as the page.
    this.document.addEventListener('touchstart', NO_OP, { passive: true });
    // A new page starts at its top for the eye (the router scrolls) and
    // for the keyboard: focus moves to the page, so the next Tab is in
    // what was just opened and a screen reader starts reading it. Not on
    // the first load, and not for a jump to a heading on the same page.
    let first = true;
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        if (first) {
          first = false;
          return;
        }
        if (event.urlAfterRedirects.includes('#')) return;
        this.page().nativeElement.focus({ preventScroll: true });
      });
  }

  /** The skip link: to the page itself, wherever the reader is. */
  protected skip(event: Event): void {
    event.preventDefault();
    this.page().nativeElement.focus();
  }

  /** The drawer is modal while it is open: the filter takes the focus. */
  protected openDrawer(): void {
    this.drawerOpen.set(true);
    this.document.defaultView?.requestAnimationFrame(() =>
      this.sidebar().focusFilter(),
    );
  }

  /** Closing hands the focus back to the button that opened it. */
  protected closeDrawer(restore = true): void {
    if (!this.drawerOpen()) return;
    this.drawerOpen.set(false);
    // After the bar stops being inert, which is the next render.
    if (restore) {
      this.document.defaultView?.requestAnimationFrame(() =>
        this.menu().nativeElement.focus(),
      );
    }
  }

  /** Beside the page the navigation is not a drawer: nothing stays inert. */
  protected onResize(): void {
    const wide = this.document.defaultView?.matchMedia('(min-width: 64rem)');
    if (wide?.matches === true) this.closeDrawer(false);
  }

  protected readonly densities: readonly UiSegment[] = [
    { id: 'compact', label: 'Compact' },
    { id: 'regular', label: 'Regular' },
    { id: 'spacious', label: 'Spacious' },
  ];

  /** The language the samples speak; the documentation stays English. */
  protected readonly languages: readonly UiSegment[] = [
    { id: 'bg', label: 'BG' },
    { id: 'en', label: 'EN' },
  ];

  protected pickLanguage(id: string): void {
    this.samples.set(id === 'en' ? 'en' : 'bg');
  }

  protected pickDensity(id: string): void {
    const density = DENSITIES.find((candidate) => candidate === id);
    if (density !== undefined) this.preferences.setDensity(density);
  }
}
