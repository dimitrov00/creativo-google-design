import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { TillShift } from '@creativo/domains/booking/components';
import {
  RegisterFileSystem,
  type RegisterComparison,
} from '@creativo/domains/booking/systems';
import type { PriceCents } from '@creativo/domains/foundation/primitives';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { formatCents } from '@creativo/ui/foundations/formatting';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';

/** Independent, device-local evidence. Never populate the drawer count from the file. */
@Component({
  selector: 'lib-register-statement',
  templateUrl: './register-statement.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiDisclosureGroup,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
    UiForegroundStyleDirective,
  ],
})
export class RegisterStatement {
  readonly shift = input.required<TillShift>();
  private readonly i18n = inject(TranslocoService);
  protected readonly busy = signal(false);
  protected readonly error = linkedSignal({
    source: this.shift,
    computation: () => false,
  });
  protected readonly report = linkedSignal({
    source: this.shift,
    computation: (): RegisterComparison | null => null,
  });
  protected money(value: PriceCents): string {
    return formatCents(value, this.shift().currency, this.i18n.getActiveLang());
  }
  protected async download(report?: RegisterComparison): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(false);
    try {
      const shift = this.shift();
      const contents = report
        ? RegisterFileSystem.differences(shift, report)
        : RegisterFileSystem.template(shift);
      const name = report ? 'creativo-differences-' : 'creativo-register-';
      await shareOrDownloadFile(
        name + shift.revision + '.csv',
        new Blob(['\uFEFF', contents], { type: 'text/csv;charset=utf-8' }),
      );
    } catch {
      this.error.set(true);
    } finally {
      this.busy.set(false);
    }
  }
  protected async compare(file: File | undefined): Promise<void> {
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.error.set(false);
    this.report.set(null);
    const shift = this.shift();
    try {
      const result =
        file.size > RegisterFileSystem.maxBytes(shift)
          ? null
          : RegisterFileSystem.compare(shift, await file.text());
      if (this.shift() !== shift) return;
      this.report.set(result);
      this.error.set(!result);
    } catch {
      this.error.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
