#!/usr/bin/env node
/**
 * The P0 exit criteria (client-details design §12.4 P0) that no single spec
 * can carry, proved against the WHOLE local stack — firestore, auth,
 * functions and storage emulators, the functions built and their flag env
 * written, the way `pnpm run dev` starts them:
 *
 *   pnpm run verify:p0
 *
 * (a) `pnpm run seed:dev` succeeds twice with one instant, and the second run
 *     writes the same appointments, users, client records and client stats
 *     as the first. The instant is captured ONCE — the caller's `SEED_NOW`
 *     when set (any form the seed reads: epoch ms, a shop wall time such as
 *     `2026-10-27T23:40`, an ISO instant), else the clock — and handed to
 *     both runs as `SEED_NOW` (`seed-run.mjs`), so a today-visit ending or
 *     the shop's midnight passing between the runs cannot make them differ.
 *     The stats alone are computed on the real clock (Phase 3 P3-RU-2), so
 *     an answer a visit edge moved between the runs must be the engine's at
 *     each run's own instant, and nothing else may be rewritten.
 * (b) Two backfill runs (the `runBackfill` callable, as a sysadmin) leave
 *     every `clientStats/{customerId}` and `restricted/money` document
 *     byte-equal apart from `updatedAtUtcMs`, but for answers the clock
 *     moved between them (each the engine's at its own instant); the second
 *     run rewrites exactly those.
 * (c) The seed's stats equal the backfill's for every seeded subject — every
 *     client RECORD a seat names (`subjectCustomerIds`, D29): the stats are
 *     deleted and rebuilt from the appointments alone, then compared with
 *     what the seed wrote — at one instant. Each pair records the instant it
 *     was computed at (`updatedAtUtcMs`), and "now" is an input (the next
 *     visit, the rolling windows): a pair that differs is recomputed by the
 *     seed's own engine at the seed's instant and at the backfill's, and
 *     each must match its side (`explainedByTheClock`) — so a visit starting
 *     or ending between the seed and the backfill never fails the proof,
 *     and any other difference still does.
 * (d) A staff edit of the seeded party of two (`staffEditAppointment` as
 *     dev-staff-ivan) writes one audit row per account person, each naming
 *     that person's client record as `targetCustomerId`, attributed to Ivan
 *     as `ADMIN`. The party is re-read on its flat keys (`utcEpochMs`,
 *     `localDate`, `startMinutes`); the callable's move is the flipped
 *     call component (Phase 4a 4A-4): `commands: [{ editCommand: 'MOVE',
 *     localDate, startMinutes, seatIds: null }]`, the shop's wall clock.
 * (e) A profile name change is audited by field name only (flip-2 plan
 *     F2-5, Phase 4a 4A-3 (3) / 4A-16): a client's DIRECT write of their own
 *     name is DENIED by the rules (every users write is the Admin SDK's
 *     now), and the `updateProfile` callable — the rename, then the name put
 *     back — leaves exactly ONE `PROFILE_UPDATED` row per call, written by
 *     the callable in its own transaction and credited to the client
 *     (`USER`, F-15 §10.15), whose `profileFields` name the field and that
 *     holds no value; the profile trigger skips the event the
 *     `profileEditedAtUtcMs` marker names, so no second row appears. The
 *     restore re-derives the search keys from the stored contact, so the
 *     profile ends with the seed's name and search keys.
 * (f) The functions build's generated `dist/apps/functions/package.json`
 *     lists exactly the runtime dependencies of
 *     `functions-deps.baseline.json` (ECS migration §6 Phase 1 gate). It
 *     needs no emulator, so it lives in `functions-deps.mjs` (this file
 *     refuses to load outside one) and also runs alone:
 *     `node tools/verify/p0/check-functions-deps.mjs`.
 * (g) An admin erasure end to end, the live triggers on (audit-hardening
 *     Phase 3, P3-DEP-21): `dev-staff-ivan` (`admin` in his claims and his
 *     stored roles) erases the first-visit client `dev-client-9` through
 *     the `eraseClient` callable — `customerId` is the RECORD's id
 *     (`customerIdOf`, never the uid text, which would parse and answer
 *     `PRIVACY_CLIENT_NOT_FOUND` and make every scan pass trivially), the
 *     act's one operation id resent until the call answers `erasureDone`.
 *     The record ends `ERASED`, exactly one `PRIVACY_CLIENT_ERASURE_STARTED`
 *     and one `PRIVACY_CLIENT_ERASED` row target it, the client's Auth user
 *     (created by a sign-in first) is gone; after the settle, no `auditLog`
 *     document, no `triggerFailures` document (the dead letter) and no
 *     Logging-emulator entry since the call holds any of the client's
 *     seeded values, and every visit of the client remains, its contact
 *     cleared. It runs LAST: the client stays erased.
 *
 * Each check prints `pass` or `FAIL` with its evidence; the exit code is the
 * number of failures. The live triggers stay on throughout, as in dev: they
 * run the same state-based code as the seed and the backfill, so a trigger
 * landing between two steps can only write the same answer.
 *
 * Every callable post carries the emulator's App Check token
 * (`tools/verify/app-check/emulator-token.mjs`, security hardening
 * S-RU-26), so the proofs hold whatever App Check mode the emulator runs —
 * the C_A gate runs them under ENFORCE too.
 *
 * Emulator-only by construction (the seed's own guard): refuses to run
 * unless FIRESTORE_EMULATOR_HOST points at this machine. It rebuilds
 * `clientStats` from scratch, and edits the party and dev-client-1's first
 * name, then puts both back; it erases dev-client-9 for good (g).
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { loadSeedDomain } from '../../seed/load-domain.mjs';
import { settleTriggers } from '../../seed/settle.mjs';
import {
  JOURNEY_APP_ID,
  emulatorAppCheckToken,
} from '../app-check/emulator-token.mjs';
import { FUNCTIONS_REGION } from '../csp/check-csp.mjs';
import { CallableAnswer, readCallableAnswer } from './callable-answer.mjs';
import { checkFunctionsDeps } from './functions-deps.mjs';
import { proofInstantOf, seedRunEnv } from './seed-run.mjs';

const WORKSPACE_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../..',
);
const PROJECT_ID = 'demo-creativo-test';
const REGION = FUNCTIONS_REGION;

/** `emulators:exec` may hand over the 0.0.0.0 bind address; connect locally. */
const local = (host) => host.replace('0.0.0.0', '127.0.0.1');
process.env.FIRESTORE_EMULATOR_HOST = local(
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
);
process.env.FIREBASE_AUTH_EMULATOR_HOST = local(
  process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099',
);
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FUNCTIONS = local(
  process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001',
);

