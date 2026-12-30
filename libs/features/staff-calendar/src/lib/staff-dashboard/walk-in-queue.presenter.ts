import { WalkInCall } from '@creativo/domains/booking/components';
import { WalkInQueueSystem } from '@creativo/domains/booking/systems';
import type { TimeZone } from '@creativo/domains/foundation/primitives';
import { formatInstant } from '@creativo/ui/foundations/formatting';

const { state, action } = WalkInCall;
const stateWords = {
  [state.Waiting]: 'staff.walkIn.waiting',
  [state.Called]: 'staff.walkIn.called',
  [state.Skipped]: 'staff.walkIn.skipped',
  [state.Seated]: 'staff.walkIn.seated',
} as const;
export const queueNotice = {
  [action.Read]: 'staff.walkIn.refreshed',
  [action.Add]: 'staff.walkIn.added',
  [action.Call]: 'staff.walkIn.callNotice',
  [action.Skip]: 'staff.walkIn.skipNotice',
  [action.Check]: 'staff.walkIn.checked',
  [action.Seat]: 'staff.walkIn.seatNotice',
} as const;

export function queueTicketVm(
  ticket: WalkInCall.Ticket,
  zone: TimeZone,
  locale: string,
) {
  return {
    ...ticket,
    word: stateWords[ticket.ticketState],
    joined: formatInstant(ticket.joinedAtUtcMs, zone, locale, {
      hour: '2-digit',
      minute: '2-digit',
    }),
    call: WalkInQueueSystem.canCall(ticket),
    skip: WalkInQueueSystem.canSkip(ticket),
    seat: WalkInQueueSystem.canSeat(ticket),
  };
}
