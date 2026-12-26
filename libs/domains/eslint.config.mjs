import { readdirSync } from 'node:fs';
// Everything comes through the root config: importing tools/lint-rules
// directly would give this project a graph edge to `lint-rules`.
import baseConfig, {
  ECS_DATE_RESTRICTIONS,
  ECS_ID_CAST_RESTRICTIONS,
  ECS_PRIMITIVE_RESTRICTIONS,
  ECS_TOKEN_RESTRICTIONS,
  ECS_ZONED_TIME_RESTRICTIONS,
  ICON_SYNTAX_RESTRICTIONS,
  LAYER_IMPORT_RESTRICTIONS,
  PARENT_SEGMENT_REGEX,
  TESTING_ENTRY_POINT_RESTRICTION,
  creativo,
  ecsProjectBlocks,
} from '#eslint-config';

/**
 * Law 8 (CLAUDE.md): each folder of `src/` is one tier, exported only
 * through its own `@creativo/domains/<owner>/<tier>` barrel, and a PRODUCTION file of a tier may
 * import only the tiers listed here — the one-way hierarchy
 *
 *   primitives ──> errors ──> components ──> entities ──> systems ──> pipelines
 *                                                └──> ports ──────────────┘
 *
 * `testing` is the test-support tier (`@creativo/domains/<owner>/testing`): it sits above every
 * production tier, and specs and type-specs sit above it — a spec may import
 * any tier, because `@creativo/domains/<owner>/testing` already reaches all of them. Mirrored by
 * tools/verify/layering/check-layering.mjs, which also proves the graph has
 * no cycle; keep the two tables in step.
 */
const CORE_TIER_IMPORTS = new Map([
  ['primitives', []],
  ['errors', ['primitives']],
  ['components', ['errors', 'primitives']],
  ['entities', ['components', 'errors', 'primitives']],
  ['ports', ['entities', 'components', 'errors', 'primitives']],
  ['systems', ['entities', 'components', 'errors', 'primitives']],
  [
    'pipelines',
    ['systems', 'ports', 'entities', 'components', 'errors', 'primitives'],
  ],
  [
    'testing',
    [
      'primitives',
      'errors',
      'components',
      'entities',
      'ports',
      'systems',
      'pipelines',
    ],
  ],
]);

const PRODUCTION_TIERS = [...CORE_TIER_IMPORTS.keys()].filter(
  (tier) => tier !== 'testing',
);

// The scoped API aliases are still checked as their physical tier.
const focused = {
  systems: ['indexing', 'statistics', 'records', 'audit', 'redemption'],
  pipelines: ['zone'],
};
function coreAliasRestriction(tiers, message, owner = '[^/]+') {
  const names = tiers.flatMap((tier) => [tier, ...(focused[tier] ?? [])]);
  return {
    regex: `^@creativo/domains/${owner}/(${names.join('|')})(/.*)?$`,
    caseSensitive: true,
    message,
  };
}

const NO_PARENT_TRAVERSAL = {
  regex: PARENT_SEGMENT_REGEX,
  caseSensitive: true,
  message:
    'No `../` inside domains. Use the public entry across owners and tiers.',
};

function tierRestrictions(tier, { test, owner }) {
  const forbidden = test
    ? []
    : PRODUCTION_TIERS.filter(
        (other) =>
          other !== tier && !CORE_TIER_IMPORTS.get(tier).includes(other),
      );
  const same = coreAliasRestriction(
    [tier],
    'Import the sibling file directly within an owner and tier (Law 8.3).',
    owner,
  );
  const upward = forbidden.length
    ? [
        coreAliasRestriction(
          forbidden,
          `Law 8.2: src/${tier} cannot import ${forbidden.join(', ')}.`,
        ),
      ]
    : [];
  return [same, ...upward, NO_PARENT_TRAVERSAL];
}

