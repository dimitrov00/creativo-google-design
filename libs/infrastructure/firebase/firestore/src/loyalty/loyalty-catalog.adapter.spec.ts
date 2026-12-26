import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import { loyaltyCatalogMemo } from '@creativo/infrastructure/data-access';
import {
  HeadRole,
  StreakPublishCall,
  StreakRule,
  StreakRuleDirection,
  StreakTransition,
} from '@creativo/domains/loyalty/components';
import type {
  LoyaltyCatalogParts,
  StreakDefinition,
  StreakDefinitionVersion,
} from '@creativo/domains/loyalty/entities';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  type LocalDate,
  PublishRequestId,
  Result,
  StreakDefinitionVersionId,
} from '@creativo/domains/foundation/primitives';
import {
  EngagementErrorCode,
  StreakPublishError,
} from '@creativo/domains/loyalty/errors';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  LoyaltyCatalogSystem,
  StreakRuleSystem,
} from '@creativo/domains/loyalty/systems';
import {
  bodyOf,
  FIXTURE_TODAY,
  localDate,
  unwrapErr,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  type GatewayScript,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  loyaltyCatalogFixture,
  loyaltyCatalogJson,
  streakDefinitionFixture,
  streakDefinitionVersionFixture,
} from '@creativo/domains/loyalty/testing';
import { FakeFirestore } from '../testing/fake-firestore';

vi.mock('firebase/firestore', async () =>
  (await import('../testing/fake-firestore')).fakeFirestoreModule(),
);

const { loyaltyCatalogReadPorts } = await import('./loyalty-catalog.adapter');
const { streakPublishPorts } =
  await import('@creativo/infrastructure/callables/loyalty');

const asDb = (fake: FakeFirestore) => fake as unknown as Firestore;

/** The six collections in the order the adapter reads them. */
const COLLECTIONS = [
  'badgeCategories',
  'badgeSeries',
  'seasons',
  'tierDefinitions',
  'rewardsCatalog',
  'streakDefinitions',
] as const;

const HEAD = 'streakDefinitions/cadence';
const WAITS_FROM = localDate('2026-10-05');
const EVE = localDate('2026-10-04');

/** The rule with grace widened to ten days from 5.10: version 2, which waits. */
const WIDER_GRACE: StreakRule = {
  ...StreakRule.DEFAULT,
  version: 2,
  effectiveFromLocalDate: WAITS_FROM,
  graceDays: 10,
};

/** The catalogue fixture, as its six collections, every body exactly as the file holds it. */
function seeded(skip: ReadonlySet<string> = new Set()): FakeFirestore {
  const db = new FakeFirestore();
  for (const [name, documents] of Object.entries(loyaltyCatalogJson)) {
    for (const [id, body] of Object.entries(documents)) {
      if (!skip.has(id)) db.set(`${name}/${id}`, body);
    }
  }
  return db;
}

/** The head after one publish that waits for 5.10, with both versions beneath it. */
function withAVersionThatWaits(db: FakeFirestore): FakeFirestore {
  const head: StreakDefinition = streakDefinitionFixture({
    rules: [
      {
        ...StreakRule.DEFAULT,
        headRole: HeadRole.Current,
        streakTransition: null,
      },
      {
        ...WIDER_GRACE,
        headRole: HeadRole.Scheduled,
        streakTransition: StreakTransition.Grandfather,
      },
    ],
    updatedAtUtcMs: utcMs('2026-09-28T09:00:00.000+03:00'),
  });
  const first: StreakDefinitionVersion = streakDefinitionVersionFixture();
  return db
    .set(HEAD, bodyOf(head))
    .set(`${HEAD}/versions/${first.id}`, bodyOf(first))
    .set(`${HEAD}/versions/${StreakDefinitionVersionId.forVersion(2)}`, {
      ...bodyOf(first),
      ...WIDER_GRACE,
    });
}

