import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  ReadTx,
  WalkInKeyPorts,
} from '@creativo/domains/contracts/ports';
import type { WriteOp } from '@creativo/domains/contracts/components';
import type { ClientImportCall } from '@creativo/domains/customers/components';
import type { Customer } from '@creativo/domains/customers/entities';
import { ClientImportSystem } from '@creativo/domains/customers/systems';
import {
  type OperationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { Roles, type Role } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { StaffAccessSystem } from '@creativo/domains/team/systems';
import {
  readCustomers,
  runWithCustomerRetry,
} from './customer-records.pipeline';

export type ImportClientsPorts = CommitPorts & ClockPorts & WalkInKeyPorts;
export type ImportClientsCommand = {
  readonly callerUserId: UserId;
  readonly callerRoles: readonly Role[];
  readonly source: string;
  readonly approvals: readonly ClientImportCall.Approval[];
  readonly operationId: OperationId;
};

/** A truncated search cannot prove uniqueness. Refuse the batch at cap + 1. */
const MAX_MATCHES = 50;
function matches<E>(
  tx: ReadTx,
  collection: string,
  field: 'phone' | 'email',
  values: readonly string[],
): Promise<readonly E[]> {
  if (!values.length) return Promise.resolve([]);
  return tx.query<E>({
    collection: [collection],
    where: [{ field, op: QueryOp.In, value: values }],
    orderBy: [],
    limit: MAX_MATCHES + 1,
  });
}

/** A dry run and its explicit approvals always re-read the same conflict set. */
export const importClients =
  (ports: ImportClientsPorts) =>
  async (
    cmd: ImportClientsCommand,
  ): Promise<
    Result<ClientImportCall.Report, PrivacyError | RepositoryError>
  > => {
    if (!Roles.handlesClientPrivacy(cmd.callerRoles)) {
      return Result.err(PrivacyError.forbidden());
    }
    const rows = ClientImportSystem.rowsOf(cmd.source);
    if (
      !rows.length ||
      (cmd.approvals.length && cmd.approvals.length !== rows.length)
    ) {
      return Result.err(PrivacyError.invalidInput('source'));
    }
    const keys = ClientImportSystem.keysOf(rows, ports.walkInHash);
    const now = ports.nowUtcMs();
    return runWithCustomerRetry(() =>
      ports.commit(
        async (tx) => {
          const caller = await tx.get<User>([
            Collections.Users,
            cmd.callerUserId,
          ]);
          const staff = StaffAccessSystem.staffOf(caller, now);
          if (!staff.ok || !Roles.handlesClientPrivacy(staff.value.roles))
            return null;
          const [keyed, phones, emails, usersByPhone, usersByEmail] =
            await Promise.all([
              readCustomers(tx, keys.ids),
              matches<Customer>(
                tx,
                Collections.Customers,
                'phone',
                keys.phones,
              ),
              matches<Customer>(
                tx,
                Collections.Customers,
                'email',
                keys.emails,
              ),
              matches<User>(tx, Collections.Users, 'phone', keys.phones),
              matches<User>(tx, Collections.Users, 'email', keys.emails),
            ]);
          return { keyed, phones, emails, usersByPhone, usersByEmail };
        },
        (
          snapshot,
        ): Result<
          ClientImportCall.Report & { readonly writes: readonly WriteOp[] },
          PrivacyError
        > => {
          if (!snapshot) return Result.err(PrivacyError.forbidden());
          const { keyed, phones, emails, usersByPhone, usersByEmail } =
            snapshot;
          if (
            [phones, emails, usersByPhone, usersByEmail].some(
              (list) => list.length > MAX_MATCHES,
            )
          )
            return Result.err(PrivacyError.invalidInput('source'));
          return Result.ok(
            ClientImportSystem.plan(
              rows,
              cmd.approvals,
              {
                keyed,
                customers: [...phones, ...emails],
                accounts: [...usersByPhone, ...usersByEmail],
              },
              ports.walkInHash,
              now,
              cmd.operationId,
            ),
          );
        },
      ),
    );
  };
