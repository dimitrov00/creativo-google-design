/**
 * `creativo/docs-data-only` — an element's docs file (`<slug>.docs.ts`,
 * beside the element in `libs/ui`) is one plain record and nothing else:
 *
 *   import type { ElementPageDocs } from '@creativo/ui/docs';
 *
 *   export const DOCS: ElementPageDocs = { … };
 *
 * `pnpm ui:docs` (tools/ui-index/build-element-docs.mjs) loads the file on
 * its own, outside Angular and outside the workspace's path aliases, and
 * writes the showcase's page from the record. So in a docs file the rule
 * reports
 *
 *  - an import that is not `import type` — a value import cannot be loaded
 *    there, and it would pull the showcase's words into the library's code;
 *  - any top-level statement but the type imports and `export const DOCS`,
 *    typed `ElementPageDocs` (the contract is what the page is laid out
 *    from: an untyped record is checked by nobody until the page breaks);
 *  - anything that runs: a function, a class, a call, `new`, a tagged
 *    template, `await`, a spread. The record is written out, not computed;
 *  - a docs file anywhere but `libs/ui/<category>/**`: the home is
 *    the path beside the element, not the suffix.
 *
 * What the record says (lengths, names that exist, examples that exist) is
 * the generator's to judge; this rule says it in the editor that the file
 * is data. The rule reads the file's physical name, so it holds from either
 * base path and needs no `files` glob.
 */

const DOCS_FILE = /\.docs\.ts$/;
const HOME =
  /(^|\/)libs\/ui\/(?:foundations|patterns|inputs|components\/[a-z0-9-]+|extensions\/loyalty)\/(?:.+\/)?[a-z0-9-]+\.docs\.ts$/;
const RECORD = 'DOCS';
const CONTRACT = 'ElementPageDocs';

function isTypeImport(node) {
  if (node.importKind === 'type') return true;
  return (
    node.specifiers.length > 0 &&
    node.specifiers.every(
      (specifier) =>
        specifier.type === 'ImportSpecifier' && specifier.importKind === 'type',
    )
  );
}

/** `export const DOCS: ElementPageDocs = …` and nothing more in the statement. */
function recordOf(node) {
  if (node.type !== 'ExportNamedDeclaration') return null;
  const declaration = node.declaration;
  if (
    declaration?.type !== 'VariableDeclaration' ||
    declaration.kind !== 'const' ||
    declaration.declarations.length !== 1
  ) {
    return null;
  }
  const [declarator] = declaration.declarations;
  return declarator.id.type === 'Identifier' && declarator.id.name === RECORD
    ? declarator
    : null;
}

function isTyped(declarator) {
  const annotation = declarator.id.typeAnnotation?.typeAnnotation;
  const named = (type) =>
    type?.type === 'TSTypeReference' &&
    type.typeName.type === 'Identifier' &&
    type.typeName.name === CONTRACT;
  if (named(annotation)) return true;
  return (
    declarator.init?.type === 'TSSatisfiesExpression' &&
    named(declarator.init.typeAnnotation)
  );
}

export const docsDataOnly = {
  meta: {
    type: 'problem',
    docs: {
      description:
        "An element's docs file is one typed record of plain data: type imports only, one `export const DOCS: ElementPageDocs`, nothing that runs.",
    },
    schema: [],
    messages: {
      home: 'A docs file lives beside the element it documents: `libs/ui/<category>/<name>/<slug>.docs.ts` (a family page: `libs/ui/<category>/<slug>.docs.ts`).',
      typeImportOnly:
        'A docs file imports types only (`import type … from "{{from}}"`): `pnpm ui:docs` loads it as data, and a value import would tie the element to the showcase.',
      onlyTheRecord:
        'A docs file holds its type imports and `export const DOCS: ElementPageDocs = { … }`, nothing else: write the record out in full.',
      missingRecord:
        'A docs file exports its record: `export const DOCS: ElementPageDocs = { … }` (`ElementPageDocs` from `@creativo/ui/docs`).',
      untyped:
        'Type the record: `export const DOCS: ElementPageDocs = { … }`. The page is laid out from that contract.',
      noCode:
        'A docs file is data: no {{what}}. Write the value out; what is derived from the element (its API, slots, custom properties) the page prints by itself.',
    },
  },
  create(context) {
    const filename = (context.physicalFilename ?? context.filename).replaceAll(
      '\\',
      '/',
    );
    if (!DOCS_FILE.test(filename)) return {};
    const code = (what) => (node) =>
      context.report({ node, messageId: 'noCode', data: { what } });
    return {
      Program(node) {
        if (!HOME.test(filename)) {
          context.report({ node, messageId: 'home' });
        }
        let records = 0;
        for (const statement of node.body) {
          if (statement.type === 'ImportDeclaration') {
            if (!isTypeImport(statement)) {
              context.report({
                node: statement,
                messageId: 'typeImportOnly',
                data: { from: statement.source.value },
              });
            }
            continue;
          }
          const declarator = recordOf(statement);
          if (declarator === null) {
            context.report({ node: statement, messageId: 'onlyTheRecord' });
            continue;
          }
          records += 1;
          if (!isTyped(declarator)) {
            context.report({ node: declarator.id, messageId: 'untyped' });
          }
        }
        if (records === 0) {
          context.report({ node, messageId: 'missingRecord' });
        }
      },
      FunctionDeclaration: code('function'),
      FunctionExpression: code('function'),
      ArrowFunctionExpression: code('function'),
      ClassDeclaration: code('class'),
      ClassExpression: code('class'),
      CallExpression: code('call'),
      NewExpression: code('`new`'),
      TaggedTemplateExpression: code('tagged template'),
      ImportExpression: code('`import()`'),
      AwaitExpression: code('`await`'),
      SpreadElement: code('spread'),
    };
  },
};