/**
 * A `today` closure the spec moves by hand — `shopToday`'s is the
 * clock read on the default location's wall clock. It can also be made
 * unreadable (the default location's zone, 4A-2 (e)).
 */
function aDay(start: LocalDate = FIXTURE_TODAY) {
  let day: Result<LocalDate, RepositoryError> = Result.ok(start);
  return {
    today: async () => day,
    turnTo: (next: LocalDate) => {
      day = Result.ok(next);
    },
    failWith: (error: RepositoryError) => {
      day = Result.err(error);
    },
  };
}

/** The publish callable as the server answers it, scripted per spec. */
let publishScript: GatewayScript = {};

function setUp(db: FakeFirestore = seeded(), start?: LocalDate) {
  const memo = loyaltyCatalogMemo();
  const clock = aDay(start);
  return {
    db,
    memo,
    clock,
    ports: loyaltyCatalogReadPorts(asDb(db), memo, clock.today),
    gateway: streakPublishPorts(
      scriptedGatewayPorts({
        [Callables.PublishStreakDefinition]: (input) =>
          publishScript[Callables.PublishStreakDefinition]?.(input) ??
          Result.err(PipelineError.bare(PipelineErrorCode.Unknown)),
      }),
      memo,
    ),
  };
}

/** Lets microtasks run one at a time until the fake store has seen `count` reads. */
async function untilReads(db: FakeFirestore, count: number): Promise<void> {
  for (let i = 0; i < 100 && db.reads.length < count; i++) {
    await Promise.resolve();
  }
}

const read = async (ports: ReturnType<typeof setUp>['ports']) =>
  unwrapOk(await ports.loadLoyaltyCatalog());

/** The rhythm's rule in force on `day`, or `null` without the head. */
const inForce = (catalog: LoyaltyCatalogParts, day: LocalDate) => {
  const head = catalog.streaks.find(
    (entry) => entry.id === StreakRule.DEFAULT_DEFINITION_ID,
  );
  return head === undefined ? null : StreakRuleSystem.inForceOn(head, day);
};

describe('loyaltyCatalogReadPorts — the read', () => {
  beforeEach(() => {
    publishScript = {};
  });

  it('reads the six collections once, under the system’s part names, every document as stored', async () => {
    const { ports, db } = setUp();

    const catalog = await read(ports);

    expect(db.reads.map((one) => one.path)).toEqual([...COLLECTIONS]);
    expect(catalog).toEqual(loyaltyCatalogFixture());
  });

  it('hands LoyaltyCatalogSystem.validate a catalogue it takes unmapped, in today’s display order (F3-10)', async () => {
    const { ports } = setUp();

    const valid = unwrapOk(LoyaltyCatalogSystem.validate(await read(ports)));

    expect(valid.categories).toHaveLength(6);
    expect(valid.families).toHaveLength(42);
    expect(valid.seasons).toHaveLength(3);
    expect(valid.tiers.map((tier) => tier.id)).toEqual([
      'bronze',
      'silver',
      'gold',
      'platinum',
    ]);
  });

  it('hands over the rhythm’s rule as its head: in force, resolved by date by the system', async () => {
    const { ports } = setUp(withAVersionThatWaits(seeded()));

    const catalog = await read(ports);

    expect(catalog.streaks.map((head) => head.id)).toEqual(['cadence']);
    expect(catalog.streaks[0]?.rules.map((rule) => rule.headRole)).toEqual([
      HeadRole.Current,
      HeadRole.Scheduled,
    ]);
    expect(inForce(catalog, EVE)?.graceDays).toBe(7);
    expect(inForce(catalog, WAITS_FROM)?.graceDays).toBe(10);
  });

  it('never takes a rule’s versions for rules: they are a subcollection, and the admin page’s', async () => {
    const { ports, db } = setUp(withAVersionThatWaits(seeded()));

    const catalog = await read(ports);

    expect(catalog.streaks).toHaveLength(1);
    expect(db.reads.map((one) => one.path)).not.toContain(`${HEAD}/versions`);
  });

  it('reads an unpublished catalogue as an empty one', async () => {
    const { ports } = setUp(new FakeFirestore());

    expect(await read(ports)).toEqual({
      categories: [],
      series: [],
      seasons: [],
      tiers: [],
      rewards: [],
      streaks: [],
    });
  });

  it('a stored body is answered as stored — a head whose rule is no rule included (F3-1 b)', async () => {
    const head = loyaltyCatalogJson.streakDefinitions['cadence'];
    const broken = {
      ...head,
      rules: [{ ...head?.rules[0], graceDays: 10_000 }],
    };
    const { ports } = setUp(seeded().set(HEAD, broken));

    const catalog = await read(ports);

    expect(catalog.streaks).toEqual([{ id: 'cadence', ...broken }]);
  });

  it('answers a catalogue that does not hold together as stored: refusing it is the system’s, over the answer', async () => {
    const { ports } = setUp(seeded(new Set(['series-2026-autumn-beard'])));

    const catalog = await read(ports);
    const refused = unwrapErr(LoyaltyCatalogSystem.validate(catalog));

    expect(catalog.series).toHaveLength(41);
    expect(refused.map((fault) => fault.errorCode)).toContain(
      EngagementErrorCode.LoyaltyCatalogDanglingSeason,
    );
  });

  it('turns a refused read into a failed Result naming the collection and the store’s reason', async () => {
    const { ports, db } = setUp();
    db.failWith(
      Object.assign(new Error('Missing permissions'), {
        code: 'permission-denied',
      }),
    );

    expect(await ports.loadLoyaltyCatalog()).toEqual({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.ReadFailed,
        path: 'badgeCategories',
        reason: 'permission-denied',
      },
    });
  });
});

