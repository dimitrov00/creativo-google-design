/**
 * `creativo/contextual-defaults` — a template rule (angular-eslint template
 * parser) for feature and app templates: an input on an element that reads
 * where it stands, saying what the element already takes there, is noise,
 * and it pins the element against the next change of its table
 * (docs/designs/contextual-styling.md § 6.2). It reports every static look
 * input whose removal leaves the look the same in every place this template
 * can put the element, and its autofix deletes it:
 *
 * - `uiButton`: `uiButtonStyle`, `uiControlSize`, `uiTint` (§ 5.1);
 * - `ui-label`: `uiLabelStyle`, when the label already shows that where it
 *   stands, and `automatic` always (§ 5.2);
 * - `uiBadge`: `uiProminence`, `uiTone` (§ 5.3);
 * - `ui-section-header`: `uiHeaderProminence` (§ 5.9);
 * - `ui-avatar`: `uiControlSize`, `uiDisplaySize` (§ 5.10);
 * - `ui-progress-view`: `uiControlSize` (§ 5.11);
 * - `uiBackdrop="media"` on any element that already stands on media: in
 *   a media slot (`[uiHeadlinePlate]`, `[uiPassBadge]`,
 *   `[uiOccasionDetail]`) or a container that gives it (`ui-media-card`).
 *
 * The look is the element's own: each table and resolver is read from the
 * element's `*.context.ts` (`./ui-contexts.mjs`), so the rule and the
 * element cannot disagree. It is deliberately cautious:
 *
 * - it judges only an element this template places (a container or a slot
 *   marker above it or on it). An element at the root of a component's
 *   template stands wherever that component's host is written, which one
 *   template cannot see — the census (`tools/ui-index/contexts-census.mjs`)
 *   follows hosts across templates. The one exception is an input whose
 *   look no place changes (`placeless` in `ELEMENT_CONTEXTS`): a value
 *   field's `uiValueFieldStyle="bordered"` is the capsule it draws in every
 *   place (≙ a compact `DatePicker`'s), so it is reported wherever the
 *   field stands, and `plain` is kept wherever;
 * - a bound input, a bound role and a bound `uiPrimaryAction` count every
 *   value they can take, and a bound look input is never reported;
 * - a modifier set around the element on another element keeps every input
 *   the element wrote, and a label style set around a label keeps its own
 *   (`SET_AROUND`);
 * - a theme's `provideUiLooks` is not read: the rule judges the table.
 *
 * The fields, toggles, pickers and menus (Phase 6, §§ 5.4–5.7) are judged
 * the same way against their own tables (`ELEMENT_CONTEXTS`): a static
 * input that equals the look the element takes everywhere this template
 * puts it is reported and deleted. And an element written where it is not
 * drawn is reported with what stands there instead (no fix: what replaces
 * it is the author's to write):
 *
 * - a `uiButton` that is a row of a list group or a form — a row that is the
 *   action is `button[uiListRow]` (`BUTTON_INSTEAD`, § 5.1);
 * - a switch, a segmented control, a choice menu, a date pill or a date row
 *   in a menu, where a toggle is a checkmark item and a picker its options,
 *   or in a tab bar, which holds destinations only (§§ 5.5–5.6).
 *
 * An error since Phase 8 (§ 6.2): the environment is the one way an element
 * takes its look, so an input that restates its place, or an element where
 * its place draws something else, does not merge.
 */
import angularEslintUtils from '@angular-eslint/utils';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUTTON_STYLE_INPUTS,
  CONTENT_FRAME,
  backdropRedundant,
  ELEMENT_CONTEXTS,
  buttonInputsOf,
  contextualElementOf,
  elementInputsOf,
  isLabel,
  labelStyleRedundant,
  loadButtonContext,
  loadLabelContext,
  misplacedContexts,
  offRung,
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
    '{{input}}="{{value}}" is the look this {{element}} already takes where it stands ({{contexts}}): delete it, so it follows its place (docs/designs/contextual-styling.md § {{section}}).',
  notDrawnHere:
    'A {{element}} is not drawn in a {{context}}: write {{instead}} (docs/designs/contextual-styling.md § {{section}}).',
  redundantBackdrop:
    'uiBackdrop="media" is what this element already stands on ({{where}}): delete it (docs/designs/contextual-styling.md § 4).',
  redundantEverywhere:
    '{{input}}="{{value}}" is the look this {{element}} takes in every place: delete it (docs/designs/contextual-styling.md § {{section}}).',
  redundantLabel:
    'uiLabelStyle="{{value}}" is what this label already shows where it stands ({{contexts}}): delete it, so the label follows its place (docs/designs/contextual-styling.md § 5.2).',
  offRung:
    'uiControlSize="{{value}}" stands this {{element}} off the rung its {{context}} gives it ({{rung}}): a control in a bar stands as tall as its neighbours, so delete it (docs/designs/contextual-styling.md § {{section}}).',
};

