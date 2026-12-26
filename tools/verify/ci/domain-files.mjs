import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const domains = join(root, 'libs/domains/src');

export function tierFiles(tier) {
  return readdirSync(domains, { recursive: true })
    .map((file) => file.split(sep).join('/'))
    .filter((file) => file.split('/')[1] === tier && file.endsWith('.ts'))
    .sort();
}

// A proof can import a sibling or a public entry. Resolve through the actual
// compiler paths to the declaration, including type-only and aliased exports.
export function entityProofs() {
  const files = tierFiles('entities');
  const specs = files.filter((file) => file.endsWith('.type-spec.ts'));
  const config = JSON.parse(
    readFileSync(join(root, 'tsconfig.base.json'), 'utf8'),
  );
  const { options, errors } = ts.convertCompilerOptionsFromJson(
    config.compilerOptions,
    root,
  );
  if (errors.length)
    throw new Error(
      ts.flattenDiagnosticMessageText(errors[0].messageText, ' '),
    );
  const program = ts.createProgram(
    specs.map((file) => join(domains, file)),
    {
      ...options,
      noEmit: true,
      types: [],
      noLib: true,
    },
  );
  const checker = program.getTypeChecker();
  return specs.map((file) => {
    const source = program.getSourceFile(join(domains, file));
    const imports = new Map();
    for (const stmt of source.statements) {
      if (!ts.isImportDeclaration(stmt)) continue;
      const named = stmt.importClause?.namedBindings;
      if (!named || !ts.isNamedImports(named)) continue;
      for (const binding of named.elements) {
        const local = checker.getSymbolAtLocation(binding.name);
        if (!local || !(local.flags & ts.SymbolFlags.Alias)) continue;
        const target = checker.getAliasedSymbol(local);
        for (const decl of target.declarations ?? []) {
          const entity = relative(domains, decl.getSourceFile().fileName)
            .split(sep)
            .join('/');
          if (!entity.endsWith('.entity.ts')) continue;
          if (!imports.has(entity)) imports.set(entity, new Set());
          imports.get(entity).add(binding.name.text);
        }
      }
    }
    return { file, source, imports };
  });
}
