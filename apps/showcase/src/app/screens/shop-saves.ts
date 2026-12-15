import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/controls';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import type { DataState } from './world/frame-settings';
import { ShopJournal } from './world/shop-journal';

/**
 * How many saves the phones of this tab have kept on the shop of
 * `scData` (`shop-journal.ts`), and «Start over», which forgets every one:
 * each phone hears it and opens on the starting shop again. The count
 * follows the phones as they save, by the tab's `storage` event.
 */
@Component({
  selector: 'sc-shop-saves',
  imports: [UiButton, UiForegroundStyleDirective, UiTextDirective],
  template: `
    @if (keeps()) {
      <div class="sc-shop-saves" data-testid="shop-saves">
        <span
          uiText
          uiFont="footnote"
          uiForegroundStyle="secondary"
          aria-live="polite"
          >{{ words() }}</span
        >
        @if (count() > 0) {
          <button
            uiButton
            uiButtonStyle="bordered"
            uiTint="neutral"
            uiControlSize="small"
            type="button"
            data-testid="shop-start-over"
            (click)="startOver()"
          >
            Start over
          </button>
        }
      </div>
    }
  `,
  styles: `
    .sc-shop-saves {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
      margin-block-start: 0.75rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScShopSaves {
  readonly scData = input.required<DataState>();

  /** Bumped whenever the tab's storage changes, so the count reads it again. */
  private readonly heard = signal(0);

  protected readonly keeps = computed(
    () => ShopJournal.keyOf(this.scData()) !== null,
  );

  protected readonly count = computed(() => {
    this.heard();
    return ShopJournal.read(sessionStorage, this.scData()).length;
  });

  protected readonly words = computed(() => {
    const count = this.count();
    if (count === 0) {
      return 'Saves made in a phone are kept for this tab, and every phone reads them.';
    }
    return count === 1
      ? '1 save kept in this tab — every phone reads it.'
      : `${count} saves kept in this tab — every phone reads them.`;
  });

  constructor() {
    const hear = () => this.heard.update((n) => n + 1);
    addEventListener('storage', hear);
    inject(DestroyRef).onDestroy(() => removeEventListener('storage', hear));
  }

  protected startOver(): void {
    ShopJournal.clear(sessionStorage);
    this.heard.update((n) => n + 1);
  }
}
