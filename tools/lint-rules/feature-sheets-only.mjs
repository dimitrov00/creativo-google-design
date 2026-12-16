/**
 * `creativo/feature-sheets-only` — a feature or web component's styles live
 * in its sheets (owner rulings R15 and R31, 2026-12-16;
 * docs/styling-conventions.md «Theming by context»).
 *
 * `creativo/feature-sheet-scope` (stylelint, `stylesheet-scope.mjs`) judges
 * every selector of a `.css` file under `libs/features` and `apps/web`, and
 * stylelint reads nothing else: a style written anywhere else would reach a
 * design-system element unread. So this rule reports, on feature and web
 * code:
 *
 *   - in a component's TypeScript, a `styles` property of `@Component({…})`,
 *     whatever its value (an array, a string, a template literal, a name),
 *     its key plain, quoted or a computed literal (`['styles']`), and the
 *     decorator however it is reached (`Component`, an alias imported as
 *     `Component`, a name bound to it, `ng.Component`);
 *   - metadata the rule cannot read: a `@Component(…)` argument that is not
 *     an object literal (`@Component(META)`), a spread (`...META`) or a
 *     computed key that is not a literal — they could carry `styles`;
 *   - a `styleUrl` or `styleUrls` entry that is not a string literal naming
 *     a `.css` file the stylelint rule judges (a `data:` URL, a computed
 *     path, a design-system or showcase sheet, a package's);
 *   - in a template, inline ones included (the angular-template processor
 *     hands them over as `.html`), a `<style>` element and a
 *     `<link rel="stylesheet">` (or a `<link>` whose `rel` is bound), in
 *     any namespace: Angular lifts an HTML `<style>` into the component's
 *     styles, and renders one inside an inline `<svg>` or `<math>`
 *     (`:svg:style`) as a document-wide sheet with no encapsulation. The
 *     template parser drops these from the tree it gives ESLint, so the
 *     rule reads the template's source with Angular's own HTML parser (only
 *     when the source holds `<style` or `<link`, `<svg:style` included).
 *
 * Which sheets the stylelint rule judges comes from `stylesheet-paths.mjs`,
 * so the two rules cannot disagree. The root `eslint.config.mjs` registers
 * the rule on `libs/features/**` and `apps/web/**` (`.ts` and `.html`) only:
 * a design-system element styles itself, and the showcase demonstrates
 * them.
 */
import compiler from '@angular-eslint/bundled-angular-compiler';
import { judgedSheet } from './stylesheet-paths.mjs';

const { Element, HtmlParser, splitNsName } = compiler;

const SECTION = 'docs/styling-conventions.md «Theming by context»';
const MOVE = `move it to the component's own sheet (\`styleUrl: './x.css'\`), where creativo/feature-sheet-scope reads it (${SECTION})`;

const messages = {
  inlineStyles: `An inline \`styles\` is a sheet stylelint never reads: ${MOVE}.`,
  templateStyle: `A <style> in a template is a component style stylelint never reads: ${MOVE}.`,
  templateLink: `A <link rel="stylesheet"> in a template, or a <link> whose \`rel\` is bound, is a component sheet named outside \`styleUrl\`: name it there (${SECTION}).`,
  unreadableMetadata: `Write the component's metadata as an object literal in the decorator, with no spread and no computed key, so it can be seen to hold no inline \`styles\` (${SECTION}).`,
  computedSheet: `Name the component's sheet by its path, a string literal (\`styleUrl: './x.css'\`), so creativo/feature-sheet-scope can be seen to read it (${SECTION}).`,
  sheetOutsideScope: `'{{url}}' is not a sheet creativo/feature-sheet-scope reads: a feature or web component's sheet is a .css file under libs/features or apps/web (${SECTION}).`,
};

/** The string a node spells, or null: a string literal or a template
 *  literal with no substitution. */
