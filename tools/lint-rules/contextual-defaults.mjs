/**
 * `creativo/contextual-defaults` — a template rule (angular-eslint template
 * parser) for feature and app templates: a `uiButton` input that says what
 * the button already takes where it stands is noise, and it pins the button
 * against the next change of the table (docs/designs/contextual-styling.md
 * § 6.2). It reports every static `uiButtonStyle`, `uiControlSize` or
 * `uiTint` whose removal leaves the look the same in every place this
 * template can put the button, and its autofix deletes it.
 *
 * The look is the button's own: the table and the resolver are read from
 * `button.context.ts` (`./ui-contexts.mjs`), so the rule and the element
 * cannot disagree. It is deliberately cautious:
 *
 * - it judges only a button this template places (a container or a slot
 *   marker above it or on it). A button at the root of a component's
 *   template stands wherever that component's host is written, which one
 *   template cannot see — the census (`tools/ui-index/contexts-census.mjs`)
 *   follows hosts across templates;
 * - a bound input, a bound role and a bound `uiPrimaryAction` count every
 *   value they can take, and a bound style input is never reported;
 * - a style modifier set around the button on another element keeps every
 *   input the button wrote (`SET_AROUND`);
 * - a theme's `provideUiLooks` is not read: the rule judges the table.
 *
 * Warning level: a reported input is not wrong, only redundant.
 */
import angularEslintUtils from '@angular-eslint/utils';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUTTON_STYLE_INPUTS,
  CONTENT_FRAME,
  buttonInputsOf,
  isButton,
  loadButtonContext,
  redundantInputs,
  staticAttribute,
  walkTemplate,
} from './ui-contexts.mjs';

const { getTemplateParserServices } = angularEslintUtils;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const messages = {
  redundant:
    '{{input}}="{{value}}" is the look this button already takes where it stands ({{contexts}}): delete it, so the button follows its place (docs/designs/contextual-styling.md § 5.1).',
};

/** The text from the whitespace before `start` up to `end`. */
function removalRange(text, start, end) {
  let from = start;
  while (from > 0 && /\s/.test(text[from - 1])) from--;
  return [from, end];
}

export const contextualDefaults = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: {
      description:
        'A uiButton input that equals the look its place gives it is deleted.',
    },
    schema: [],
    messages,
  },
  create(context) {
    const services = getTemplateParserServices(context);
    const text = context.sourceCode.text;
    const button = loadButtonContext(ROOT);

    return {
      Program(program) {
        walkTemplate(program.templateNodes, CONTENT_FRAME, (element, place) => {
          if (!isButton(element) || !place.placed) return;
          const { written, primaries } = buttonInputsOf(element);
          const redundant = redundantInputs(
            button,
            place.standing,
            written,
            primaries,
          );
          if (redundant.length === 0) return;
          const contexts = [
            ...new Set(
              place.standing.map((environment) => environment.context),
            ),
          ].join(', ');
          // One fix per element, so two inputs that go only together (a
          // style and the tint it implies) are deleted together.
          const attributes = BUTTON_STYLE_INPUTS.filter((name) =>
            redundant.includes(name),
          ).map((name) => staticAttribute(element, name));
          attributes.forEach((attribute, index) => {
            context.report({
              loc: services.convertNodeSourceSpanToLoc(attribute.sourceSpan),
              messageId: 'redundant',
              data: { input: attribute.name, value: attribute.value, contexts },
              fix:
                index === 0
                  ? (fixer) =>
                      attributes.map((each) =>
                        fixer.removeRange(
                          removalRange(
                            text,
                            each.sourceSpan.start.offset,
                            each.sourceSpan.end.offset,
                          ),
                        ),
                      )
                  : undefined,
            });
          });
        });
      },
    };
  },
};