if (![FIRESTORE, AUTH, FUNCTIONS].every((host) => host.includes('127.0.0.1'))) {
  console.error('Refusing to run outside the local emulators.');
  process.exit(1);
}

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

const PARTY_ID = 'appt-dev-party';
const PARTY_PEOPLE = ['dev-client-10', 'dev-client-3'];
const STAFF_UID = 'dev-staff-ivan';
const RENAMED_UID = 'dev-client-1';
const SYSADMIN_UID = 'p0-verify-sysadmin';
/** The first-visit client (g) erases — an account client, never staff. */
const ERASED_UID = 'dev-client-9';

// ── the harness ─────────────────────────────────────────────────────────

const failures = [];

async function check(label, proof) {
  try {
    const evidence = await proof();
    console.log(`pass  ${label}${evidence ? `\n      ${evidence}` : ''}`);
  } catch (error) {
    failures.push(label);
    console.error(`FAIL  ${label}\n      ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Sorted keys, timestamps as ISO: one string per document, comparable byte for byte. */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      return JSON.stringify(value.toDate().toISOString());
    }
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function without(data, ...keys) {
  if (data === undefined || data === null) return null;
  return Object.fromEntries(
    Object.entries(data).filter(([key]) => !keys.includes(key)),
  );
}

/** Wait for `read` to yield at least `count` items, and a moment longer for strays. */
async function waitFor(read, count, label, timeoutMs = 30_000) {
  const start = performance.now();
  for (;;) {
    const items = await read();
    if (items.length >= count) {
      await sleep(1_500);
      return read();
    }
    if (performance.now() - start > timeoutMs) {
      throw new Error(
        `${label}: ${items.length} of ${count} after ${timeoutMs} ms`,
      );
    }
    await sleep(500);
  }
}

/**
 * Until the projections stop moving: the seed's appointment writes fire
 * `dispatchClientProjections` (and the busy/capacity rebuilds) for a while
 * after the seed itself has exited. The one settle rule the e2e suite also
 * waits on (`tools/seed/settle.mjs`).
 *
 * Counted from `sinceMs`, the instant the step that set the triggers off
 * began — taken BEFORE the seed or the backfill, as the e2e suite's global
 * setup passes `--since`: a trigger that step set off and that died before
 * the settle connected is still reported by name. Left to its own default
 * (the start of the wait) the settle would see that failure replayed but
 * not count it. Required, so a new step cannot forget it.
 */
const settle = (sinceMs) => {
  assert(
    Number.isSafeInteger(sinceMs),
    'settle() takes the epoch milliseconds its step began',
  );
  return settleTriggers(db, { sinceMs });
};

// ── the stack's own doors ───────────────────────────────────────────────

/** An ID token for `uid` from the Auth emulator, claims as `verifyOtp` mints them. */
async function idTokenFor(uid, claims) {
  const token = await getAuth().createCustomToken(uid, claims);
  const response = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, returnSecureToken: true }),
    },
  );
  const body = await response.json();
  assert(response.ok, `sign-in as ${uid} refused: ${JSON.stringify(body)}`);
  return body.idToken;
}

/** How long `callable` waits for an answer unless told otherwise. */
const CALL_TIMEOUT_MS = 120_000;

/**
 * A callable through the Functions emulator, over its wire protocol, waiting
 * up to `timeoutMs` for the answer. On `node:http`, not `fetch`: fetch
 * (undici) gives up on a response after 300 s (`headersTimeout`) whatever
 * the caller wants, and a runner must be able to outwait a callable's own
 * platform timeout.
 *
 * Never rejects: answers what came back as `readCallableAnswer` reads it —
 * a `RESULT`, a `REFUSAL` (a well-formed `{error}`), or `LOST` with `why`
 * when no answer came (the wait ran out, the connection dropped) or none
 * that could be read: a truncated, empty or unparseable body, or a 5xx with
 * no `error` object, is a LOST answer, not a refusal (round 3).
 */
function callableAnswer(name, idToken, data, timeoutMs = CALL_TIMEOUT_MS) {
  const payload = JSON.stringify({ data });
  return new Promise((resolveCall) => {
    const lost = (why) =>
      resolveCall({ callableAnswer: CallableAnswer.Lost, why });
    const request = http.request(
      `http://${FUNCTIONS}/${PROJECT_ID}/${REGION}/${name}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
          authorization: `Bearer ${idToken}`,
          // The emulator's App Check token (security hardening S-RU-26), so
          // every proof passes in OFF, MONITOR and ENFORCE alike and its
          // outcome lines read VALID; the headerless refusal is
          // verify:appcheck's to prove.
          'X-Firebase-AppCheck': emulatorAppCheckToken(JOURNEY_APP_ID),
        },
        timeout: timeoutMs,
      },
      (response) => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          text += chunk;
        });
        response.on('error', (error) => lost(error.message));
        response.on('end', () => {
          resolveCall(
            readCallableAnswer({
              statusCode: response.statusCode,
              complete: response.complete,
              text,
            }),
          );
        });
      },
    );
    request.on('timeout', () =>
      request.destroy(new Error(`no answer within ${timeoutMs} ms`)),
    );
    request.on('error', (error) => lost(error.message));
    request.end(payload);
  });
}

