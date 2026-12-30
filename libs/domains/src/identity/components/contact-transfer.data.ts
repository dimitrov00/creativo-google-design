/** Only a consumed current-inbox challenge can coordinate an Auth change.
 * The demo mailbox is an entry on that same private, expiring receipt. */
export const ContactTransfer = {
  Reserved: 'RESERVED',
  Aborted: 'ABORTED',
  Simulated: 'SIMULATED',
} as const;
export type ContactTransfer =
  (typeof ContactTransfer)[keyof typeof ContactTransfer];
