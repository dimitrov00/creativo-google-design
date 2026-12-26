import type { BookingCall } from '@creativo/domains/booking/components';
import type { AppointmentId } from '@creativo/domains/foundation/primitives';
import type { VisitEditWritePorts } from '@creativo/domains/booking/ports';

/** One write `scriptedVisitEditWritePorts` was asked for, in order — named by its bundle member. */
export type VisitEditWriteCall =
  | {
      readonly port: 'sendStaffEdit';
      readonly intent: BookingCall.StaffEditIntent;
    }
  | {
      readonly port: 'saveTeamNoteText';
      readonly appointmentId: AppointmentId;
      readonly text: string | null;
    }
  | { readonly port: 'sendSeatTip'; readonly request: BookingCall.TipIntent };

/** How `scriptedVisitEditWritePorts` answers — every part optional. */
export type VisitEditWriteScript = {
  /** Every write, recorded in order — the spec's own array. */
  readonly calls?: VisitEditWriteCall[];
  /** Whether the staff-edit batch lands (`true` unless given). */
  readonly staffEdit?: boolean;
  /** Whether the team note is written (`true` unless given). */
  readonly teamNote?: boolean;
  /** Whether the tip is recorded (`true` unless given). */
  readonly seatTip?: boolean;
};

/**
 * The visit sheet's three writes (OR-4), scripted and recorded: each call
 * pushed to `calls` in the order it was made — what a `saveVisitEdit` spec
 * asserts the sequence by — and answered `true` (landed) unless the script
 * says otherwise. Nothing is stored: the store's writers own the state.
 */
export function scriptedVisitEditWritePorts(
  script: VisitEditWriteScript = {},
): VisitEditWritePorts {
  const calls = script.calls ?? [];
  return {
    sendStaffEdit: async (intent) => {
      calls.push({ port: 'sendStaffEdit', intent });
      return script.staffEdit ?? true;
    },
    saveTeamNoteText: async (appointmentId, text) => {
      calls.push({ port: 'saveTeamNoteText', appointmentId, text });
      return script.teamNote ?? true;
    },
    sendSeatTip: async (request) => {
      calls.push({ port: 'sendSeatTip', request });
      return script.seatTip ?? true;
    },
  };
}
