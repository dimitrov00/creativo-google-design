import {
  StoredFields,
  Tag,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

export const SideCut = {
  Scissors: 'SCISSORS',
  Clippers: 'CLIPPERS',
  Fade: 'FADE',
  Discuss: 'DISCUSS',
} as const;
export type SideCut = (typeof SideCut)[keyof typeof SideCut];

export const HairFinish = {
  Natural: 'NATURAL',
  Textured: 'TEXTURED',
  Sleek: 'SLEEK',
  Discuss: 'DISCUSS',
} as const;
export type HairFinish = (typeof HairFinish)[keyof typeof HairFinish];

export const Conversation = {
  Quiet: 'QUIET',
  Chat: 'CHAT',
  Either: 'EITHER',
} as const;
export type Conversation = (typeof Conversation)[keyof typeof Conversation];

/**
 * Existing receipts are read only for a privacy export. A withdrawn
 * receipt holds its timestamps and revision with all answers cleared.
 */
export type ClientIntakeReceipt = {
  readonly formVersion: number;
  readonly intakeRevision: number;
  readonly consentedAtUtcMs: UtcEpochMs;
} & (ClientIntakeReceipt.Answered | ClientIntakeReceipt.Withdrawn);

export const ClientIntakeReceipt = {
  is(raw: unknown): raw is ClientIntakeReceipt {
    const revision = StoredFields.field(raw, 'intakeRevision');
    const consent = StoredFields.field(raw, 'consentedAtUtcMs');
    if (
      StoredFields.field(raw, 'formVersion') !== 1 ||
      !StoredFields.isCount(revision) ||
      revision === 0 ||
      !UtcEpochMs.is(consent)
    )
      return false;
    const withdrawal = StoredFields.field(raw, 'withdrawnAtUtcMs');
    const side = StoredFields.field(raw, 'sideCut');
    const finish = StoredFields.field(raw, 'hairFinish');
    const chat = StoredFields.field(raw, 'conversation');
    return withdrawal === null
      ? Tag.has(SideCut, side) &&
          Tag.has(HairFinish, finish) &&
          Tag.has(Conversation, chat)
      : UtcEpochMs.is(withdrawal) &&
          UtcEpochMs.compare(withdrawal, consent) >= 0 &&
          side === null &&
          finish === null &&
          chat === null;
  },

  /** Explicit allowlist keeps document and operation ids out of the export. */
  forExport(value: ClientIntakeReceipt): ClientIntakeReceipt {
    const { formVersion, intakeRevision, consentedAtUtcMs, withdrawnAtUtcMs } =
      value;
    return withdrawnAtUtcMs === null
      ? {
          formVersion,
          intakeRevision,
          consentedAtUtcMs,
          withdrawnAtUtcMs,
          sideCut: value.sideCut,
          hairFinish: value.hairFinish,
          conversation: value.conversation,
        }
      : {
          formVersion,
          intakeRevision,
          consentedAtUtcMs,
          withdrawnAtUtcMs,
          sideCut: null,
          hairFinish: null,
          conversation: null,
        };
  },
} as const;

export namespace ClientIntakeReceipt {
  export type Answered = {
    readonly sideCut: SideCut;
    readonly hairFinish: HairFinish;
    readonly conversation: Conversation;
    readonly withdrawnAtUtcMs: null;
  };
  export type Withdrawn = {
    readonly sideCut: null;
    readonly hairFinish: null;
    readonly conversation: null;
    readonly withdrawnAtUtcMs: UtcEpochMs;
  };
}
