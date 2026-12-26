import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink, type UrlTree } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { Principal } from '@creativo/domains/identity/components';
import { HomeLandingService } from '@creativo/features/session';
import { AUTH_SESSION_PORTS } from '@creativo/infrastructure/port-tokens';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiSpacer, UiStack } from '@creativo/ui/layout-and-organization';
import {
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';

/**
 * THE ADDRESS NO ROUTE ANSWERS (`**`). It used to redirect to `/`
 * silently, so a mistyped or stale link, and the sign-in screen's links to
 * `/terms` and `/privacy` before those pages existed, opened the landing
 * page as if nothing were wrong. Now it says the page does not exist, and
 * keeps the address in the bar, so the person can see what they typed.
 *
 * The Forbidden page's grammar (`forbidden.page.ts`): a sentence and ONE way
 * out. Unlike Forbidden, anyone may land here, signed in or not: for a
 * visitor (or a sign-up not finished yet) home is the landing page, `/`;
 * for whoever is signed in it is their own (`HomeLandingService`) — the
 * account, the schedule or the programs, as Forbidden's is. `/` until it is
 * known.
 */
@Component({
  selector: 'cr-not-found-page',
  imports: [
    RouterLink,
    TranslocoPipe,
    UiButton,
    UiFrameDirective,
    UiPaddingDirective,
    UiSpacer,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <main>
      <ui-stack
        uiAlignment="center"
        uiSpacing="none"
        uiFrame
        uiFrameMinHeight="100svh"
        uiPaddingHorizontal="regular"
        uiPaddingVertical="spacious"
      >
        <ui-spacer />
        <ui-stack
          uiSpacing="comfortable"
          uiAlignment="leading"
          uiFrame
          uiFrameMaxWidth="28rem"
        >
          <h1 uiText uiFont="title">
            {{ 'shell.notFound.title' | transloco }}
          </h1>
          <p uiText uiFont="body" uiForegroundStyle="secondary">
            {{ 'shell.notFound.body' | transloco }}
          </p>
          <a
            [routerLink]="home()"
            uiButton
            uiButtonStyle="bordered"
            data-testid="not-found-home"
          >
            {{ 'shell.notFound.home' | transloco }}
          </a>
        </ui-stack>
        <ui-spacer />
      </ui-stack>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'not-found-page' },
})
export class NotFoundPage {
  protected readonly home = signal<UrlTree | string>('/');

  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly landing = inject(HomeLandingService);

  constructor() {
    inject(Title).setTitle('Not found · Creativo');
    void this.findHome();
  }

  private async findHome(): Promise<void> {
    const principal = await firstValueFrom(this.session.observePrincipal());
    if (!Principal.isActive(principal)) return;
    this.home.set(await this.landing.homeUrl(principal));
  }
}
