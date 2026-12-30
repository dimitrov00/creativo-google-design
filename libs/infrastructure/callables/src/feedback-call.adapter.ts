import { Callables } from '@creativo/domains/contracts/ports';
import type { FeedbackCallPorts } from '@creativo/domains/customers/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';

export const feedbackCallPorts = (
  gateway: GatewayPorts,
): FeedbackCallPorts => ({
  visitFeedback: gateway.callableClient(Callables.VisitFeedback),
  readServiceRatings: gateway.callableClient(Callables.ReadServiceRatings),
});
