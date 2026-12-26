import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { UiTimeField } from '../../pickers/time-field/time-field';
import { UiUnitField } from './unit-field';
import { VALUE_FIELD_LOOKS } from './unit-field.context';

/*
 * WHERE THEY STAND (docs/designs/contextual-styling.md § 3.4, § 5.4): the
 * two value fields, a row's trailing value, rendered once in every context
 * and read back from the attributes they stamp, each cell checked against
 * their one table.
 */

const FIELDS = [
  {
    name: 'ui-unit-field',
    template: '<ui-unit-field uiUnit="мин" uiLabel="Продължителност" />',
    imports: [UiUnitField],
  },
  {
    name: 'ui-time-field',
    template: '<ui-time-field uiLabel="Начало" />',
    imports: [UiTimeField],
  },
];

function stamped(field: HTMLElement) {
  return {
    context: field.dataset['uiContext'],
    controlSize: field.dataset['controlSize'],
  };
}

describe('value fields · where they stand', () => {
  for (const field of FIELDS) {
    describe(field.name, () => {
      it('takes the table’s rung in every context with nothing written: small as a row’s value', () => {
        const matrix = renderInEachContext({
          template: field.template,
          imports: field.imports,
        });

        expect(matrix.contexts).toEqual(UI_CONTEXTS);
        for (const context of matrix.contexts) {
          expect(stamped(matrix.at(context))).toEqual({
            context,
            ...VALUE_FIELD_LOOKS[context],
          });
        }
        expect(stamped(matrix.at('listRow')).controlSize).toBe('small');
        expect(stamped(matrix.at('content')).controlSize).toBe('regular');
      });

      it('lets its own size win, then one set around it (large read as regular)', () => {
        const own = renderInEachContext({
          template: field.template.replace(' ', ' uiControlSize="regular" '),
          imports: field.imports,
        });
        const around = renderInEachContext({
          template: `<div uiControlSize="large">${field.template}</div>`,
          imports: [...field.imports, UiControlSizeDirective],
          select: field.name,
        });

        for (const context of own.contexts) {
          expect(stamped(own.at(context)).controlSize).toBe('regular');
          expect(stamped(around.at(context)).controlSize).toBe('regular');
        }
      });

      it('takes a theme’s looks over the table', () => {
        const matrix = renderInEachContext({
          template: field.template,
          imports: field.imports,
          providers: [
            provideUiLooks({
              valueField: { listRow: { controlSize: 'regular' } },
            }),
          ],
          contexts: ['listRow', 'form'],
        });

        expect(stamped(matrix.at('listRow')).controlSize).toBe('regular');
        expect(stamped(matrix.at('form')).controlSize).toBe('small');
      });
    });
  }
});
