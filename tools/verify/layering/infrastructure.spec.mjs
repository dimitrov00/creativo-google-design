// Production infrastructure boundaries. Test-only contracts can exercise multiple SDKs.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const root = join(workspace, 'libs/infrastructure');
const read = (file) => readFileSync(file, 'utf8');
const paths = JSON.parse(read(join(workspace, 'tsconfig.base.json')))
  .compilerOptions.paths;

function dependencies(file) {
  return ts
    .preProcessFile(read(file), true, true)
    .importedFiles.map(({ fileName }) => fileName);
}

test('the web composition root is the only place that combines the data services', () => {
  for (const [service, other] of [
    ['storage', 'firestore'],
    ['firestore', 'storage'],
  ]) {
    const folder = join(root, 'firebase', service, 'src');
    for (const name of readdirSync(folder, { recursive: true })) {
      if (
        !name.endsWith('.ts') ||
        name.endsWith('.spec.ts') ||
        name.startsWith('testing/')
      )
        continue;
      const file = join(folder, name);
      for (const specifier of dependencies(file)) {
        const path = paths[specifier]?.[0];
        const target = path
          ? resolve(workspace, path)
          : resolve(dirname(file), specifier);
        assert.ok(
          !specifier.startsWith('firebase/' + other) &&
            !specifier.startsWith('@firebase/' + other) &&
            !target.startsWith(join(root, 'firebase', other) + '/'),
          relative(workspace, file) + ' must not depend on ' + specifier,
        );
      }
    }
  }
});

test('formatting and shared wording stay usable without Angular or the translation loader', () => {
  const seen = new Set();
  function check(file) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const specifier of dependencies(file)) {
      if (specifier.startsWith('.')) {
        check(resolve(dirname(file), specifier + '.ts'));
      } else {
        assert.ok(
          specifier.startsWith('@creativo/domains/') ||
            specifier === '@creativo/infrastructure/i18n',
          relative(workspace, file) + ' imports ' + specifier,
        );
      }
    }
  }
  for (const name of [
    '@creativo/infrastructure/i18n',
    '@creativo/features/wording',
  ]) {
    check(resolve(workspace, paths[name][0]));
  }
});
