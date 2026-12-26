import {
  CustomerPhotoConsent,
  type PhotoConsent,
} from '@creativo/domains/customers/components';
import type { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  type PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { PhotoConsentSystem } from '@creativo/domains/customers/systems';
import {
  type TranslateCode,
  wordPipelineError,
} from '@creativo/infrastructure/i18n';
import type { ClientPhotoConsentWords } from './client-card.words';
import {
  ClientConsentPhase,
  type ClientPhotoConsentVm,
} from './client-pages.vm';

/** The staff act as the store holds it: the phase, the answer it recorded, the refusal it met. */
export type ClientConsentState =
  | {
      readonly clientConsentPhase:
        typeof ClientConsentPhase.Idle | typeof ClientConsentPhase.Running;
    }
  | {
      readonly clientConsentPhase: typeof ClientConsentPhase.Done;
      readonly photoConsent: PhotoConsent;
    }
  | {
      readonly clientConsentPhase: typeof ClientConsentPhase.Refused;
      readonly consentError: PipelineError;
    };

/** What the consent's group is worded from. */
export interface ClientConsentInput {
  /** The group's words in the card's language (`clientCard.photoConsent.*`). */
  readonly words: ClientPhotoConsentWords;
  /** The client record's answer and erasure tag, as last read or recorded. */
  readonly record: CustomerPhotoConsent & ErasureLifecycle;
  /** The viewer's roles — whose act it may be. */
  readonly viewerRoles: readonly string[];
  /** The network: offline, the act that writes is gone. */
  readonly online: boolean;
  /** Where the staff act stands. */
  readonly state: ClientConsentState;
  /** `errors.<code>` in the card's language, the code itself when the catalogue has none. */
  readonly translateCode: TranslateCode;
}

/**
 * «Снимки от посещенията» in words. Where the answer stands is
 * `CustomerPhotoConsent.stanceOf`; which act staff may take, if any, is
 * `PhotoConsentSystem.staffAnswerOf` (a role that works the book, a record
 * not being erased) — offline, none; this only words them. A refusal is
 * said in the server's own words when the catalogue has them
 * (`wordPipelineError`), else the generic `PIPELINE_UNKNOWN` line.
 */
export function clientPhotoConsentVm(
  input: ClientConsentInput,
): ClientPhotoConsentVm {
  const { words, record, state } = input;
  const answer = input.online
    ? PhotoConsentSystem.staffAnswerOf(input.viewerRoles, record)
    : null;
  return {
    title: words.title,
    stance: words.stance[CustomerPhotoConsent.stanceOf(record)],
    source:
      record.photoConsentSource === null
        ? null
        : words.source[record.photoConsentSource],
    action:
      answer === null
        ? null
        : { label: words.act[answer], photoConsent: answer },
    busy: state.clientConsentPhase === ClientConsentPhase.Running,
    consentStatus: statusOf(input),
    note: words.note,
  };
}

/** The line under the group: nothing while idle or on its way. */
function statusOf(input: ClientConsentInput): string | null {
  const state = input.state;
  switch (state.clientConsentPhase) {
    case ClientConsentPhase.Idle:
    case ClientConsentPhase.Running:
      return null;
    case ClientConsentPhase.Done:
      return input.words.done[state.photoConsent];
    case ClientConsentPhase.Refused:
      return wordPipelineError(
        state.consentError,
        input.translateCode,
        PipelineErrorCode.Unknown,
      );
  }
}
