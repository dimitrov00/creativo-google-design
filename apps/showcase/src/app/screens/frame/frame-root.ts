import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { filter, map } from 'rxjs';
import { TabBar } from '@creativo/features/shared/shell/tab-bar';
import { appTabOf } from '@creativo/features/shared/shell/tabs';
import { ThemeService } from '@creativo/ui/theme';
import { FRAME_SETTINGS } from './frame-settings.token';

/** The touch listener's body: it only has to exist. */
const NO_OP = (): void => undefined;

/**
 * THE APP INSIDE THE PHONE — the web root's chrome, as `apps/web`'s `App`
 * draws it: the routed page and, on a phone, the tab bar beneath it. Its
 * theme and language are the frame's settings, set once and never stored,
 * so one phone's choice never leaks into another's.
 *
 * Its one style is the device's, not the app's: a phone shows a scroll bar
 * only while a list moves, over the page, where the desktop browser that
 * draws the frame would keep a bar beside every scrolling box. So the frame
 * (and only the frame: `data-sc-frame`) draws none.
 */
@Component({
  selector: 'sc-frame-root',
  imports: [RouterOutlet, TabBar],
  template: `
    <router-outlet />
    @if (tab(); as section) {
      @defer (on immediate) {
        <cr-tab-bar [section]="section" />
      }
    }
  `,
  styles: `
    html[data-sc-frame],
    html[data-sc-frame] * {
      scrollbar-width: none;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScFrameRoot {
  private readonly router = inject(Router);

  /** The tab section on screen, which puts the tab bar up; else `null`. */
  protected readonly tab = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => appTabOf(this.router.routerState.snapshot.root)),
    ),
    { initialValue: appTabOf(this.router.routerState.snapshot.root) },
  );

  constructor() {
    const settings = inject(FRAME_SETTINGS);
    const document = inject(DOCUMENT);
    const theme = inject(ThemeService);
    theme.theme.set(settings.theme);
    document.documentElement.setAttribute('data-theme', settings.theme);
    const transloco = inject(TranslocoService);
    transloco.setActiveLang(settings.language);
    document.documentElement.lang = settings.language;
    // iOS Safari shows `:active` on a tap only while a touch listener is
    // registered (docs/styling-conventions.md, «Mobile press parity»).
    document.addEventListener('touchstart', NO_OP, { passive: true });
  }
}