/** What a step that takes no lost answer is told: the answer's reason, named by the callable. */
const unanswered = (name, answer) =>
  answer.callableAnswer === CallableAnswer.Refusal
    ? `${name} refused: ${JSON.stringify(answer.error)}`
    : `${name}: ${answer.why}`;

/**
 * {@link callableAnswer} for a step that cannot go on without the result:
 * the result, or the step fails naming the refusal or the loss.
 */
async function callable(name, idToken, data, timeoutMs = CALL_TIMEOUT_MS) {
  const answer = await callableAnswer(name, idToken, data, timeoutMs);
  assert(
    answer.callableAnswer === CallableAnswer.Result,
    unanswered(name, answer),
  );
  return answer.result;
}

/**
 * A client-SDK-equivalent write: the REST API under the caller's token, so
 * rules apply. Answers whether the rules let it through — the caller says
 * which it expects.
 */
async function ownerUpdate(path, fields, idToken) {
  const mask = Object.keys(fields)
    .map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`)
    .join('&');
  const response = await fetch(
    `http://${FIRESTORE}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}?${mask}&currentDocument.exists=true`,
    {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        fields: Object.fromEntries(
          Object.entries(fields).map(([key, value]) => [
            key,
            { stringValue: value },
          ]),
        ),
      }),
    },
  );
  return { ok: response.ok, status: response.status };
}

/** One `seed:dev` run at the proof's ONE instant (`SEED_NOW`, P3-DEP-2). */
function runSeed(seedNowMs) {
  const run = spawnSync(
    process.execPath,
    [join(WORKSPACE_ROOT, 'tools/seed-dev-catalog.mjs')],
    {
      cwd: WORKSPACE_ROOT,
      env: seedRunEnv(process.env, seedNowMs),
      encoding: 'utf8',
    },
  );
  const tail = `${run.stdout ?? ''}${run.stderr ?? ''}`
    .trim()
    .split('\n')
    .slice(-3)
    .join(' / ');
  assert(run.status === 0, `seed exited ${run.status}: ${tail}`);
  return tail;
}

/** Every stats pair by client record, content only when asked: `updatedAtUtcMs` (and `version`) dropped. */
async function statsBook() {
  const stats = await db.collection('clientStats').get();
  const money = stats.empty
    ? []
    : await db.getAll(
        ...stats.docs.map((doc) =>
          doc.ref.collection('restricted').doc('money'),
        ),
      );
  return new Map(
    stats.docs.map((doc, index) => [
      doc.id,
      { stats: doc.data(), money: money[index]?.data() ?? null },
    ]),
  );
}

function bookBytes(book, ...dropped) {
  return new Map(
    [...book].map(([uid, pair]) => [
      uid,
      canonical({
        stats: without(pair.stats, ...dropped),
        money: without(pair.money, ...dropped),
      }),
    ]),
  );
}

function differing(left, right) {
  const ids = [...new Set([...left.keys(), ...right.keys()])].sort();
  return ids.filter((id) => left.get(id) !== right.get(id));
}

async function collectionBytes(name) {
  const snapshot = await db.collection(name).get();
  return new Map(snapshot.docs.map((doc) => [doc.id, canonical(doc.data())]));
}

/** Every client record a seat names — whom the stats are kept for (D29). */
async function seededSubjects() {
  const appointments = await db.collection('appointments').get();
  return [
    ...new Set(
      appointments.docs.flatMap((doc) => doc.get('subjectCustomerIds') ?? []),
    ),
  ].sort();
}

/** The fields of the stamp a policy pass leaves on a stats document. */
const POLICY_PASS_FIELDS = [
  'policyPassGeneration',
  'policyPassChangedAtSeconds',
  'policyPassChangedAtNanos',
];

/**
 * "Now" is an input of every stats answer — the next visit, and the rolling
 * windows anchored at the shop's current minute — and each pair records the
 * instant it was computed at (`updatedAtUtcMs`, the projection clock). The
 * seed, the live trigger and the backfill each read the REAL clock (the
 * seed's projection on purpose, Phase 3 P3-RU-2), minutes apart; a seeded
 * visit starting or ending in between moves one client's answer, as it did
 * in CI on 2026-11-19 at 13:45:07 UTC — the end of that client's 13:00–13:45
 * visit. So two books are compared at ONE instant, never across two:
 * `engineAt` reruns the seed's own projection (the bundle's
 * `projectClientStats` on the server's Firestore adapters, exactly as
 * `seed:dev` runs it) for each client from nothing — its pair deleted first,
 * so the projection clock is the pinned instant itself, never a stored
 * later one — with the clock pinned at `instantOf(customerId)`, and returns
 * the book it wrote.
 */
async function engineAt(customerIds, instantOf) {
  for (const customerId of customerIds) {
    const instant = instantOf(customerId);
    assert(
      Number.isFinite(instant),
      `no instant to recompute ${customerId} at`,
    );
    await db.recursiveDelete(db.doc(`clientStats/${customerId}`));
    const project = seedDomain.projectClientStats({
      commit: seedDomain.firestoreCommitPlan(
        db,
        seedDomain.StoredDocumentSystem.guardOf,
        () => undefined,
      ),
      nowUtcMs: () => instant,
      ...seedDomain.firestoreSettingsPorts(db),
      ...seedDomain.firestoreCatalogPorts(db),
      defaultLocationId: seedDomain.TenantConfig.DEFAULT.defaultLocationId,
      log: () => undefined,
    });
    const answer = await project({ customerIds: [customerId] });
    assert(
      answer.ok && answer.value.failures.length === 0,
      `the engine could not recompute ${customerId}: ${JSON.stringify(answer.ok ? answer.value.failures : answer.error)}`,
    );
  }
  const book = await statsBook();
  return new Map(
    customerIds.map((customerId) => [customerId, book.get(customerId)]),
  );
}

/** The instant a pair of `book` was computed at. */
const computedAt = (book) => (customerId) =>
  book.get(customerId)?.stats?.updatedAtUtcMs;

