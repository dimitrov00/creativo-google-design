// node --test tools/verify/ci/entity-type-spec.spec.mjs
//
// Law 6.3 requires a compile-only type-spec proof (`IsNever`, `NoNested`,
// discriminator narrowing) for every entity archetype in `libs/domains/src/*/entities/`.
// Pin that every `*.entity.ts` is imported by at least one `*.type-spec.ts`
// in the entities tier so new entities cannot silently skip type-spec proofs.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { entityProofs, tierFiles } from './domain-files.mjs';

describe('Law 6.3 entity type-spec coverage', () => {
  it('imports every *.entity.ts in at least one entity *.type-spec.ts', () => {
    const files = tierFiles('entities');
    const entityFiles = files.filter((file) => file.endsWith('.entity.ts'));
    const typeSpecFiles = files.filter((file) =>
      file.endsWith('.type-spec.ts'),
    );

    assert.ok(
      entityFiles.length > 0,
      'expected at least one *.entity.ts in libs/domains/src/*/entities',
    );
    assert.ok(
      typeSpecFiles.length > 0,
      'expected at least one *.type-spec.ts in libs/domains/src/*/entities',
    );

    const imported = new Set(
      entityProofs().flatMap(({ imports }) => [...imports.keys()]),
    );
    const uncovered = entityFiles.filter((file) => !imported.has(file));

    assert.deepEqual(
      uncovered,
      [],
      `Entity files missing from libs/domains/src/*/entities/*.type-spec.ts (Law 6.3): ${uncovered.join(', ')}`,
    );
  });
});
