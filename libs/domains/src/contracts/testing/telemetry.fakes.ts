import type { ClientIssue } from '@creativo/domains/customers/components';
import type { ClientIssuePorts } from '@creativo/domains/contracts/ports';

/**
 * The client issue sink (OR-34), recording: every issue handed over is
 * pushed to `reported`, in order, one batch after another — nothing is
 * deduplicated, capped or sent (that is the web reporter's adapter).
 */
export function recordingClientIssuePorts(): {
  readonly ports: ClientIssuePorts;
  readonly reported: readonly ClientIssue[];
} {
  const reported: ClientIssue[] = [];
  return {
    reported,
    ports: {
      reportClientIssues: (issues) => {
        reported.push(...issues);
      },
    },
  };
}
