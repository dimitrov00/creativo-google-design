import { SeatLabel } from '@creativo/domains/booking/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  ClientImportCall,
  CustomerOrigin,
} from '@creativo/domains/customers/components';
import type { Customer } from '@creativo/domains/customers/entities';
import { Email, type E164 } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  type OperationId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import { ErasureStatus } from '@creativo/domains/governance/components';
import type { User } from '@creativo/domains/identity/entities';
import { ClientDirectorySystem } from './client-directory.system';
import { CustomerRecordSystem } from './customer-record.system';
import { SearchFieldsSystem } from './search-fields.system';

const O = ClientImportCall.outcome;

export type ImportContact = {
  readonly label: SeatLabel;
  readonly phone: E164 | null;
  readonly email: Email | null;
};
export type ImportRow = {
  readonly source: string;
  readonly contact: ImportContact | null;
};

export type ImportSnapshot = {
  readonly keyed: ReadonlyMap<CustomerId, Customer | null>;
  readonly customers: readonly Customer[];
  readonly accounts: readonly User[];
};

type ResolvedContact = ImportContact & { readonly customerId: CustomerId };
type Digest = (key: string) => string;

/** One spreadsheet line. Quoted cells may contain separators and doubled quotes. */
function fieldsOf(line: string, separator: string): readonly string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i);
    if (quoted) {
      if (c !== '"') value += c;
      else if (line.charAt(i + 1) === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === separator) {
      values.push(value.trim());
      value = '';
      closed = false;
    } else if (closed) return [];
    else if (c === '"' && value === '') quoted = true;
    else if (c === '"') return [];
    else value += c;
  }
  return quoted ? [] : [...values, value.trim()];
}

function contactOf(fields: readonly string[]): ImportContact | null {
  if (fields.length !== 3) return null;
  const [name = '', phoneText = '', emailText = ''] = fields;
  const label = SeatLabel.parse(name);
  if (!label.ok || emailText.length > 254 || phoneText.length > 32) return null;
  if (phoneText && !/^\+[\d ()-]+$/.test(phoneText)) return null;
  const phone = phoneText ? PhoneSystem.parseContactPhone(phoneText) : null;
  const email = emailText ? Email.parse(emailText) : null;
  if ((phoneText && !phone) || (emailText && !email) || (!phone && !email)) {
    return null;
  }
  return { label: label.value, phone, email };
}

type Channels = { readonly phone: E164 | null; readonly email: Email | null };

function matches(a: Channels, b: Channels): boolean {
  return (
    (a.phone !== null && a.phone === b.phone) ||
    (a.email !== null && a.email === b.email)
  );
}

function sameWalkIn(row: ImportContact, target: Customer): boolean {
  return (
    target.customerOrigin === CustomerOrigin.StaffWalkIn &&
    target.userId === null &&
    target.phone === row.phone &&
    target.displayName === row.label
  );
}

/** Equal repeated lines may create once. A shared channel blocks both rows. */
function outcomeOf(
  row: ResolvedContact,
  index: number,
  rows: readonly ImportRow[],
  found: ImportSnapshot,
  digest: Digest,
): ClientImportCall.Outcome {
  const target = found.keyed.get(row.customerId);
  const alternate =
    row.email && found.keyed.get(CustomerId.forWalkIn(row.email, digest));
  for (const customer of [target, alternate]) {
    if (customer && customer.erasureStatus !== ErasureStatus.None)
      return O.Erased;
  }
  let repeated = false;
  for (const [otherIndex, { contact }] of rows.entries()) {
    if (!contact || index === otherIndex || !matches(row, contact)) continue;
    if (
      row.label !== contact.label ||
      row.phone !== contact.phone ||
      row.email !== contact.email
    )
      return O.Ambiguous;
    if (otherIndex < index) repeated = true;
  }
  if (repeated) return O.Repeated;
  if (found.accounts.some((account) => matches(row, account))) return O.Account;
  for (const customer of found.customers) {
    if (!matches(row, customer)) continue;
    if (customer.erasureStatus !== ErasureStatus.None) return O.Erased;
    if (customer.userId !== null) return O.Account;
    if (customer.id !== row.customerId) return O.Ambiguous;
  }
  if (target === undefined || (alternate && alternate.id !== row.customerId)) {
    return O.Ambiguous;
  }
  if (target === null) return O.Create;
  if (target.userId !== null) return O.Account;
  if (
    !sameWalkIn(row, target) ||
    (target.email !== null && row.email !== null && target.email !== row.email)
  )
    return O.Ambiguous;
  return row.email && target.email === null ? O.AddEmail : O.Existing;
}

