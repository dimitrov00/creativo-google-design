// node --test tools/verify/ci/entity-type-spec.spec.mjs
//
// Law 6.3 requires a compile-only type-spec proof (`IsNever`, `NoNested`,
// discriminator narrowing) for every entity archetype in `libs/ecs-core/src/entities/`.
// Pin that every `*.entity.ts` is imported by at least one `*.type-spec.ts`
// in the entities tier so new entities cannot silently skip type-spec proofs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ENTITIES_DIR = join(ROOT, 'libs/ecs-core/src/entities');

describe('Law 6.3 entity type-spec coverage', () => {
  it('imports every *.entity.ts in at least one entity *.type-spec.ts', () => {
    const files = readdirSync(ENTITIES_DIR).sort();
    const entityFiles = files.filter((file) => file.endsWith('.entity.ts'));
    const typeSpecFiles = files.filter((file) =>
      file.endsWith('.type-spec.ts'),
    );

    assert.ok(
      entityFiles.length > 0,
      'expected at least one *.entity.ts in libs/ecs-core/src/entities',
    );
    assert.ok(
      typeSpecFiles.length > 0,
      'expected at least one *.type-spec.ts in libs/ecs-core/src/entities',
    );

    const allTypeSpecSource = typeSpecFiles
      .map((file) => readFileSync(join(ENTITIES_DIR, file), 'utf8'))
      .join('\n');

    const uncovered = entityFiles.filter((file) => {
      const moduleSpecifier = `./${file.slice(0, -'.ts'.length)}`;
      return (
        !allTypeSpecSource.includes(`'${moduleSpecifier}'`) &&
        !allTypeSpecSource.includes(`"${moduleSpecifier}"`)
      );
    });

    assert.deepEqual(
      uncovered,
      [],
      `Entity files missing from libs/ecs-core/src/entities/*.type-spec.ts (Law 6.3): ${uncovered.join(', ')}`,
    );
  });
});