/** How the message names each element, and the plan's section for it. */
const NAMED = {
  button: { element: 'button', section: '5.1' },
  badge: { element: 'badge', section: '5.3' },
  sectionHeader: { element: 'section header', section: '5.9' },
  avatar: { element: 'avatar', section: '5.10' },
  progressView: { element: 'progress view', section: '5.11' },
  textField: { element: 'uiTextField', section: '5.4' },
  searchField: { element: 'ui-search-field', section: '5.4' },
  unitField: { element: 'ui-unit-field', section: '5.4' },
  timeField: { element: 'ui-time-field', section: '5.4' },
  switch: { element: 'uiSwitch', section: '5.5' },
  chip: { element: 'uiChip', section: '5.5' },
  segmentedControl: { element: 'ui-segmented-control', section: '5.6' },
  choiceMenu: { element: 'ui-choice-menu', section: '5.6' },
  datePill: { element: 'ui-date-pill', section: '5.6' },
  dateRow: { element: 'ui-date-row', section: '5.6' },
  menu: { element: 'ui-menu', section: '5.7' },
};

/** What gives an element the media behind it, for the message: its own
 *  slot, or the container around it. */
function mediaSourceOf(element) {
  const slot = ['uiHeadlinePlate', 'uiPassBadge', 'uiOccasionDetail'].find(
    (name) => staticAttribute(element, name) !== null,
  );
  return slot === undefined ? 'its container gives it' : `the [${slot}] slot`;
}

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
        'A uiButton, field, toggle, picker or menu input, or a ui-label style, that equals what its place gives it is deleted; a button, a switch or a picker where it is not drawn is reported.',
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

    /** The inputs of a placed element that can go, in its own order. */
    const redundantOf = (name, element, standing) => {
      if (name === 'button') {
        const { written, primaries } = buttonInputsOf(element);
        const redundant = redundantInputs(button, standing, written, primaries);
        return BUTTON_STYLE_INPUTS.filter((input) => redundant.includes(input));
      }
      return redundantElementInputs(
        ROOT,
        name,
        element,
        standing,
        elementInputsOf(name, element),
      ).filter((input) => input in ELEMENT_CONTEXTS[name].inputs);
    };

    return {
      Program(program) {
        walkTemplate(program.templateNodes, CONTENT_FRAME, (element, place) => {
          // A media slot on the element itself says so wherever it stands,
          // so this one needs no placing.
          if (backdropRedundant(element, place.above)) {
            const attribute = staticAttribute(element, 'uiBackdrop');
            context.report({
              loc: services.convertNodeSourceSpanToLoc(attribute.sourceSpan),
              messageId: 'redundantBackdrop',
              data: { where: mediaSourceOf(element) },
              fix: (fixer) =>
                fixer.removeRange(
                  removalRange(
                    text,
                    attribute.sourceSpan.start.offset,
                    attribute.sourceSpan.end.offset,
                  ),
                ),
            });
          }
          if (!place.placed) {
            reportPlaceless(element);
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
          const name = contextualElementOf(element);
          if (name === null) return;
          if (name === 'button') {
            reportMisplaced(name, element, place);
          } else {
            // A menu item, say, reads its place but has no table of its own.
            if (!(name in ELEMENT_CONTEXTS)) return;
            reportMisplaced(name, element, place);
            if (ELEMENT_CONTEXTS[name].table === undefined) return;
          }
          reportOffRung(name, element, place);
          const redundant = redundantOf(name, element, place.standing);
          if (redundant.length === 0) return;
          const contexts = contextsOf(place);
          // One fix per element, so two inputs that go only together (a
          // style and the tint it implies) are deleted together.
          const attributes = redundant.map((input) =>
            staticAttribute(element, input),
          );
          reportTogether(context, services, text, attributes, (attribute) => ({
            messageId: 'redundant',
            data: {
              input: attribute.name,
              value: attribute.value,
              contexts,
              ...NAMED[name],
            },
          }));
        });
      },
    };

    /** An element this template does not place: only an input no place
     *  changes, written as what it takes unset, can go (`placeless`). */
    function reportPlaceless(element) {
      const name = contextualElementOf(element);
      const placeless =
        name === null ? undefined : ELEMENT_CONTEXTS[name]?.placeless;
      if (placeless === undefined) return;
      const attributes = Object.entries(placeless)
        .map(([input, unset]) => {
          const attribute = staticAttribute(element, input);
          return attribute?.value === unset ? attribute : null;
        })
        .filter((attribute) => attribute !== null);
      if (attributes.length === 0) return;
      reportTogether(context, services, text, attributes, (attribute) => ({
        messageId: 'redundantEverywhere',
        data: {
          input: attribute.name,
          value: attribute.value,
          ...NAMED[name],
        },
      }));
    }

    /** A control in a bar written to another size than the bar's rung;
     *  reported, never fixed: deleting it changes what is drawn. */
    function reportOffRung(name, element, place) {
      const off = offRung(ROOT, button, name, element, place.standing);
      if (off === null) return;
      context.report({
        loc: services.convertNodeSourceSpanToLoc(off.attribute.sourceSpan),
        messageId: 'offRung',
        data: {
          value: off.attribute.value,
          rung: off.rung,
          context: off.context,
          ...NAMED[name],
        },
      });
    }

    /** A button, a switch or a picker where it is not drawn, with what
     *  stands there instead; reported, never fixed. */
    function reportMisplaced(name, element, place) {
      for (const { context: where, instead } of misplacedContexts(
        ROOT,
        name,
        place.standing,
      )) {
        context.report({
          loc: services.convertNodeSourceSpanToLoc(element.startSourceSpan),
          messageId: 'notDrawnHere',
          data: { ...NAMED[name], context: where, instead },
        });
      }
    }
  },
};
