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
 *     whatever its value (an array, a string, a template literal, a name);
 *   - a `styleUrl` or `styleUrls` entry that is not a string literal naming
 *     a `.css` file the stylelint rule judges (a `data:` URL, a computed
 *     path, a design-system or showcase sheet, a package's);
 *   - in a template, inline ones included (the angular-template processor
 *     hands them over as `.html`), a `<style>` element and a
 *     `<link rel="stylesheet">`, which Angular lifts into the component's
 *     styles. The template parser drops both from the tree it gives ESLint,
 *     so the rule reads the template's source with Angular's own HTML parser
 *     (only when the source holds `<style` or `<link`).
 *
 * Which sheets the stylelint rule judges comes from `stylesheet-paths.mjs`,
 * so the two rules cannot disagree. The root `eslint.config.mjs` registers
 * the rule on `libs/features/**` and `apps/web/**` (`.ts` and `.html`) only:
 * a design-system element styles itself, and the showcase demonstrates
 * them.
 */
import compiler from '@angular-eslint/bundled-angular-compiler';
import { dirname, isAbsolute, resolve } from 'node:path';
import { scopeOf, sheetPath } from './stylesheet-paths.mjs';

const { Element, HtmlParser } = compiler;

const SECTION = 'docs/styling-conventions.md «Theming by context»';
const MOVE = `move it to the component's own sheet (\`styleUrl: './x.css'\`), where creativo/feature-sheet-scope reads it (${SECTION})`;

const messages = {
  inlineStyles: `An inline \`styles\` is a sheet stylelint never reads: ${MOVE}.`,
  templateStyle: `A <style> in a template is a component style stylelint never reads: ${MOVE}.`,
  templateLink: `A <link rel="stylesheet"> in a template is a component sheet named outside \`styleUrl\`: name it there (${SECTION}).`,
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

/** A property's name, plain or quoted (`styles`, `'styles'`). */
function keyOf(property) {
  if (property.type !== 'Property' || property.computed) return null;
  if (property.key.type === 'Identifier') return property.key.name;
  return literalOf(property.key);
}

/** Whether a decorator is Angular's `@Component(…)`. */
function isComponent(decorator) {
  const call = decorator.expression;
  if (call?.type !== 'CallExpression') return false;
  const callee = call.callee;
  return (
    (callee.type === 'Identifier' && callee.name === 'Component') ||
    (callee.type === 'MemberExpression' &&
      !callee.computed &&
      callee.property.name === 'Component')
  );
}

/** Whether a sheet path, read from the component file `from`, is one the
 *  feature scope's stylelint rule judges. */
function judgedSheet(url, from) {
  if (!url.endsWith('.css') || /^[a-z][a-z0-9+.-]*:/i.test(url)) return false;
  if (!isAbsolute(from)) return true; // stdin: nowhere to resolve it from
  return scopeOf(sheetPath(resolve(dirname(from), url))) === 'features';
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
      if (!isComponent(decorator)) return;
      const [metadata] = decorator.expression.arguments;
      if (metadata?.type !== 'ObjectExpression') return;
      for (const property of metadata.properties) {
        const key = keyOf(property);
        if (key === 'styles') {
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

const relOf = (element) =>
  element.attrs.find((attribute) => attribute.name.toLowerCase() === 'rel')
    ?.value ?? '';

function templateRule(context, services) {
  return {
    Program() {
      const text = context.sourceCode.text;
      if (!/<(style|link)\b/i.test(text)) return;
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
        const name = element.name.toLowerCase();
        const stylesheet =
          name === 'link' &&
          relOf(element).toLowerCase().split(/\s+/).includes('stylesheet');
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