export const ClientImportSystem = {
  reviewable(outcome: ClientImportCall.Outcome): boolean {
    return (
      outcome === O.AddEmail ||
      outcome === O.Existing ||
      outcome === O.Ambiguous ||
      outcome === O.Account
    );
  },

  /**
   * Prefix queries only provide candidates. Never expose a prefix neighbour,
   * erased record or stale match. The server independently repeats the exact
   * uniqueness, account and keyed walk-in checks at approval time.
   */
  review(
    contact: ImportContact,
    outcome: ClientImportCall.Outcome,
    found: readonly Customer[],
  ) {
    if (!ClientImportSystem.reviewable(outcome)) return null;
    const records = new Map<CustomerId, Customer>();
    for (const customer of found) {
      if (!matches(contact, customer)) continue;
      if (
        customer.erasureStatus !== ErasureStatus.None ||
        !ClientDirectorySystem.isListed(customer)
      )
        return null;
      records.set(customer.id, customer);
    }
    const customers = [...records.values()];
    const only = customers.at(0);
    const canAddEmail =
      outcome === O.AddEmail &&
      customers.length === 1 &&
      only !== undefined &&
      sameWalkIn(contact, only) &&
      contact.phone !== null &&
      contact.email !== null &&
      only.email === null;
    return { customers, canAddEmail };
  },

  /** Pasted spreadsheet rows, or name,phone,email CSV. No multiline fields. */
  rowsOf(source: string): readonly ImportRow[] {
    if (source.length > ClientImportCall.MAX_CHARS) return [];
    const lines = source
      .replace(/^\uFEFF/, '')
      .split(/\r\n|\r|\n/)
      .filter((line) => line.trim());
    const first = lines[0];
    if (!first) return [];
    const separator = first.includes('\t')
      ? '\t'
      : first.includes(';')
        ? ';'
        : ',';
    const header = fieldsOf(first, separator).join(',').toLowerCase();
    if (header === 'name,phone,email' || header === 'име,телефон,имейл') {
      lines.shift();
    }
    if (lines.length > ClientImportCall.MAX_ROWS) return [];
    return lines.map((line) => ({
      source: line,
      contact: contactOf(fieldsOf(line, separator)),
    }));
  },

  /** Probe both deterministic paths, including any erased email-only record. */
  keysOf(rows: readonly ImportRow[], digest: Digest) {
    const ids = new Set<CustomerId>();
    const phones = new Set<E164>();
    const emails = new Set<Email>();
    for (const { contact } of rows) {
      if (contact?.phone) phones.add(contact.phone);
      if (contact?.email) emails.add(contact.email);
    }
    for (const key of [...phones, ...emails])
      ids.add(CustomerId.forWalkIn(key, digest));
    return { ids: [...ids], phones: [...phones], emails: [...emails] };
  },

  plan(
    rows: readonly ImportRow[],
    approvals: readonly ClientImportCall.Approval[],
    found: ImportSnapshot,
    digest: Digest,
    now: UtcEpochMs,
    operation: OperationId,
  ): ClientImportCall.Report & { readonly writes: readonly WriteOp[] } {
    const outcomes: ClientImportCall.Outcome[] = [];
    const writes: WriteOp[] = [];
    for (const [index, { contact }] of rows.entries()) {
      if (contact === null) {
        outcomes.push(O.Invalid);
        continue;
      }
      const key = CustomerRecordSystem.walkInKey(contact);
      if (key === null) {
        outcomes.push(O.Invalid);
        continue;
      }
      const customerId = CustomerId.forWalkIn(key, digest);
      const row = { ...contact, customerId };
      const outcome = outcomeOf(row, index, rows, found, digest);
      const approval = approvals.at(index);
      if (!ClientImportCall.selectable(outcome)) {
        outcomes.push(outcome);
      } else if (!approval) {
        outcomes.push(approvals.length ? O.Skipped : outcome);
      } else if (approval !== outcome) {
        outcomes.push(O.Changed);
      } else if (outcome === O.Create) {
        writes.push(
          ...CustomerRecordSystem.walkInCreates(
            [row],
            found.keyed,
            now,
            operation,
          ),
        );
        outcomes.push(O.Created);
      } else {
        writes.push(
          WriteOp.update([Collections.Customers, customerId], {
            email: row.email,
            ...SearchFieldsSystem.searchFields(
              row.label,
              null,
              row.phone,
              row.email,
            ),
            writeOperationId: operation,
          }),
        );
        outcomes.push(O.Updated);
      }
    }
    return { outcomes, writes };
  },
} as const;
