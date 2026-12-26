// node --test tools/verify/bundle/initial-bundle.spec.mjs
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  analyseInitial,
  formatBytes,
  initialOutputs,
  ownerOf,
  routeBytes,
  routesOverBudget,
} from './initial-bundle.mjs';

const FIRESTORE =
  'node_modules/.pnpm/@firebase+firestore@4.16.0_@firebase+app@0.15.1/node_modules/@firebase/firestore/dist/index.esm.js';
const STORAGE =
  'node_modules/.pnpm/@firebase+storage@0.14.3_@firebase+app@0.15.1/node_modules/@firebase/storage/dist/index.esm.js';
const AUTH =
  'node_modules/.pnpm/@firebase+auth@1.12.0_@firebase+app@0.15.1/node_modules/@firebase/auth/dist/esm/index.js';
const PHONE_METADATA =
  'node_modules/.pnpm/libphonenumber-js@1.12.10/node_modules/libphonenumber-js/metadata.min.json.js';
const PHONE_SYSTEM = 'libs/domains/src/foundation/systems/phone.system.ts';

/** A metafile shaped like the Angular builder's `stats.json`. */
function metafile({
  firestoreIn = 'chunk-DATA.js',
  sharedEdge = 'dynamic-import',
  phoneIn = 'chunk-PHONE.js',
} = {}) {
  const inputs = (entries) =>
    Object.fromEntries(
      entries.map(([path, bytes]) => [path, { bytesInOutput: bytes }]),
    );
  const outputs = {
    'main-ABC.js': {
      bytes: 1000,
      entryPoint: 'apps/web/src/main.ts',
      imports: [
        { path: 'chunk-SHARED.js', kind: 'import-statement' },
        { path: 'chunk-DATA.js', kind: 'dynamic-import' },
        { path: 'chunk-ROUTE.js', kind: 'dynamic-import' },
        { path: 'chunk-PHONE.js', kind: 'dynamic-import' },
      ],
      inputs: inputs([
        ['apps/web/src/main.ts', 100],
        [AUTH, 600],
        [
          'libs/infrastructure/firebase/firestore/src/booking-gateway.adapter.ts',
          300,
        ],
      ]),
    },
    'chunk-SHARED.js': {
      bytes: 200,
      imports: [{ path: 'chunk-DATA.js', kind: sharedEdge }],
      inputs: inputs([
        ['libs/domains/src/foundation/primitives/result.data.ts', 200],
      ]),
    },
    'chunk-DATA.js': {
      bytes: 5000,
      imports: [],
      inputs: inputs([
        [FIRESTORE, 4000],
        [STORAGE, 500],
        ['libs/infrastructure/firebase/firestore/src/firestore.adapters.ts', 0],
        ['libs/infrastructure/firebase/firestore/src/profile.adapter.ts', 500],
      ]),
    },
    'chunk-ROUTE.js': {
      bytes: 700,
      imports: [],
      inputs: inputs([['libs/features/x/src/index.ts', 700]]),
    },
    'chunk-PHONE.js': {
      bytes: 900,
      imports: [],
      inputs: inputs([
        [
          'libs/ui/components/selection-and-input/text-fields/phone-field/phone-field.lazy.ts',
          0,
        ],
        [PHONE_SYSTEM, 100],
        [PHONE_METADATA, 800],
      ]),
    },
    'styles-XYZ.css': {
      bytes: 300,
      imports: [],
      inputs: inputs([['angular:styles/global:styles', 300]]),
    },
  };
  if (firestoreIn === 'main') {
    outputs['main-ABC.js'].inputs[FIRESTORE] = { bytesInOutput: 4000 };
  }
  if (phoneIn === 'main') {
    delete outputs['chunk-PHONE.js'];
    outputs['main-ABC.js'].imports = outputs['main-ABC.js'].imports.filter(
      (edge) => edge.path !== 'chunk-PHONE.js',
    );
    outputs['main-ABC.js'].inputs[PHONE_SYSTEM] = { bytesInOutput: 100 };
    outputs['main-ABC.js'].inputs[PHONE_METADATA] = { bytesInOutput: 800 };
  }
  return { inputs: {}, outputs };
}

describe('initialOutputs — the entries plus their static-import closure', () => {
  it('counts main, the global styles and statically imported chunks only', () => {
    assert.deepEqual(initialOutputs(metafile()), [
      'chunk-SHARED.js',
      'main-ABC.js',
      'styles-XYZ.css',
    ]);
  });

  it('follows a static edge from a static chunk into what would otherwise be lazy', () => {
    assert.deepEqual(
      initialOutputs(metafile({ sharedEdge: 'import-statement' })),
      ['chunk-DATA.js', 'chunk-SHARED.js', 'main-ABC.js', 'styles-XYZ.css'],
    );
  });
});

