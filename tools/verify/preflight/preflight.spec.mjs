// node --test tools/verify/preflight/preflight.spec.mjs
//
// The production preflight's checks over fakes (owner ruling OR-35): what a
// project read, the indexes file, a build, firebase.json and the functions'
// source would answer — never a network, a credential or the seed bundle. The domain is a fake of
// the four names `tools/seed/load-domain.mjs` hands out (its own spec holds
// each equal to the ordinary import); the zone check answers as `Intl` does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CHECKS,
  SCOPES,
  Verdict,
  appCheckModeFrom,
  ENVIRONMENT_FILES,
  checkAppCheck,
  checkBackstops,
  checkBundle,
  checkComposites,
  checkConnectSrc,
  checkDefaultLocation,
  checkEnvironment,
  checkEmulatorOnly,
  checkLaunchBlockers,
  checkTtlPolicies,
  exitCodeOf,
  fieldKeyOf,
  functionsSourceUnder,
  liveWebOriginOf,
  mainScriptOf,
  optionsOf,
  preflight,
  renderTable,
  runPreflight,
  sameIndex,
  siteKeyOf,
  skipBanner,
} from './preflight.mjs';

const PROJECT = 'creativo-v2-prod';
const HOST = `https://europe-west8-${PROJECT}.cloudfunctions.net`;

/** The zone constructor's answers, as `ZonedTimeSystem.checkZone` gives them: canonical, or the refusal. */
function checkZone(raw) {
  try {
    const zone = new Intl.DateTimeFormat('en-US', {
      timeZone: raw,
    }).resolvedOptions().timeZone;
    return { ok: true, value: zone };
  } catch {
    return {
      ok: false,
      error: { errorCode: 'TIME_INVALID_TIME_ZONE', rawZone: raw },
    };
  }
}

/** The four names the preflight takes from the bundle; `guardFor` stands in for one collection's guard. */
function fakeDomain({ guardFor = null } = {}) {
  const guardOf = (collection) =>
    collection === 'locations' ? guardFor : null;
  return {
    TenantConfig: {
      DEFAULT: { defaultLocationId: 'loc-center', countryCallingCode: '359' },
    },
    Collections: { Locations: 'locations' },
    StoredDocumentSystem: {
      guardOf,
      admit(registry, collection, doc) {
        const guard = collection === null ? null : registry(collection);
        return guard === null ? { ok: true, value: doc } : guard(doc);
      },
    },
    ZonedTimeSystem: { checkZone },
  };
}

const LOCATION = {
  id: 'loc-center',
  name: 'Център',
  timeZone: 'Europe/Sofia',
  locationStatus: 'ACTIVE',
  sortOrder: 0,
};

const TTL_GROUPS = [
  'otps',
  'notifications',
  'waitlistRequests',
  'barberBusy',
  'capacity',
  'impersonationSessions',
  'barberLeadTimeSamples',
];

/** A firestore.indexes.json: two composites and the seven TTL overrides. */
const DECLARED = {
  indexes: [
    {
      collectionGroup: 'appointments',
      queryScope: 'COLLECTION',
      fields: [
        { fieldPath: 'busyKeys', arrayConfig: 'CONTAINS' },
        { fieldPath: 'bookingStatus', order: 'ASCENDING' },
      ],
    },
    {
      collectionGroup: 'positions',
      queryScope: 'COLLECTION',
      fields: [
        { fieldPath: 'positionStatus', order: 'ASCENDING' },
        { fieldPath: 'sortOrder', order: 'DESCENDING' },
      ],
    },
  ],
  fieldOverrides: [
    ...TTL_GROUPS.map((collectionGroup) => ({
      collectionGroup,
      fieldPath: 'purgeAt',
      ttl: true,
      indexes: [],
    })),
    {
      collectionGroup: 'barbers',
      fieldPath: 'locationIds',
      indexes: [],
    },
  ],
};

const PREFIX = `projects/${PROJECT}/databases/(default)/collectionGroups`;

/** The REST listing's TTL field for a group, in `state`. */
const ttlField = (group, state = 'ACTIVE') => ({
  name: `${PREFIX}/${group}/fields/purgeAt`,
  ttlConfig: { state },
});

/** The REST listing of a deployed composite: its name, `state`, and the `__name__` tiebreak Firestore appends. */
function listedIndex(spec, state = 'READY', id = 'CICAgOjXh4EK') {
  const last = spec.fields.findLast((field) => field.order)?.order;
  return {
    name: `${PREFIX}/${spec.collectionGroup}/indexes/${id}`,
    queryScope: spec.queryScope,
    fields: [
      ...spec.fields,
      { fieldPath: '__name__', order: last ?? 'ASCENDING' },
    ],
    state,
  };
}

/** A firebase.json whose web site's policy names `callables` in connect-src. */
function firebaseJson(callables) {
  return {
    hosting: [
      {
        target: 'web',
        headers: [
          {
            source: '**',
            headers: [
              {
                key: 'Content-Security-Policy',
                value: `default-src 'self'; connect-src 'self' https://firestore.googleapis.com ${callables.join(' ')}; object-src 'none'`,
              },
            ],
          },
        ],
      },
    ],
  };
}

/**
 * The functions' source root; the console sender's adapter, tagged
 * `@emulatorOnly` as the real one is; and a composition root wiring it as
 * the OTP crypto is wired.
 */
const FUNCTIONS = 'apps/functions/src';
const ADAPTER_PATH = `${FUNCTIONS}/adapters/console-otp-sender.adapter.ts`;
const adapterExporting = (name) => ({
  path: ADAPTER_PATH,
  text: [
    '/**',
    " * The emulator's login-OTP sender: the code goes to the log.",
    ' *',
    ' * @emulatorOnly The production preflight refuses it outside onEmulator().',
    ' */',
    `export const ${name} = (log: Log): OtpDeliveryPorts => ({ sendOtp: async () => ok });`,
  ].join('\n'),
});
const ADAPTER = adapterExporting('consoleOtpSender');
const IMPORT =
  "import { consoleOtpSender } from './adapters/console-otp-sender.adapter';";
const GATED_ROOT = [
  IMPORT,
  'const identityPorts = once(() => ({',
  '  ...(onEmulator()',
  '    ? consoleOtpSender(telemetry.log)',
  '    : transactionalOtpSender(apiKey.value())),',
  '}));',
].join('\n');

/** The tagged adapter beside a composition root of `lines`. */
const tree = (...lines) => [
  ADAPTER,
  { path: `${FUNCTIONS}/main.ts`, text: lines.join('\n') },
];

/** tools/ops/names.env as the preflight reads it — the names P9 judges against. */
const OPS_NAMES = {
  DATABASE_ID: '(default)',
  LOG_SINK_NAME: 'creativo-audit-sink',
  LOG_BUCKET_ID: 'creativo-audit-400d',
  LOG_BUCKET_LOCATION: 'global',
  LOG_BUCKET_RETENTION_DAYS: '400',
  PITR_DAYS: '7',
  BACKUP_RECURRENCE: 'daily',
  BACKUP_RETENTION: '28d',
};

/** The Firestore database as the Admin API answers it, PITR on. */
const DATABASE = {
  name: `projects/${PROJECT}/databases/(default)`,
  pointInTimeRecoveryEnablement: 'POINT_IN_TIME_RECOVERY_ENABLED',
  versionRetentionPeriod: '604800s',
};

/** The daily schedule tools/ops/firestore-backups.sh creates. */
const SCHEDULE = {
  name: `projects/${PROJECT}/databases/(default)/backupSchedules/daily-1`,
  retention: '2419200s',
  dailyRecurrence: {},
};

const BUCKET_PATH = `projects/${PROJECT}/locations/global/buckets/creativo-audit-400d`;

/** The sink tools/ops/log-sink.sh creates, and its locked bucket. */
const SINK = {
  name: 'creativo-audit-sink',
  destination: `logging.googleapis.com/${BUCKET_PATH}`,
  filter: 'NOT jsonPayload.clientIssueKind:*',
};
const BUCKET = {
  name: BUCKET_PATH,
  retentionDays: 400,
  locked: true,
};

/** A public reCAPTCHA Enterprise site key, as environment.production.ts would ship it (P10). */
const SITE_KEY = '6LcTestSiteKeyForThePreflightSpec0000000';

/** The live site's main script as P10's `liveBundle()` answers it, the key compiled in. */
const LIVE_WEB = {
  dist: 'https://creativo-web.web.app/main-AB12.js',
  scripts: [
    {
      path: 'https://creativo-web.web.app/main-AB12.js',
      text: `const e={appCheck:{siteKey:"${SITE_KEY}"}};`,
    },
  ],
};

/** Readers that answer a healthy project, each overridable, and count their calls. */
function fakeReaders(overrides = {}) {
  const calls = [];
  const counted =
    (name, answer) =>
    async (...args) => {
      calls.push(name);
      return answer(...args);
    };
  const read = {
    domain: counted('domain', () => fakeDomain()),
    location: counted('location', () => LOCATION),
    declared: counted('declared', () => DECLARED),
    ttlFields: counted('ttlFields', () =>
      TTL_GROUPS.map((group) => ttlField(group)),
    ),
    indexes: counted('indexes', () =>
      DECLARED.indexes.map((spec) => listedIndex(spec)),
    ),
    bundle: counted('bundle', () => ({
      dist: 'dist/apps/web/browser',
      scripts: [
        {
          path: 'main-AB12.js',
          text: `const e={firebase:{apiKey:"AIza",projectId:"${PROJECT}"}};`,
        },
      ],
    })),
    config: counted('config', () => firebaseJson([HOST])),
    functionsSource: counted('functionsSource', () => ({
      root: FUNCTIONS,
      sources: tree(GATED_ROOT),
    })),
    opsNames: counted('opsNames', () => OPS_NAMES),
    database: counted('database', () => DATABASE),
    backupSchedules: counted('backupSchedules', () => [SCHEDULE]),
    sink: counted('sink', () => SINK),
    bucket: counted('bucket', () => BUCKET),
    // P10 (security hardening S-DEP-13): today's shipped values — OFF, no
    // site key — and a live site that would carry SITE_KEY.
    appCheckMode: counted('appCheckMode', () => ({
      environment: 'production',
      mode: 'OFF',
    })),
    siteKey: counted('siteKey', () => ''),
    liveBundle: counted('liveBundle', () => LIVE_WEB),
    ...overrides,
  };
  return { read, calls };
}

