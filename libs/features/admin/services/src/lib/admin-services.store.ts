import { Injectable, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, map, startWith, switchMap } from 'rxjs';
import type { CatalogCall } from '@core/components';
import type { Service, ServiceCategory } from '@core/entities';
import { PipelineError, PipelineErrorCode } from '@core/errors';
import { ClientOperationId, Result } from '@core/primitives';
import { CatalogSystem } from '@core/systems';
import {
  CATALOG_EDIT_PORTS,
  CATALOG_EDITOR_READ_PORTS,
  CATALOG_PORTS,
  ID_PORTS,
} from '@creativo/infrastructure/port-tokens';

/** The two live lists, read together: both, or `null` when either failed. */
type CatalogRead = {
  readonly services: readonly Service[];
  readonly categories: readonly ServiceCategory[];
};

/**
 * Page-scoped store for `/admin/services` (`docs/designs/catalogue-editor.md`):
 * the whole catalogue live — every service, archived ones too, and every
 * category — and the one write, `editCatalog`, one act at a time.
 *
 * The catalogue stays server-written (`services` and `serviceCategories`
 * are `write: false` in the rules), so each act is the callable's: it
 * reads the stored catalogue, lets `CatalogEditSystem` judge the act and
 * commits only what changed, with its audit rows. The live lists show the
 * result when it lands; the page reads the answer for a refusal to word.
 */
@Injectable()
export class AdminServicesStore {
  private readonly reads = inject(CATALOG_EDITOR_READ_PORTS);
  private readonly catalog = inject(CATALOG_PORTS);
  private readonly ports = inject(CATALOG_EDIT_PORTS);
  private readonly ids = inject(ID_PORTS);

  private readonly attempt = signal(0);

  private readonly read = toSignal(
    toObservable(this.attempt).pipe(
      switchMap(() =>
        combineLatest([
          this.reads.observeEveryService(),
          this.catalog.observeCategories(),
        ]).pipe(
          map(([services, categories]): CatalogRead | null =>
            services.ok && categories.ok
              ? { services: services.value, categories: categories.value }
              : null,
          ),
          startWith(undefined),
        ),
      ),
    ),
    { initialValue: undefined },
  );

  /** The lists answered: neither still loading nor failed. */
  readonly listed = computed(() => {
    const read = this.read();
    return read !== undefined && read !== null;
  });
  /** A list did not load: the page says so, with «Опитай пак». */
  readonly failed = computed(() => this.read() === null);

  /** Every service, archived ones too, by `sortOrder`. */
  readonly services = computed(
    (): readonly Service[] => this.read()?.services ?? [],
  );
  /** Every category, by `sortOrder`. */
  readonly categories = computed(
    (): readonly ServiceCategory[] => this.read()?.categories ?? [],
  );
  /** THE CATEGORY GROUPING — every category, its services under it. */
  readonly groups = computed(() =>
    CatalogSystem.byCategory(this.categories(), this.services()),
  );

  /** Reads the catalogue again after a failed read. */
  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  /**
   * One act on the catalogue, sent with an operation id of its own — a
   * retried call is the same act, and the server writes it once.
   */
  async edit(
    request: CatalogCall.Request,
  ): Promise<Result<CatalogCall.Saved, PipelineError>> {
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      return Result.err(PipelineError.bare(PipelineErrorCode.InvalidRequest));
    }
    return this.ports.editCatalog({
      ...request,
      operationId: operationId.value,
    });
  }
}
