import { InjectionToken } from '@angular/core';
import type { FeedbackCallPorts } from '@creativo/domains/customers/ports';

export const FEEDBACK_CALL_PORTS = new InjectionToken<FeedbackCallPorts>(
  'FEEDBACK_CALL_PORTS',
);