describe('P1 · the default location', () => {
  it('passes on the default location stored with a canonical IANA zone', () => {
    const answer = checkDefaultLocation({
      domain: fakeDomain(),
      stored: LOCATION,
    });
    assert.equal(answer.verdict, Verdict.Pass);
    assert.match(
      answer.detail,
      /locations\/loc-center: timeZone Europe\/Sofia/,
    );
  });

  it('fails when the document is missing', () => {
    const answer = checkDefaultLocation({ domain: fakeDomain(), stored: null });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.match(answer.detail, /locations\/loc-center does not exist/);
  });

  it('fails on a zone the constructor refuses, naming the refusal', () => {
    const answer = checkDefaultLocation({
      domain: fakeDomain(),
      stored: { ...LOCATION, timeZone: 'Mars/Olympus' },
    });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.match(answer.detail, /"Mars\/Olympus" is refused/);
    assert.deepEqual(answer.lines, [
      'TIME_INVALID_TIME_ZONE rawZone="Mars/Olympus"',
    ]);
  });

  it('fails on a missing zone, and on a zone stored in another spelling than the canonical one', () => {
    assert.equal(
      checkDefaultLocation({
        domain: fakeDomain(),
        stored: { ...LOCATION, timeZone: undefined },
      }).verdict,
      Verdict.Fail,
    );
    const answer = checkDefaultLocation({
      domain: fakeDomain(),
      stored: { ...LOCATION, timeZone: 'europe/sofia' },
    });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.deepEqual(answer.lines, [
      'store "Europe/Sofia" — the readers use the stored zone as it is',
    ]);
  });

  it('reads through the guard the registry names, and fails on its refusal', () => {
    const refusal = {
      errorCode: 'REPOSITORY_MALFORMED_DOCUMENT',
      path: 'locations/loc-center',
      reason: 'timeZone',
    };
    const answer = checkDefaultLocation({
      domain: fakeDomain({ guardFor: () => ({ ok: false, error: refusal }) }),
      stored: LOCATION,
    });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.match(answer.detail, /refused by the read guard/);
    assert.deepEqual(answer.lines, [
      'REPOSITORY_MALFORMED_DOCUMENT path="locations/loc-center" reason="timeZone"',
    ]);
  });
});

describe('P2 · the TTL policies', () => {
  it('reads a field name as its group and path', () => {
    assert.equal(fieldKeyOf(`${PREFIX}/otps/fields/purgeAt`), 'otps/purgeAt');
  });

  it('passes when every declared policy is ACTIVE', () => {
    const answer = checkTtlPolicies({
      declared: DECLARED,
      listed: TTL_GROUPS.map((group) => ttlField(group)),
    });
    assert.equal(answer.verdict, Verdict.Pass);
    assert.equal(answer.detail, '7 of 7 TTL policies ACTIVE');
    assert.deepEqual(answer.lines, []);
  });

  it('fails on a policy that is not ACTIVE, and on one never deployed, naming each', () => {
    const listed = TTL_GROUPS.filter((group) => group !== 'otps').map((group) =>
      ttlField(
        group,
        group === 'capacity'
          ? 'CREATING'
          : group === 'barberBusy'
            ? 'NEEDS_REPAIR'
            : 'ACTIVE',
      ),
    );
    const answer = checkTtlPolicies({ declared: DECLARED, listed });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.equal(answer.detail, '4 of 7 TTL policies ACTIVE');
    assert.equal(answer.lines.length, 3);
    assert.match(answer.lines[0], /^otps\/purgeAt has no TTL policy/);
    assert.match(answer.lines[1], /^barberBusy\/purgeAt is NEEDS_REPAIR — /);
    assert.match(answer.lines[2], /^capacity\/purgeAt is CREATING — /);
  });

  it('lists a policy the file does not declare as INFO, which fails nothing', () => {
    const answer = checkTtlPolicies({
      declared: DECLARED,
      listed: [
        ...TTL_GROUPS.map((group) => ttlField(group)),
        ttlField('auditLog'),
      ],
    });
    assert.equal(answer.verdict, Verdict.Pass);
    assert.deepEqual(answer.lines, [
      'INFO  auditLog/purgeAt (ACTIVE) is not in firestore.indexes.json',
    ]);
  });

  it('fails when the file declares no policy at all', () => {
    assert.equal(
      checkTtlPolicies({ declared: { indexes: [] }, listed: [] }).verdict,
      Verdict.Fail,
    );
  });
});

describe('P3 · the composite indexes', () => {
  it('matches a deployed index to its entry despite the __name__ tiebreak, and never across a field order', () => {
    const [contains, positions] = DECLARED.indexes;
    assert.equal(sameIndex(listedIndex(contains), contains), true);
    assert.equal(sameIndex(listedIndex(positions), positions), true);
    assert.equal(sameIndex(listedIndex(positions), contains), false);
    const flipped = {
      ...positions,
      fields: [
        { fieldPath: 'positionStatus', order: 'ASCENDING' },
        { fieldPath: 'sortOrder', order: 'ASCENDING' },
      ],
    };
    assert.equal(sameIndex(listedIndex(flipped), positions), false);
  });

  it('passes when every declared composite is READY', () => {
    const answer = checkComposites({
      declared: DECLARED,
      listed: DECLARED.indexes.map((spec) => listedIndex(spec)),
    });
    assert.equal(answer.verdict, Verdict.Pass);
    assert.equal(answer.detail, '2 of 2 composites READY');
  });

  it('fails on a composite that is not READY, and on one not deployed', () => {
    const [contains, positions] = DECLARED.indexes;
    const building = checkComposites({
      declared: DECLARED,
      listed: [listedIndex(contains), listedIndex(positions, 'CREATING')],
    });
    assert.equal(building.verdict, Verdict.Fail);
    assert.equal(building.detail, '1 of 2 composites READY');
    assert.deepEqual(building.lines, [
      'positions: positionStatus asc, sortOrder desc is CREATING — still building — wait and run again',
    ]);
    const missing = checkComposites({
      declared: DECLARED,
      listed: [listedIndex(positions)],
    });
    assert.equal(missing.verdict, Verdict.Fail);
    assert.match(
      missing.lines[0],
      /^appointments: busyKeys contains, bookingStatus asc — not deployed/,
    );
  });

  it('lists an index the file dropped as an INFO prune candidate (OR-36), which fails nothing', () => {
    const dropped = {
      collectionGroup: 'services',
      queryScope: 'COLLECTION',
      fields: [
        { fieldPath: 'categoryId', order: 'ASCENDING' },
        { fieldPath: 'sortOrder', order: 'ASCENDING' },
      ],
    };
    const answer = checkComposites({
      declared: DECLARED,
      listed: [
        ...DECLARED.indexes.map((spec) => listedIndex(spec)),
        listedIndex(dropped),
      ],
    });
    assert.equal(answer.verdict, Verdict.Pass);
    assert.deepEqual(answer.lines, [
      'INFO  not in firestore.indexes.json, a prune candidate (runbook §3 step 6): services: categoryId asc, sortOrder asc',
    ]);
  });
});

describe('P4 · the built bundle', () => {
  const dist = 'dist/apps/web/browser';

  it('passes on a build that names the project and carries no placeholder', () => {
    const answer = checkBundle({
      dist,
      projectId: PROJECT,
      scripts: [
        { path: 'main.js', text: `x={projectId:"${PROJECT}"}` },
        { path: 'chunk.js', text: 'y=1' },
      ],
    });
    assert.equal(answer.verdict, Verdict.Pass);
  });

  it('fails on a REPLACE_ME bundle, naming the file', () => {
    const answer = checkBundle({
      dist,
      projectId: PROJECT,
      scripts: [
        {
          path: 'main.js',
          text: 'x={apiKey:"REPLACE_ME",projectId:"REPLACE_ME"}',
        },
      ],
    });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.equal(answer.lines.length, 2);
    assert.match(answer.lines[0], /^main\.js carries REPLACE_ME/);
    assert.match(answer.lines[1], /^no script names "creativo-v2-prod"/);
  });

  it('fails on a build of another project, and on no build at all', () => {
    assert.equal(
      checkBundle({
        dist,
        projectId: PROJECT,
        scripts: [{ path: 'main.js', text: 'x={projectId:"creativo-stage"}' }],
      }).verdict,
      Verdict.Fail,
    );
    const none = checkBundle({ dist, projectId: PROJECT, scripts: [] });
    assert.equal(none.verdict, Verdict.Fail);
    assert.deepEqual(none.lines, ['build the site first: pnpm nx build web']);
  });
});

describe('P5 · the callables host', () => {
  it('passes when connect-src names exactly the project’s host', () => {
    assert.equal(
      checkConnectSrc({ config: firebaseJson([HOST]), projectId: PROJECT })
        .verdict,
      Verdict.Pass,
    );
  });

  it('fails on the placeholder’s host, on a second host, and on no policy', () => {
    const placeholder =
      'https://europe-west8-creativo-replace-me.cloudfunctions.net';
    for (const callables of [[placeholder], [HOST, placeholder], []]) {
      assert.equal(
        checkConnectSrc({ config: firebaseJson(callables), projectId: PROJECT })
          .verdict,
        Verdict.Fail,
        callables.join(' '),
      );
    }
    assert.equal(
      checkConnectSrc({ config: { hosting: [] }, projectId: PROJECT }).verdict,
      Verdict.Fail,
    );
  });
});

