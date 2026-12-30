import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  TierAction,
  type TierRulesCall,
} from '@creativo/domains/loyalty/components';
import { TierRulesSystem } from '@creativo/domains/loyalty/systems';
import { GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiCard,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiUnitField } from '@creativo/ui/selection-and-input';

@Component({
  selector: 'lib-admin-tiers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-tiers.html',
  imports: [
    TranslocoDirective,
    UiNotice,
    UiCard,
    UiListGroup,
    UiListRow,
    UiStack,
    UiButton,
    UiUnitField,
    UiTextDirective,
    UiForegroundStyleDirective,
  ],
})
export class AdminTiers {
  private readonly call = inject(GATEWAY_PORTS).callableClient(
    Callables.ManageTiers,
  );
  protected readonly fields = ['silver', 'gold', 'platinum'] as const;
  protected readonly result = signal<TierRulesCall.Answer | null>(null);
  protected readonly draft = signal<TierRulesCall.Limits | null>(null);
  protected readonly sample = signal(0);
  protected readonly failed = signal(false);
  readonly pending = signal(false);
  readonly dirty = signal(false);
  protected readonly offer = computed(() => {
    const read = this.result();
    const draft = this.draft();
    return read?.rules[0] && draft && !read.rules[1]
      ? TierRulesSystem.proposal(read.rules[0], read.today, draft)
      : null;
  });
  protected readonly preview = computed(() => {
    const current = this.result()?.rules[0];
    const draft = this.offer();
    return current && draft
      ? TierRulesSystem.preview(current, draft, this.sample())
      : null;
  });

  // Preserve native number-input semantics so a cleared threshold never
  // becomes a valid zero visit sample while the owner is still typing.
  protected figure(raw: string): number {
    return raw === '' ? Number.NaN : Number(raw);
  }

  protected entry(value: number): string {
    return Number.isFinite(value) ? String(value) : '';
  }

  protected change(field: keyof TierRulesCall.Limits, value: number): void {
    const draft = this.draft();
    if (!draft || this.pending()) return;
    this.draft.set({ ...draft, [field]: value });
    this.dirty.set(true);
  }

  discard(): void {
    const rule = this.result()?.rules[0];
    this.draft.set(rule ?? null);
    this.sample.set(rule?.silver ?? 0);
    this.dirty.set(false);
  }

  protected async submit(
    input: TierRulesCall | null = { tierAction: TierAction.Inspect },
  ): Promise<void> {
    if (!input || this.pending()) return;
    this.pending.set(true);
    this.failed.set(false);
    try {
      const result = await this.call(input);
      if (!result.ok) {
        this.failed.set(true);
        return;
      }
      this.result.set(result.value);
      this.discard();
    } finally {
      this.pending.set(false);
    }
  }
}