describe('analyseInitial — size, contributors and forbidden inputs', () => {
  it('passes a build whose Firestore and Storage only load lazily', () => {
    const report = analyseInitial(metafile());
    assert.equal(report.bytes, 1000 + 200 + 300);
    assert.deepEqual(report.forbidden, []);
    assert.deepEqual(report.contributors[0], {
      owner: '@firebase/auth',
      bytes: 600,
    });
  });

  it('flags the SDK when a static edge pulls the data chunk into the initial closure', () => {
    const labels = analyseInitial(
      metafile({ sharedEdge: 'import-statement' }),
    ).forbidden.map((hit) => hit.label);
    assert.ok(labels.includes('firebase/firestore'));
    assert.ok(labels.includes('firebase/storage'));
    assert.ok(labels.some((label) => label.startsWith('Firestore adapters')));
  });

  it('flags the SDK bundled straight into main', () => {
    const report = analyseInitial(metafile({ firestoreIn: 'main' }));
    assert.deepEqual(
      report.forbidden.map(({ label, file }) => [label, file]),
      [['firebase/firestore', 'main-ABC.js']],
    );
  });
});

describe('analyseInitial — the phone metadata stays lazy (F6)', () => {
  it('passes a build whose phone chunk only loads through import()', () => {
    const report = analyseInitial(metafile());
    assert.deepEqual(report.forbidden, []);
    assert.ok(
      !report.contributors.some((c) => c.owner === 'libphonenumber-js'),
    );
  });

  it('flags libphonenumber-js bundled into main beside the systems barrel', () => {
    const report = analyseInitial(metafile({ phoneIn: 'main' }));
    assert.deepEqual(
      report.forbidden.map(({ label, bytes, file }) => [label, bytes, file]),
      [['libphonenumber-js (phone metadata, lazy — F6)', 800, 'main-ABC.js']],
    );
  });
});

describe('ownerOf — who an input belongs to', () => {
  it('names packages, scoped or not, through the pnpm store', () => {
    assert.equal(ownerOf(FIRESTORE), '@firebase/firestore');
    assert.equal(
      ownerOf(
        'node_modules/.pnpm/re2js@1.2.0/node_modules/re2js/build/index.esm.js',
      ),
      're2js',
    );
  });

  it('names workspace projects by their root', () => {
    assert.equal(
      ownerOf('libs/infrastructure/firebase/firestore/src/profile.adapter.ts'),
      'libs/infrastructure/firebase/firestore',
    );
    assert.equal(
      ownerOf('libs/features/staff-calendar/src/index.ts'),
      'libs/features/staff-calendar',
    );
    assert.equal(ownerOf('apps/web/src/main.ts'), 'apps/web');
  });
});

describe('formatBytes — the builder’s units', () => {
  it('counts 1 kB as 1000 B, like the budgets in project.json', () => {
    assert.equal(formatBytes(954573), '954.57 kB');
    assert.equal(formatBytes(1553404), '1.55 MB');
    assert.equal(formatBytes(512), '512 B');
  });
});

describe('routeBytes', () => {
  const meta = {
    outputs: {
      'main-A.js': { bytes: 100, imports: [] },
      'chunk-SHARED.js': { bytes: 40, imports: [] },
      'chunk-ROUTE.js': {
        bytes: 10,
        entryPoint: 'libs/features/customer-booking/src/index.ts',
        imports: [
          { path: 'chunk-SHARED.js', kind: 'import-statement' },
          { path: 'chunk-LAZY.js', kind: 'dynamic-import' },
        ],
      },
      'chunk-PAGE.js': {
        bytes: 1,
        entryPoint: 'libs/features/routes/src/forbidden.route.ts',
        imports: [],
      },
      'chunk-LAZY.js': {
        bytes: 9000,
        entryPoint: 'node_modules/maplibre-gl/dist/maplibre-gl.mjs',
        imports: [],
      },
    },
  };

  it('counts the initial files and the static closure, never a dynamic import', () => {
    assert.deepEqual(routeBytes(meta), [
      { route: 'libs/features/customer-booking/src/index.ts', bytes: 150 },
      { route: 'libs/features/routes/src/forbidden.route.ts', bytes: 101 },
    ]);
  });

  it('measures a library’s further route entries (`*.route.ts`), and never a sheet’s own entry', () => {
    const split = {
      outputs: {
        'main-A.js': { bytes: 100, imports: [] },
        'chunk-MEMBER.js': {
          bytes: 30,
          entryPoint: 'libs/features/team-management/src/member.route.ts',
          imports: [],
        },
        // A sheet loaded on demand inside a page: no route opens on it.
        'chunk-SHEET.js': {
          bytes: 500,
          entryPoint: 'libs/features/staff-calendar/src/hours.ts',
          imports: [],
        },
      },
    };
    assert.deepEqual(routeBytes(split), [
      {
        route: 'libs/features/team-management/src/member.route.ts',
        bytes: 130,
      },
    ]);
  });

  it('does not count a shared chunk twice when the initial files reach it too', () => {
    const shared = {
      outputs: {
        ...meta.outputs,
        'main-A.js': {
          bytes: 100,
          imports: [{ path: 'chunk-SHARED.js', kind: 'import-statement' }],
        },
      },
    };
    assert.equal(routeBytes(shared)[0].bytes, 150);
  });

  it('holds a named route to its own ceiling and any other to the default', () => {
    const budgets = {
      defaultRouteBytes: 100,
      routes: { 'libs/features/customer-booking/src/index.ts': 200 },
    };
    assert.deepEqual(routesOverBudget(routeBytes(meta), budgets), [
      {
        route: 'libs/features/routes/src/forbidden.route.ts',
        bytes: 101,
        limit: 100,
      },
    ]);
  });
});