describe('P6 · the environment', () => {
  it('passes on a real project with no emulator variable', () => {
    const answer = checkEnvironment({
      env: { HOME: '/home/ops', GCLOUD_PROJECT: PROJECT },
      projectId: PROJECT,
    });
    assert.equal(answer.verdict, Verdict.Pass);
  });

  it('fails on the placeholder project, a demo project, an id no project has, and none', () => {
    for (const projectId of [
      'creativo-replace-me',
      'demo-creativo-test',
      'Creativo Prod',
      null,
    ]) {
      assert.equal(
        checkEnvironment({ env: {}, projectId }).verdict,
        Verdict.Fail,
        String(projectId),
      );
    }
  });

  it('fails on the legacy projects — the owner’s old, live app (ADR 2026-11-18, E11)', () => {
    for (const projectId of ['creativo-prod', 'creativo-staging']) {
      const answer = checkEnvironment({ env: {}, projectId });
      assert.equal(answer.verdict, Verdict.Fail, projectId);
      assert.match(answer.lines[0], /old, live app/);
    }
  });

  it('fails on every emulator variable that is set, naming each', () => {
    const answer = checkEnvironment({
      env: {
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
        FUNCTIONS_EMULATOR: '',
      },
      projectId: PROJECT,
    });
    assert.equal(answer.verdict, Verdict.Fail);
    assert.deepEqual(answer.lines, [
      'FIREBASE_AUTH_EMULATOR_HOST is set — unset every emulator variable first',
      'FIRESTORE_EMULATOR_HOST is set — unset every emulator variable first',
    ]);
  });
});

