import type { Auth } from 'firebase-admin/auth';
import { Email } from '@creativo/domains/foundation/components';
import { Result } from '@creativo/domains/foundation/primitives';
import type { ContactAdminPorts } from '@creativo/domains/identity/ports';
import { authFailure } from './auth-claims.adapter';

/** Admin Auth owns email uniqueness, including accounts without a profile. */
export const contactAdminPorts = (auth: Auth): ContactAdminPorts => ({
  readAuthContact: async (uid) => {
    try {
      const account = await auth.getUser(uid);
      return Result.ok({
        email: account.email ? Email.parse(account.email) : null,
        verified: account.emailVerified,
        disabled: account.disabled,
      });
    } catch (error) {
      return Result.err(authFailure(error));
    }
  },
  setVerifiedContact: async (uid, email) => {
    try {
      await auth.updateUser(uid, { email, emailVerified: true });
      return Result.ok(undefined);
    } catch (error) {
      return Result.err(authFailure(error));
    }
  },
});
