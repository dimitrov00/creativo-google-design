import { type Signal, computed, signal, untracked } from '@angular/core';
import {
  type ClientErasureState,
  type ClientExportState,
  clientErasureVm,
  clientPrivacyVm,
} from '../client-privacy.presenter';
import type { ClientCardContext } from '../client-card.contracts';
import type { ClientCardWords } from '../client-card.words';
import {
  ClientErasurePhase,
  type ClientErasureVm,
  ClientExportPhase,
  type ClientPrivacyVm,
} from '../client-pages.vm';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type {
  ClientPrivacyCall,
  ErasureStatus,
} from '@creativo/domains/governance/components';
import { Roles } from '@creativo/domains/identity/components';
import { completeClientErasure } from '@creativo/domains/governance/pipelines';
import type { ClientPrivacyGatewayPorts } from '@creativo/domains/governance/ports';
import type { IdPorts } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  type CustomerId,
} from '@creativo/domains/foundation/primitives';
import { ClientPrivacySystem } from '@creativo/domains/governance/systems';
import type { TranslateCode } from '@creativo/infrastructure/i18n';

/** No export asked (or the last one forgotten with its person). */
const EXPORT_IDLE: ClientExportState = {
  clientExportPhase: ClientExportPhase.Idle,
};

/** No erasure act on its way (or the last one's line forgotten). */
const ERASURE_IDLE: ClientErasureState = {
  clientErasurePhase: ClientErasurePhase.Idle,
};

/**
 * A previewed erasure act waiting for the admin's answer (the ONE alert is
 * open): the act's ONE `ClientPrivacyCall` — the record and the act's own
 * minted id, captured at the preview — sent verbatim at confirm.
 */
interface PendingErasure {
  readonly call: ClientPrivacyCall;
  readonly preview: ClientPrivacyCall.ErasurePreview;
}

export interface ClientCardPrivacyDeps {
  readonly privacyPorts: ClientPrivacyGatewayPorts | null;
  readonly ids: IdPorts | null;
  readonly privacyOn: boolean;
  readonly words: Signal<ClientCardWords | null>;
  readonly translateCode: Signal<TranslateCode | null>;
  readonly customerId: Signal<CustomerId | null>;
  readonly online: Signal<boolean>;
  readonly context: Signal<ClientCardContext | null>;
}

export interface ClientCardPrivacy {
  readonly privacy: Signal<ClientPrivacyVm | null>;
  readonly erasure: Signal<ClientErasureVm | null>;
  readonly exportData: () => Promise<ClientPrivacyCall.Exported | null>;
  readonly previewErasure: (customerId: CustomerId) => Promise<void>;
  readonly confirmErasure: () => Promise<void>;
  readonly dismissErasure: () => void;
  readonly reset: () => void;
  readonly onReopenSame: () => void;
  readonly setErasureStatus: (erasureState: ErasureStatus | null) => void;
  readonly needsErasureStatus: () => boolean;
}

/**
 * GDPR privacy export and erasure state for `ClientCardStore`
 * (audit-hardening Phase 3, WS-C / WS-D).
 */