describe('P7 · the emulator-only adapters', () => {
  const main = `${FUNCTIONS}/main.ts`;
  const judge = (sources) => checkEmulatorOnly({ root: FUNCTIONS, sources });
  /** The failure line of a use at `line` of main.ts. */
  const outside = (line, name = 'consoleOtpSender') =>
    `${main}:${line} uses ${name} (@emulatorOnly, ${ADAPTER_PATH}) outside the emulator`;

  it('passes when every use of an @emulatorOnly export sits behind onEmulator(), as the OTP crypto does', () => {
    const ternary = judge(tree(GATED_ROOT));
    assert.equal(ternary.verdict, Verdict.Pass);
    assert.equal(
      ternary.detail,
      'consoleOtpSender: the one use behind onEmulator()',
    );
    const block = judge(
      tree(
        IMPORT,
        'let sender = transactionalOtpSender(apiKey.value());',
        'if ((onEmulator())) {',
        '  sender = consoleOtpSender(telemetry.log);',
        '}',
        'const ports = onEmulator() ? { ...consoleOtpSender(log) } : sender;',
      ),
    );
    assert.equal(block.verdict, Verdict.Pass);
    assert.equal(
      block.detail,
      'consoleOtpSender: all 2 uses behind onEmulator()',
    );
  });

  it('judges uses only: the declaration, an import, a re-export, a type position, a comment and a string construct nothing', () => {
    const answer = judge([
      ADAPTER,
      {
        path: `${FUNCTIONS}/adapters/index.ts`,
        text: "export { consoleOtpSender } from './console-otp-sender.adapter';",
      },
      {
        path: main,
        text: [
          IMPORT,
          'type Sender = ReturnType<typeof consoleOtpSender>;',
          '// ...consoleOtpSender(telemetry.log) until the provider lands',
          "log('info', 'consoleOtpSender(telemetry.log)');",
          'const ports = { ...transactionalOtpSender(apiKey.value()) };',
        ].join('\n'),
      },
    ]);
    assert.equal(answer.verdict, Verdict.Pass);
    assert.equal(answer.detail, 'consoleOtpSender: never used');
  });

  it('anchors on the tag, not on a name: an untagged export is never judged', () => {
    const answer = judge([
      {
        path: ADAPTER_PATH,
        text: 'export const consoleOtpSender = () => ({});',
      },
      {
        path: main,
        text: `${IMPORT}\nconst ports = { ...consoleOtpSender(log) };`,
      },
    ]);
    assert.equal(answer.verdict, Verdict.Pass);
    assert.equal(
      answer.detail,
      `no @emulatorOnly export in 2 files under ${FUNCTIONS}`,
    );
  });

  it('fails on the adapter wired outright — today’s composition root — naming the line and the adapter, the way out last', () => {
    const answer = judge(
      tree(
        IMPORT,
        'const identityPorts = once(() => ({',
        '  ...consoleOtpSender(telemetry.log),',
        '}));',
      ),
    );
    assert.equal(answer.verdict, Verdict.Fail);
    assert.equal(
      answer.detail,
      'an emulator-only adapter is not provably behind onEmulator()',
    );
    assert.deepEqual(answer.lines.slice(0, -1), [outside(3)]);
    assert.match(
      answer.lines.at(-1),
      /onEmulator\(\) \? <emulator adapter> : <deployed adapter>, as the OTP crypto and the OTP sender are \(docs\/production-deploy\.md §1/,
    );
  });

  it('follows a renamed export, an aliased import, a barrel re-export, a namespace and a shorthand back to the tagged declaration', () => {
    const ungated = (sources) => judge(sources).lines.slice(0, -1);
    assert.deepEqual(
      ungated([
        adapterExporting('consoleOtpDeliveryPorts'),
        {
          path: main,
          text: [
            "import { consoleOtpDeliveryPorts } from './adapters/console-otp-sender.adapter';",
            'const ports = { ...consoleOtpDeliveryPorts(log) };',
          ].join('\n'),
        },
      ]),
      [outside(2, 'consoleOtpDeliveryPorts')],
    );
    assert.deepEqual(
      ungated(
        tree(
          "import { consoleOtpSender as loginOtpSender } from './adapters/console-otp-sender.adapter';",
          'const ports = { ...loginOtpSender(log) };',
        ),
      ),
      [outside(2)],
    );
    assert.deepEqual(
      ungated([
        ...tree(
          "import { otpSenderPorts } from './adapters';",
          'const ports = { ...otpSenderPorts(log) };',
        ),
        {
          path: `${FUNCTIONS}/adapters/index.ts`,
          text: "export { consoleOtpSender as otpSenderPorts } from './console-otp-sender.adapter';",
        },
      ]),
      [outside(2)],
    );
    assert.deepEqual(
      ungated(
        tree(
          "import * as dev from './adapters/console-otp-sender.adapter';",
          'const ports = { ...dev.consoleOtpSender(log) };',
        ),
      ),
      [outside(2)],
    );
    assert.deepEqual(
      ungated(tree(IMPORT, 'const factories = { consoleOtpSender };')),
      [outside(2)],
    );
  });

  it('judges a namespace member reached by a string literal, and a namespace used as a whole at the use', () => {
    const NS = "import * as dev from './adapters/console-otp-sender.adapter';";
    const whole = (line) =>
      `${main}:${line} uses the namespace of ${ADAPTER_PATH} (@emulatorOnly consoleOtpSender) as a whole outside the emulator — P7 cannot follow which export it reaches; reach it by name`;
    const answer = judge(
      tree(
        NS,
        "const a = { ...dev['consoleOtpSender'](log) };",
        'const b = { ...Object.values(dev)[0](log) };',
        'const c = { ...dev };',
        'const d = { dev };',
        'const e = dev[kind];',
        'const f = dev.somethingElse;',
      ),
    );
    assert.equal(answer.verdict, Verdict.Fail);
    assert.deepEqual(answer.lines.slice(0, -1), [
      outside(2),
      whole(3),
      whole(4),
      whole(5),
      whole(6),
    ]);
    const gated = judge(
      tree(NS, 'const p = onEmulator() ? Object.values(dev)[0](log) : real();'),
    );
    assert.equal(gated.verdict, Verdict.Pass);
    assert.equal(
      gated.detail,
      'consoleOtpSender: the one use behind onEmulator()',
    );
  });

  it('judges a run-time load of an emulator-only module at the load, and a default export at its importers', () => {
    const load = (line) =>
      `${main}:${line} loads ${ADAPTER_PATH} (@emulatorOnly consoleOtpSender) outside the emulator — import it statically, so each use can be followed`;
    const loads = judge(
      tree(
        "const a = async () => (await import('./adapters/console-otp-sender.adapter')).consoleOtpSender(log);",
        "const { consoleOtpSender } = require('./adapters/console-otp-sender.adapter');",
        "const c = onEmulator() ? import('./adapters/console-otp-sender.adapter') : import('./adapters/transactional');",
      ),
    );
    assert.equal(loads.verdict, Verdict.Fail);
    assert.deepEqual(loads.lines.slice(0, -1), [load(1), load(2)]);
    const byDefault = {
      path: ADAPTER_PATH,
      text: '/** @emulatorOnly */\nconst consoleOtpSender = (log) => ({});\nexport default consoleOtpSender;',
    };
    const importing = (use) => [
      byDefault,
      {
        path: main,
        text: `import sender from './adapters/console-otp-sender.adapter';\n${use}`,
      },
    ];
    assert.equal(
      judge(importing('const p = onEmulator() ? sender(log) : real();')).detail,
      'consoleOtpSender: the one use behind onEmulator()',
    );
    assert.deepEqual(
      judge(importing('const p = sender(log);')).lines.slice(0, -1),
      [outside(2)],
    );
  });

  it('judges a lazy load of a module that only re-exports one, and refuses a load it cannot name', () => {
    const barrel = {
      path: `${FUNCTIONS}/adapters/index.ts`,
      text: "export * from './console-otp-sender.adapter';",
    };
    const answer = judge([
      ...tree(
        "const a = async () => { const { consoleOtpSender } = await import('./adapters'); return consoleOtpSender(log); };",
        'const b = (kind) => import(`./adapters/${kind}-otp-sender.adapter`);',
        "const c = onEmulator() ? import('./adapters') : import('./adapters/transactional');",
      ),
      barrel,
    ]);
    assert.deepEqual(answer.lines.slice(0, -1), [
      `${main}:1 loads ${FUNCTIONS}/adapters/index.ts (@emulatorOnly consoleOtpSender) outside the emulator — import it statically, so each use can be followed`,
      `${main}:2 loads a module named at run time outside the emulator — P7 cannot follow it; name it with a string literal`,
    ]);
  });

  it('never lets a tag drop out: one in an earlier doc block still anchors, and a tag on anything but an exported const or function fails', () => {
    const adapter = (text) => [
      { path: ADAPTER_PATH, text },
      {
        path: main,
        text: `${IMPORT}\nconst ports = { ...consoleOtpSender(log) };`,
      },
    ];
    const earlierBlock = judge(
      adapter(
        '/** @emulatorOnly */\n/**\n * The emulator sender.\n */\nexport const consoleOtpSender = (log) => ({});',
      ),
    );
    assert.deepEqual(earlierBlock.lines.slice(0, -1), [outside(2)]);
    const drifted = judge(
      adapter(
        [
          '/** @emulatorOnly */',
          "type Channel = 'email' | 'sms';",
          'export const consoleOtpSender = (log) => ({});',
          '/** @emulatorOnly */',
          "const PREFIX = '[otp]';",
          'export const senders = {',
          '  /** @emulatorOnly */',
          '  console: (log) => ({}),',
          '};',
          '/** @emulatorOnly */',
          'export default (log) => ({});',
        ].join('\n'),
      ),
    );
    assert.equal(drifted.verdict, Verdict.Fail);
    assert.deepEqual(drifted.lines.slice(0, -1), [
      `${ADAPTER_PATH}:2 tags a TypeAliasDeclaration @emulatorOnly — the tag anchors only on an exported top-level const or function`,
      `${ADAPTER_PATH}:5 tags PREFIX @emulatorOnly, which its module does not export — move the tag onto the export`,
      `${ADAPTER_PATH}:8 tags a PropertyAssignment @emulatorOnly — the tag anchors only on an exported top-level const or function`,
      `${ADAPTER_PATH}:11 tags an ExportAssignment @emulatorOnly — the tag anchors only on an exported top-level const or function`,
    ]);
  });

  it('lets one tagged declaration use another — it is judged where it is used in turn', () => {
    const crypto = {
      path: `${FUNCTIONS}/adapters/otp-crypto.adapter.ts`,
      text: [
        '/** @emulatorOnly */',
        "export const OTP_FIXED_CODE = '123456';",
        '/** @emulatorOnly */',
        'export const fixedCodeOtpCryptoPorts = () => ({ nextCode: () => OTP_FIXED_CODE });',
      ].join('\n'),
    };
    const root = (use) => ({
      path: main,
      text: `import { fixedCodeOtpCryptoPorts } from './adapters/otp-crypto.adapter';\n${use}`,
    });
    const gated = judge([
      crypto,
      root('const p = onEmulator() ? fixedCodeOtpCryptoPorts() : real();'),
    ]);
    assert.equal(gated.verdict, Verdict.Pass);
    assert.equal(
      gated.detail,
      'OTP_FIXED_CODE, fixedCodeOtpCryptoPorts: the one use behind onEmulator()',
    );
    assert.deepEqual(
      judge([crypto, root('const p = fixedCodeOtpCryptoPorts();')]).lines.slice(
        0,
        -1,
      ),
      [
        `${main}:2 uses fixedCodeOtpCryptoPorts (@emulatorOnly, ${FUNCTIONS}/adapters/otp-crypto.adapter.ts) outside the emulator`,
      ],
    );
  });

  it('fails on the deployed branch, a negated or another gate, a gate with an argument, an else-block and an alias, naming each', () => {
    const answer = judge(
      tree(
        IMPORT,
        'const a = onEmulator() ? fixed() : consoleOtpSender(log);',
        'const b = !onEmulator() ? consoleOtpSender(log) : real();',
        'const c = isEmulator() ? consoleOtpSender(log) : real();',
        'const d = onEmulator(true) ? consoleOtpSender(log) : real();',
        'if (onEmulator()) { real(); } else { consoleOtpSender(log); }',
        'const sender = consoleOtpSender;',
      ),
    );
    assert.equal(answer.verdict, Verdict.Fail);
    assert.deepEqual(
      answer.lines.slice(0, -1),
      [2, 3, 4, 5, 6, 7].map((line) => outside(line)),
    );
  });

  it('fails when there is no functions source to judge', () => {
    const answer = judge([]);
    assert.equal(answer.verdict, Verdict.Fail);
    assert.equal(answer.detail, `no functions source under ${FUNCTIONS}`);
  });
});

describe('P8 · no launch-blocker stand-in is wired (@launchBlocker)', () => {
  const main = `${FUNCTIONS}/main.ts`;
  const judge = (sources) => checkLaunchBlockers({ root: FUNCTIONS, sources });
  const REFUSING_PATH = `${FUNCTIONS}/adapters/refusing-otp-sender.adapter.ts`;
  /** The deployed sender until a provider lands, tagged `@launchBlocker` as the real one is. */
  const refusingExporting = (name) => ({
    path: REFUSING_PATH,
    text: [
      '/**',
      " * The deployed project's login-OTP sender: it refuses every delivery.",
      ' *',
      ' * @launchBlocker The production preflight refuses a deploy that uses it.',
      ' */',
      `export const ${name} = (): OtpDeliveryPorts => ({ sendOtp: async () => refused });`,
    ].join('\n'),
  });
  const REFUSING = refusingExporting('refusingOtpSender');
  const REFUSING_IMPORT =
    "import { refusingOtpSender } from './adapters/refusing-otp-sender.adapter';";
  /** The refusing adapter beside a composition root of `lines`. */
  const wired = (...lines) => [
    ADAPTER,
    REFUSING,
    { path: main, text: lines.join('\n') },
  ];
  /** The failure line of a use at `line` of main.ts. */
  const used = (line, name = 'refusingOtpSender') =>
    `${main}:${line} uses ${name} (@launchBlocker, ${REFUSING_PATH})`;

  it('fails on a tagged export used anywhere — the deployed branch of the emulator gate included — naming the use, the way out last', () => {
    const answer = judge(
      wired(
        IMPORT,
        REFUSING_IMPORT,
        'const identityPorts = once(() => ({',
        '  ...(onEmulator() ? consoleOtpSender(telemetry.log) : refusingOtpSender()),',
        '}));',
      ),
    );
    assert.equal(answer.verdict, Verdict.Fail);
    assert.equal(
      answer.detail,
      'a launch blocker is still wired into the functions',
    );
    assert.deepEqual(answer.lines.slice(0, -1), [used(4)]);
    assert.match(
      answer.lines.at(-1),
      /replace each use with the real adapter — .* docs\/production-deploy\.md §1, "Sign-in: the OTP sender"$/,
    );
    // Behind the emulator's own branch it is still a use: P8 asks for none.
    assert.deepEqual(
      judge(
        wired(
          REFUSING_IMPORT,
          'const p = onEmulator() ? refusingOtpSender() : real();',
        ),
      ).lines.slice(0, -1),
      [used(2)],
    );
  });

  it('passes once no tagged export is used — unused, or no tag at all', () => {
    const unused = judge(
      wired(
        IMPORT,
        REFUSING_IMPORT,
        'type Sender = ReturnType<typeof refusingOtpSender>;',
        '// ...refusingOtpSender() until the provider lands',
        'const ports = onEmulator() ? consoleOtpSender(log) : transactionalOtpSender(apiKey.value());',
      ),
    );
    assert.equal(unused.verdict, Verdict.Pass);
    assert.equal(unused.detail, 'refusingOtpSender: never used');
    const absent = judge(tree(GATED_ROOT));
    assert.equal(absent.verdict, Verdict.Pass);
    assert.equal(
      absent.detail,
      `no @launchBlocker export in 2 files under ${FUNCTIONS}`,
    );
  });

  it('follows a renamed export, an aliased import, a barrel re-export and a run-time load back to the tagged declaration', () => {
    const failing = (sources) => judge(sources).lines.slice(0, -1);
    assert.deepEqual(
      failing([
        refusingExporting('deployedOtpSender'),
        {
          path: main,
          text: [
            "import { deployedOtpSender } from './adapters/refusing-otp-sender.adapter';",
            'const ports = { ...deployedOtpSender() };',
          ].join('\n'),
        },
      ]),
      [used(2, 'deployedOtpSender')],
    );
    assert.deepEqual(
      failing(
        wired(
          "import { refusingOtpSender as otpSender } from './adapters/refusing-otp-sender.adapter';",
          'const ports = { ...otpSender() };',
        ),
      ),
      [used(2)],
    );
    assert.deepEqual(
      failing([
        ...wired(
          "import { otpSenderPorts } from './adapters';",
          'const ports = { ...otpSenderPorts() };',
        ),
        {
          path: `${FUNCTIONS}/adapters/index.ts`,
          text: "export { refusingOtpSender as otpSenderPorts } from './refusing-otp-sender.adapter';",
        },
      ]),
      [used(2)],
    );
    assert.deepEqual(
      failing(
        wired(
          "const a = async () => (await import('./adapters/refusing-otp-sender.adapter')).refusingOtpSender();",
          'const b = (kind) => import(`./adapters/${kind}-otp-sender.adapter`);',
        ),
      ),
      [
        `${main}:1 loads ${REFUSING_PATH} (@launchBlocker refusingOtpSender) — import it statically, so each use can be followed`,
        `${main}:2 loads a module named at run time — P8 cannot follow it; name it with a string literal`,
      ],
    );
  });

  it('follows a namespace as P7 does: a member reached by name, or the namespace used as a whole', () => {
    const NS =
      "import * as deployed from './adapters/refusing-otp-sender.adapter';";
    const whole = (line) =>
      `${main}:${line} uses the namespace of ${REFUSING_PATH} (@launchBlocker refusingOtpSender) as a whole — P8 cannot follow which export it reaches; reach it by name`;
    const answer = judge(
      wired(
        NS,
        'const a = { ...deployed.refusingOtpSender() };',
        "const b = { ...deployed['refusingOtpSender']() };",
        'const c = { ...Object.values(deployed)[0]() };',
        'const d = { deployed };',
      ),
    );
    assert.equal(answer.verdict, Verdict.Fail);
    assert.deepEqual(answer.lines.slice(0, -1), [
      used(2),
      used(3),
      whole(4),
      whole(5),
    ]);
  });

  it('anchors the tag as P7 does: on an exported top-level const or function only, anything else fails', () => {
    const answer = judge([
      {
        path: REFUSING_PATH,
        text: [
          '/** @launchBlocker */',
          'const refusingOtpSender = () => ({});',
          'export const senders = {',
          '  /** @launchBlocker */',
          '  refusing: () => ({}),',
          '};',
        ].join('\n'),
      },
      { path: main, text: 'const ports = {};' },
    ]);
    assert.equal(answer.verdict, Verdict.Fail);
    assert.deepEqual(answer.lines.slice(0, -1), [
      `${REFUSING_PATH}:2 tags refusingOtpSender @launchBlocker, which its module does not export — move the tag onto the export`,
      `${REFUSING_PATH}:5 tags a PropertyAssignment @launchBlocker — the tag anchors only on an exported top-level const or function`,
    ]);
  });

  it('fails when there is no functions source to judge', () => {
    const answer = judge([]);
    assert.equal(answer.verdict, Verdict.Fail);
    assert.equal(answer.detail, `no functions source under ${FUNCTIONS}`);
  });
});

describe('P9 · the platform backstops (informational, RU-33)', () => {
  /** Settled reads of a healthy project, each overridable. */
  const reads = (overrides = {}) => ({
    names: { ok: true, value: OPS_NAMES },
    pitr: { ok: true, value: DATABASE },
    backups: { ok: true, value: [SCHEDULE] },
    sink: { ok: true, value: SINK },
    bucket: { ok: true, value: BUCKET },
    ...overrides,
  });

  it('passes with four INFO lines on a project whose backstops are all in place', () => {
    const answer = checkBackstops(reads());
    assert.equal(answer.check, 'P9');
    assert.equal(answer.verdict, Verdict.Pass);
    assert.equal(
      answer.detail,
      '4 of 4 backstops in place — informational, never stops a deploy',
    );
    assert.deepEqual(answer.lines, [
      'INFO  PITR on — 7 days of versions',
      'INFO  backup schedule: daily-1 daily, kept 28 days',
      'INFO  audit sink creativo-audit-sink → creativo-audit-400d',
      'INFO  audit bucket creativo-audit-400d: 400 days, locked',
    ]);
  });

  it('still passes on a project with none of them, naming the script that creates each', () => {
    const answer = checkBackstops(
      reads({
        pitr: {
          ok: true,
          value: {
            ...DATABASE,
            pointInTimeRecoveryEnablement: 'POINT_IN_TIME_RECOVERY_DISABLED',
          },
        },
        backups: { ok: true, value: [] },
        sink: { ok: true, value: null },
        bucket: { ok: true, value: null },
      }),
    );
    assert.equal(answer.verdict, Verdict.Pass);
    assert.equal(
      answer.detail,
      '0 of 4 backstops in place — informational, never stops a deploy',
    );
    assert.deepEqual(answer.lines, [
      'INFO  PITR off — tools/ops/firestore-backups.sh --apply',
      'INFO  no backup schedule — tools/ops/firestore-backups.sh --apply',
      'INFO  audit sink creativo-audit-sink absent — tools/ops/log-sink.sh --apply',
      'INFO  audit bucket creativo-audit-400d absent — tools/ops/log-sink.sh --apply',
    ]);
  });

  it('reports a sink routed elsewhere or disabled, a short bucket and an unlocked one — the lock left to the owner', () => {
    const elsewhere = checkBackstops(
      reads({
        sink: {
          ok: true,
          value: { ...SINK, destination: 'storage.googleapis.com/a-bucket' },
        },
        bucket: {
          ok: true,
          value: { ...BUCKET, retentionDays: 30, locked: false },
        },
      }),
    );
    assert.equal(elsewhere.verdict, Verdict.Pass);
    assert.match(elsewhere.detail, /^2 of 4 backstops in place/);
    assert.equal(
      elsewhere.lines[2],
      'INFO  audit sink creativo-audit-sink routes to storage.googleapis.com/a-bucket, not creativo-audit-400d — tools/ops/log-sink.sh --apply',
    );
    assert.equal(
      elsewhere.lines[3],
      'INFO  audit bucket creativo-audit-400d: 30 days, below the 400 of tools/ops/names.env — tools/ops/log-sink.sh --apply, not locked — tools/ops/log-sink.sh --apply --lock — irreversible, an owner decision (docs/production-deploy.md §1)',
    );
    const disabled = checkBackstops(
      reads({
        sink: { ok: true, value: { ...SINK, disabled: true } },
        bucket: { ok: true, value: { ...BUCKET, locked: false } },
      }),
    );
    assert.match(disabled.detail, /^3 of 4 backstops in place/);
    assert.match(disabled.lines[2], /→ creativo-audit-400d, DISABLED — /);
    assert.match(
      disabled.lines[3],
      /^INFO {2}audit bucket creativo-audit-400d: 400 days, not locked — /,
    );
  });

  it('lists every backup schedule with its recurrence and retention', () => {
    const answer = checkBackstops(
      reads({
        backups: {
          ok: true,
          value: [
            SCHEDULE,
            {
              name: `${SCHEDULE.name.replace('daily-1', 'weekly-1')}`,
              retention: '8467200s',
              weeklyRecurrence: { day: 'SUNDAY' },
            },
          ],
        },
      }),
    );
    assert.equal(
      answer.lines[1],
      'INFO  backup schedules: daily-1 daily, kept 28 days; weekly-1 weekly (SUNDAY), kept 98 days',
    );
  });

  it('turns an unreadable backstop into an INFO line, never a failure — with the roles when the credentials explain it', () => {
    const answer = checkBackstops(
      reads({
        pitr: { ok: false, reason: 'databases/(default): HTTP 500' },
        sink: {
          ok: false,
          reason: 'sinks/creativo-audit-sink: HTTP 403 — Permission denied',
        },
      }),
    );
    assert.equal(answer.verdict, Verdict.Pass);
    assert.match(answer.detail, /^2 of 4 backstops in place/);
    assert.equal(
      answer.lines[0],
      'INFO  PITR unreadable — databases/(default): HTTP 500',
    );
    assert.equal(
      answer.lines[2],
      'INFO  the audit sink creativo-audit-sink unreadable — sinks/creativo-audit-sink: HTTP 403 — Permission denied',
    );
    assert.match(answer.lines.at(-1), /roles\/logging\.viewer/);
    // A failure the credentials do not explain carries no roles line.
    const plain = checkBackstops(
      reads({ pitr: { ok: false, reason: 'databases/(default): HTTP 500' } }),
    );
    assert.equal(plain.lines.length, 4);
  });

  it('never fails the run: every P9 read throwing — the names included — still answers PASS, and the deploy goes on', async () => {
    const thrown = async () => {
      throw new Error('HTTP 403 — caller does not have permission');
    };
    const { read, calls } = fakeReaders({
      opsNames: async () => {
        throw new Error('ENOENT: no such file, tools/ops/names.env');
      },
      database: thrown,
      backupSchedules: thrown,
    });
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read,
    });
    const p9 = rows.find((entry) => entry.check === 'P9');
    assert.equal(p9.verdict, Verdict.Pass);
    assert.match(p9.detail, /^0 of 4 backstops in place/);
    assert.deepEqual(p9.lines, [
      'INFO  PITR unreadable — HTTP 403 — caller does not have permission',
      'INFO  the backup schedules unreadable — HTTP 403 — caller does not have permission',
      'INFO  the audit sink unreadable — no names: tools/ops/names.env is unreadable',
      'INFO  the audit bucket unreadable — no names: tools/ops/names.env is unreadable',
      'INFO  tools/ops/names.env unreadable — ENOENT: no such file, tools/ops/names.env',
      'INFO  the backstop reads need roles/datastore.viewer (PITR, backups) and roles/logging.viewer (sink, bucket) — runbook §3',
    ]);
    // Without names, the sink and the bucket are never asked for.
    assert.equal(calls.includes('sink'), false);
    assert.equal(calls.includes('bucket'), false);
    assert.equal(exitCodeOf(rows.filter((entry) => entry.check !== 'P8')), 0);
  });

  it('asks for the sink and the bucket by the ids of tools/ops/names.env', async () => {
    const asked = [];
    const { read } = fakeReaders({
      sink: async (names) => {
        asked.push(['sink', names.LOG_SINK_NAME]);
        return SINK;
      },
      bucket: async (names) => {
        asked.push(['bucket', names.LOG_BUCKET_ID, names.LOG_BUCKET_LOCATION]);
        return BUCKET;
      },
    });
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read,
    });
    assert.deepEqual(asked.sort(), [
      ['bucket', 'creativo-audit-400d', 'global'],
      ['sink', 'creativo-audit-sink'],
    ]);
    assert.match(
      rows.find((entry) => entry.check === 'P9').detail,
      /^4 of 4 backstops in place/,
    );
  });
});