describe('loyaltyCatalogReadPorts — the memo: for the session, and the shop’s day', () => {
  beforeEach(() => {
    publishScript = {};
  });

  it('keeps a good answer: the second card reads nothing', async () => {
    const { ports, db } = setUp();

    const first = await read(ports);
    const second = await read(ports);

    expect(db.reads).toHaveLength(6);
    expect(second).toBe(first);
  });

  it('shares one read between callers asking at once', async () => {
    const { ports, db } = setUp();

    const [first, second] = await Promise.all([
      ports.loadLoyaltyCatalog(),
      ports.loadLoyaltyCatalog(),
    ]);

    expect(db.reads).toHaveLength(6);
    expect(unwrapOk(second)).toBe(unwrapOk(first));
  });

  it('answers a day that cannot be read with its RepositoryError, reading nothing (4A-2 (e))', async () => {
    const { ports, db, clock } = setUp();
    const unreadable = RepositoryError.readFailed(
      'locations/loc-center',
      'CATALOG_LOCATION_ZONE_UNKNOWN',
    );
    clock.failWith(unreadable);

    expect(await ports.loadLoyaltyCatalog()).toEqual(Result.err(unreadable));
    expect(db.reads).toHaveLength(0);

    clock.turnTo(FIXTURE_TODAY);
    expect((await ports.loadLoyaltyCatalog()).ok).toBe(true);
    expect(db.reads).toHaveLength(6);
  });

  it('never keeps a failed read: the next call reads again', async () => {
    const { ports, db } = setUp();
    db.failWith();
    expect((await ports.loadLoyaltyCatalog()).ok).toBe(false);

    db.recover();
    const healed = await ports.loadLoyaltyCatalog();

    expect(healed.ok).toBe(true);
    expect(db.reads).toHaveLength(12);
  });

  it('holds while `today` answers the same shop day — the evening included', async () => {
    const { ports, db, clock } = setUp();
    const morning = await read(ports);

    clock.turnTo(FIXTURE_TODAY);
    const evening = await read(ports);

    expect(db.reads).toHaveLength(6);
    expect(evening).toBe(morning);
  });

  it('reads again once the shop’s day has turned: a tab left open past midnight', async () => {
    const { ports, db, clock } = setUp();
    const before = await read(ports);

    clock.turnTo(localDate('2026-09-29'));
    const after = await read(ports);

    expect(db.reads).toHaveLength(12);
    expect(after).not.toBe(before);
  });

  it('answers the day’s copy, and either copy resolves the rule by the day asked', async () => {
    const { ports, db, clock } = setUp(withAVersionThatWaits(seeded()), EVE);
    const eve = await read(ports);
    expect(inForce(eve, EVE)?.graceDays).toBe(7);

    clock.turnTo(WAITS_FROM);
    const day = await read(ports);

    expect(db.reads).toHaveLength(12);
    expect(day).not.toBe(eve);
    for (const copy of [eve, day]) {
      expect(inForce(copy, WAITS_FROM)?.version).toBe(2);
      expect(inForce(copy, WAITS_FROM)?.graceDays).toBe(10);
    }
  });
});

