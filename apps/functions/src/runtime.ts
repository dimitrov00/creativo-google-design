import type { CallableRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import {
  Result,
  TenantId,
  UtcEpochMs,
  defect,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { AuthDeployment } from '@creativo/domains/identity/components';
import { TenantConfig } from '@creativo/domains/contracts/components';
import {
  ANALYTICS_RECOMPUTE_DOC,
  Collections,
  POLICY_RECOMPUTE_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  CallableName,
  ClockPorts,
  CommitPlan,
  HashPorts,
  IdPorts,
  NowUtcMs,
  StoredObjectCopyPorts,
  StoredObjectPublishPorts,
  StoredObjectListPorts,
} from '@creativo/domains/contracts/ports';
import type {
  StoredObjectDeletePorts,
  TriggerFailurePorts,
} from '@creativo/domains/governance/ports';
import {
  FailureCodeSystem,
  LogDigestSystem,
  StoredDocumentSystem,
} from '@creativo/domains/contracts/systems';
import {
  authClaimsPorts,
  authSessionRevokePorts,
  readAsTokenPorts,
} from './adapters/auth-claims.adapter';
import { paramAppCheckModePorts } from './adapters/app-check.adapter';
import { contactAdminPorts } from './adapters/contact-admin.adapter';
import { consoleOtpSender } from './adapters/console-otp-sender.adapter';
import { authEraserPorts } from './adapters/firebase-auth-eraser.adapter';
import {
  consoleLogContext,
  consoleTelemetry,
} from './adapters/console-telemetry.adapter';
import {
  cryptoPorts,
  logDigestPorts,
  walkInKeyPorts,
} from './adapters/crypto.adapter';
import {
  firestoreAuditOperationPorts,
  firestoreAuditReadPorts,
} from './adapters/firestore-audit-read.adapter';
import { firestorePorts } from './adapters/firestore-ports';
import { firestoreProgramBodiesPorts } from './adapters/firestore-program-bodies.adapter';
import { firestoreServicePhotoPorts } from './adapters/firestore-service-photos.adapter';
import { firestorePrivacyPorts } from './adapters/firestore-privacy.adapter';
import { paramFlagsPorts } from './adapters/flags.adapter';
import {
  fixedCodeOtpCryptoPorts,
  nodeOtpCryptoPorts,
} from './adapters/otp-crypto.adapter';
import {
  consoleNoticeEmail,
  postmarkNoticeSender,
} from './adapters/postmark-notice-sender.adapter';
import { postmarkOtpSender } from './adapters/postmark-otp-sender.adapter';
import {
  postmarkStaffInvite,
  staffInviteKeyPorts,
} from './adapters/staff-invite.adapter';
import {
  storageObjectPorts,
  storedObjectCopyPorts,
  storedObjectListPorts,
  storedObjectPublishPorts,
} from './adapters/storage-objects.adapter';
import { singleTenantPorts } from './adapters/tenant.adapter';
import {
  consolePushSender,
  webPushSender,
} from './adapters/web-push-sender.adapter';
import {
  type CallableEdgePorts,
  callableEdge,
  type CallableSpec,
  type CallTrace,
  type EdgeCode,
  type EdgeError,
  tokenBucket,
  type WorkBudget,
} from './edge';
import { adminAuth, adminBucket, adminFirestore } from './lib/firebase-admin';
import { serverRelease } from './lib/release';
import { CLIENT_ISSUE_RATE } from './wire/client-issue.wire';
import { OTP_REQUEST_RATE } from './wire/identity.wire';
import type { AnswerIsTheWire, WireAnswer } from './wire/wire-answer';
import type { WireRequest } from './wire/wire-read';

/** Build on first use, then keep — the cold-start-once rule for anything behind an SDK client. */
export function once<T>(build: () => T): () => T {
  let built: { readonly value: T } | null = null;
  return () => {
    built ??= { value: build() };
    return built.value;
  };
}

/**
 * Logging and error tracking: `firebase-functions/logger` (§9 D11(a)), every
 * line stamped with the deployed build (`CREATIVO_RELEASE`, ADR 2026-11-18
 * R9; `null` on the emulator).
 */
const telemetry = consoleTelemetry(undefined, serverRelease(process.env));

/**
 * The clock, as an absolute instant (`NowUtcMs`, flatten-spec §2.3 T4): the
 * boundary turns it into the shop's `ShopNow` with the location's zone. The
 * runtime clock is always inside `UtcEpochMs`'s window, so a refusal here is
 * a broken host, not an expected outcome.
 */
export const nowUtcMs: NowUtcMs = () => {
  const now = UtcEpochMs.of(Date.now());
  return now.ok
    ? now.value
    : defect(`the host clock is unreadable: ${now.error.raw}`);
};

/** The clock and the two digests every pipeline hands its systems. */
const primitives: ClockPorts & HashPorts & IdPorts = {
  nowUtcMs,
  ...cryptoPorts(),
};

/**
 * The single deployment's tenant — the challenge's `tenantId` and every
 * minted token's claim.
 */
const DEFAULT_TENANT: TenantId = ((): TenantId => {
  const tenant = TenantId.parse('creativo');
  return tenant.ok ? tenant.value : defect('the default tenant is no id');
})();

/** Under the emulator every OTP code is the fixed one and `devCode` is answered; a deployment never is. */
export const onEmulator = (): boolean =>
  process.env['FUNCTIONS_EMULATOR'] === 'true';

/**
 * The key a callable's outcome line digests its decoded command under
 * (audit-hardening WS-4.2, RU-23 — `LogDigestPorts`).
 */
const LOG_DIGEST_KEY = defineSecret('LOG_DIGEST_KEY');

/** The options of every traced callable that mints no walk-in: the log digest key, bound. */
export const LOG_DIGEST_SECRETS = { secrets: [LOG_DIGEST_KEY] };

/**
 * The login-OTP sender identity's two settings (2026-11-17,
 * `postmark-otp-sender.adapter.ts`): Postmark server token + `auth.*` from-address.
 */
const OTP_POSTMARK_TOKEN = defineSecret('OTP_POSTMARK_TOKEN');
const OTP_EMAIL_FROM = defineSecret('OTP_EMAIL_FROM');

/**
 * The code request's options: sender settings beside the log digest key and
 * two instances at most, which with {@link OTP_REQUEST_RATE} is the whole ceiling.
 */
export const OTP_REQUEST_OPTIONS = {
  secrets: [OTP_POSTMARK_TOKEN, OTP_EMAIL_FROM, LOG_DIGEST_KEY],
  maxInstances: 2,
};

/**
 * The notices' sender settings (`docs/designs/notifications.md` §7):
 * the server's VAPID private key (its public half is derived, and is the
 * web's `vapidPublicKey`), the appointment-notice Postmark server's token
 * and from-address — never the sign-in code's (owner rule) — and the app's
 * origin, which every e-mail links into and which push services see as
 * the operator's contact. A value of `off` keeps its channel off.
 */
const PUSH_VAPID_PRIVATE_KEY = defineSecret('PUSH_VAPID_PRIVATE_KEY');
const NOTICE_POSTMARK_TOKEN = defineSecret('NOTICE_POSTMARK_TOKEN');
const NOTICE_EMAIL_FROM = defineSecret('NOTICE_EMAIL_FROM');
const APP_ORIGIN = defineSecret('APP_ORIGIN');
const STAFF_INVITE_ID_KEY = defineSecret('STAFF_INVITE_ID_KEY');
export const STAFF_INVITE_OPTIONS = {
  secrets: [
    STAFF_INVITE_ID_KEY,
    OTP_POSTMARK_TOKEN,
    OTP_EMAIL_FROM,
    APP_ORIGIN,
    LOG_DIGEST_KEY,
  ],
  maxInstances: 2,
};

/** The delivery trigger's options: the four sender settings, and nothing else. */
export const NOTICE_DELIVERY_SECRETS = {
  secrets: [
    PUSH_VAPID_PRIVATE_KEY,
    NOTICE_POSTMARK_TOKEN,
    NOTICE_EMAIL_FROM,
    APP_ORIGIN,
  ],
};

/** The code request's bucket — module state, one per instance (`OTP_REQUEST_RATE`). */
export const otpRequestThrottle = tokenBucket(OTP_REQUEST_RATE, nowUtcMs);

/** The client issue sink's bucket — module state, one per instance (`CLIENT_ISSUE_RATE`). */
export const issueThrottle = tokenBucket(CLIENT_ISSUE_RATE, nowUtcMs);

/**
 * The server's ports, in one bundle: every Firestore-backed port, telemetry,
 * and the deployment's default location (`TenantConfig.DEFAULT`). Built on
 * first use — loading this module never initialises the Admin SDK.
 */
const serverPorts = once(() => ({
  ...firestorePorts(adminFirestore(), primitives, telemetry),
  ...telemetry,
  defaultLocationId: TenantConfig.DEFAULT.defaultLocationId,
}));

/**
 * What the edge itself reads: telemetry, clock, per-invocation log scope,
 * keyed input digest, App Check switch, and lazy dead-letter writer.
 */
const edge: CallableEdgePorts & TriggerFailurePorts = {
  ...telemetry,
  ...consoleLogContext(),
  ...logDigestPorts(() => LOG_DIGEST_KEY.value()),
  ...paramAppCheckModePorts(telemetry.log),
  loadProfile: (uid) => serverPorts().loadProfile(uid),
  nowUtcMs,
  writeTriggerFailure: (failure) => serverPorts().writeTriggerFailure(failure),
};

/** Admin Auth, built on first use and shared across Auth-touching callables. */
const auth = once(() => adminAuth());

/**
 * The identity callables' ports: server ports, Admin Auth, login-OTP sender,
 * OTP crypto, tenant and auth deployment configuration. Built on first use so
 * booking callables never initialise Admin Auth.
 */
const identityPorts = once(() => ({
  ...serverPorts(),
  ...authClaimsPorts(auth()),
  // Under the emulator the code goes to the log (manual QA reads `devCode`);
  // deployed environments send through Postmark from the OTP identity alone.
  ...(onEmulator()
    ? consoleOtpSender(telemetry.log)
    : postmarkOtpSender({
        serverToken: () => OTP_POSTMARK_TOKEN.value(),
        fromAddress: () => OTP_EMAIL_FROM.value(),
        ttlMinutes: AuthDeployment.DEFAULT.strategy.policy.ttlMinutes,
        post: (url, init) => fetch(url, init),
        log: telemetry.log,
      })),
  ...(onEmulator() ? fixedCodeOtpCryptoPorts() : nodeOtpCryptoPorts()),
  ...singleTenantPorts(DEFAULT_TENANT),
  authDeployment: AuthDeployment.DEFAULT,
}));

/** The support read-as's start (OR-24): server ports, tenant, and Admin Auth read-as mint. */
export const readAsPorts = once(() => ({
  ...serverPorts(),
  ...readAsTokenPorts(auth()),
  ...singleTenantPorts(DEFAULT_TENANT),
}));

/** Settles rejecting commit promises into `RepositoryError.writeFailed` for streak publish. */
function settledCommit(commit: CommitPlan): CommitPlan {
  return (read, decide) =>
    commit(read, decide).catch((cause: unknown) =>
      Result.err(
        RepositoryError.writeFailed(null, FailureCodeSystem.codeOf(cause)),
      ),
    );
}

/** The streak publish's ports: server ports, build-time flags, and settled commit. */
const streakPorts = once(() => {
  const server = serverPorts();
  return {
    ...server,
    ...paramFlagsPorts(),
    commit: settledCommit(server.commit),
  };
});

/** Secret Manager key for walk-in client record ids (OR-26, `WalkInKeyPorts`). */
const WALKIN_ID_KEY = defineSecret('WALKIN_ID_KEY');

/** Options for callables that mint or recognise walk-in records. */
export const WALK_IN_SECRETS = { secrets: [WALKIN_ID_KEY, LOG_DIGEST_KEY] };

const walkInKey = (): string => {
  const key = WALKIN_ID_KEY.value();
  return key !== '' ? key : defect('the WALKIN_ID_KEY secret holds no value');
};

/** The walk-in callables' ports (`commitBooking`, `staffEditAppointment`). */
const walkInPorts = once(() => ({
  ...serverPorts(),
  ...walkInKeyPorts(walkInKey),
}));

/** The admin privacy callables' ports (`exportClientData`, erasure pair base). */
const privacyPorts = once(() => ({
  ...serverPorts(),
  ...walkInKeyPorts(walkInKey),
  ...firestorePrivacyPorts(
    adminFirestore(),
    StoredDocumentSystem.guardOf,
    telemetry.log,
  ),
  ...firestoreAuditReadPorts(adminFirestore()),
  ...firestoreServicePhotoPorts(adminFirestore()),
  ...paramFlagsPorts(),
}));

/** The erasure preview's ports (`previewClientErasure`). */
const previewPorts = once(() => ({
  ...privacyPorts(),
  ...authEraserPorts(auth()),
}));

/** Default Cloud Storage bucket, built lazily on first use. */
const bucket = once(() => adminBucket());

/** The erasure's ports (`eraseClient`). */
const erasurePorts = once(() => ({
  ...privacyPorts(),
  ...authEraserPorts(auth()),
  ...storageObjectPorts(bucket()),
}));

/** Lazy Storage object operations for barber photos, roles-link photos and service covers. */
const photoObjectPorts: StoredObjectCopyPorts & StoredObjectDeletePorts = {
  statStoredObject: (path) =>
    storedObjectCopyPorts(bucket()).statStoredObject(path),
  copyStoredObject: (fromPath, toPath) =>
    storedObjectCopyPorts(bucket()).copyStoredObject(fromPath, toPath),
  deleteStoredObject: (path) =>
    storageObjectPorts(bucket()).deleteStoredObject(path),
};

const photoPorts = once(() => ({
  ...serverPorts(),
  ...photoObjectPorts,
}));

/** A gallery's bare public copies — a visit photo's bytes without its client's metadata. */
const photoPublishPorts: StoredObjectPublishPorts = {
  publishStoredObject: (fromPath, toPath) =>
    storedObjectPublishPorts(bucket()).publishStoredObject(fromPath, toPath),
};

/** The service gallery's ports (`editServiceGallery`, `syncServicePhotoConsent`). */
const galleryPorts = once(() => ({
  ...serverPorts(),
  ...photoObjectPorts,
  ...photoPublishPorts,
  ...firestoreServicePhotoPorts(adminFirestore()),
}));

const programImageListPorts: StoredObjectListPorts = {
  listStoredObjects: (prefix) =>
    storedObjectListPorts(bucket()).listStoredObjects(prefix),
};

const programImagePorts = once(() => ({
  ...serverPorts(),
  ...photoObjectPorts,
  ...programImageListPorts,
}));

const programImageSweepPorts = once(() => ({
  ...programImagePorts(),
  ...firestoreProgramBodiesPorts(adminFirestore()),
}));

const staffInvitePorts = once(() => ({
  ...serverPorts(),
  ...authClaimsPorts(auth()),
  ...singleTenantPorts(DEFAULT_TENANT),
  authDeployment: AuthDeployment.DEFAULT,
  ...staffInviteKeyPorts(
    () => STAFF_INVITE_ID_KEY.value() || defect('STAFF_INVITE_ID_KEY is unset'),
  ),
  ...(onEmulator()
    ? { sendStaffInvite: async () => true }
    : postmarkStaffInvite({
        serverToken: () => OTP_POSTMARK_TOKEN.value(),
        fromAddress: () => OTP_EMAIL_FROM.value(),
        appOrigin: () => APP_ORIGIN.value(),
        post: (url, init) => fetch(url, init),
      })),
}));

const rolesPorts = once(() => ({
  ...serverPorts(),
  ...authSessionRevokePorts(auth()),
  ...photoObjectPorts,
}));

const periodPorts = once(() => ({
  ...serverPorts(),
  ...authSessionRevokePorts(auth()),
}));

const analyticsPorts = once(() => ({
  ...serverPorts(),
  ...paramFlagsPorts(),
}));

/** Refer a friend's ports (`createInvitation`, `redeemInvitation`, `trackReferrals`): its two flags are read at the act. */
const referralPorts = once(() => ({
  ...serverPorts(),
  ...paramFlagsPorts(),
}));

/**
 * The notices' ports (`noticeAppointmentWrite`, `sweepReminders`): server
 * ports and one operation's audit rows, which name who made a write.
 */
const noticePorts = once(() => ({
  ...serverPorts(),
  ...firestoreAuditOperationPorts(adminFirestore()),
}));

/**
 * The delivery's ports (`deliverNotice`): server ports and the two
 * senders — under the emulator both write to the log, as the sign-in
 * code does; deployed, Web Push and Postmark from the notice identity.
 */
const deliveryPorts = once(() => ({
  ...serverPorts(),
  ...(onEmulator()
    ? consolePushSender(telemetry.log)
    : webPushSender({
        vapidPrivateKey: () => PUSH_VAPID_PRIVATE_KEY.value(),
        subject: () => APP_ORIGIN.value(),
        nowUtcMs,
        post: (url, init) => fetch(url, init),
        log: telemetry.log,
      })),
  ...(onEmulator()
    ? consoleNoticeEmail(telemetry.log)
    : postmarkNoticeSender({
        serverToken: () => NOTICE_POSTMARK_TOKEN.value(),
        fromAddress: () => NOTICE_EMAIL_FROM.value(),
        appOrigin: () => APP_ORIGIN.value(),
        post: (url, init) => fetch(url, init),
        log: telemetry.log,
      })),
}));

/** The assembled lazy port bundles for every endpoint in `main.ts`. */
export const root = {
  telemetry,
  primitives,
  edge,
  ports: serverPorts,
  walkIns: walkInPorts,
  identity: identityPorts,
  contacts: once(() => ({
    ...identityPorts(),
    commit: settledCommit(identityPorts().commit),
    // The local contact rehearsal has no mail provider. Do not copy the
    // old or replacement address, or either proof, into a log line.
    sendOtp: async () => {
      telemetry.log('info', LogEvent.OtpSent, { simulated: true });
      return Result.ok(undefined);
    },
    ...contactAdminPorts(auth()),
    ...authSessionRevokePorts(auth()),
    contactChangeEnabled: () =>
      onEmulator() &&
      Boolean(process.env['FIREBASE_AUTH_EMULATOR_HOST']) &&
      Boolean(process.env['FIRESTORE_EMULATOR_HOST']),
  })),
  streak: streakPorts,
  privacy: privacyPorts,
  erasurePreview: previewPorts,
  erasure: erasurePorts,
  roles: rolesPorts,
  staffInvite: staffInvitePorts,
  analytics: analyticsPorts,
  referral: referralPorts,
  notices: noticePorts,
  delivery: deliveryPorts,
  photo: photoPorts,
  gallery: galleryPorts,
  programImages: programImagePorts,
  programImageSweep: programImageSweepPorts,
  period: periodPorts,
} as const;

/** A decoded command's keyed digest, noted on the trace (WS-4.2, RU-23). */
export const noteDigest =
  (trace: CallTrace) =>
  (command: unknown): void =>
    trace.noteInputDigest(
      LogDigestSystem.digestOf(command, root.edge.logDigest),
    );

/**
 * One callable: decodes the wire request, runs the pipeline over its ports,
 * proves the answer matches `WireAnswer<N>`, and maps expected refusals to
 * `EdgeError`.
 */
export function wiredCallable<
  N extends CallableName,
  P,
  C,
  A extends WireAnswer<N>,
  E,
>(
  spec: CallableSpec<N> & AnswerIsTheWire<A, N>,
  ports: () => P,
  decode: (request: WireRequest) => Result<C, EdgeError>,
  run: (ports: P, cmd: C, budget: WorkBudget) => Promise<Result<A, E>>,
  refuse: (error: E, cmd: C) => EdgeError,
) {
  return callableEdge<unknown, WireAnswer<N>>(
    spec,
    root.edge,
    async (request: CallableRequest<unknown>, budget, trace) => {
      const cmd = decode(request);
      if (!cmd.ok) return cmd;
      if (spec.traced) noteDigest(trace)(cmd.value);
      return Result.mapError(await run(ports(), cmd.value, budget), (error) =>
        refuse(error, cmd.value),
      );
    },
  );
}

/** A traced callable with the platform's default timeout. */
export const plain = <N extends CallableName>(
  callable: N,
  failureCode: EdgeCode | null,
): CallableSpec<N> => ({
  callable,
  failureCode,
  timeoutSeconds: null,
  traced: true,
});

// ── Trigger paths, spelled through the collection registry ────────────────

export const APPOINTMENT_DOC =
  `${Collections.Appointments}/{appointmentId}` as const;
export const BUSY_DOC = `${Collections.BarberBusy}/{docId}` as const;
export const EXCEPTION_DOC =
  `${Collections.ScheduleExceptions}/{docId}` as const;
export const SCHEDULE_DOC =
  `${Collections.BarberSchedules}/{barberId}` as const;
export const LOCATION_DOC = `${Collections.Locations}/{locationId}` as const;
export const CUSTOMER_DOC = `${Collections.Customers}/{customerId}` as const;
export const SETTINGS_DOC = `${Collections.Settings}/{docId}` as const;
export const POSITION_BODY_DOC =
  `${Collections.PositionBodies}/{docId}` as const;
export const COURSE_BODY_DOC = `${Collections.CourseBodies}/{docId}` as const;
export const EVENT_BODY_DOC = `${Collections.EventBodies}/{docId}` as const;
export const POLICY_RECOMPUTE_JOB_DOC =
  `${Collections.BackfillJobs}/${POLICY_RECOMPUTE_DOC}` as const;
export const NOTIFICATION_DOC =
  `${Collections.Users}/{userId}/${Subcollections.Notifications}/{notificationId}` as const;
export const ANALYTICS_RECOMPUTE_JOB_DOC =
  `${Collections.BackfillJobs}/${ANALYTICS_RECOMPUTE_DOC}` as const;

/** Memory tier for book-wide / erasure / analytics handlers. */
export const LARGE_MEMORY = '512MiB';
