import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  ClientOperationId,
  Result,
} from '@creativo/domains/foundation/primitives';

/** Verify the latest staff disposition. The desk can name neither recipient
 * nor message. Success refers to the inbox alone, never to external delivery. */
export type VisitNoticeCall = {
  readonly appointmentId: AppointmentId;
  readonly revision: number;
  readonly cancelled: boolean;
  readonly operationId: ClientOperationId;
};

export const VisitNoticeCall = {
  accepts(raw: unknown): raw is VisitNoticeCall {
    const row = CallAnswer.read(raw);
    return (
      row !== null &&
      AppointmentId.is(row['appointmentId']) &&
      ClientOperationId.is(row['operationId']) &&
      typeof row['cancelled'] === 'boolean' &&
      typeof row['revision'] === 'number' &&
      Number.isSafeInteger(row['revision']) &&
      row['revision'] >= 0
    );
  },
  decode(raw: unknown): Result<VisitNoticeCall.Answer, PipelineError> {
    const recorded = CallAnswer.read(raw)?.['recorded'];
    return recorded === true ? Result.ok({ recorded }) : CallAnswer.unusable();
  },
} as const;

export namespace VisitNoticeCall {
  export type Answer = { readonly recorded: true };
}
