// node --test tools/verify/ci/entity-typespec-coverage.spec.mjs
//
// Law 6.3 made mechanical: "a type-spec per entity proves the intersection is
// not `never` and every variant narrows". A new `*.entity.ts` therefore needs
// a proof in `libs/ecs-core/src/entities/*.type-spec.ts`:
//
//   1. every `<name>.entity.ts` is imported by at least one type-spec;
//   2. at least one type it exports is the subject of an `IsNever<…>` proof
//      (a type imported and never put under `IsNever` proves nothing);
//   3. every type-spec holds both an `IsNever` and a `NoNested` proof.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ENTITIES_DIR = join(ROOT, 'libs/ecs-core/src/entities');

const files = readdirSync(ENTITIES_DIR).sort();
const entityFiles = files.filter((file) => file.endsWith('.entity.ts'));
const typeSpecFiles = files.filter((file) => file.endsWith('.type-spec.ts'));

function parse(file) {
  return ts.createSourceFile(
    file,
    readFileSync(join(ENTITIES_DIR, file), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
}

/** entity file → the names a type-spec imports from it. */
function importsOf(source) {
  const found = new Map();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      continue;
    }
    const specifier = statement.moduleSpecifier.text;
    if (!specifier.startsWith('./') || !specifier.endsWith('.entity')) continue;
    const named = statement.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    found.set(
      `${specifier.slice(2)}.ts`,
      named.elements.map(
        (element) => (element.propertyName ?? element.name).text,
      ),
    );
  }
  return found;
}

/** The names that appear as `IsNever<Name>` anywhere in the source. */
function isNeverSubjects(source) {
  const names = new Set();
  const visit = (node) => {
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      node.typeName.text === 'IsNever'
    ) {
      for (const argument of node.typeArguments ?? []) {
        if (
          ts.isTypeReferenceNode(argument) &&
          ts.isIdentifier(argument.typeName)
        ) {
          names.add(argument.typeName.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

describe('every *.entity.ts has its Law 6.3 type-spec proof', () => {
  const specs = typeSpecFiles.map((file) => ({ file, source: parse(file) }));
  const imported = new Map();
  const proven = new Set();
  for (const { source } of specs) {
    const subjects = isNeverSubjects(source);
    for (const [entity, names] of importsOf(source)) {
      imported.set(entity, [...(imported.get(entity) ?? []), ...names]);
      if (names.some((name) => subjects.has(name))) proven.add(entity);
    }
  }

  it('finds the entities and their type-specs', () => {
    assert.ok(entityFiles.length > 0, 'expected *.entity.ts files');
    assert.ok(typeSpecFiles.length > 0, 'expected *.type-spec.ts files');
  });

  it('imports every entity from a type-spec', () => {
    const missing = entityFiles.filter((file) => !imported.has(file));
    assert.deepEqual(
      missing,
      [],
      `Entities no type-spec imports (add a proof to libs/ecs-core/src/entities/*-entities.type-spec.ts): ${missing.join(', ')}`,
    );
  });

  it('proves one type of every entity is never `never` (IsNever<…>)', () => {
    const unproven = entityFiles.filter(
      (file) => imported.has(file) && !proven.has(file),
    );
    assert.deepEqual(
      unproven,
      [],
      `Entities imported by a type-spec but never under IsNever<…>: ${unproven.join(', ')}`,
    );
  });

  it('holds an IsNever and a NoNested proof in every type-spec', () => {
    const lacking = specs
      .filter(({ file }) => {
        const text = readFileSync(join(ENTITIES_DIR, file), 'utf8');
        return !/\bIsNever</.test(text) || !/\bNoNested</.test(text);
      })
      .map(({ file }) => file);
    assert.deepEqual(
      lacking,
      [],
      `Type-specs without both IsNever and NoNested proofs: ${lacking.join(', ')}`,
    );
  });
});
