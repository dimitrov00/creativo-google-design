import { describe, expect, it } from 'vitest';
import { ClientImportCall } from '@creativo/domains/customers/components';
import { unwrapErr, unwrapOk } from '@creativo/domains/contracts/testing';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { Role } from '@creativo/domains/identity/components';
import { decodeImportClients } from './import-clients.wire';

const auth = { uid: 'user-admin', token: { roles: [Role.Admin] } };
const data = {
  source: 'Ana,,ana@example.test',
  approvals: [],
  operationId: 'operation-0123456789ab',
};

describe('import clients wire', () => {
  it('requires the shop admin before reading contacts', () => {
    expect(unwrapErr(decodeImportClients({ data: null }))).toEqual(
      PrivacyError.unauthenticated(),
    );
    for (const role of [Role.Client, Role.Receptionist, Role.Sysadmin]) {
      const session = { uid: auth.uid, token: { roles: [role] } };
      expect(
        unwrapErr(decodeImportClients({ auth: session, data: null })),
      ).toEqual(PrivacyError.forbidden());
    }
    expect(unwrapOk(decodeImportClients({ auth, data }))).toEqual({
      ...data,
      callerUserId: auth.uid,
      callerRoles: [Role.Admin],
    });
  });

  it('refuses oversized or invented approvals and names no contact in the error', () => {
    for (const patch of [
      { source: 'a'.repeat(ClientImportCall.MAX_CHARS + 1) },
      { approvals: ['OVERWRITE'] },
      { approvals: [true] },
      { operationId: null },
    ]) {
      const error = unwrapErr(
        decodeImportClients({ auth, data: { ...data, ...patch } }),
      );
      expect(error).toMatchObject({ field: Object.keys(patch)[0] });
      expect(JSON.stringify(error)).not.toContain('ana@example.test');
    }
  });
});