describe('P10 · App Check (security hardening S-L-8)', () => {
  const MANIFEST = {
    development: 'MONITOR',
    staging: 'OFF',
    production: 'OFF',
  };
  /** A settled web read, as runPreflight hands it to the check. */
  const built = (text) => ({
    ok: true,
    value: {
      dist: 'dist/apps/web/browser',
      scripts: [{ path: 'main-AB12.js', text }],
    },
  });
  const KEYED = `const e={appCheck:{siteKey:"${SITE_KEY}"}};`;
  const KEYLESS = 'const e={appCheck:{siteKey:""}};';
  const check = (input) =>
    checkAppCheck({
      scope: 'web',
      environment: 'production',
      siteKey: SITE_KEY,
      web: null,
      ...input,
    });

  it('passes OFF whatever the key — nothing verified, nothing refused', () => {
    for (const siteKey of ['', null, SITE_KEY]) {
      const entry = check({ mode: 'OFF', siteKey });
      assert.equal(entry.check, 'P10');
      assert.equal(entry.verdict, Verdict.Pass);
      assert.match(
        entry.detail,
        /^App Check OFF in config\/app-check\.json \(production\)/,
      );
      assert.deepEqual(entry.lines, []);
    }
  });

  it('passes MONITOR, with an INFO line when the web has no site key (every request then reads MISSING)', () => {
    assert.deepEqual(check({ mode: 'MONITOR' }).lines, []);
    assert.equal(check({ mode: 'MONITOR' }).verdict, Verdict.Pass);
    const keyless = check({ mode: 'MONITOR', siteKey: '' });
    assert.equal(keyless.verdict, Verdict.Pass);
    assert.match(
      keyless.lines[0],
      /^INFO {2}site key empty — every request reads MISSING/,
    );
    assert.match(
      check({ mode: 'MONITOR', siteKey: null }).lines[0],
      /^INFO {2}site key unreadable/,
    );
  });

  it('fails ENFORCE without a site key — empty or unreadable — in both scopes, naming the environment file', () => {
    for (const scope of ['web', 'functions']) {
      for (const siteKey of ['', null]) {
        const entry = check({
          scope,
          mode: 'ENFORCE',
          siteKey,
          web: built(KEYED),
        });
        assert.equal(entry.verdict, Verdict.Fail, `${scope} ${siteKey}`);
        assert.match(entry.detail, /without a site key$/);
        assert.match(
          entry.lines[0],
          /environment\.production\.ts's appCheck\.siteKey is (empty|unreadable)/,
        );
      }
    }
  });

  it('fails ENFORCE in the web scope when the built bundle does not carry the key, and passes when it does', () => {
    const missing = check({ mode: 'ENFORCE', web: built(KEYLESS) });
    assert.equal(missing.verdict, Verdict.Fail);
    assert.match(missing.detail, /the built web does not carry the site key$/);
    assert.match(missing.lines[0], /pnpm nx build web/);
    const ok = check({ mode: 'ENFORCE', web: built(KEYED) });
    assert.equal(ok.verdict, Verdict.Pass);
    assert.match(
      ok.detail,
      /the built web carries the site key \(dist\/apps\/web\/browser\)$/,
    );
    assert.deepEqual(ok.lines, []);
    // P4's literal idiom: the key must be a string literal, not a substring of one.
    assert.equal(
      check({ mode: 'ENFORCE', web: built(`x="${SITE_KEY}tail"`) }).verdict,
      Verdict.Fail,
    );
  });

  it('fails ENFORCE when the web it must judge was not read, naming why', () => {
    const unread = check({
      scope: 'functions',
      mode: 'ENFORCE',
      web: { ok: false, reason: 'https://creativo-web.web.app/: HTTP 503' },
    });
    assert.equal(unread.verdict, Verdict.Fail);
    assert.match(
      unread.detail,
      /cannot prove the LIVE web carries the site key$/,
    );
    assert.deepEqual(unread.lines, ['https://creativo-web.web.app/: HTTP 503']);
    assert.equal(check({ mode: 'ENFORCE', web: null }).verdict, Verdict.Fail);
  });

  it('fails a mode the manifest should never hold', () => {
    for (const mode of ['ENFORCED', 'monitor', '', undefined, null]) {
      const entry = check({ mode });
      assert.equal(entry.verdict, Verdict.Fail, String(mode));
      assert.match(entry.detail, /not an App Check mode$/);
      assert.match(entry.lines[0], /^one of OFF, MONITOR, ENFORCE/);
    }
  });

  it('judges a functions-scope ENFORCE flip on the LIVE web, never the build: carries the key → PASS with the per-callable bar', async () => {
    const enforce = {
      appCheckMode: async () => ({
        environment: 'production',
        mode: 'ENFORCE',
      }),
      siteKey: async () => SITE_KEY,
    };
    const { read, calls } = fakeReaders(enforce);
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read,
    });
    const p10 = rows.find((entry) => entry.check === 'P10');
    assert.equal(p10.verdict, Verdict.Pass);
    assert.match(
      p10.detail,
      /the LIVE web carries the site key \(https:\/\/creativo-web\.web\.app\/main-AB12\.js\)$/,
    );
    assert.match(
      p10.lines[0],
      /^INFO {2}ENFORCE only after MONITOR met the bar PER CALLABLE/,
    );
    assert.equal(calls.filter((name) => name === 'liveBundle').length, 1);
    assert.equal(calls.includes('bundle'), false);

    const lacking = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read: fakeReaders({
        ...enforce,
        liveBundle: async () => ({
          dist: LIVE_WEB.dist,
          scripts: [{ path: LIVE_WEB.dist, text: KEYLESS }],
        }),
      }).read,
    });
    const notLive = lacking.find((entry) => entry.check === 'P10');
    assert.equal(notLive.verdict, Verdict.Fail);
    assert.match(notLive.detail, /the LIVE web does not carry the site key$/);
    assert.match(notLive.lines[0], /deploy the web with the key first/);

    const unreachable = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read: fakeReaders({
        ...enforce,
        liveBundle: async () => {
          throw new Error('fetch failed');
        },
      }).read,
    });
    const down = unreachable.find((entry) => entry.check === 'P10');
    assert.equal(down.verdict, Verdict.Fail, 'fail-closed, never SKIP');
    assert.deepEqual(down.lines, ['fetch failed']);
    assert.equal(exitCodeOf(unreachable), 1);
  });

  it('judges a web-scope ENFORCE on the built bundle, never the live site; reads no web at all without a key', async () => {
    const { read, calls } = fakeReaders({
      appCheckMode: async () => ({
        environment: 'production',
        mode: 'ENFORCE',
      }),
      siteKey: async () => SITE_KEY,
    });
    const rows = await runPreflight({
      scope: 'web',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read,
    });
    const p10 = rows.find((entry) => entry.check === 'P10');
    // The fake build names the project but not the key.
    assert.equal(p10.verdict, Verdict.Fail);
    assert.match(p10.detail, /the built web does not carry the site key$/);
    assert.equal(calls.includes('liveBundle'), false);
    assert.ok(calls.includes('bundle'));

    const keyless = fakeReaders({
      appCheckMode: async () => ({
        environment: 'production',
        mode: 'ENFORCE',
      }),
    });
    for (const scope of ['web', 'functions']) {
      await runPreflight({
        scope,
        projectId: PROJECT,
        env: { GCLOUD_PROJECT: PROJECT },
        read: keyless.read,
      });
    }
    assert.equal(keyless.calls.includes('liveBundle'), false);
    assert.equal(
      keyless.calls.filter((name) => name === 'bundle').length,
      1,
      'P4 alone',
    );
  });

  it('fails P10 when the mode cannot be read', async () => {
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read: fakeReaders({
        appCheckMode: async () => {
          throw new Error('Unexpected end of JSON input');
        },
      }).read,
    });
    const p10 = rows.find((entry) => entry.check === 'P10');
    assert.equal(p10.verdict, Verdict.Fail);
    assert.equal(p10.detail, 'cannot read: Unexpected end of JSON input');
  });

  it('reads the mode as the flags writer chooses it: production by default, --env through FLAGS_ENV, development for a demo project', () => {
    assert.deepEqual(
      appCheckModeFrom({ manifest: MANIFEST, projectId: PROJECT, env: {} }),
      {
        environment: 'production',
        mode: 'OFF',
      },
    );
    assert.deepEqual(
      appCheckModeFrom({
        manifest: { ...MANIFEST, staging: 'ENFORCE' },
        projectId: PROJECT,
        env: { FLAGS_ENV: 'staging' },
      }),
      { environment: 'staging', mode: 'ENFORCE' },
    );
    assert.deepEqual(
      appCheckModeFrom({
        manifest: MANIFEST,
        projectId: 'demo-creativo-test',
        env: {},
      }),
      { environment: 'development', mode: 'MONITOR' },
    );
    assert.throws(
      () =>
        appCheckModeFrom({
          manifest: MANIFEST,
          projectId: PROJECT,
          env: { FLAGS_ENV: 'development' },
        }),
      /--env must be staging or production/,
    );
    // The emulator-only override stops a real project's deploy here as it stops the writer.
    assert.throws(
      () =>
        appCheckModeFrom({
          manifest: MANIFEST,
          projectId: PROJECT,
          env: { CREATIVO_APP_CHECK_MODE: 'ENFORCE' },
        }),
      (error) =>
        error.exitCode === 2 && /demo-\* project only/.test(error.message),
    );
  });

  it('reads the one appCheck.siteKey literal of an environment file, else null', () => {
    assert.equal(siteKeyOf("  appCheck: { siteKey: '' },\n"), '');
    assert.equal(siteKeyOf(`appCheck: { siteKey: '${SITE_KEY}' },`), SITE_KEY);
    assert.equal(
      siteKeyOf(`appCheck: {\n    siteKey: "${SITE_KEY}",\n  },`),
      SITE_KEY,
    );
    assert.equal(
      siteKeyOf('export const environment = { featureFlags };'),
      null,
    );
    assert.equal(
      siteKeyOf("appCheck: { siteKey: 'a' },\nappCheck: { siteKey: 'b' },"),
      null,
    );
    assert.equal(siteKeyOf('appCheck: { siteKey: KEY },'), null);
  });

  it('finds the main script an Angular index.html loads, and the live origin of the web hosting target', () => {
    const index =
      '<head><script>/* inline */</script><link rel="modulepreload" href="chunk-AB.js"><script src="main-GLL6SHZU.js" type="module"></script></head>';
    assert.equal(mainScriptOf(index), 'main-GLL6SHZU.js');
    assert.equal(mainScriptOf('<script src="polyfills-X.js"></script>'), null);
    assert.equal(
      mainScriptOf(
        '<script src="main-A.js"></script><script src="main-B.js"></script>',
      ),
      null,
    );
    const rc = {
      projects: { default: PROJECT },
      targets: { [PROJECT]: { hosting: { web: ['creativo-web'] } } },
    };
    assert.equal(liveWebOriginOf(rc, PROJECT), 'https://creativo-web.web.app');
    assert.equal(liveWebOriginOf(rc, 'creativo-other'), null);
    assert.equal(liveWebOriginOf({ projects: {} }, PROJECT), null);
    assert.equal(liveWebOriginOf(null, PROJECT), null);
  });
});

