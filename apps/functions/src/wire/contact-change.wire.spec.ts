import { describe, expect, it } from 'vitest';
import { IdentityCall } from '@creativo/domains/identity/components';
import {
  decodeContactConfirmation,
  decodeContactRequest,
} from './contact-change.wire';

const auth = { uid: 'real-owner', token: { sessionRevision: 'real-revision' } };
const data = {
  userId: 'impostor',
  sessionRevision: 'fake-revision',
  currentId: 'first',
  replacementId: 'second',
  currentCode: '012345',
  replacementCode: '678901',
  replacementEmail: '  Changed@example.com ',
};

describe('verified inbox wire', () => {
  it('takes the identity from the verified token and canonicalises the new address', () => {
    expect(decodeContactRequest({ auth, data })).toEqual({
      ok: true,
      value: {
        userId: 'real-owner',
        sessionRevision: 'real-revision',
        replacementEmail: 'changed@example.com',
      },
    });
    expect(decodeContactConfirmation({ auth, data })).toMatchObject({
      ok: true,
      value: {
        userId: auth.uid,
        sessionRevision: 'real-revision',
        currentCode: '012345',
      },
    });
    expect(decodeContactRequest({ data }).ok).toBe(false);
    expect(decodeContactConfirmation({ data }).ok).toBe(false);
  });

  it('refuses incomplete, repeated and ill-typed challenges without echoing the codes', () => {
    for (const bad of [
      { replacementId: data.currentId },
      { currentCode: 123456 },
      { replacementCode: 'abc' },
    ]) {
      const refusal = decodeContactConfirmation({
        auth,
        data: { ...data, ...bad },
      });
      expect(refusal.ok).toBe(false);
      expect(JSON.stringify(refusal)).not.toContain(data.currentCode);
      expect(JSON.stringify(refusal)).not.toContain(data.replacementCode);
    }
    expect(
      decodeContactRequest({
        auth,
        data: { replacementEmail: 'not-an-address' },
      }).ok,
    ).toBe(false);
    expect(
      IdentityCall.decodeContactChallenges({
        currentId: 'a',
        replacementId: 'a',
      }).ok,
    ).toBe(false);
    expect(IdentityCall.decodeContactChallenges({ currentId: 'a' }).ok).toBe(
      false,
    );
    expect(
      IdentityCall.decodeContactChallenges({
        currentId: 'a',
        replacementId: 'b',
      }).ok,
    ).toBe(true);
  });
});
