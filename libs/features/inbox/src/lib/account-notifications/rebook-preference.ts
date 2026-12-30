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
import { TranslocoDirective } from '@jsverse/transloco';
import {
  RebookAction,
  type RebookTrial,
} from '@creativo/domains/analytics/components';
import { Principal } from '@creativo/domains/identity/components';
import { AccountStateService } from '@creativo/features/session';
import {
  REBOOK_TRIAL_CALL_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiNotice } from '@creativo/ui/presentation';
import { UiSwitch } from '@creativo/ui/selection-and-input';

@Component({
  selector: 'lib-rebook-preference',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rebook-preference.html',
  imports: [
    TranslocoDirective,
    UiButton,
    UiListGroup,
    UiListRow,
    UiNotice,
    UiSectionFooter,
    UiStack,
    UiSwitch,
  ],
})
export class RebookPreference {
  private readonly readingAs = toSignal(
    inject(READ_AS_SESSION_PORTS, { optional: true })?.observeReadAs() ??
      of(null),
  );
  private readonly principal = inject(AccountStateService).principal;
  private readonly calls = inject(REBOOK_TRIAL_CALL_PORTS);
  private readonly owner = computed(() => {
    const principal = this.principal();
    return this.readingAs() === null && Principal.isActive(principal)
      ? principal.userId
      : undefined;
  });
  private readonly refresh = signal(0);
  protected readonly setting = resource({
    params: () =>
      this.owner()
        ? { owner: this.owner(), refresh: this.refresh() }
        : undefined,
    loader: () =>
      this.calls.rebookReminder({
        rebookAction: RebookAction.Read,
        revision: 0,
      }),
  });
  protected readonly state = computed(() => {
    const result = this.setting.hasValue() ? this.setting.value() : null;
    return result?.ok ? result.value : null;
  });
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  protected async update(
    reminderEnabled: boolean,
    previous: RebookTrial.State,
  ) {
    const owner = this.owner();
    if (this.saving() || !owner) return;
    this.failed.set(false);
    this.saving.set(true);
    try {
      const next = await this.calls.rebookReminder({
        rebookAction: reminderEnabled
          ? RebookAction.Enable
          : RebookAction.Disable,
        revision: previous.revision,
      });
      if (owner !== this.owner()) return;
      if (next.ok) this.setting.set(next);
      else this.recover();
    } catch {
      if (owner === this.owner()) this.recover();
    } finally {
      this.saving.set(false);
    }
  }
  private recover() {
    this.failed.set(true);
    // A failed optimistic flip invalidates the displayed switch until a
    // fresh server receipt arrives, even if its value is unchanged.
    this.refresh.update((generation) => generation + 1);
  }
}
