/**
 * The in-memory doubles of the named port bundles (flip-1 plan §3.1,
 * flip-2 plan §3.1.1, flip-3 plan §3.1, flip-4 plan §3.5) — one per
 * `InjectionToken` of `ports.tokens.ts` and one per identity bundle a
 * pipeline names, each over plain arrays and maps, each returning EXACTLY
 * its bundle type. Store, component and pipeline specs bind these; nobody
 * re-implements a double. A spec that scripts a member spreads the double
 * and overrides it (`Partial<TheBundle>`).
 *
 * The rules every double keeps, so a spec reads them once:
 *
 * - A stream (`observe*`) emits ONCE, the state as it is when subscribed,
 *   then completes (`defer` + `of`, as `memoryObserveBusyDay` does): a
 *   write made later is seen by the NEXT subscription.
 * - A read double reads the arrays it was handed BY REFERENCE: a spec that
 *   keeps its array and pushes to it is read at the next call.
 * - A write double writes into the array or map it was handed, in place —
 *   share that one value with the read double of the same collection and
 *   the write is visible through it (an exception written through
 *   `memoryScheduleExceptionPorts` is observed by `memorySchedulingReadPorts`).
 * - Each query answers what its port's comment says the Firestore query
 *   answers — the same filter, order and bound — and nothing derived
 *   (availability is computed by the caller, never behind a port).
 * - Every answer is `Result.ok`; a spec that needs a failure wraps the one
 *   member it fails.
 */
export * from './scheduling-doubles';
export * from './identity-doubles';
export * from './engagement-doubles';
export * from './programs-doubles';
export * from './web-doubles';