describe('loyaltyCatalogReadPorts — invalidate', () => {
  beforeEach(() => {
    publishScript = {};
  });

  it('drops the session’s copy: the next call reads the collections again', async () => {
    const { ports, db, memo } = setUp();
    const before = await read(ports);

    memo.invalidate();
    const after = await read(ports);

    expect(db.reads).toHaveLength(12);
    expect(after).not.toBe(before);
  });

  it('keeps a read that was in flight for nobody, and still answers whoever waited on it', async () => {
    const { ports, db, memo } = setUp();

    const inFlight = ports.loadLoyaltyCatalog();
    // The day is read first (asynchronously); the collection reads are now
    // on their way, their answer not yet in.
    await untilReads(db, 6);
    memo.invalidate();
    const next = ports.loadLoyaltyCatalog();

    expect((await inFlight).ok).toBe(true);
    expect((await next).ok).toBe(true);
    expect(db.reads).toHaveLength(12);
    // The read made after the invalidation is the one that is kept.
    const kept = await read(ports);
    expect(kept).toBe(unwrapOk(await next));
    expect(db.reads).toHaveLength(12);
  });
});

describe('loyaltyCatalogReadPorts — after a publish in this session (one memo)', () => {
  beforeEach(() => {
    publishScript = {};
  });

  it('the next card reads the rule that was just written', async () => {
    const { ports, gateway, db } = setUp();
    const before = await read(ports);
    expect(before.streaks[0]?.rules).toHaveLength(1);

    // The server writes the head and answers; the gateway hears it.
    withAVersionThatWaits(db);
    publishScript = {
      [Callables.PublishStreakDefinition]: () =>
        Result.ok(
          StreakPublishCall.published(
            StreakPublishCall.receipt(
              2,
              WAITS_FROM,
              StreakRuleDirection.Looser,
            ),
          ),
        ),
    };
    const written = await gateway.publishStreakRule({
      requestId: PublishRequestId.of('req-wider-grace'),
      streakId: StreakRule.DEFAULT_DEFINITION_ID,
      baseVersion: 1,
      rule: WIDER_GRACE,
      streakTransition: StreakTransition.Grandfather,
      previewHash: null,
    });
    expect(written.ok).toBe(true);

    const after = await read(ports);

    expect(inForce(after, WAITS_FROM)?.graceDays).toBe(10);
    expect(db.reads).toHaveLength(12);
  });

  it('a withdrawal that was refused leaves the copy where it is', async () => {
    const { ports, gateway, db } = setUp();
    await read(ports);
    publishScript = {
      [Callables.PublishStreakDefinition]: () =>
        Result.ok(StreakPublishCall.refused(StreakPublishError.stale(2, 2))),
    };

    await gateway.withdrawStreakRule(
      StreakPublishCall.withdraw(
        PublishRequestId.of('req-undo'),
        StreakRule.DEFAULT_DEFINITION_ID,
        2,
      ),
    );
    await read(ports);

    expect(db.reads).toHaveLength(6);
  });
});