describe('runPreflight', () => {
  const env = { GCLOUD_PROJECT: PROJECT };

  it('runs only the checks --only names, of its scope — P6 still gates every project read', async () => {
    const options = optionsOf(
      ['--scope', 'functions', '--only', 'P2,P3', '--project', PROJECT],
      {},
      () => null,
    );
    assert.deepEqual(options.checks, ['P2', 'P3']);
    assert.deepEqual(
      optionsOf(['--scope', 'web'], {}, () => null).checks,
      SCOPES.web,
    );
    for (const only of ['P7', 'P2,P11', '']) {
      assert.throws(
        () => optionsOf(['--scope', 'web', '--only', only], {}, () => null),
        /--only names/,
        only,
      );
    }
    const { read, calls } = fakeReaders();
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env,
      read,
      checks: options.checks,
    });
    assert.deepEqual(
      rows.map((entry) => [entry.check, entry.verdict]),
      [
        ['P2', Verdict.Pass],
        ['P3', Verdict.Pass],
      ],
    );
    assert.equal(calls.includes('functionsSource'), false);
    const unreal = await runPreflight({
      scope: 'functions',
      projectId: 'creativo-prod',
      env: {},
      read: fakeReaders().read,
      checks: ['P2', 'P3'],
    });
    assert.deepEqual(
      unreal.map((entry) => entry.verdict),
      [Verdict.Skip, Verdict.Skip],
    );
    assert.equal(exitCodeOf(unreal), 1);
    assert.match(
      renderTable({ projectId: PROJECT, scope: 'functions', rows }),
      /^Production preflight — project creativo-v2-prod, scope functions \(P2 P3\)$/m,
    );
  });

  // Widened ON PURPOSE by audit-hardening WS-6 (DEP-24): the functions
  // scope gains P9, the informational backstop row. Widened again ON
  // PURPOSE by security hardening S-DEP-13: both scopes gain P10, App Check.
  it('runs P1–P6 and P10 for the web scope and P1–P3, P6–P10 for the functions scope — every check in one of them', async () => {
    assert.deepEqual(SCOPES.web, ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P10']);
    assert.deepEqual(SCOPES.functions, [
      'P1',
      'P2',
      'P3',
      'P6',
      'P7',
      'P8',
      'P9',
      'P10',
    ]);
    assert.deepEqual(
      [...new Set([...SCOPES.web, ...SCOPES.functions])].sort(),
      Object.keys(CHECKS).sort(),
    );
    const web = await runPreflight({
      scope: 'web',
      projectId: PROJECT,
      env,
      read: fakeReaders().read,
    });
    assert.deepEqual(
      web.map((entry) => [entry.check, entry.verdict]),
      SCOPES.web.map((check) => [check, Verdict.Pass]),
    );
    assert.equal(exitCodeOf(web), 0);
    const { read, calls } = fakeReaders();
    const functions = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env,
      read,
    });
    assert.deepEqual(
      functions.map((entry) => [entry.check, entry.verdict]),
      SCOPES.functions.map((check) => [check, Verdict.Pass]),
    );
    assert.equal(calls.includes('bundle'), false);
    assert.equal(calls.includes('config'), false);
    // At OFF, P10 reads the mode and the key, never a web.
    assert.equal(calls.includes('liveBundle'), false);
    assert.equal(
      web.some((entry) => entry.check === 'P9'),
      false,
    );
  });

  // P9 joins the SKIP rows ON PURPOSE (audit-hardening WS-6, DEP-24): it
  // reads the project, so a failed P6 keeps it from reading too. P10 does
  // NOT join them (security hardening S-DEP-13): at OFF / MONITOR it reads
  // repository files only, and an ENFORCE flip — whose live-web read a
  // failed P6 forbids — FAILs instead (fail-closed, below).
  it('reads nothing of the project when P6 fails: P1–P3 and P9 SKIP, P7, P8 and P10 still judge the files (the source read once), and the run fails', async () => {
    const { read, calls } = fakeReaders();
    const rows = await runPreflight({
      scope: 'functions',
      projectId: 'creativo-replace-me',
      env: {},
      read,
    });
    assert.deepEqual(
      rows.map((entry) => entry.verdict),
      [
        Verdict.Skip,
        Verdict.Skip,
        Verdict.Skip,
        Verdict.Fail,
        Verdict.Pass,
        Verdict.Pass,
        Verdict.Skip,
        Verdict.Pass,
      ],
    );
    assert.deepEqual(calls, ['functionsSource', 'appCheckMode', 'siteKey']);
    assert.equal(exitCodeOf(rows), 1);
    // An ENFORCE flip with a key: the live web is never read, and P10 fails.
    const flip = fakeReaders({
      appCheckMode: async () => ({
        environment: 'production',
        mode: 'ENFORCE',
      }),
      siteKey: async () => SITE_KEY,
    });
    const flipped = await runPreflight({
      scope: 'functions',
      projectId: 'creativo-replace-me',
      env: {},
      read: flip.read,
    });
    const p10 = flipped.find((entry) => entry.check === 'P10');
    assert.equal(p10.verdict, Verdict.Fail);
    assert.match(p10.lines[0], /^not read — P6 failed/);
    assert.equal(flip.calls.includes('liveBundle'), false);
  });

  it('fails the functions deploy on the console sender wired outright, whatever the project reads', async () => {
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env,
      read: fakeReaders({
        functionsSource: async () => ({
          root: FUNCTIONS,
          sources: tree(IMPORT, 'const ports = { ...consoleOtpSender(log) };'),
        }),
      }).read,
    });
    assert.deepEqual(
      rows.map((entry) => [entry.check, entry.verdict]),
      [
        ['P1', Verdict.Pass],
        ['P2', Verdict.Pass],
        ['P3', Verdict.Pass],
        ['P6', Verdict.Pass],
        ['P7', Verdict.Fail],
        ['P8', Verdict.Pass],
        ['P9', Verdict.Pass],
        ['P10', Verdict.Pass],
      ],
    );
    assert.equal(exitCodeOf(rows), 1);
  });

  it('fails the check whose read throws, with the credentials hint, and keeps the others', async () => {
    const { read } = fakeReaders({
      indexes: async () => {
        throw new Error('Could not load the default credentials');
      },
    });
    const rows = await runPreflight({
      scope: 'web',
      projectId: PROJECT,
      env,
      read,
    });
    const p3 = rows.find((entry) => entry.check === 'P3');
    assert.equal(p3.verdict, Verdict.Fail);
    assert.match(p3.detail, /^cannot read: Could not load/);
    assert.match(p3.lines[0], /gcloud auth application-default login/);
    // Six: P10 (S-DEP-13) joined the web scope's five other passing rows.
    assert.equal(
      rows.filter((entry) => entry.verdict === Verdict.Pass).length,
      6,
    );
    assert.equal(exitCodeOf(rows), 1);
    // A read the credentials do not explain carries no credentials hint.
    const broken = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env,
      read: fakeReaders({
        declared: async () => {
          throw new Error('Unexpected token } in JSON at position 4');
        },
      }).read,
    });
    const p2 = broken.find((entry) => entry.check === 'P2');
    assert.equal(p2.verdict, Verdict.Fail);
    assert.deepEqual(p2.lines, []);
  });

  it('prints one row per check, its failure lines under it, and the verdict line', () => {
    const table = renderTable({
      projectId: PROJECT,
      scope: 'functions',
      rows: [
        { check: 'P1', verdict: Verdict.Pass, detail: 'ok', lines: [] },
        {
          check: 'P2',
          verdict: Verdict.Fail,
          detail: '6 of 7 TTL policies ACTIVE',
          lines: ['capacity/purgeAt is CREATING'],
        },
      ],
    });
    assert.match(table, /^ {2}P1 {5}PASS {4}/m);
    assert.match(table, /^ {2}P2 {5}FAIL {4}/m);
    assert.match(table, /^ +capacity\/purgeAt is CREATING$/m);
    assert.match(table, /FAIL — P2 did not pass; the deploy stops here/);
  });
});

