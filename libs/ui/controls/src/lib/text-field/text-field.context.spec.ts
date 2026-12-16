import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import {
  UI_CONTEXTS,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiForm } from '@creativo/ui/patterns';
import { UiTextField } from './text-field';
import { TEXT_FIELD_LOOKS } from './text-field.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.4): the
 * field rendered once in every context, read back from the attributes the
 * stylesheet keys on, each cell checked against the table itself.
 */

function stamped(field: HTMLElement) {
  return {
    context: field.dataset['uiContext'],
    textFieldStyle: field.dataset['textFieldStyle'],
    controlSize: field.dataset['controlSize'],
  };
}

describe('uiTextField · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: '<input uiTextField aria-label="Име" />',
      imports: [UiTextField],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...TEXT_FIELD_LOOKS[context],
      });
    }
  });

  it('keeps the bordered regular field in plain content, and is plain in a form and in a list row', () => {
    const matrix = renderInEachContext({
      template: '<input uiTextField aria-label="Име" />',
      imports: [UiTextField],
      contexts: ['content', 'floatingBar', 'form', 'listRow'],
    });

    expect(stamped(matrix.at('content'))).toMatchObject({
      textFieldStyle: 'roundedBorder',
      controlSize: 'regular',
    });
    expect(stamped(matrix.at('floatingBar')).controlSize).toBe('large');
    expect(stamped(matrix.at('form')).textFieldStyle).toBe('plain');
    expect(stamped(matrix.at('listRow'))).toMatchObject({
      textFieldStyle: 'plain',
      controlSize: 'regular',
    });
  });

  it('is plain inside a real `form[uiForm]`', () => {
    @Component({
      imports: [UiForm, UiTextField],
      template: '<form uiForm><input uiTextField aria-label="Име" /></form>',
    })
    class Host {}
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const field = (fixture.nativeElement as HTMLElement).querySelector(
      'input',
    ) as HTMLElement;

    expect(stamped(field)).toEqual({
      context: 'form',
      textFieldStyle: 'plain',
      controlSize: 'regular',
    });
  });

  it('lets an input written on the field win everywhere', () => {
    const matrix = renderInEachContext({
      template:
        '<input uiTextField uiTextFieldStyle="roundedBorder" uiControlSize="small" aria-label="Име" />',
      imports: [UiTextField],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toMatchObject({
        textFieldStyle: 'roundedBorder',
        controlSize: 'small',
      });
    }
  });

  it('takes a size set around it over the table, and its own over that', () => {
    const around = renderInEachContext({
      template:
        '<div uiControlSize="small"><input uiTextField aria-label="Име" /></div>',
      imports: [UiTextField, UiControlSizeDirective],
      select: 'input',
    });
    const own = renderInEachContext({
      template:
        '<div uiControlSize="small"><input uiTextField uiControlSize="large" aria-label="Име" /></div>',
      imports: [UiTextField, UiControlSizeDirective],
      select: 'input',
    });

    for (const context of around.contexts) {
      expect(stamped(around.at(context)).controlSize).toBe('small');
      expect(stamped(own.at(context)).controlSize).toBe('large');
      // A size set around it leaves the style the table's.
      expect(stamped(around.at(context)).textFieldStyle).toBe(
        TEXT_FIELD_LOOKS[context].textFieldStyle,
      );
    }
  });

  it('takes a theme’s looks over the table, entry by entry', () => {
    const matrix = renderInEachContext({
      template: '<input uiTextField aria-label="Име" />',
      imports: [UiTextField],
      providers: [
        provideUiLooks({
          textField: { listRow: { textFieldStyle: 'roundedBorder' } },
        }),
      ],
    });

    expect(stamped(matrix.at('listRow'))).toEqual({
      context: 'listRow',
      textFieldStyle: 'roundedBorder',
      controlSize: TEXT_FIELD_LOOKS.listRow.controlSize,
    });
    for (const context of UI_CONTEXTS.filter((c) => c !== 'listRow')) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        ...TEXT_FIELD_LOOKS[context],
      });
    }
  });
});