/**
 * What a pair rebuilt from nothing cannot carry: the write bookkeeping, and
 * the stamp a policy pass leaves on a stats document.
 */
const REBUILT_BOOKKEEPING = [
  'updatedAtUtcMs',
  'version',
  ...POLICY_PASS_FIELDS,
];

/**
 * The clients two books disagree on only because the clock moved between
 * them: each side is the engine's answer at its own instant (`engineAt`,
 * the earlier side first, so the later one is what the store keeps). The
 * proof fails for any other disagreement — a client missing from either
 * book included. Returns how many it explained.
 */
async function explainedByTheClock(changed, earlier, later) {
  if (changed.length === 0) return 0;
  const missing = changed.filter((id) => !earlier.has(id) || !later.has(id));
  assert(
    missing.length === 0,
    `not the clock: ${missing.join(', ')} missing from one of the two books`,
  );
  for (const [side, book] of [
    ['earlier', earlier],
    ['later', later],
  ]) {
    const engine = await engineAt(changed, computedAt(book));
    const unexplained = differing(
      bookBytes(
        new Map(
          changed.map((customerId) => [customerId, book.get(customerId)]),
        ),
        ...REBUILT_BOOKKEEPING,
      ),
      bookBytes(engine, ...REBUILT_BOOKKEEPING),
    );
    assert(
      unexplained.length === 0,
      `not the clock: the ${side} answer of ${unexplained.join(', ')} is not the engine's at its own instant`,
    );
  }
  return changed.length;
}

/**
 * Two books by one writer (the same seed run twice, the same backfill run
 * twice): every pair either unchanged apart from `updatedAtUtcMs`, or moved
 * in content by the clock (`explainedByTheClock`). A pair rewritten with the
 * same answer — a needless write the revision guard should have spared —
 * fails the proof. Returns how many the clock moved.
 */
async function movedByTheClock(earlier, later, writer) {
  const rewritten = differing(
    bookBytes(earlier, 'updatedAtUtcMs'),
    bookBytes(later, 'updatedAtUtcMs'),
  );
  const moved = differing(
    bookBytes(earlier, ...REBUILT_BOOKKEEPING),
    bookBytes(later, ...REBUILT_BOOKKEEPING),
  );
  const needless = rewritten.filter(
    (customerId) => !moved.includes(customerId),
  );
  assert(
    needless.length === 0,
    `the ${writer} rewrote ${needless.join(', ')} with the same answer`,
  );
  return explainedByTheClock(moved, earlier, later);
}

/**
 * How long the runner waits on one `runBackfill` call: past the callable's
 * platform timeout (`RUN_BACKFILL_TIMEOUT_SECONDS`, 540 s), so it never
 * walks away from a call the server is still working on and then calls
 * again on top of it. The call's own budget (`RUN_BACKFILL_BUDGET_MS`,
 * 49 s) is what makes the answer come in under a minute.
 */
const BACKFILL_CALL_TIMEOUT_MS = 600_000;

/** Lost answers in a row a run shrugs off before it gives up. */
const BACKFILL_LOST_ANSWERS = 3;

/**
 * One whole `clientStats` run, page after page, from the top.
 *
 * A call whose answer is lost is not re-sent: the next call goes WITHOUT a
 * cursor, and the server continues from its progress document
 * (`backfillJobs/clientStats`) — wherever the lost call got to, or where
 * it started if it got nowhere. The run's totals are read from that same
 * document at the end, so a lost answer costs no count.
 */
async function backfillRun(idToken) {
  // The flipped call component (Phase 4a 4A-4): `BackfillCall`.
  const FROM_THE_TOP = {
    backfillJobName: 'CLIENT_STATS',
    backfillResume: false,
    cursor: null,
  };
  let request = FROM_THE_TOP;
  let lost = 0;
  for (;;) {
    const answer = await callableAnswer(
      'runBackfill',
      idToken,
      request,
      BACKFILL_CALL_TIMEOUT_MS,
    );
    if (
      answer.callableAnswer === CallableAnswer.Lost &&
      lost < BACKFILL_LOST_ANSWERS
    ) {
      lost += 1;
      console.warn(
        `      ${unanswered('runBackfill', answer)}; resuming from the progress document`,
      );
      request = { ...FROM_THE_TOP, backfillResume: true };
      continue;
    }
    assert(
      answer.callableAnswer === CallableAnswer.Result,
      unanswered('runBackfill', answer),
    );
    lost = 0;
    const page = answer.result;
    if (page.done) break;
    request = { ...FROM_THE_TOP, cursor: page.cursor };
  }
  const progress = (await db.doc('backfillJobs/clientStats').get()).data();
  assert(
    progress?.finishedAtUtcMs != null,
    `the run ended unfinished: ${canonical(progress)}`,
  );
  return {
    processed: progress.processed,
    recomputed: progress.recomputed,
    stamped: progress.stamped,
    sample:
      progress.sampleChecked === null
        ? null
        : {
            checked: progress.sampleChecked,
            mismatched: progress.sampleMismatched ?? [],
          },
  };
}

async function auditRowIds() {
  return new Set(
    (await db.collection('auditLog').select().get()).docs.map((doc) => doc.id),
  );
}

/** The rows `where` matches that were not there in `seen`. */
async function newAuditRows(seen, field, value) {
  const rows = await db.collection('auditLog').where(field, '==', value).get();
  return rows.docs.filter((doc) => !seen.has(doc.id)).map((doc) => doc.data());
}

/**
 * One staff move as the flipped wire carries it (Phase 4a 4A-4): the whole
 * party to `startMinutes` on `localDate`, the shop's wall clock — the
 * pipeline places it on the location's zone. Named by `operationId`, which
 * the callable REQUIRES (WS-4.1): a fresh id per save, as the staff day mints.
 */
const staffMove = (appointmentId, localDate, startMinutes, operationId) => ({
  appointmentId,
  commands: [{ editCommand: 'MOVE', localDate, startMinutes, seatIds: null }],
  acknowledgedOverlap: true,
  expectedVersion: null,
  operationId,
});

