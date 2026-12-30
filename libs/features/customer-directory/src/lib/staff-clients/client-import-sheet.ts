import {
  ChangeDetectionStrategy,
  ElementRef,
  Injector,
  afterNextRender,
  viewChild,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ClientImportCall } from '@creativo/domains/customers/components';
import {
  reviewClientImport,
  type ClientImportReview,
} from '@creativo/domains/customers/pipelines';
import { ClientImportSystem } from '@creativo/domains/customers/systems';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import {
  CLIENT_STATS_READ_PORTS,
  CUSTOMER_SEARCH_PORTS,
  ID_PORTS,
  IMPORT_CLIENTS_CALL_PORTS,
} from '@creativo/infrastructure/ports';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetHeadline } from '@creativo/ui/presentation';
import { UiTextField } from '@creativo/ui/selection-and-input';
import { importReviewDay } from './client-import-review.presenter';

/** Sheet lifetime only. No contact data in a URL, browser cache or telemetry. */
@Component({
  selector: 'lib-client-import-sheet',
  imports: [
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiIcon,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiPaddingDirective,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './client-import-sheet.html',
  styleUrl: './client-import-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientImportSheet {
  readonly closed = output<void>();
  readonly saved = output<void>();
  private readonly injector = inject(Injector);
  private readonly summary =
    viewChild<ElementRef<HTMLElement>>('previewSummary');
  private readonly imports = inject(IMPORT_CLIENTS_CALL_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly language = inject(TranslocoService);
  private readonly compare = reviewClientImport({
    ...inject(CUSTOMER_SEARCH_PORTS),
    ...inject(CLIENT_STATS_READ_PORTS),
  });

  protected readonly lang = toSignal(this.language.langChanges$, {
    initialValue: this.language.getActiveLang(),
  });
  protected readonly day = importReviewDay;
  protected readonly reviewable = ClientImportSystem.reviewable;
  protected readonly reviews = signal<
    ReadonlyMap<number, ClientImportReview | null>
  >(new Map());
  protected readonly checking = signal<number | null>(null);
  protected readonly call = ClientImportCall;
  protected readonly closing = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly source = signal('');
  protected readonly rows = computed(() =>
    ClientImportSystem.rowsOf(this.source()),
  );
  protected readonly report = signal<ClientImportCall.Report | null>(null);
  protected readonly approved = signal<readonly ClientImportCall.Approval[]>(
    [],
  );
  protected readonly marked = computed(
    () => this.approved().filter(Boolean).length,
  );
  protected readonly finished = signal(false);

  protected typeSource(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement)
      this.edit(event.target.value);
  }

  protected edit(source: string): void {
    if (this.busy() || this.checking() !== null) return;
    this.source.set(source);
    this.reviews.set(new Map());
    this.report.set(null);
    this.approved.set([]);
    this.finished.set(false);
    this.failed.set(false);
  }

  protected async review(index: number): Promise<void> {
    const outcome = this.report()?.outcomes.at(index);
    const contact = this.rows().at(index)?.contact;
    if (
      !outcome ||
      !contact ||
      !this.reviewable(outcome) ||
      this.busy() ||
      this.finished() ||
      this.checking() !== null ||
      this.approved().at(index)
    )
      return;
    this.checking.set(index);
    try {
      const read = await this.compare(contact, outcome);
      this.reviews.update((previous) => new Map(previous).set(index, read));
    } finally {
      this.checking.set(null);
    }
  }

  protected selectable(item: ClientImportCall.Outcome, index: number): boolean {
    return (
      item === ClientImportCall.outcome.Create ||
      (item === ClientImportCall.outcome.AddEmail &&
        this.reviews().get(index)?.canAddEmail === true)
    );
  }

  protected select(index: number, on: boolean): void {
    const report = this.report();
    if (!report || this.busy() || this.finished() || this.checking() !== null)
      return;
    this.approved.update((previous) =>
      report.outcomes.map((item, pos) =>
        pos === index
          ? on &&
            ClientImportCall.selectable(item) &&
            this.selectable(item, index)
            ? item
            : null
          : (previous.at(pos) ?? null),
      ),
    );
  }

  protected async submit(): Promise<void> {
    const apply = this.report() !== null;
    if (
      this.busy() ||
      this.checking() !== null ||
      this.finished() ||
      !this.rows().length ||
      (apply && !this.marked())
    )
      return;
    const id = ClientOperationId.parse(this.ids.nextId());
    if (!id.ok) {
      this.failed.set(true);
      return;
    }
    this.failed.set(false);
    this.busy.set(true);
    try {
      const result = await this.imports.importClients({
        operationId: id.value,
        source: this.source(),
        approvals: this.approved(),
      });
      if (!result.ok || result.value.outcomes.length !== this.rows().length) {
        this.failed.set(true);
        return;
      }
      this.report.set(result.value);
      this.reviews.set(new Map());
      afterNextRender(() => this.summary()?.nativeElement.focus(), {
        injector: this.injector,
      });
      this.finished.set(apply);
      if (apply) this.saved.emit();
    } finally {
      this.busy.set(false);
    }
  }
}
