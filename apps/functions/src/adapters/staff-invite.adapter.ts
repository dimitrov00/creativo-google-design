import type {
  StaffInviteDeliveryPorts,
  StaffInviteKeyPorts,
} from '@creativo/domains/governance/ports';
import { Role } from '@creativo/domains/identity/components';
import type { StaffInvite } from '@creativo/domains/team/entities';
import { hmacSha256Hex } from './crypto.adapter';
import { isOff, messageOrigin } from './delivery-settings';

/** Same transactional stream as the sign-in sender, separate message tag. */
type Settings = {
  readonly serverToken: () => string;
  readonly fromAddress: () => string;
  readonly appOrigin: () => string;
  readonly post: (url: string, init: RequestInit) => Promise<Response>;
};

export const staffInviteKeyPorts = (
  key: () => string,
): StaffInviteKeyPorts => ({
  staffInviteHash: (input) => hmacSha256Hex(key(), input),
});

function message(invite: StaffInvite, origin: string): string {
  const roles = invite.grantedRoles.map((role) =>
    role === Role.Barber
      ? 'бръснар'
      : role === Role.Receptionist
        ? 'рецепция'
        : 'редактор на съдържание',
  );
  const expiry = new Intl.DateTimeFormat('bg-BG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(invite.expiresAtUtcMs);
  return [
    `Здравей, ${invite.inviteeFirstName}!`,
    `${invite.inviterFirstName} те кани в екипа на Creativo като ${roles.join(', ')}.`,
    `Влез с ${invite.inviteeEmail} до ${expiry} UTC, за да прегледаш поканата.`,
    `${origin}/join`,
    'Ако не очакваш тази покана, можеш да пренебрегнеш писмото.',
  ].join('\n\n');
}

export const postmarkStaffInvite = (
  config: Settings,
): StaffInviteDeliveryPorts => ({
  sendStaffInvite: async (invite) => {
    const token = config.serverToken().trim();
    const from = config.fromAddress().trim();
    const origin = messageOrigin(config.appOrigin());
    if (isOff(token) || isOff(from) || !origin) return false;
    try {
      const response = await config.post('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Postmark-Server-Token': token,
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          From: from,
          To: invite.inviteeEmail,
          Subject: 'Покана за екипа на Creativo',
          TextBody: message(invite, origin),
          MessageStream: 'outbound',
          Tag: 'staff-invite',
          TrackOpens: false,
          TrackLinks: 'None',
        }),
      });
      if (!response.ok) return false;
      const reply: unknown = await response.json();
      return (
        typeof reply === 'object' &&
        reply !== null &&
        'ErrorCode' in reply &&
        reply.ErrorCode === 0
      );
    } catch {
      // The provider may echo the recipient. Never log the exception.
      return false;
    }
  },
});
