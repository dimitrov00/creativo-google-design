// node --test tools/verify/ci/port-fakes-parity.spec.mjs
//
// Enforces the strict 1:1 mapping between port contracts in
// `libs/ecs-core/src/ports/<name>.port.ts` and their test fakes in
// `libs/ecs-core/src/testing/<name>.fakes.ts`:
//
//   1. No legacy `*-doubles.ts`, `*.double.ts`, `*.doubles.ts` or
//      `*-double.ts` files exist in `libs/ecs-core/src/testing/`.
//   2. Every `<name>.fakes.ts` corresponds to an existing
//      `libs/ecs-core/src/ports/<name>.port.ts` (no combined or orphan fake
//      files).
//   3. Every `<name>.fakes.ts` is re-exported by
//      `libs/ecs-core/src/testing/index.ts`.
//   4. Every `*Ports` type returned by an exported function in
//      `<name>.fakes.ts` is declared in `libs/ecs-core/src/ports/<name>.port.ts`
//      — never in another `*.port.ts` file (prevents cross-port drift).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PORTS_DIR = join(ROOT, 'libs/ecs-core/src/ports');
const TESTING_DIR = join(ROOT, 'libs/ecs-core/src/testing');

function exportedTypeNames(filePath) {
  const source = ts.createSourceFile(
    filePath,
    readFileSync(filePath, 'utf8'),
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  const names = new Set();
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement)
      ? (ts.getModifiers(statement) ?? [])
      : [];
    const exported = modifiers.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) continue;
    if (
      (ts.isTypeAliasDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement)) &&
      statement.name
    ) {
      names.add(statement.name.text);
    }
  }
  return names;
}

function returnedPortsTypes(filePath) {
  const source = ts.createSourceFile(
    filePath,
    readFileSync(filePath, 'utf8'),
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  const found = [];
  const collectTypeRefs = (node, out) => {
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
      if (node.typeName.text.endsWith('Ports')) {
        out.push(node.typeName.text);
      }
    }
    ts.forEachChild(node, (child) => collectTypeRefs(child, out));
  };
  for (const statement of source.statements) {
    if (!ts.isFunctionDeclaration(statement) || !statement.name) continue;
    const modifiers = ts.canHaveModifiers(statement)
      ? (ts.getModifiers(statement) ?? [])
      : [];
    const exported = modifiers.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported || !statement.type) continue;
    const portsTypes = [];
    collectTypeRefs(statement.type, portsTypes);
    for (const typeName of portsTypes) {
      found.push({ fn: statement.name.text, typeName });
    }
  }
  return found;
}

describe('1:1 port-to-fakes parity in libs/ecs-core/src/testing', () => {
  const portFiles = readdirSync(PORTS_DIR)
    .filter((file) => file.endsWith('.port.ts'))
    .sort();
  const portNames = new Set(
    portFiles.map((file) => file.slice(0, -'.port.ts'.length)),
  );
  const testingFiles = readdirSync(TESTING_DIR).sort();
  const fakeFiles = testingFiles.filter((file) => file.endsWith('.fakes.ts'));

  it('forbids legacy double naming in libs/ecs-core/src/testing', () => {
    const legacy = testingFiles.filter((file) =>
      /(-doubles?|\.doubles?)(\.spec)?\.ts$/.test(file),
    );
    assert.deepEqual(
      legacy,
      [],
      `Use 1:1 <port-name>.fakes.ts instead of legacy double names: ${legacy.join(', ')}`,
    );
  });

  it('maps every <name>.fakes.ts 1:1 to an existing src/ports/<name>.port.ts', () => {
    assert.ok(
      fakeFiles.length > 0,
      'expected at least one *.fakes.ts in libs/ecs-core/src/testing',
    );
    const orphans = fakeFiles.filter(
      (file) => !portNames.has(file.slice(0, -'.fakes.ts'.length)),
    );
    assert.deepEqual(
      orphans,
      [],
      `Fake files with no matching src/ports/<name>.port.ts: ${orphans.join(', ')}`,
    );
  });

  it('re-exports every <name>.fakes.ts from libs/ecs-core/src/testing/index.ts', () => {
    const barrel = readFileSync(join(TESTING_DIR, 'index.ts'), 'utf8');
    const missing = fakeFiles.filter((file) => {
      const specifier = `./${file.slice(0, -'.ts'.length)}`;
      return (
        !barrel.includes(`'${specifier}'`) && !barrel.includes(`"${specifier}"`)
      );
    });
    assert.deepEqual(
      missing,
      [],
      `Fake files missing from libs/ecs-core/src/testing/index.ts: ${missing.join(', ')}`,
    );
  });

  it('keeps every *Ports fake inside the <name>.fakes.ts matching the port file that declares it', () => {
    const portOwner = new Map();
    for (const file of portFiles) {
      const stem = file.slice(0, -'.port.ts'.length);
      for (const name of exportedTypeNames(join(PORTS_DIR, file))) {
        if (name.endsWith('Ports')) {
          portOwner.set(name, stem);
        }
      }
    }

    const drifted = [];
    for (const file of fakeFiles) {
      const stem = file.slice(0, -'.fakes.ts'.length);
      const refs = returnedPortsTypes(join(TESTING_DIR, file));
      for (const { fn, typeName } of refs) {
        const owner = portOwner.get(typeName);
        if (owner !== stem) {
          drifted.push(
            `${file}: ${fn}() returns ${typeName} (declared in ${owner ? `${owner}.port.ts` : 'unknown port file'}, expected ${stem}.port.ts)`,
          );
        }
      }
    }

    assert.deepEqual(
      drifted,
      [],
      `Cross-port fake drift detected:\n  ${drifted.join('\n  ')}`,
    );
  });
});