// ── the proofs ──────────────────────────────────────────────────────────

// First: it reads only the build `verify:p0` has just run, so a stray graph
// edge is reported before the long emulator proofs.
await check(
  '(f) the functions package.json lists the recorded dependencies',
  () => checkFunctionsDeps(),
);

let seedStats = null;
let subjects = [];

/*
 * The seed's bundle: its instant reader for (a) (`book.seedNowOf`, the one
 * parser of `--now` / `SEED_NOW`) and the account builder the backfill's
 * sysadmin is built with.
 */
const seedDomain = await loadSeedDomain();

await check(
  '(a) seed:dev succeeds twice at one instant and the second run changes nothing',
  async () => {
    // ONE instant for both runs (P3-DEP-2); the settle `since` reads below
    // stay on the real clock — they compare with the Logging emulator's
    // real entry times.
    const seedNowMs = proofInstantOf(
      process.env,
      Date.now(),
      seedDomain.book.seedNowOf,
    );
    const firstSince = Date.now();
    const first = runSeed(seedNowMs);
    await settle(firstSince);
    const statsBefore = await statsBook();
    const before = {
      appointments: await collectionBytes('appointments'),
      users: await collectionBytes('users'),
      customers: await collectionBytes('customers'),
      stats: bookBytes(statsBefore, 'updatedAtUtcMs'),
    };
    const secondSince = Date.now();
    runSeed(seedNowMs);
    await settle(secondSince);
    const statsAfter = await statsBook();
    const after = {
      appointments: await collectionBytes('appointments'),
      users: await collectionBytes('users'),
      customers: await collectionBytes('customers'),
      stats: bookBytes(statsAfter, 'updatedAtUtcMs'),
    };
    for (const name of ['appointments', 'users', 'customers']) {
      const changed = differing(before[name], after[name]);
      assert(
        changed.length === 0,
        `the second run changed ${name}: ${changed.join(', ')}`,
      );
    }
    // The documents are pinned at the ONE instant; the stats are computed on
    // the real clock, so a visit edge between the two runs may move an
    // answer — the engine's at each run's own instant, or the proof fails.
    const moved = await movedByTheClock(statsBefore, statsAfter, 'second run');
    seedStats = await statsBook();
    subjects = await seededSubjects();
    return `${before.appointments.size} appointments, ${before.users.size} users, ${before.customers.size} client records, ${before.stats.size} stats pairs identical after the second run at ${new Date(seedNowMs).toISOString()}${moved === 0 ? '' : ` (${moved} moved by the clock between the runs, each the engine's at its own instant)`}; last lines: ${first}`;
  },
);

if (seedStats === null) {
  console.error('The seed failed; nothing else can be proved.');
  process.exit(1);
}

/*
 * The sysadmin the backfill runs as: the flat registered `User` body
 * (`REGISTERED`, `ACTIVE`, the search keys `SearchFieldsSystem` derives),
 * built by the seed's own `registeredAccountBody`
 * (`tools/seed/fixtures/users.fixtures.ts`, `satisfies Body<User>`) — so
 * this account is held to the archetype like every seeded one.
 */
const { users: seedUsers } = seedDomain;
await db.doc(`users/${SYSADMIN_UID}`).set(
  seedUsers.registeredAccountBody(
    {
      firstName: 'P0',
      lastName: 'Verifier',
      phone: '+359888000000',
      email: 'p0-verify@test.local',
    },
    ['sysadmin'],
    null,
  ),
);
/** The claims `verifyOtp` mints (`AuthClaims.toToken`): the tenant, the stage, the roles. */
const TENANT = 'creativo';
const sysadmin = await idTokenFor(SYSADMIN_UID, {
  tenantId: TENANT,
  stage: 'active',
  roles: ['sysadmin'],
});
let firstRun = null;

await check(
  '(c) seed stats equal the backfill output for every seeded subject',
  async () => {
    const missing = subjects.filter(
      (customerId) =>
        !seedStats.has(customerId) || seedStats.get(customerId).money === null,
    );
    assert(
      missing.length === 0,
      `the seed left subjects without stats: ${missing.join(', ')}`,
    );
    const since = Date.now();
    await db.recursiveDelete(db.collection('clientStats'));
    assert((await statsBook()).size === 0, 'clientStats did not empty');

    const run = await backfillRun(sysadmin);
    await settle(since);
    const rebuilt = await statsBook();
    const lost = subjects.filter(
      (customerId) =>
        !rebuilt.has(customerId) || rebuilt.get(customerId).money === null,
    );
    assert(
      lost.length === 0,
      `the backfill left subjects without stats: ${lost.join(', ')}`,
    );
    // Content only (`REBUILT_BOOKKEEPING`): a stack whose owner once moved
    // the late line carries the policy pass's stamp (`policyPass*`) on the
    // seed's stats, and a rebuild from nothing has none to carry. The seed
    // computed its answers minutes before the backfill: any that moved must
    // be the engine's at each side's own instant (`explainedByTheClock`).
    const moved = await explainedByTheClock(
      differing(
        bookBytes(seedStats, ...REBUILT_BOOKKEEPING),
        bookBytes(rebuilt, ...REBUILT_BOOKKEEPING),
      ),
      seedStats,
      rebuilt,
    );
    // What the store holds now — the backfill's answers, those the clock
    // moved rewritten by the engine at the backfill's own instants.
    firstRun = await statsBook();
    assert(
      run.sample !== null && run.sample.mismatched.length === 0,
      `the run's own sample found drift: ${JSON.stringify(run.sample)}`,
    );
    return `${subjects.length} subjects rebuilt from ${run.processed} appointments (${run.recomputed} written by the backfill, ${run.stamped} mirrors stamped)${moved === 0 ? '' : `, ${moved} moved by the clock since the seed, each the engine's at its own instant`}; sample ${run.sample.checked} checked, 0 mismatched`;
  },
);

await check(
  '(b) a second backfill is byte-equal apart from updatedAt',
  async () => {
    assert(firstRun !== null, 'no first run to compare with');
    const since = Date.now();
    const run = await backfillRun(sysadmin);
    await settle(since);
    const secondRun = await statsBook();
    // A rewrite is owed only where the answer moved — with the clock, the
    // one input that changed between the two runs (`explainedByTheClock`).
    const moved = await movedByTheClock(firstRun, secondRun, 'second run');
    assert(
      run.recomputed === moved,
      `the second run rewrote ${run.recomputed} clients, ${moved} of them moved by the clock`,
    );
    const restricted = [...secondRun.values()].every(
      (pair) =>
        !('lifetimeSpendCents' in pair.stats) &&
        pair.money?.lifetimeSpendCents !== undefined,
    );
    assert(restricted, 'lifetime spend is not confined to restricted/money');
    return `${secondRun.size} stats pairs, ${moved} rewritten${moved === 0 ? '' : " (moved by the clock since the first run, each the engine's at its own instant)"}, 0 otherwise differing; lifetime spend only in restricted/money`;
  },
);

await check(
  '(d) a staff edit of a party of two audits each person, Ivan as admin',
  async () => {
    const ivan = await idTokenFor(STAFF_UID, {
      tenantId: TENANT,
      stage: 'active',
      roles: ['barber', 'admin'],
    });
    const party = (await db.doc(`appointments/${PARTY_ID}`).get()).data();
    assert(party !== undefined, `${PARTY_ID} is not seeded`);
    const people = [...(party.subjectUserIds ?? [])].sort();
    assert(
      canonical(people) === canonical(PARTY_PEOPLE),
      `the party seats ${people.join(', ')}`,
    );
    // Each person's client record (D29): the record a seat names, whose
    // account is that person — the key a booking act's audit row targets.
    const records = [...(party.subjectCustomerIds ?? [])].sort();
    const owners = (
      await Promise.all(
        records.map(async (id) =>
          (await db.doc(`customers/${id}`).get()).get('userId'),
        ),
      )
    ).sort();
    assert(
      records.length === PARTY_PEOPLE.length &&
        canonical(owners) === canonical(PARTY_PEOPLE),
      `the party's records ${records.join(', ')} belong to ${owners.join(', ')}`,
    );
    const original = {
      utcEpochMs: party.utcEpochMs,
      localDate: party.localDate,
      startMinutes: party.startMinutes,
    };

    const rowsFor = async (seen) =>
      (await newAuditRows(seen, 'resourceId', PARTY_ID)).filter((row) =>
        String(row.auditAction).startsWith('BOOKING_STAFF_'),
      );
    const proveRows = (rows, move) => {
      assert(
        rows.length === 2,
        `${move}: ${rows.length} rows, expected 2: ${canonical(rows)}`,
      );
      const targets = rows.map((row) => row.targetCustomerId).sort();
      assert(
        rows.every((row) => row.auditTarget === 'CUSTOMER') &&
          canonical(targets) === canonical(records),
        `${move}: targets ${targets}`,
      );
      for (const row of rows) {
        assert(
          row.actorRole === 'ADMIN' && row.actorAdminUserId === STAFF_UID,
          `${move}: actor ${row.actorRole} ${row.actorAdminUserId}`,
        );
        assert(
          row.auditAction === 'BOOKING_STAFF_MOVE',
          `${move}: action ${row.auditAction}`,
        );
      }
    };

    let seen = await auditRowIds();
    await callable(
      'staffEditAppointment',
      ivan,
      staffMove(
        PARTY_ID,
        original.localDate,
        original.startMinutes + 15,
        randomUUID(),
      ),
    );
    proveRows(
      await waitFor(() => rowsFor(seen), 2, 'rows for the move'),
      'move',
    );
    const moved = (await db.doc(`appointments/${PARTY_ID}`).get()).data();
    assert(
      moved.utcEpochMs === original.utcEpochMs + 15 * 60_000 &&
        moved.startMinutes === original.startMinutes + 15,
      `the party did not move a quarter hour: ${moved.localDate} ${moved.startMinutes}`,
    );

    // …and back, which is a second edit of the same party.
    seen = await auditRowIds();
    await callable(
      'staffEditAppointment',
      ivan,
      staffMove(
        PARTY_ID,
        original.localDate,
        original.startMinutes,
        randomUUID(),
      ),
    );
    const back = await waitFor(
      () => rowsFor(seen),
      2,
      'rows for the move back',
    );
    proveRows(back, 'move back');
    const restored = (await db.doc(`appointments/${PARTY_ID}`).get()).data();
    assert(
      canonical({
        utcEpochMs: restored.utcEpochMs,
        localDate: restored.localDate,
        startMinutes: restored.startMinutes,
      }) === canonical(original),
      `the party did not move back: ${restored.localDate} ${restored.startMinutes}`,
    );
    return `2 rows per edit, targetCustomerId ${records.join(' + ')} (${PARTY_PEOPLE.join(' + ')}), actor ADMIN ${STAFF_UID}`;
  },
);

/** The actor slice of an audit row: its `actor*` root keys (`Actor`, flat). */
const actorOf = (row) =>
  Object.fromEntries(
    Object.entries(row).filter(([key]) => key.startsWith('actor')),
  );

await check(
  '(e) a profile name change is audited by field name, never by value — the owner write denied, updateProfile one USER row',
  async () => {
    const client = await idTokenFor(RENAMED_UID, {
      tenantId: TENANT,
      stage: 'active',
      roles: ['client'],
    });
    const profile = (await db.doc(`users/${RENAMED_UID}`).get()).data();
    assert(
      profile?.registrationState === 'REGISTERED',
      `users/${RENAMED_UID} is not a registered account: ${canonical(profile)}`,
    );
    const original = profile.firstName;
    const renamed = `${original}-P0`;
    const searchKeysOf = (body) =>
      canonical({
        searchName: body.searchName,
        searchPrefixes: body.searchPrefixes,
      });

    // A profile act stays an ACCOUNT act: its row targets the user.
    const rowsFor = async (seen) =>
      (await newAuditRows(seen, 'targetUserId', RENAMED_UID)).filter(
        (row) => row.auditAction === 'PROFILE_UPDATED',
      );
    // The callable writes its own row, credited to the client it verified
    // (§10.15, 4A-16) — whatever writer context the Emulator Suite's events
    // carry, because the trigger skips the event the marker names.
    const USER = { actorRole: 'USER', actorUserId: RENAMED_UID };
    const proveRow = (rows, values, how) => {
      assert(
        rows.length === 1,
        `${how}: ${rows.length} rows, expected 1: ${canonical(rows)}`,
      );
      const [row] = rows;
      assert(
        canonical(row.profileFields) === canonical(['firstName']),
        `${how}: profileFields ${canonical(row.profileFields)}`,
      );
      const bytes = canonical(row);
      const leaked = values.filter((value) => bytes.includes(value));
      assert(
        leaked.length === 0,
        `${how}: the row holds values: ${leaked.join(', ')}`,
      );
      assert(
        canonical(actorOf(row)) === canonical(USER),
        `${how}: actor ${canonical(actorOf(row))}, expected ${canonical(USER)}`,
      );
      return row;
    };

    // The owner's own write: DENIED (4A-3 (3)), nothing written, no row.
    const seen = await auditRowIds();
    const direct = await ownerUpdate(
      `users/${RENAMED_UID}`,
      { firstName: renamed },
      client,
    );
    assert(
      !direct.ok,
      `the owner's direct write went through (HTTP ${direct.status})`,
    );
    await sleep(1_500);
    assert(
      (await rowsFor(seen)).length === 0,
      'a denied write left an audit row',
    );
    assert(
      (await db.doc(`users/${RENAMED_UID}`).get()).get('firstName') ===
        original,
      'the denied write changed the name',
    );

    // The rename through `updateProfile`: ONE row, the client's.
    const rename = async (firstName, how) => {
      const before = await auditRowIds();
      const answer = await callable('updateProfile', client, {
        firstName,
        lastName: null,
        birthDate: null,
      });
      assert(
        answer?.changed === true,
        `${how}: updateProfile answered ${canonical(answer)}, expected { changed: true }`,
      );
      return proveRow(
        await waitFor(() => rowsFor(before), 1, `the ${how} row`),
        [original, renamed],
        how,
      );
    };
    const renameRow = await rename(renamed, 'updateProfile rename');
    const restoreRow = await rename(original, 'updateProfile restore');
    const restored = (await db.doc(`users/${RENAMED_UID}`).get()).data();
    assert(
      restored.firstName === original &&
        searchKeysOf(restored) === searchKeysOf(profile),
      `the profile did not end as the seed wrote it: ${canonical(restored)}`,
    );
    assert(
      typeof restored.profileEditedAtUtcMs === 'number',
      `the callable left no profileEditedAtUtcMs marker: ${canonical(restored)}`,
    );
    return `owner write denied (HTTP ${direct.status}); profileFields ${canonical(renameRow.profileFields)}; one row per call, actor ${canonical(actorOf(restoreRow))}; resourceId ${renameRow.resourceId}`;
  },
);

/**
 * How long the runner waits on one `eraseClient` call: past the callable's
 * platform timeout (`ERASE_CLIENT_TIMEOUT_SECONDS`, 540 s), as for the
 * backfill; the call's own budget (49 s) brings its answer in under a
 * minute.
 */
const ERASE_CALL_TIMEOUT_MS = 600_000;

/** The resumable calls (g) sends before it calls the erasure unfinished — the web's `MAX_ERASURE_CALLS`. */
const ERASE_CALLS = 10;

/**
 * Every Logging-emulator entry logged from `sinceMs` on, as the emulator
 * replays its history to a new connection (`tools/seed/settle.mjs`
 * `watchExecutions` reads the same stream): the hub names where the
 * Logging emulator runs; the replay is read until it has been quiet for
 * `quietMs`. `null` when no Logging emulator can be reached.
 */
async function loggedSince(sinceMs, quietMs = 1_500) {
  const hub = local(process.env.FIREBASE_EMULATOR_HUB ?? '127.0.0.1:4400');
  let logging;
  try {
    const emulators = await (
      await fetch(`http://${hub}/emulators`, {
        signal: AbortSignal.timeout(2_000),
      })
    ).json();
    logging = emulators?.logging;
  } catch {
    return null;
  }
  if (!logging?.port) return null;
  const socket = new WebSocket(
    `ws://${local(logging.host ?? '127.0.0.1')}:${logging.port}`,
  );
  const entries = [];
  let last = performance.now();
  // Listening before the socket opens: the replay follows the handshake.
  socket.addEventListener('message', (event) => {
    last = performance.now();
    try {
      const bundle = JSON.parse(String(event.data));
      if (typeof bundle?.timestamp === 'number' && bundle.timestamp >= sinceMs)
        entries.push(bundle);
    } catch {
      // Not a log bundle; nothing to scan.
    }
  });
  try {
    await new Promise((resolveOpen, rejectOpen) => {
      socket.addEventListener('open', resolveOpen, { once: true });
      socket.addEventListener('error', rejectOpen, { once: true });
    });
    while (performance.now() - last < quietMs) await sleep(250);
  } catch {
    return null;
  } finally {
    socket.close();
  }
  return entries;
}

/** The values a scan must never find: the texts given, each with its digits alone when it is a phone. */
function personalValuesOf(texts) {
  const values = new Set();
  for (const text of texts) {
    if (typeof text !== 'string' || text.trim().length < 4) continue;
    values.add(text);
    if (/^\+\d+$/.test(text)) values.add(text.slice(1));
  }
  return [...values];
}

await check(
  '(g) an admin erasure leaves no personal value in a row, a dead letter or a log line — and keeps the visits',
  async () => {
    const customerId = seedDomain.customers.customerIdOf(ERASED_UID);
    const record = (await db.doc(`customers/${customerId}`).get()).data();
    assert(
      record?.userId === ERASED_UID && record.erasureStatus === 'NONE',
      `customers/${customerId} is not ${ERASED_UID}'s record before the erasure: ${canonical(record ?? null)}`,
    );
    const account = (await db.doc(`users/${ERASED_UID}`).get()).data();
    assert(
      account?.registrationState === 'REGISTERED',
      `users/${ERASED_UID} is not a registered account: ${canonical(account ?? null)}`,
    );
    const visitsOf = async () =>
      (
        await db
          .collection('appointments')
          .where('subjectCustomerIds', 'array-contains', customerId)
          .get()
      ).docs;
    const visitsBefore = await visitsOf();
    assert(visitsBefore.length > 0, `${ERASED_UID} has no seeded visit`);
    const notes = (
      await db.getAll(
        ...visitsBefore.map((visit) => db.doc(`appointmentNotes/${visit.id}`)),
      )
    ).filter((note) => note.exists);
    // The client's seeded strings: the record's, the account's, and those
    // the client's visits and their notes carry.
    const values = personalValuesOf([
      record.displayName,
      record.phone,
      record.email,
      account.firstName,
      account.lastName,
      account.phone,
      account.email,
      account.birthDate,
      ...visitsBefore.flatMap((visit) => [
        visit.get('contactName'),
        visit.get('contactPhone'),
        visit.get('contactEmail'),
        visit.get('contactNote'),
      ]),
      ...notes.map((note) => note.get('text')),
    ]);
    assert(values.length >= 4, `too few seeded values: ${values.length}`);

    // The client's Auth user, as a first sign-in creates it — the erasure
    // deletes it (P3-L-9), so its absence afterwards proves a deletion.
    await idTokenFor(ERASED_UID, {
      tenantId: TENANT,
      stage: 'active',
      roles: ['client'],
    });
    await getAuth().getUser(ERASED_UID);
    const ivan = await idTokenFor(STAFF_UID, {
      tenantId: TENANT,
      stage: 'active',
      roles: ['barber', 'admin'],
    });

    // ONE act: its operation id resent until the erasure answers done.
    const operationId = randomUUID();
    const since = Date.now();
    let answer = null;
    let calls = 0;
    while (calls < ERASE_CALLS && answer?.erasureDone !== true) {
      calls += 1;
      answer = await callable(
        'eraseClient',
        ivan,
        { customerId, operationId },
        ERASE_CALL_TIMEOUT_MS,
      );
    }
    assert(
      answer?.erasureDone === true && answer.erasureStatus === 'ERASED',
      `the erasure is not done after ${calls} calls: ${canonical(answer)}`,
    );
    await settle(since);

    const erased = (await db.doc(`customers/${customerId}`).get()).data();
    assert(
      erased?.erasureStatus === 'ERASED',
      `the record is not ERASED: ${canonical(erased ?? null)}`,
    );
    const rows = (
      await db
        .collection('auditLog')
        .where('targetCustomerId', '==', customerId)
        .get()
    ).docs.map((doc) => doc.data());
    const started = rows.filter(
      (row) => row.auditAction === 'PRIVACY_CLIENT_ERASURE_STARTED',
    );
    const done = rows.filter(
      (row) => row.auditAction === 'PRIVACY_CLIENT_ERASED',
    );
    assert(
      started.length === 1 && done.length === 1,
      `${started.length} STARTED and ${done.length} ERASED rows, expected one each`,
    );
    assert(
      done[0].auditOperationId === operationId &&
        done[0].actorAdminUserId === STAFF_UID,
      `the ERASED row names ${done[0].auditOperationId} by ${canonical(actorOf(done[0]))}`,
    );
    const auth = await admin
      .auth()
      .getUser(ERASED_UID)
      .then(
        () => 'present',
        (error) => error?.code ?? String(error),
      );
    assert(
      auth === 'auth/user-not-found',
      `the client's Auth user: ${auth}, expected auth/user-not-found`,
    );

    // The scans: every row, every dead letter, every log line since the call.
    const leaksIn = (label, documents) => {
      const found = [];
      for (const document of documents) {
        const bytes = canonical(document);
        for (const value of values) {
          if (bytes.includes(value)) found.push(`${label}: ${value}`);
        }
      }
      return found;
    };
    const logged = await loggedSince(since);
    assert(logged !== null, 'no Logging emulator to scan');
    const leaks = [
      ...leaksIn(
        'auditLog',
        (await db.collection('auditLog').get()).docs.map((doc) => doc.data()),
      ),
      ...leaksIn(
        'triggerFailures',
        (await db.collection('triggerFailures').get()).docs.map((doc) =>
          doc.data(),
        ),
      ),
      ...leaksIn('log', logged),
    ];
    assert(leaks.length === 0, `erased values found: ${leaks.join('; ')}`);

    // The visits remain — the same ones, the contact cleared.
    const visitsAfter = await visitsOf();
    const idsOf = (docs) => canonical(docs.map((doc) => doc.id).sort());
    assert(
      idsOf(visitsAfter) === idsOf(visitsBefore),
      `the visits changed: ${idsOf(visitsBefore)} → ${idsOf(visitsAfter)}`,
    );
    assert(
      visitsAfter.every(
        (visit) =>
          visit.get('contactName') === null &&
          visit.get('contactPhone') === null &&
          visit.get('contactEmail') === null,
      ),
      'a visit still carries a contact',
    );
    return `${calls} call(s), ${visitsAfter.length} visits kept, ${values.length} seeded values absent from ${rows.length} rows targeting the record, the dead letter and ${logged.length} log entries; the Auth user deleted`;
  },
);

console.log(
  failures.length === 0
    ? '\nP0 exit criteria: all proved.'
    : `\nP0 exit criteria: ${failures.length} not proved.`,
);
process.exit(failures.length);