/**
 * The FULL `no-restricted-imports` options for one file kind of one tier,
 * optionally minus one caged package for the one file allowed it. A rule's
 * options replace, never merge, so every block restates the whole set: the
 * firebase ban, the caged packages (`libphonenumber-js`, and the retired
 * `dinero.js` and `luxon`), the testing entry points in production code — test support
 * (`src/testing`) composes test support, and specs and type-specs are what
 * it is for — and the tier half above.
 */
function coreImports(tier, { owner, test = false, exempt = null } = {}) {
  const layerPatterns = LAYER_IMPORT_RESTRICTIONS.patterns.filter(
    (pattern) => !(exempt && pattern.group?.includes(exempt)),
  );
  const production = !test && tier !== 'testing';
  return {
    patterns: [
      ...layerPatterns,
      ...(production ? [TESTING_ENTRY_POINT_RESTRICTION] : []),
      ...(production && tier === 'systems' ? [SYSTEM_PACKAGE_RESTRICTION] : []),
      ...tierRestrictions(tier, { test, owner }),
    ],
    paths: LAYER_IMPORT_RESTRICTIONS.paths.filter(
      (path) => path.name !== exempt,
    ),
  };
}

/**
 * What a system may never reach, statically or lazily (Law 3): the runtime and
 * every SDK. `libs/domains` already has no reason to load these, and a lazy
 * `import()` is the one way past the root config's static cages.
 */
const SYSTEM_PACKAGE_RESTRICTION = {
  regex:
    '^(node:.*|fs|path|os|firebase(-admin|-functions)?(/.*)?|@firebase/.*|@angular/.*|rxjs(/.*)?)$',
  message:
    'A system does no I/O and knows no framework (Law 3): the pipeline reads through a port.',
};

/** `@creativo/domains/<owner>/testing` as a `regex` pattern — the lazy half has no `group`. */
const CORE_TESTING_ALIAS = coreAliasRestriction(
  ['testing'],
  TESTING_ENTRY_POINT_RESTRICTION.message,
);

/**
 * The lazy half for one file kind of one tier: the same tier patterns, plus
 * `@creativo/domains/<owner>/testing` in a production file, for the specifiers
 * `no-restricted-imports` never reads — `import('…')`, `import('…').X` type
 * queries, `import x = require('…')` (`creativo/no-restricted-import-expressions`).
 * The package cages stay static-only, but for what a system may reach: no file
 * of the core imports a package lazily, and the verifier does not police them.
 */
function coreImportExpressions(tier, { owner, test = false } = {}) {
  const production = !test && tier !== 'testing';
  return {
    patterns: [
      ...(production ? [CORE_TESTING_ALIAS] : []),
      ...(production && tier === 'systems' ? [SYSTEM_PACKAGE_RESTRICTION] : []),
      ...tierRestrictions(tier, { test, owner }),
    ],
  };
}

/**
 * A `files` glob under this project's `src/`, written for BOTH base paths
 * ESLint may resolve it against: this project's directory (the inferred
 * `eslint .` lint target, run from `libs/domains`) and the workspace root
 * (`eslint -c libs/domains/eslint.config.mjs …` from the root, or an
 * `@nx/eslint:lint` target, which runs from there). A bare `src/…` glob
 * matches nothing from the root, and every rule it scopes would go silent.
 */
const fromEitherBase = (...globs) =>
  globs.flatMap((glob) => [glob, `libs/domains/${glob}`]);

/** Per tier: its production files, then its specs and type-specs. */
// Derive the scoped rules from the source directories, independently of
// the public path list. This includes a brand new tier before it is exported.
const owners = readdirSync(new URL('./src/', import.meta.url), {
  withFileTypes: true,
}).filter((item) => item.isDirectory());
const tierBlocks = owners.flatMap(({ name: owner }) =>
  readdirSync(new URL(`./src/${owner}/`, import.meta.url))
    .filter((tier) => CORE_TIER_IMPORTS.has(tier))
    .flatMap((tier) =>
      [false, true].map((test) => ({
        files: fromEitherBase(
          ...(test
            ? ['*.spec.ts', '*.type-spec.ts', '*.test.ts']
            : ['*.ts']
          ).map((pattern) => `src/${owner}/${tier}/**/${pattern}`),
        ),
        rules: {
          'no-restricted-imports': [
            'error',
            coreImports(tier, { owner, test }),
          ],
          'creativo/no-restricted-import-expressions': [
            'error',
            coreImportExpressions(tier, { owner, test }),
          ],
        },
      })),
    ),
);

