/**
 * `creativo/contextual-defaults` — a template rule (angular-eslint template
 * parser) for feature and app templates: a `uiButton` input that says what
 * the button already takes where it stands is noise, and it pins the button
 * against the next change of the table (docs/designs/contextual-styling.md
 * § 6.2). It reports every static `uiButtonStyle`, `uiControlSize` or
 * `uiTint` whose removal leaves the look the same in every place this
 * template can put the button, and its autofix deletes it. A `ui-label`'s
 * static `uiLabelStyle` goes the same way when the label already shows
 * that where it stands (§ 5.2), and `automatic` always does.
 *
 * The look is the element's own: the tables and the resolvers are read from
 * `button.context.ts` and `label.context.ts` (`./ui-contexts.mjs`), so the
 * rule and the elements cannot disagree. It is deliberately cautious:
 *
 * - it judges only a button or a label this template places (a container or a slot
 *   marker above it or on it). A button at the root of a component's
 *   template stands wherever that component's host is written, which one
 *   template cannot see — the census (`tools/ui-index/contexts-census.mjs`)
 *   follows hosts across templates;
 * - a bound input, a bound role and a bound `uiPrimaryAction` count every
 *   value they can take, and a bound style input is never reported;
 * - a style modifier set around the button on another element keeps every
 *   input the button wrote, and a label style set around a label keeps its
 *   own (`SET_AROUND`);
 * - a theme's `provideUiLooks` is not read: the rule judges the table.
 *
 * The fields, toggles, pickers and menus (Phase 6, §§ 5.4–5.7) are judged
 * the same way against their own tables (`ELEMENT_CONTEXTS`): a static
 * input that equals the look the element takes everywhere this template
 * puts it is reported and deleted. And a switch, a segmented control, a
 * choice menu, a date pill or a date row written where it is not drawn — in
 * a menu, where a toggle is a checkmark item and a picker its options, or
 * in a tab bar, which holds destinations only — is reported with what
 * stands there instead (no fix: what replaces it is the author's to write).
 *
 * Warning level: a reported input is not wrong, only redundant, and a
 * misplaced element is drawn, only not as the platform would.
 */
import angularEslintUtils from '@angular-eslint/utils';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUTTON_STYLE_INPUTS,
  CONTENT_FRAME,
  ELEMENT_CONTEXTS,
  buttonInputsOf,
  contextualElementOf,
  elementInputsOf,
  isButton,
  isLabel,
  labelStyleRedundant,
  loadButtonContext,
  loadLabelContext,
  misplacedContexts,
  redundantElementInputs,
  redundantInputs,
  staticAttribute,
  valueOf,
  walkTemplate,
} from './ui-contexts.mjs';

const { getTemplateParserServices } = angularEslintUtils;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const messages = {
  redundant:
    '{{input}}="{{value}}" is the look this button already takes where it stands ({{contexts}}): delete it, so the button follows its place (docs/designs/contextual-styling.md § 5.1).',
  redundantElement:
    '{{input}}="{{value}}" is the look this {{element}} already takes where it stands ({{contexts}}): delete it, so it follows its place (docs/designs/contextual-styling.md §§ 5.4–5.7).',
  notDrawnHere:
    'A {{element}} is not drawn in a {{context}}: write {{instead}} (docs/designs/contextual-styling.md §§ 5.5–5.6).',
  redundantLabel:
    'uiLabelStyle="{{value}}" is what this label already shows where it stands ({{contexts}}): delete it, so the label follows its place (docs/designs/contextual-styling.md § 5.2).',
};

/** The text from the whitespace before `start` up to `end`. */
function removalRange(text, start, end) {
  let from = start;
  while (from > 0 && /\s/.test(text[from - 1])) from--;
  return [from, end];
}

/** Reports each attribute and fixes them all in one, so two inputs that
 *  go only together are deleted together. */
function reportTogether(context, services, text, attributes, report) {
  attributes.forEach((attribute, index) => {
    context.report({
      loc: services.convertNodeSourceSpanToLoc(attribute.sourceSpan),
      ...report(attribute),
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
}

export const contextualDefaults = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: {
      description:
        'A uiButton, field, toggle, picker or menu input, or a ui-label style, that equals what its place gives it is deleted; a switch or a picker where it is not drawn is reported.',
    },
    schema: [],
    messages,
  },
  create(context) {
    const services = getTemplateParserServices(context);
    const text = context.sourceCode.text;
    const button = loadButtonContext(ROOT);
    const label = loadLabelContext(ROOT);
    const contextsOf = (place) =>
      [
        ...new Set(place.standing.map((environment) => environment.context)),
      ].join(', ');

    return {
      Program(program) {
        walkTemplate(program.templateNodes, CONTENT_FRAME, (element, place) => {
          if (!place.placed) return;
          const kind = contextualElementOf(element);
          if (kind !== null && kind !== 'button' && kind in ELEMENT_CONTEXTS) {
            checkElement(kind, element, place);
            return;
          }
          if (isLabel(element)) {
            const written = valueOf(element, 'uiLabelStyle');
            if (!labelStyleRedundant(label, place.standing, written)) return;
            const attribute = staticAttribute(element, 'uiLabelStyle');
            context.report({
              loc: services.convertNodeSourceSpanToLoc(attribute.sourceSpan),
              messageId: 'redundantLabel',
              data: { value: attribute.value, contexts: contextsOf(place) },
              fix: (fixer) =>
                fixer.removeRange(
                  removalRange(
                    text,
                    attribute.sourceSpan.start.offset,
                    attribute.sourceSpan.end.offset,
                  ),
                ),
            });
            return;
          }
          if (!isButton(element)) return;
          const { written, primaries } = buttonInputsOf(element);
          const redundant = redundantInputs(
            button,
            place.standing,
            written,
            primaries,
          );
          if (redundant.length === 0) return;
          const contexts = contextsOf(place);
          // One fix per element, so two inputs that go only together (a
          // style and the tint it implies) are deleted together.
          const attributes = BUTTON_STYLE_INPUTS.filter((name) =>
            redundant.includes(name),
          ).map((name) => staticAttribute(element, name));
          reportTogether(context, services, text, attributes, (attribute) => ({
            messageId: 'redundant',
            data: { input: attribute.name, value: attribute.value, contexts },
          }));
        });
      },
    };

    /** A field, a toggle, a picker or a menu this template places. */
    function checkElement(kind, element, place) {
      const spec = ELEMENT_CONTEXTS[kind];
      for (const { context: where, instead } of misplacedContexts(
        ROOT,
        kind,
        place.standing,
      )) {
        context.report({
          loc: services.convertNodeSourceSpanToLoc(element.startSourceSpan),
          messageId: 'notDrawnHere',
          data: { element: spec.label, context: where, instead },
        });
      }
      if (spec.table === undefined) return;
      const redundant = redundantElementInputs(
        ROOT,
        kind,
        place.standing,
        elementInputsOf(kind, element),
      );
      if (redundant.length === 0) return;
      const contexts = [
        ...new Set(place.standing.map((environment) => environment.context)),
      ].join(', ');
      const attributes = redundant.map((name) =>
        staticAttribute(element, name),
      );
      reportTogether(context, services, text, attributes, (attribute) => ({
        messageId: 'redundantElement',
        data: {
          input: attribute.name,
          value: attribute.value,
          element: spec.label,
          contexts,
        },
      }));
    }
  },
};
