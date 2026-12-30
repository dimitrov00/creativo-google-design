import {
  RetailCall,
  TillAction,
  TillCall,
} from '@creativo/domains/booking/components';
import type { UserId } from '@creativo/domains/foundation/primitives';

type Transfer = Extract<
  RetailCall.Change,
  { retailAction: typeof RetailCall.action.Transfer }
>;
type Entry = TillCall.Move | Transfer;

// Keep a pending handoff through a panel remount even when storage is disabled.
// No visit, client, payment card or account data is part of either command.
const fallback = new WeakMap<Document, Map<string, string>>();

export function registerRecovery(
  doc: Document,
  operator: UserId,
  scope: RetailCall.Scope,
) {
  const prefix =
    'creativo.register/v1/' +
    encodeURIComponent(operator) +
    '/' +
    encodeURIComponent(scope.locationId) +
    '/' +
    scope.currency +
    '/';
  const cashKey = prefix + TillAction.Move;
  const stockKey = prefix + RetailCall.action.Transfer;
  const keyOf = (entry: Entry) => ('tillAction' in entry ? cashKey : stockKey);

  function read(key: string): Entry | null {
    let saved = fallback.get(doc)?.get(key);
    if (!saved) {
      try {
        saved = doc.defaultView?.sessionStorage.getItem(key) ?? undefined;
      } catch {
        return null;
      }
    }
    if (!saved) return null;
    try {
      const row: unknown = JSON.parse(saved);
      const entry =
        key === cashKey
          ? TillCall.accepts(row) && row.tillAction === TillAction.Move
            ? row
            : null
          : RetailCall.accepts(row) &&
              row.retailAction === RetailCall.action.Transfer
            ? row
            : null;
      return entry &&
        entry.currency === scope.currency &&
        entry.locationId === scope.locationId
        ? entry
        : null;
    } catch {
      return null;
    }
  }

  return {
    cash(): TillCall.Move | null {
      const row = read(cashKey);
      return row && 'tillAction' in row ? row : null;
    },
    transfer(): Transfer | null {
      const row = read(stockKey);
      return row && 'retailAction' in row ? row : null;
    },
    // Record before dispatch. A restored request always requires an explicit retry.
    remember(entry: Entry): void {
      const key = keyOf(entry);
      const raw = JSON.stringify(entry);
      try {
        if (doc.defaultView) {
          doc.defaultView.sessionStorage.setItem(key, raw);
          fallback.get(doc)?.delete(key);
          return;
        }
      } catch {
        /* The same document can still recover on a remount. */
      }
      const memory = fallback.get(doc) ?? new Map<string, string>();
      memory.set(key, raw);
      fallback.set(doc, memory);
    },
    resolve(entry: Entry): void {
      const key = keyOf(entry);
      // A late response from a destroyed view cannot clear a newer request.
      if (read(key)?.operationId !== entry.operationId) return;
      fallback.get(doc)?.delete(key);
      try {
        doc.defaultView?.sessionStorage.removeItem(key);
      } catch {
        /* The server still enforces the operation ID and revision. */
      }
    },
  };
}