export default [
  ...baseConfig,
  // The InjectionToken guard on every file (the root carries it on the eight
  // suffix blocks only — the web's Angular wiring declares tokens lawfully,
  // no Angular lives here), and the root's eight suffix blocks restated after
  // it so its options do not replace theirs. L4 — no `Date` — reaches every
  // file of the core, specs and test support included (flatten-spec §7).
  ...ecsProjectBlocks({ everyFile: ECS_DATE_RESTRICTIONS }),
  {
    // L7's one exemption: the id family's own file mints `UserId` and
    // `CustomerId` (`CustomerId.forUser`), so it restates the primitive list
    // without the cast guard.
    files: fromEitherBase('src/foundation/primitives/ids.primitive.ts'),
    rules: {
      'no-restricted-syntax': [
        'error',
        ...ICON_SYNTAX_RESTRICTIONS,
        ...ECS_PRIMITIVE_RESTRICTIONS.filter(
          (restriction) => !ECS_ID_CAST_RESTRICTIONS.includes(restriction),
        ),
        ...ECS_TOKEN_RESTRICTIONS,
      ],
    },
  },
  {
    // D5 (2026-10-10): zone math is native Intl, in ONE file. Its block
    // restates the full system list without the Intl selector — options
    // replace, never merge — so every other purity guard still holds here.
    // The file's module-level `Map<zone, Intl.DateTimeFormat>` cache is the
    // one sanctioned module state in any system (ecs-systems.md).
    files: fromEitherBase('src/foundation/systems/zoned-time.system.ts'),
    rules: {
      'no-restricted-syntax': [
        'error',
        ...ICON_SYNTAX_RESTRICTIONS,
        ...ECS_ZONED_TIME_RESTRICTIONS,
        ...ECS_TOKEN_RESTRICTIONS,
      ],
    },
  },
  // The local plugin, for `creativo/no-restricted-import-expressions` (the
  // root registers the same plugin object for its own `creativo/*` rules,
  // none of which is that one).
  { files: ['**/*.ts'], plugins: { creativo } },
  // Law 9: the ports tier names its shapes — no `Pick`/`Omit` at all there.
  // The root reports a slice of a `*Ports` bundle everywhere and every
  // `Pick`/`Omit` in a `*.port.ts`; this block adds the rest of the tier
  // (the ports barrel and the ports specs).
  {
    files: fromEitherBase('src/*/ports/**/*.ts'),
    rules: { 'creativo/no-sliced-ports': ['error', { anyType: true }] },
  },
  // Law 8: the tier hierarchy, the own-barrel ban and the `../` ban, one
  // block per tier and file kind — static imports through
  // `no-restricted-imports`, `import()` / `import('…')` type queries /
  // `import = require()` through `creativo/no-restricted-import-expressions`.
  // They come after the root's `no-restricted-imports` blocks and before the
  // package exemption below, which restates the static half only (the lazy
  // half it leaves untouched).
  ...tierBlocks,
  {
    // The libphonenumber cage: PhoneSystem is its only importer (CLAUDE.md
    // §3). Only that one package is exempt; firebase, the retired luxon and
    // dinero.js bans, the testing entry points and the systems tier's Law 8
    // restrictions stay in force in this file too.
    files: fromEitherBase('src/foundation/systems/phone.system.ts'),
    rules: {
      'no-restricted-imports': [
        'error',
        coreImports('systems', {
          owner: 'foundation',
          exempt: 'libphonenumber-js',
        }),
      ],
    },
  },
];
