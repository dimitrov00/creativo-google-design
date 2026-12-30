import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  CustomerPhotoConsent,
  PhotoConsent,
} from '@creativo/domains/customers/components';
import { Principal } from '@creativo/domains/identity/components';
import {
  PipelineError,
  PipelineErrorCode,
  type RepositoryError,
} from '@creativo/domains/contracts/errors';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import { AccountStateService } from '@creativo/features/session';
import {
  CUSTOMER_PORTS,
  ID_PORTS,
  PHOTO_CONSENT_PORTS,
} from '@creativo/infrastructure/ports';
import { LoadState } from '@creativo/shared/view-state';

/**
 * THE CLIENT'S OWN ANSWER to «may the shop show photos of my visits?»
 * (`docs/designs/catalogue-editor.md` «Gallery»). Provided by the profile's
 * photos section: it reads the signed-in account's client record on entry
 * (`CUSTOMER_PORTS.loadCustomerForUser`; the rules let an account read its
 * own `customers/{id}`) and records a flip through `setPhotoConsent` — for
 * the caller's own record (`customerId: null`), named by a fresh
 * `ClientOperationId`. The server judges it and, on a yes, publishes the
 * visit photos that waited for it; on a no, takes them down.
 *
 * Optimistic as the device switch: a flip shows at once, the switch waits
 * while the call is out, and a refusal puts it back and says why.
 * `Empty` — no client record to answer for (a staff account, an account
 * that has never been a client): the section is not drawn.
 */
@Injectable()
export class PhotoConsentStore {
  private readonly customers = inject(CUSTOMER_PORTS);
  private readonly consent = inject(PHOTO_CONSENT_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly principal = inject(AccountStateService).principal;
  /** The app is not stable while the record is read or the answer recorded. */
  private readonly pending = inject(PendingTasks);

  /** Where the record's read stands. */
  readonly state = signal<LoadState>(LoadState.Loading);
  /** The record's read failure; `null` unless it failed. */
  readonly readError = signal<RepositoryError | null>(null);
  /** The shop may show the photos — shown at once when flipped, put back if refused. */
  readonly on = signal(false);
  readonly withdrawn = signal(false);
  /** A flip is being recorded: the switch waits. */
  readonly busy = signal(false);
  /** The last flip's refusal; `null` when none. */
  readonly error = signal<PipelineError | null>(null);

  constructor() {
    this.pending.run(() => this.enter());
  }

  /** The switch, flipped to `next`. */
  set(next: boolean): void {
    this.pending.run(() => this.flip(next));
  }

  /** The entry: the account's own record, and its answer. */
  private async enter(): Promise<void> {
    const principal = this.principal();
    if (!Principal.isActive(principal)) {
      this.state.set(LoadState.Empty);
      return;
    }
    const answer = await this.customers.loadCustomerForUser(principal.userId);
    if (!answer.ok) {
      this.readError.set(answer.error);
      this.state.set(LoadState.Failed);
      return;
    }
    if (answer.value === null) {
      this.state.set(LoadState.Empty);
      return;
    }
    this.on.set(CustomerPhotoConsent.isGranted(answer.value));
    this.state.set(LoadState.Ready);
  }

  private async flip(next: boolean): Promise<void> {
    if (this.busy() || this.state() !== LoadState.Ready) return;
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (!operationId.ok) {
      this.error.set(PipelineError.bare(PipelineErrorCode.InvalidRequest));
      return;
    }
    const before = this.on();
    this.busy.set(true);
    this.error.set(null);
    this.on.set(next);
    const answer = await this.consent.setPhotoConsent({
      customerId: null,
      photoConsent: next ? PhotoConsent.Granted : PhotoConsent.NotGiven,
      operationId: operationId.value,
    });
    if (answer.ok) {
      // The record's answer as the server now holds it.
      this.on.set(answer.value.photoConsent === PhotoConsent.Granted);
      this.withdrawn.set(before && !this.on());
    } else {
      this.on.set(before);
      this.error.set(answer.error);
    }
    this.busy.set(false);
  }
}