export function createClientCardPrivacy(
  deps: ClientCardPrivacyDeps,
): ClientCardPrivacy {
  const eraseLoop =
    deps.privacyPorts === null
      ? null
      : completeClientErasure(deps.privacyPorts);

  /** Where the admin's export of this person stands (L). */
  const _export = signal<ClientExportState>(EXPORT_IDLE);
  /**
   * The export act not yet answered with a bundle — ONE `ClientPrivacyCall`,
   * minted on its first tap and sent again verbatim by a retry of the same
   * act (the server answers a replay of one operation id as the first call);
   * `null` once a bundle came back, and for another person.
   */
  let exportCall: ClientPrivacyCall | null = null;
  /**
   * The record's erasure tag (`erasureStatus`), read with the record and
   * kept beside `_customerId`; refreshed by every preview and erasure answer
   * about the record. `null` while the record is unknown, or for none.
   */
  const _erasureStatus = signal<ErasureStatus | null>(null);
  /** Where the admin's erasure act stands (L). */
  const _erasure = signal<ClientErasureState>(ERASURE_IDLE);
  /** The previewed act the ONE alert asks about; `null` — no alert. */
  const _pendingErasure = signal<PendingErasure | null>(null);
  /** The preview the alert was last opened on: its words stay while it leaves. */
  const _erasurePreview = signal<ClientPrivacyCall.ErasurePreview | null>(null);
  /**
   * The walk-in records sharing the person's phone or e-mail, as the
   * record's last preview named them (P3-L-7) — kept after the act (the
   * stamp clears the values they derive from), each one's own act.
   */
  const _erasureSiblings = signal<readonly CustomerId[]>([]);
  /**
   * The sibling records the open alert's act names, set with its preview:
   * for the card's own record the list the card keeps (the rows beside the
   * alert — a preview after the stamp names none), for a sibling's own act
   * its preview's list. The alert counts this list (P3-DEP-35).
   */
  const _alertSiblings = signal<readonly CustomerId[]>([]);
  /**
   * The erasure act in flight — its call, from the preview to the last
   * answer; an answer for another act, or for a person no longer on the
   * card, is dropped.
   */
  let erasureCall: ClientPrivacyCall | null = null;

  /** The card's record, or a sibling record its last preview named. */
  const erasureTargets = (customerId: CustomerId): boolean =>
    customerId === untracked(deps.customerId) ||
    untracked(_erasureSiblings).includes(customerId);

  /** The act's call: the kept one for this record, else one under a freshly minted id. */
  const exportCallFor = (
    customerId: CustomerId,
    ids: IdPorts,
  ): ClientPrivacyCall | null => {
    const kept = exportCall;
    if (kept !== null && kept.customerId === customerId) return kept;
    const operationId = ClientOperationId.parse(ids.nextId());
    exportCall = operationId.ok
      ? { customerId, operationId: operationId.value }
      : null;
    return exportCall;
  };

  /**
   * L «Лични данни» (audit-hardening Phase 3, WS-C) — the admin's privacy
   * block, a separate block after the exits (never part of `overview`).
   * `null` — absent — without the callables' port or the id source, with
   * `client.privacy` off, for a viewer who is not the shop's admin
   * (`Roles.handlesClientPrivacy`: not a barber, a receptionist or the
   * sysadmin), before the client record is known (a typed guest has none;
   * a walk-in's record is known at once, S-WS-F), and offline. A gone
   * visit keeps it: the export writes nothing to the visit.
   */
  const privacy: Signal<ClientPrivacyVm | null> = computed(() => {
    const words = deps.words();
    const translateCode = deps.translateCode();
    if (
      deps.privacyPorts === null ||
      deps.ids === null ||
      !deps.privacyOn ||
      words === null ||
      translateCode === null ||
      deps.customerId() === null ||
      !deps.online() ||
      !Roles.handlesClientPrivacy(deps.context()?.viewer?.roles ?? [])
    ) {
      return null;
    }
    return clientPrivacyVm({
      words: words.privacy,
      exportState: _export(),
      translateCode,
    });
  });

  /**
   * L — the erasure's rows (audit-hardening Phase 3, WS-D, P3-DEP-22) in
   * the privacy block: present exactly when the block is, once the record's
   * erasure tag is known. The record's row is what
   * `ClientPrivacySystem.erasureOffer` offers for that tag (erase, resume,
   * re-sweep — Law 10.2: the presenter only words it).
   */
  const erasure: Signal<ClientErasureVm | null> = computed(() => {
    const words = deps.words();
    const translateCode = deps.translateCode();
    const erasureStatus = _erasureStatus();
    if (
      privacy() === null ||
      words === null ||
      translateCode === null ||
      erasureStatus === null
    ) {
      return null;
    }
    return clientErasureVm({
      words: words.erasure,
      offer: ClientPrivacySystem.erasureOffer(erasureStatus),
      erasureState: _erasure(),
      alertOpen: _pendingErasure() !== null,
      preview: _erasurePreview(),
      siblings: _erasureSiblings(),
      alertSiblings: _alertSiblings(),
      translateCode,
    });
  });

  /**
   * «Изтегли данните»: `exportClientData` for the person's record, under
   * ONE operation id per act — minted on the act's first tap and kept for
   * its retry, so a replay answers what the first call did. Answers the
   * bundle for the page to save (the DOM is the component's), or `null`:
   * refused (its words on the block), no block, an export already on its
   * way, or the person changed while it ran (the answer is dropped).
   */
  const exportData = async (): Promise<ClientPrivacyCall.Exported | null> => {
    const ports = deps.privacyPorts;
    const ids = deps.ids;
    const customerId = untracked(deps.customerId);
    if (
      ports === null ||
      ids === null ||
      customerId === null ||
      untracked(privacy) === null ||
      untracked(_export).clientExportPhase === ClientExportPhase.Running
    ) {
      return null;
    }
    const call = exportCallFor(customerId, ids);
    if (call === null) {
      // A minted name the wire cannot carry: refused before anything goes out.
      _export.set({
        clientExportPhase: ClientExportPhase.Refused,
        exportError: PipelineError.bare(PipelineErrorCode.InvalidRequest),
      });
      return null;
    }
    _export.set({ clientExportPhase: ClientExportPhase.Running });
    const answer = await ports.exportClientData(call);
    if (exportCall !== call) return null;
    if (!answer.ok) {
      _export.set({
        clientExportPhase: ClientExportPhase.Refused,
        exportError: answer.error,
      });
      return null;
    }
    exportCall = null;
    _export.set({ clientExportPhase: ClientExportPhase.Done });
    return answer.value;
  };

  /**
   * «Изтрий личните данни» (the record) or a sibling's row: ONE act — its
   * operation id minted here, captured with the record as ONE
   * `ClientPrivacyCall` beside the read-only preview's census, which opens
   * the ONE alert. Only the card's record or a sibling its last preview
   * named; nothing while another act is on its way or awaits its answer,
   * without the rows, or offline. A refused preview opens no alert: its
   * words go on the rows' line.
   */
  const previewErasure = async (customerId: CustomerId): Promise<void> => {
    const ports = deps.privacyPorts;
    const ids = deps.ids;
    const phase = untracked(_erasure).clientErasurePhase;
    if (
      ports === null ||
      ids === null ||
      untracked(erasure) === null ||
      !erasureTargets(customerId) ||
      untracked(_pendingErasure) !== null ||
      phase === ClientErasurePhase.Previewing ||
      phase === ClientErasurePhase.Running
    ) {
      return;
    }
    const operationId = ClientOperationId.parse(ids.nextId());
    if (!operationId.ok) {
      // A minted name the wire cannot carry: refused before anything goes out.
      erasureCall = null;
      _erasure.set({
        clientErasurePhase: ClientErasurePhase.Refused,
        erasureError: PipelineError.bare(PipelineErrorCode.InvalidRequest),
      });
      return;
    }
    const call: ClientPrivacyCall = {
      customerId,
      operationId: operationId.value,
    };
    erasureCall = call;
    _erasure.set({ clientErasurePhase: ClientErasurePhase.Previewing });
    const answer = await ports.previewClientErasure(call);
    if (erasureCall !== call) return;
    if (!answer.ok) {
      erasureCall = null;
      _erasure.set({
        clientErasurePhase: ClientErasurePhase.Refused,
        erasureError: answer.error,
      });
      return;
    }
    const preview = answer.value;
    const own = customerId === untracked(deps.customerId);
    if (own) {
      _erasureStatus.set(preview.erasureStatus);
      // A preview after the stamp names no sibling: the list kept stays.
      _erasureSiblings.set(
        ClientPrivacySystem.siblingsAfterPreview(
          untracked(_erasureSiblings),
          preview,
        ),
      );
    }
    _erasure.set(ERASURE_IDLE);
    _erasurePreview.set(preview);
    // The alert counts the rows the card shows beside it for its own record.
    _alertSiblings.set(
      own ? untracked(_erasureSiblings) : preview.erasureSiblingCustomerIds,
    );
    _pendingErasure.set({ call, preview });
  };

  /**
   * The alert's «Изтрий»: EXACTLY the call captured at the preview, sent
   * through `completeClientErasure` (the same act until the server says it
   * is done, or «not finished yet»). Never re-reads the card's record: an
   * act whose record is no longer the card's (or one of its siblings) is
   * dropped and calls nothing. The record's tag follows the answer; a
   * sibling whose erasure is done leaves the list.
   */
  const confirmErasure = async (): Promise<void> => {
    const pending = untracked(_pendingErasure);
    const loop = eraseLoop;
    _pendingErasure.set(null);
    if (pending === null || loop === null) return;
    const call = pending.call;
    if (
      erasureCall !== call ||
      !erasureTargets(call.customerId) ||
      untracked(erasure) === null
    ) {
      erasureCall = null;
      _erasure.set(ERASURE_IDLE);
      return;
    }
    _erasure.set({ clientErasurePhase: ClientErasurePhase.Running });
    const answer = await loop(call);
    if (erasureCall !== call) return;
    erasureCall = null;
    if (!answer.ok) {
      _erasure.set({
        clientErasurePhase: ClientErasurePhase.Refused,
        erasureError: answer.error,
      });
      return;
    }
    const result = answer.value;
    if (call.customerId === untracked(deps.customerId)) {
      _erasureStatus.set(result.erasureStatus);
    } else if (result.erasureDone) {
      _erasureSiblings.update((siblings) =>
        siblings.filter((sibling) => sibling !== call.customerId),
      );
    }
    _erasure.set(
      result.erasureDone
        ? ERASURE_IDLE
        : { clientErasurePhase: ClientErasurePhase.Unfinished },
    );
  };

  /** The alert's «Отказ», Escape or the scrim: the previewed act is dropped — nothing is called. */
  const dismissErasure = (): void => {
    if (untracked(_pendingErasure) === null) return;
    _pendingErasure.set(null);
    erasureCall = null;
    _erasure.set(ERASURE_IDLE);
  };

  return {
    privacy,
    erasure,
    exportData,
    previewErasure,
    confirmErasure,
    dismissErasure,
    reset: () => {
      exportCall = null;
      _export.set(EXPORT_IDLE);
      // A change of person drops any erasure act: a card that switched person
      // while the alert was open erases nobody.
      erasureCall = null;
      _erasure.set(ERASURE_IDLE);
      _pendingErasure.set(null);
      _erasurePreview.set(null);
      _erasureSiblings.set([]);
      _alertSiblings.set([]);
      _erasureStatus.set(null);
    },
    onReopenSame: () => {
      // A re-open of the same person forgets the last export's line (an act
      // still on its way keeps it); a refused act keeps its call for a retry.
      if (untracked(_export).clientExportPhase !== ClientExportPhase.Running) {
        _export.set(EXPORT_IDLE);
      }
      // ... and the erasure's last line, as long as no act is on its way.
      const erasurePhase = untracked(_erasure).clientErasurePhase;
      if (
        erasurePhase === ClientErasurePhase.Unfinished ||
        erasurePhase === ClientErasurePhase.Refused
      ) {
        _erasure.set(ERASURE_IDLE);
      }
    },
    setErasureStatus: (erasureState) => _erasureStatus.set(erasureState),
    needsErasureStatus: () => untracked(_erasureStatus) === null,
  };
}
