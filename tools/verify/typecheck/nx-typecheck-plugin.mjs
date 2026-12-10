import { createNodesFromFiles } from '@nx/devkit';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const name = 'creativo/typecheck';

/**
 * Infers a `typecheck` target running `tsc --build tsconfig.json --emitDeclarationOnly`
 * for every workspace project that owns a `tsconfig.json`, preserving composite
 * declaration checks across project references (`tsconfig.<kind>.json`) while
 * keeping non-TS-solution setups (`apps/functions` esbuild `generatePackageJson`).
 */
export const createNodesV2 = [
  '**/tsconfig.json',
  (configFiles, options, context) =>
    createNodesFromFiles(
      (configFilePath) => {
        const projectRoot = dirname(configFilePath);
        if (projectRoot === '.') {
          return {};
        }

        const absRoot = join(context.workspaceRoot, projectRoot);
        if (
          !existsSync(join(absRoot, 'project.json')) &&
          !existsSync(join(absRoot, 'package.json'))
        ) {
          return {};
        }

        return {
          projects: {
            [projectRoot]: {
              targets: {
                typecheck: {
                  command: 'tsc --build tsconfig.json --emitDeclarationOnly',
                  options: { cwd: projectRoot },
                  cache: true,
                  dependsOn: ['^build', '^typecheck'],
                  inputs: [
                    'default',
                    '^default',
                    '{workspaceRoot}/tsconfig.base.json',
                    {
                      dependentTasksOutputFiles:
                        '**/*.{d.ts,d.cts,d.mts,tsbuildinfo}',
                      transitive: true,
                    },
                    { externalDependencies: ['typescript'] },
                  ],
                  outputs: [`{workspaceRoot}/dist/out-tsc/${projectRoot}`],
                  metadata: {
                    technologies: ['typescript'],
                    description: 'Runs type-checking for the project.',
                  },
                },
              },
            },
          },
        };
      },
      configFiles,
      options,
      context,
    ),
];
