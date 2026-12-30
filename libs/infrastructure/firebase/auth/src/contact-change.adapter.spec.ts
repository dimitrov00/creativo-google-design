import { describe, expect, it, vi } from 'vitest';
import type { Auth } from 'firebase/auth';
import { Callables } from '@creativo/domains/contracts/ports';
import { Email } from '@creativo/domains/foundation/components';
import { OtpId, Result, UserId } from '@creativo/domains/foundation/primitives';
import { OtpCode } from '@creativo/domains/identity/components';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { contactChangePorts } from './contact-change.adapter';

const owner = UserId.of('email-owner');
const request = { replacementEmail: Email.of('new@example.com') };
const pair = {
  currentId: OtpId.of('current'),
  replacementId: OtpId.of('replacement'),
};
const proof = {
  ...pair,
  currentCode: OtpCode.of('012345'),
  replacementCode: OtpCode.of('432100'),
};

function makeAuth(claims: Record<string, unknown> = {}, emulated = true) {
  return {
    emulatorConfig: emulated ? {} : null,
    currentUser: {
      uid: owner,
      getIdTokenResult: vi.fn().mockResolvedValue({ claims }),
    },
  };
}

function fixture(active: ReturnType<typeof makeAuth>) {
  const calls: GatewayCall[] = [];
  const ports = contactChangePorts(
    active as unknown as Auth,
    scriptedGatewayPorts(
      {
        [Callables.RequestContactChange]: () => Result.ok(pair),
        [Callables.ConfirmContactChange]: () => Result.ok({ changed: true }),
      },
      calls,
    ),
  );
  return { calls, ports };
}

describe('contactChangePorts', () => {
  it('sends only the replacement and then the two independent proofs', async () => {
    const { ports, calls } = fixture(makeAuth());
    expect(await ports.requestContactChange(owner, request)).toEqual(
      Result.ok(pair),
    );
    expect(await ports.confirmContactChange(owner, proof)).toEqual(
      Result.ok({ changed: true }),
    );
    expect(calls.map((call) => call.input)).toEqual([request, proof]);
  });

  it('never sends on a live, unverified, switched or read-as session', async () => {
    const unreadable = makeAuth();
    unreadable.currentUser.getIdTokenResult.mockRejectedValue(
      new Error('offline'),
    );
    const switched = makeAuth();
    switched.currentUser.getIdTokenResult.mockImplementation(async () => {
      switched.currentUser = { ...switched.currentUser };
      return { claims: {} };
    });
    for (const auth of [
      makeAuth({}, false),
      makeAuth({ imp: 'read-as-1' }),
      unreadable,
      switched,
    ]) {
      const { ports, calls } = fixture(auth);
      expect((await ports.requestContactChange(owner, request)).ok).toBe(false);
      expect((await ports.confirmContactChange(owner, proof)).ok).toBe(false);
      expect(calls).toHaveLength(0);
    }
    const { ports, calls } = fixture(makeAuth());
    expect(
      (await ports.confirmContactChange(UserId.of('other'), proof)).ok,
    ).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