describe('preflight · the command', () => {
  /** Swallows what the command prints. */
  const quiet = () => undefined;

  it('takes the project from --project, else $GCLOUD_PROJECT, else .firebaserc', () => {
    const rc = () => 'creativo-replace-me';
    assert.equal(
      optionsOf(['--project', 'creativo-a'], { GCLOUD_PROJECT: 'b' }, rc)
        .projectId,
      'creativo-a',
    );
    assert.equal(
      optionsOf(['--scope', 'functions'], { GCLOUD_PROJECT: 'creativo-b' }, rc)
        .projectId,
      'creativo-b',
    );
    assert.equal(optionsOf([], {}, rc).projectId, 'creativo-replace-me');
    assert.equal(optionsOf([], {}, rc).scope, 'web');
  });

  it('exits 2 on an unknown scope or option, reading nothing', async () => {
    for (const args of [['--scope', 'rules'], ['--force']]) {
      let read = false;
      const code = await preflight({
        args,
        env: {},
        readersFor: () => {
          read = true;
          return fakeReaders().read;
        },
        firebasercDefault: () => null,
        print: quiet,
        warn: quiet,
      });
      assert.equal(code, 2, args.join(' '));
      assert.equal(read, false);
    }
  });

  it('names in the skip banner what the scope would have proved, and the command that proves it', () => {
    const functions = skipBanner({ projectId: PROJECT, scope: 'functions' });
    assert.match(
      functions,
      /Nothing proved the default location, the TTL policies, the indexes, the environment, the emulator-only adapters, the launch blockers, the platform backstops or App Check of creativo-v2-prod\./,
    );
    assert.match(
      functions,
      /Run `pnpm run preflight --scope functions --project creativo-v2-prod` after this deploy\./,
    );
    const web = skipBanner({ projectId: PROJECT, scope: 'web' });
    assert.match(
      web,
      /the bundle, the CSP, the environment or App Check of creativo-v2-prod\./,
    );
    assert.doesNotMatch(web, /emulator-only|launch blocker/);
    assert.match(
      skipBanner({ projectId: null, scope: 'web' }),
      /--scope web --project <id>` after this deploy/,
    );
  });

  it('refuses a legacy project before anything — the escape hatch included — reading nothing, exit 1', async () => {
    for (const env of [{}, { CREATIVO_SKIP_PREFLIGHT: '1' }]) {
      for (const projectId of ['creativo-prod', 'creativo-staging']) {
        const warnings = [];
        let read = false;
        const code = await preflight({
          args: ['--scope', 'functions', '--project', projectId],
          env,
          readersFor: () => {
            read = true;
            return fakeReaders().read;
          },
          firebasercDefault: () => null,
          print: quiet,
          warn: (text) => warnings.push(text),
        });
        assert.equal(code, 1, `${projectId} ${JSON.stringify(env)}`);
        assert.equal(read, false);
        assert.match(warnings.join('\n'), /^refused: .*old, live app/);
        assert.doesNotMatch(warnings.join('\n'), /did NOT run/);
      }
    }
  });

  it('runs no check under CREATIVO_SKIP_PREFLIGHT=1, warns loudly and exits 0', async () => {
    const warnings = [];
    let read = false;
    const code = await preflight({
      args: ['--scope', 'functions', '--project', 'creativo-replace-me'],
      env: { CREATIVO_SKIP_PREFLIGHT: '1' },
      readersFor: () => {
        read = true;
        return fakeReaders().read;
      },
      firebasercDefault: () => null,
      print: quiet,
      warn: (text) => warnings.push(text),
    });
    assert.equal(code, 0);
    assert.equal(read, false);
    assert.match(
      warnings.join('\n'),
      /CREATIVO_SKIP_PREFLIGHT=1 — the production preflight did NOT run/,
    );
  });

  it('exits 1 on a failing check and 0 on a healthy project, printing the table', async () => {
    const printed = [];
    const run = (overrides) =>
      preflight({
        args: ['--project', PROJECT],
        env: {},
        readersFor: () => fakeReaders(overrides).read,
        firebasercDefault: () => null,
        print: (text) => printed.push(text),
        warn: quiet,
      });
    assert.equal(await run({}), 0);
    assert.equal(await run({ location: async () => null }), 1);
    assert.match(printed[1], /P1 {5}FAIL/);
  });
});

describe('the deploy wiring', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const json = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));

  it('runs the preflight as the hosting predeploy (P1–P6, P10) and last in the functions predeploy (P1–P3, P6–P10), on the deployed project', () => {
    const config = json('firebase.json');
    const web = config.hosting.find((entry) => entry.target === 'web');
    assert.deepEqual(web.predeploy, [
      'node tools/verify/preflight/preflight.mjs --scope web --project $GCLOUD_PROJECT',
    ]);
    assert.equal(
      config.functions.predeploy.at(-1),
      'node tools/verify/preflight/preflight.mjs --scope functions --project $GCLOUD_PROJECT',
    );
  });

  /** The files the functions build compiles, read off the repository. */
  const realTree = () => {
    const sources = functionsSourceUnder(join(root, FUNCTIONS));
    assert.ok(sources.some(({ path }) => path.endsWith('/main.ts')));
    assert.equal(
      sources.some(({ path }) =>
        /\.(spec|test)\.ts$|functions\/src\/test-support\//.test(path),
      ),
      false,
    );
    return sources;
  };
  /** The emulator gate of the login-OTP sender in main.ts, as formatted (the deployed branch is Postmark's, 2026-11-17). */
  const GATED_SENDER = [
    '  ...(onEmulator()',
    '    ? consoleOtpSender(telemetry.log)',
    '    : postmarkOtpSender({',
  ].join('\n');
  /** The same lines with the gate taken off — the console sender reached on every deployment. */
  const UNGATED_SENDER = [
    '  ...(true',
    '    ? consoleOtpSender(telemetry.log)',
    '    : postmarkOtpSender({',
  ].join('\n');

  // Flipped ON PURPOSE by audit-hardening WS-0 (it pinned FAIL on the
  // console sender wired outright): main.ts now gates the console sender
  // behind onEmulator(), so P7 passes on the real tree — and ungating that
  // one line still fails it. The launch stays fail-closed through P8, below.
  it('P7 passes on today’s functions — the console sender gated beside the OTP crypto — and refuses them again if that one line is ungated', () => {
    const sources = realTree();
    const today = checkEmulatorOnly({ root: FUNCTIONS, sources });
    assert.equal(today.verdict, Verdict.Pass);
    assert.equal(
      today.detail,
      'consoleOtpSender, OTP_FIXED_CODE, fixedCodeOtpCryptoPorts: all 2 uses behind onEmulator()',
    );
    const runtime = sources.find(({ path }) => path.endsWith('/runtime.ts'));
    assert.ok(runtime.text.includes(GATED_SENDER));
    const ungated = sources.map((file) =>
      file === runtime
        ? { ...file, text: file.text.replace(GATED_SENDER, UNGATED_SENDER) }
        : file,
    );
    const reverted = checkEmulatorOnly({ root: FUNCTIONS, sources: ungated });
    assert.equal(reverted.verdict, Verdict.Fail);
    assert.equal(reverted.lines.length, 2);
    assert.match(
      reverted.lines[0],
      /apps\/functions\/src\/runtime\.ts:\d+ uses consoleOtpSender \(@emulatorOnly, .*apps\/functions\/src\/adapters\/console-otp-sender\.adapter\.ts\) outside the emulator$/,
    );
  });

  // The launch blocker, read off the repository: P8 resolves the very files
  // the functions build compiles. Flipped ON PURPOSE on 2026-11-17: the
  // Postmark sender replaced refusingOtpSender (docs/production-deploy.md
  // §1, "Sign-in: the OTP sender"), which is deleted — so no @launchBlocker
  // export is left. A stand-in tagged again and wired fails it again.
  it('P8 passes on today’s functions — the real sender wired, no launch-blocker stand-in left — and refuses one wired again', () => {
    const sources = realTree();
    const today = checkLaunchBlockers({ root: FUNCTIONS, sources });
    assert.equal(today.verdict, Verdict.Pass);
    assert.match(today.detail, /^no @launchBlocker export in \d+ files under /);
    const runtime = sources.find(({ path }) => path.endsWith('/runtime.ts'));
    assert.ok(runtime.text.includes(GATED_SENDER));
    const standIn = `${FUNCTIONS}/adapters/stand-in-otp-sender.adapter.ts`;
    const rewired = [
      ...sources.map((file) =>
        file === runtime
          ? {
              ...file,
              text: [
                "import { standInOtpSender } from './adapters/stand-in-otp-sender.adapter';",
                file.text.replace(
                  GATED_SENDER,
                  [
                    '  ...(onEmulator()',
                    '    ? consoleOtpSender(telemetry.log)',
                    '    : standInOtpSender() && postmarkOtpSender({',
                  ].join('\n'),
                ),
              ].join('\n'),
            }
          : file,
      ),
      {
        path: standIn,
        text: [
          '/**',
          ' * A sender that delivers nothing.',
          ' *',
          ' * @launchBlocker The production preflight refuses a deploy that uses it.',
          ' */',
          'export const standInOtpSender = () => ({ sendOtp: async () => null });',
        ].join('\n'),
      },
    ];
    const reverted = checkLaunchBlockers({ root: FUNCTIONS, sources: rewired });
    assert.equal(reverted.verdict, Verdict.Fail);
    assert.match(
      reverted.lines[0],
      /apps\/functions\/src\/runtime\.ts:\d+ uses standInOtpSender \(@launchBlocker, .*stand-in-otp-sender\.adapter\.ts\)$/,
    );
  });

  // Flipped ON PURPOSE on 2026-11-17 with the pin above: the functions
  // predeploy passed every row but P8 on a healthy project; with the real
  // sender wired it passes whole.
  it('passes the functions predeploy on today’s tree on a healthy project — P8 included, since the real sender is wired', async () => {
    const sources = realTree();
    const rows = await runPreflight({
      scope: 'functions',
      projectId: PROJECT,
      env: { GCLOUD_PROJECT: PROJECT },
      read: fakeReaders({
        functionsSource: async () => ({ root: FUNCTIONS, sources }),
      }).read,
    });
    assert.deepEqual(
      rows.map((entry) => [entry.check, entry.verdict]),
      [
        ['P1', Verdict.Pass],
        ['P2', Verdict.Pass],
        ['P3', Verdict.Pass],
        ['P6', Verdict.Pass],
        ['P7', Verdict.Pass],
        ['P8', Verdict.Pass],
        ['P9', Verdict.Pass],
        ['P10', Verdict.Pass],
      ],
    );
    assert.equal(exitCodeOf(rows), 0);
  });

  // P10 over today's tree (security hardening S-DEP-13): the shipped
  // manifest is OFF for every deployed environment and the web ships no
  // site key, so P10 passes in both scopes — and the readers find both.
  it('P10 reads each environment’s own web file — staging’s key is not production’s', () => {
    assert.deepEqual(ENVIRONMENT_FILES, {
      development: 'apps/web/src/environments/environment.ts',
      staging: 'apps/web/src/environments/environment.staging.ts',
      production: 'apps/web/src/environments/environment.production.ts',
    });
    for (const path of Object.values(ENVIRONMENT_FILES)) {
      assert.equal(siteKeyOf(readFileSync(join(root, path), 'utf8')), '', path);
    }
    const staging = checkAppCheck({
      scope: 'web',
      environment: 'staging',
      mode: 'ENFORCE',
      siteKey: '',
      web: null,
    });
    assert.equal(staging.verdict, Verdict.Fail);
    assert.match(
      staging.lines[0],
      /^apps\/web\/src\/environments\/environment\.staging\.ts's appCheck\.siteKey is empty/,
    );
  });

  it('P10 passes on today’s tree: the shipped manifest OFF for a deployed project, the site key empty', () => {
    const manifest = json('config/app-check.json');
    const siteKey = siteKeyOf(
      readFileSync(
        join(root, 'apps/web/src/environments/environment.production.ts'),
        'utf8',
      ),
    );
    assert.equal(siteKey, '');
    for (const env of [{}, { FLAGS_ENV: 'staging' }]) {
      const { environment, mode } = appCheckModeFrom({
        manifest,
        projectId: PROJECT,
        env,
      });
      assert.equal(mode, 'OFF', environment);
      for (const scope of ['web', 'functions']) {
        const entry = checkAppCheck({
          scope,
          environment,
          mode,
          siteKey,
          web: null,
        });
        assert.equal(entry.verdict, Verdict.Pass, `${environment} ${scope}`);
      }
    }
    // The emulators' development map is MONITOR (S-RU-20): it passes, keyless INFO.
    const dev = appCheckModeFrom({
      manifest,
      projectId: 'demo-creativo-test',
      env: {},
    });
    assert.deepEqual(dev, { environment: 'development', mode: 'MONITOR' });
    const entry = checkAppCheck({
      scope: 'functions',
      ...dev,
      siteKey,
      web: null,
    });
    assert.equal(entry.verdict, Verdict.Pass);
    assert.match(entry.lines[0], /site key empty/);
  });

  it('names it `pnpm run preflight`', () => {
    assert.equal(
      json('package.json').scripts.preflight,
      'node tools/verify/preflight/preflight.mjs',
    );
  });
});
