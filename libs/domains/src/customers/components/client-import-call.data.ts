import {
  type ClientOperationId,
  Result,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';

const outcome = {
  Create: 'CREATE',
  AddEmail: 'ADD_EMAIL',
  Created: 'CREATED',
  Updated: 'UPDATED',
  Existing: 'EXISTING',
  Repeated: 'REPEATED',
  Ambiguous: 'AMBIGUOUS',
  Account: 'ACCOUNT',
  Erased: 'ERASED',
  Invalid: 'INVALID',
  Changed: 'CHANGED',
  Skipped: 'SKIPPED',
} as const;

/** Empty approvals request a dry run. Otherwise each entry addresses its own row. */
export type ClientImportCall = {
  readonly source: string;
  readonly approvals: readonly ClientImportCall.Approval[];
  readonly operationId: ClientOperationId;
};

export const ClientImportCall = {
  outcome,
  MAX_ROWS: 25,
  MAX_CHARS: 12_000,

  selectable(
    value: ClientImportCall.Outcome,
  ): value is ClientImportCall.Action {
    return value === outcome.Create || value === outcome.AddEmail;
  },

  totals(report: ClientImportCall.Report) {
    let created = 0;
    let updated = 0;
    for (const value of report.outcomes) {
      if (value === outcome.Created) created++;
      if (value === outcome.Updated) updated++;
    }
    const total = report.outcomes.length;
    return { total, created, updated, skipped: total - created - updated };
  },

  approvalsOf(raw: unknown): readonly ClientImportCall.Approval[] | null {
    if (!Array.isArray(raw) || raw.length > ClientImportCall.MAX_ROWS)
      return null;
    const approvals: ClientImportCall.Approval[] = [];
    for (const item of raw) {
      if (
        item !== null &&
        item !== outcome.Create &&
        item !== outcome.AddEmail
      ) {
        return null;
      }
      approvals.push(item);
    }
    return approvals;
  },

  /** Never echo contact details, account ids or stored values. */
  decode(raw: unknown): Result<ClientImportCall.Report, PipelineError> {
    const values = StoredFields.field(raw, 'outcomes');
    if (
      !Array.isArray(values) ||
      !values.length ||
      values.length > ClientImportCall.MAX_ROWS
    ) {
      return CallAnswer.unusable();
    }
    const outcomes: ClientImportCall.Outcome[] = [];
    for (const value of values) {
      if (!Tag.has(outcome, value)) return CallAnswer.unusable();
      outcomes.push(value);
    }
    return Result.ok({ outcomes });
  },
} as const;

export namespace ClientImportCall {
  export type Outcome = (typeof outcome)[keyof typeof outcome];
  export type Action = typeof outcome.Create | typeof outcome.AddEmail;
  export type Approval = Action | null;
  export type Report = { readonly outcomes: readonly Outcome[] };
}
