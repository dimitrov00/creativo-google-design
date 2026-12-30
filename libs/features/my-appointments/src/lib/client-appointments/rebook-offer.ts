import { toSignal } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RebookAction } from '@creativo/domains/analytics/components';
import { Principal } from '@creativo/domains/identity/components';
import { AccountStateService } from '@creativo/features/session';
import {
  REBOOK_TRIAL_CALL_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiNotice } from '@creativo/ui/presentation';

/** Check only on this signed-in page. Never queue a push or an email. */
@Component({
  selector: 'lib-rebook-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // A mounted, empty flex item would leave a second gap above the visits.
  host: { '[hidden]': '!visible()' },
  templateUrl: './rebook-offer.html',
  imports: [TranslocoDirective, RouterLink, UiButton, UiNotice],
})
export class RebookOffer {
  private readonly readingAs = toSignal(
    inject(READ_AS_SESSION_PORTS, { optional: true })?.observeReadAs() ??
      of(null),
  );
  private readonly principal = inject(AccountStateService).principal;
  private readonly calls = inject(REBOOK_TRIAL_CALL_PORTS);
  protected readonly dismissed = signal(false);
  private readonly trial = resource({
    params: () => {
      const principal = this.principal();
      return this.readingAs() === null && Principal.isActive(principal)
        ? principal.userId
        : undefined;
    },
    loader: () =>
      this.calls.rebookReminder({
        rebookAction: RebookAction.Check,
        revision: 0,
      }),
  });
  protected readonly visible = computed(() => {
    const result = this.trial.hasValue() ? this.trial.value() : null;
    return !this.dismissed() && result?.ok && result.value.offer;
  });
}