function literalOf(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

/** A property's name — plain, quoted or a computed literal (`styles`,
 *  `'styles'`, `['styles']`) — or null when the name is computed. */
function keyOf(property) {
  if (property.computed) return literalOf(property.key);
  if (property.key.type === 'Identifier') return property.key.name;
  return String(property.key.value);
}

/** An expression without the TypeScript wrappers that leave its value as
 *  it is (`{…} as Component`, `satisfies`, `<T>`, `!`). */
function unwrapped(node) {
  let inner = node;
  while (
    inner?.type === 'TSAsExpression' ||
    inner?.type === 'TSSatisfiesExpression' ||
    inner?.type === 'TSTypeAssertion' ||
    inner?.type === 'TSNonNullExpression'
  ) {
    inner = inner.expression;
  }
  return inner;
}

/** The variable a name refers to, from the scope it stands in. */
function variableOf(sourceCode, identifier) {
  for (
    let scope = sourceCode.getScope(identifier);
    scope;
    scope = scope.upper
  ) {
    const found = scope.set.get(identifier.name);
    if (found !== undefined) return found;
  }
  return null;
}

/**
 * Whether an expression is Angular's `Component` decorator: the name
 * `Component` (imported, or unbound as in a spec's snippet), a name
 * imported as `Component` (`import { Component as C }`), a member named
 * `Component` (`ng.Component`), or a name bound to one of those
 * (`const C = Component`).
 */
function isComponentCallee(sourceCode, callee, depth = 0) {
  const node = unwrapped(callee);
  if (node?.type === 'MemberExpression') {
    return !node.computed && node.property.name === 'Component';
  }
  if (node?.type !== 'Identifier' || depth > 4) return false;
  if (node.name === 'Component') return true;
  const variable = variableOf(sourceCode, node);
  if (variable === null) return false;
  return variable.defs.some((definition) => {
    if (definition.type === 'ImportBinding') {
      const specifier = definition.node;
      return (
        specifier.type === 'ImportSpecifier' &&
        (specifier.imported.name ?? specifier.imported.value) === 'Component'
      );
    }
    return (
      definition.type === 'Variable' &&
      definition.node.init != null &&
      isComponentCallee(sourceCode, definition.node.init, depth + 1)
    );
  });
}

function componentRule(context) {
  const file = String(context.physicalFilename ?? context.filename ?? '');

  const checkSheet = (node) => {
    const url = literalOf(node);
    if (url === null) {
      context.report({ node, messageId: 'computedSheet' });
    } else if (!judgedSheet(url, file)) {
      context.report({ node, messageId: 'sheetOutsideScope', data: { url } });
    }
  };

  return {
    Decorator(decorator) {
      const call = decorator.expression;
      if (
        call?.type !== 'CallExpression' ||
        !isComponentCallee(context.sourceCode, call.callee)
      ) {
        return;
      }
      if (call.arguments.length === 0) return;
      const metadata = unwrapped(call.arguments[0]);
      if (metadata?.type !== 'ObjectExpression') {
        context.report({
          node: call.arguments[0],
          messageId: 'unreadableMetadata',
        });
        return;
      }
      for (const property of metadata.properties) {
        if (property.type !== 'Property') {
          context.report({ node: property, messageId: 'unreadableMetadata' });
          continue;
        }
        const key = keyOf(property);
        if (key === null) {
          context.report({ node: property, messageId: 'unreadableMetadata' });
        } else if (key === 'styles') {
          context.report({ node: property, messageId: 'inlineStyles' });
        } else if (key === 'styleUrl') {
          checkSheet(property.value);
        } else if (key === 'styleUrls') {
          if (property.value.type !== 'ArrayExpression') {
            checkSheet(property.value);
            continue;
          }
          for (const entry of property.value.elements) {
            if (entry !== null) checkSheet(entry);
          }
        }
      }
    },
  };
}

/** Every element of a parsed template, blocks, `@let`s and ICU cases
 *  included. */
function* elementsOf(nodes) {
  for (const node of nodes) {
    if (node instanceof Element) yield node;
    if (Array.isArray(node.children)) yield* elementsOf(node.children);
    for (const branch of node.cases ?? []) yield* elementsOf(branch.expression);
  }
}

/** An element's name without its namespace: `:svg:style` is a `style`. */
const localNameOf = (element) =>
  (splitNsName(element.name)[1] ?? element.name).toLowerCase();

/** The bound spellings of a `rel` (`[rel]`, `[attr.rel]`, `bind-rel`). */
const BOUND_REL = /^(\[(attr\.)?rel\]|bind-(attr\.)?rel)$/;

/** Whether a `<link>` loads a sheet, or may: its `rel` names
 *  `stylesheet`, or is bound or interpolated, so no one can read it. */
function linksSheet(element) {
  return element.attrs.some((attribute) => {
    const name = attribute.name.toLowerCase();
    if (BOUND_REL.test(name)) return true;
    if (name !== 'rel') return false;
    return (
      attribute.value.includes('{{') ||
      attribute.value.toLowerCase().split(/\s+/).includes('stylesheet')
    );
  });
}

function templateRule(context, services) {
  return {
    Program() {
      const text = context.sourceCode.text;
      if (!/<([a-z][\w-]*:)?(style|link)\b/i.test(text)) return;
      const { rootNodes } = new HtmlParser().parse(
        text,
        context.physicalFilename ?? context.filename,
        {
          tokenizeExpansionForms: true,
          tokenizeBlocks: true,
          tokenizeLet: true,
        },
      );
      for (const element of elementsOf(rootNodes)) {
        const name = localNameOf(element);
        const stylesheet = name === 'link' && linksSheet(element);
        if (name !== 'style' && !stylesheet) continue;
        context.report({
          loc: services.convertNodeSourceSpanToLoc(
            element.startSourceSpan ?? element.sourceSpan,
          ),
          messageId: name === 'style' ? 'templateStyle' : 'templateLink',
        });
      }
    },
  };
}

export const featureSheetsOnly = {
  meta: {
    type: 'problem',
    docs: {
      description:
        "A feature or web component's styles live in a sheet creativo/feature-sheet-scope reads: no inline `styles`, no <style> or stylesheet <link> in a template, no `styleUrl` outside that rule's scope.",
    },
    schema: [],
    messages,
  },
  create(context) {
    const services = context.sourceCode.parserServices;
    return typeof services?.convertNodeSourceSpanToLoc === 'function'
      ? templateRule(context, services)
      : componentRule(context);
  },
};
