import { type Signal, computed, signal, untracked } from '@angular/core';
import {
  CustomerPhotoConsent,
  type PhotoConsent,
  type PhotoConsentCall,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import type { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { IdPorts } from '@creativo/domains/contracts/ports';
import type { PhotoConsentPorts } from '@creativo/domains/catalog/ports';
import {
  ClientOperationId,
  type CustomerId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { TranslateCode } from '@creativo/infrastructure/i18n';
import {
  type ClientConsentState,
  clientPhotoConsentVm,
} from '../client-consent.presenter';
import type { ClientCardContext } from '../client-card.contracts';
import type { ClientCardWords } from '../client-card.words';
import {
  ClientConsentPhase,
  type ClientPhotoConsentVm,
} from '../client-pages.vm';

/**
 * What the group reads off the client record — its id, the answer and the
 * erasure tag. A `Customer` is one as it is (no mapping).
 */
export type ClientConsentRecord = CustomerPhotoConsent &
  ErasureLifecycle & { readonly id: CustomerId };

const IDLE: ClientConsentState = {
  clientConsentPhase: ClientConsentPhase.Idle,
};
const RUNNING: ClientConsentState = {
  clientConsentPhase: ClientConsentPhase.Running,
};

export interface ClientCardConsentDeps {
  /** `setPhotoConsent` — optional: unbound, the group is absent. */
  readonly consentPorts: PhotoConsentPorts | null;
  /** Mints each act's `operationId`; unbound, the group is absent. */
  readonly ids: IdPorts | null;
  readonly words: Signal<ClientCardWords | null>;
  readonly translateCode: Signal<TranslateCode | null>;
  /** The card's record id: a record kept for another person shows nothing. */
  readonly customerId: Signal<CustomerId | null>;
  readonly online: Signal<boolean>;
  /** Whose card it is: the viewer's roles decide the act. */
  readonly context: Signal<ClientCardContext | null>;
  /** The instant a recorded answer is kept under until the record is read again. */
  readonly now: () => UtcEpochMs;
}

export interface ClientCardConsent {
  /** «Снимки от посещенията»; `null` — no group. */
  readonly photoConsent: Signal<ClientPhotoConsentVm | null>;
  /** «Съгласи се лично» / «Оттегли съгласието»: the group's one act. */
  readonly setPhotoConsent: (photoConsent: PhotoConsent) => Promise<void>;
  /** The record as read (or none): its answer and erasure tag. */
  readonly setRecord: (record: ClientConsentRecord | null) => void;
  /** A new person: the record, the act and its line forgotten. */
  readonly reset: () => void;
}

/**
 * The client's photo consent on the staff card (catalogue-editor
 * «Gallery», owner ruling 2026-12-17): the answer as the record holds it,
 * and the act recording the client's answer told in person —
 * `setPhotoConsent` naming the record, under ONE operation id per act (a
 * retry of a refused act sends the same call again; the server answers a
 * replay as the first call).
 */
export function createClientCardConsent(
  deps: ClientCardConsentDeps,
): ClientCardConsent {
  const _record = signal<ClientConsentRecord | null>(null);
  const _state = signal<ClientConsentState>(IDLE);
  /** The act not yet answered with a saved answer; `null` once one came back. */
  let pending: PhotoConsentCall.Set | null = null;

  const photoConsent = computed<ClientPhotoConsentVm | null>(() => {
    const record = _record();
    const words = deps.words();
    const translateCode = deps.translateCode();
    if (
      deps.consentPorts === null ||
      deps.ids === null ||
      record === null ||
      words === null ||
      translateCode === null ||
      record.id !== deps.customerId()
    ) {
      return null;
    }
    return clientPhotoConsentVm({
      words: words.photoConsent,
      record,
      viewerRoles: deps.context()?.viewer?.roles ?? [],
      online: deps.online(),
      state: _state(),
      translateCode,
    });
  });

  /** The act's call: the kept one for this record and answer, else one under a freshly minted id. */
  const callFor = (
    customerId: CustomerId,
    answer: PhotoConsent,
    ids: IdPorts,
  ): PhotoConsentCall.Set | null => {
    const kept = pending;
    if (
      kept !== null &&
      kept.customerId === customerId &&
      kept.photoConsent === answer
    ) {
      return kept;
    }
    const operationId = ClientOperationId.parse(ids.nextId());
    pending = operationId.ok
      ? { customerId, photoConsent: answer, operationId: operationId.value }
      : null;
    return pending;
  };

  const setPhotoConsent = async (answer: PhotoConsent): Promise<void> => {
    const ports = deps.consentPorts;
    const ids = deps.ids;
    const record = untracked(_record);
    // Only the act the group offers, one at a time.
    if (
      ports === null ||
      ids === null ||
      record === null ||
      untracked(photoConsent)?.action?.photoConsent !== answer ||
      untracked(_state).clientConsentPhase === ClientConsentPhase.Running
    ) {
      return;
    }
    const call = callFor(record.id, answer, ids);
    if (call === null) {
      _state.set({
        clientConsentPhase: ClientConsentPhase.Refused,
        consentError: PipelineError.bare(PipelineErrorCode.Unknown),
      });
      return;
    }
    _state.set(RUNNING);
    const saved = await ports.setPhotoConsent(call);
    // Another person on the card by now: the answer is theirs no longer.
    const now = untracked(_record);
    if (now === null || now.id !== record.id) return;
    if (!saved.ok) {
      _state.set({
        clientConsentPhase: ClientConsentPhase.Refused,
        consentError: saved.error,
      });
      return;
    }
    pending = null;
    _record.set({
      ...now,
      ...CustomerPhotoConsent.recorded(
        saved.value.photoConsent,
        deps.now(),
        PhotoConsentSource.Staff,
      ),
    });
    _state.set({
      clientConsentPhase: ClientConsentPhase.Done,
      photoConsent: saved.value.photoConsent,
    });
  };

  return {
    photoConsent,
    setPhotoConsent,
    setRecord: (record) => {
      _record.set(record);
      // A fresh read forgets the last act's line (an act on its way keeps it).
      if (untracked(_state).clientConsentPhase !== ClientConsentPhase.Running) {
        _state.set(IDLE);
      }
    },
    reset: () => {
      _record.set(null);
      _state.set(IDLE);
      pending = null;
    },
  };
}
