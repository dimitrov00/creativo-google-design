import { describe, expect, it } from 'vitest';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type { CommitPlan } from '@creativo/domains/contracts/ports';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
  sequentialIds,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { Email } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AuthDeployment,
  ContactTransfer,
  OtpCode,
} from '@creativo/domains/identity/components';
import {
  customerFixture,
  fixedOtpCryptoPorts,
  fixedTenantPorts,
  recordingOtpDeliveryPorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  confirmContactChange,
  requestContactChange,
} from './contact-transfer.pipeline';

const initial = Email.of('former@example.com');
const replacement = Email.of('next@example.com');
const owner = registeredUserFixture({ email: initial });
const session = { userId: owner.id, sessionRevision: null };
const input = { ...session, replacementEmail: replacement };
const path = Collections.Users + '/' + owner.id;
const unavailable = PipelineError.bare(PipelineErrorCode.Unavailable);

function rig(failure = '') {
  let authEmail = initial;
  let interrupted = false;
  let revocations = 0;
  const store = memoryStore([
    { path: [Collections.Users, owner.id], body: bodyOf(owner) },
  ]);
  const tx = memoryTxPorts(store, {
    nowUtcMs: () => FIXTURE_NOW_UTC_MS,
    nextId: sequentialIds('contact'),
  });
  const customerId = CustomerId.forUser(owner.id, tx.hash);
  const customerPath = Collections.Customers + '/' + customerId;
  store.set(
    customerPath,
    bodyOf(
      customerFixture({ id: customerId, userId: owner.id, email: initial }),
    ),
  );
  const device = [
    Collections.Users,
    owner.id,
    Subcollections.PushDevices,
    'old',
  ].join('/');
  store.set(device, { endpoint: 'inactive' });
  const delivery = recordingOtpDeliveryPorts();
  const down = RepositoryError.writeFailed(null, 'unavailable');
  const commit: CommitPlan = async (read, decide) => {
    // Interrupt only the first database commit after the provider write.
    const finalising = !interrupted && authEmail === replacement;
    if (finalising) interrupted = true;
    if (finalising && failure === 'before') return Result.err(down);
    const answer = await tx.commit(read, decide);
    return finalising && failure === 'after' ? Result.err(down) : answer;
  };
  const ports = {
    ...tx,
    commit,
    ...fixedOtpCryptoPorts(),
    ...fixedTenantPorts(),
    ...delivery.ports,
    log: recordingTelemetry().log,
    authDeployment: AuthDeployment.DEFAULT,
    contactChangeEnabled: () => failure !== 'disabled',
    readAuthContact: async () =>
      Result.ok({ email: authEmail, verified: true, disabled: false }),
    setVerifiedContact: async (_uid: UserId, email: Email) => {
      if (failure === 'duplicate') return Result.err(unavailable);
      authEmail = email;
      return Result.ok(undefined);
    },
    revokeRefreshTokens: async () => {
      revocations++;
      return failure === 'revoke'
        ? Result.err(unavailable)
        : Result.ok(undefined);
    },
  };
  const request = requestContactChange(ports);
  const confirm = confirmContactChange(ports);
  const issue = async () => ({
    ...session,
    ...unwrapOk(await request(input)),
    currentCode: OtpCode.of('123456'),
    replacementCode: OtpCode.of('123456'),
    operationId: null,
  });
  return {
    issue,
    request,
    confirm,
    store,
    delivery,
    customerPath,
    device,
    plans: tx.plans,
    auth: () => authEmail,
    revocations: () => revocations,
  };
}

describe('contact change coordination', () => {
  it('closes before creating codes outside the emulator', async () => {
    const r = rig('disabled');
    expect((await r.request(input)).ok).toBe(false);
    expect(r.plans).toHaveLength(0);
    expect(r.delivery.sent).toHaveLength(0);
  });

  it.each(['', 'after'])(
    'updates the linked account once even after a lost acknowledgement (%s)',
    async (failure) => {
      const r = rig(failure);
      const cmd = await r.issue();
      expect(unwrapOk(await r.confirm(cmd))).toEqual({ changed: true });
      expect(r.auth()).toBe(replacement);
      expect(r.revocations()).toBe(1);
      expect(r.store.get(path)).toMatchObject({
        email: replacement,
        sessionRevision: cmd.currentId,
      });
      expect(r.store.get(r.customerPath)).toMatchObject({ email: replacement });
      expect(r.store.has(r.device)).toBe(false);
      expect(r.store.get(Collections.Otps + '/' + cmd.currentId)).toMatchObject(
        {
          destination: initial,
          contactTransfer: ContactTransfer.Simulated,
          contactNoticeText: expect.stringContaining('sign-in email changed'),
        },
      );
      const logs = JSON.stringify(auditRowsOf(r.plans));
      expect(logs).not.toContain(initial);
      expect(logs).not.toContain(replacement);
      expect((await r.confirm(cmd)).ok).toBe(false);
      expect(r.revocations()).toBe(1);
    },
  );

  it.each(['duplicate', 'before', 'revoke'])(
    'keeps the original address on %s failure',
    async (failure) => {
      const r = rig(failure);
      const cmd = await r.issue();
      expect((await r.confirm(cmd)).ok).toBe(false);
      expect(r.auth()).toBe(initial);
      expect(r.store.get(path)?.['email']).toBe(initial);
      expect(r.store.get(r.customerPath)?.['email']).toBe(initial);
      expect(r.store.has(r.device)).toBe(true);
      expect(r.store.get(Collections.Otps + '/' + cmd.currentId)).toMatchObject(
        {
          contactTransfer: ContactTransfer.Aborted,
        },
      );
    },
  );
});
