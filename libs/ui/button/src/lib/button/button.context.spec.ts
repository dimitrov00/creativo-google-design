import {
  UI_CONTEXTS,
  UiBackdropDirective,
  UiButtonStyleDirective,
  UiControlSizeDirective,
  UiTintDirective,
  provideUiLooks,
  type UiContext,
} from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiButton } from './button';
import { BUTTON_LOOKS, type ButtonLook } from './button.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.1): the
 * button rendered once in every context, read back from the attributes the
 * stylesheet keys on. Each cell is checked against the table itself, so the
 * table and the element cannot drift apart.
 */

/** What the stylesheet reads off a button. */
function stamped(button: HTMLElement) {
  return {
    context: button.dataset['uiContext'],
    buttonStyle: button.dataset['buttonStyle'],
    tint: button.dataset['tint'] ?? 'accent',
    controlSize: button.dataset['controlSize'],
    primaryAction: button.hasAttribute('data-primary-action'),
    onMedia: button.hasAttribute('data-on-media'),
  };
}

/** The look `look` says a button takes, as the attributes say it. */
function expected(
  context: UiContext,
  look: ButtonLook,
  primaryAction: boolean,
) {
  return {
    context,
    buttonStyle: primaryAction
      ? look.primaryActionButtonStyle
      : look.buttonStyle,
    tint: primaryAction ? look.primaryActionTint : look.tint,
    controlSize: look.controlSize,
    primaryAction,
    onMedia: false,
  };
}

describe('uiButton · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: '<button type="button" uiButton>Добави</button>',
      imports: [UiButton],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual(
        expected(context, BUTTON_LOOKS[context], false),
      );
    }
  });

  it('keeps the filled capsule in plain content: the house default', () => {
    const matrix = renderInEachContext({
      template: '<button type="button" uiButton>Запази</button>',
      imports: [UiButton],
      contexts: ['content'],
    });

    expect(stamped(matrix.at('content'))).toMatchObject({
      buttonStyle: 'borderedProminent',
      tint: 'accent',
      controlSize: 'regular',
    });
  });

  it('draws the action its place is for with the place’s primary look, marked `uiPrimaryAction`', () => {
    const matrix = renderInEachContext({
      template:
        '<button type="button" uiButton uiPrimaryAction>Запази</button>',
      imports: [UiButton],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual(
        expected(context, BUTTON_LOOKS[context], true),
      );
    }
    // The action bars' primary: filled, accent, large.
    expect(stamped(matrix.at('floatingBar'))).toMatchObject({
      buttonStyle: 'borderedProminent',
      tint: 'accent',
      controlSize: 'large',
    });
  });

  it('counts `uiRole="confirm"` as the primary action, and no other role', () => {
    const confirm = renderInEachContext({
      template:
        '<button type="button" uiButton uiRole="confirm">Готово</button>',
      imports: [UiButton],
    });
    for (const context of confirm.contexts) {
      expect(stamped(confirm.at(context))).toEqual(
        expected(context, BUTTON_LOOKS[context], true),
      );
      expect(confirm.at(context).dataset['role']).toBe('confirm');
    }

    for (const role of ['cancel', 'close', 'destructive']) {
      const other = renderInEachContext({
        template: `<button type="button" uiButton uiRole="${role}">Отказ</button>`,
        imports: [UiButton],
        contexts: ['topBar', 'floatingBar'],
      });
      for (const context of other.contexts) {
        expect(stamped(other.at(context)).primaryAction).toBe(false);
        expect(other.at(context).dataset['role']).toBe(role);
      }
    }
  });

  it('lets an input written on the button win everywhere', () => {
    const matrix = renderInEachContext({
      template:
        '<button type="button" uiButton uiButtonStyle="glass" uiControlSize="small" uiTint="neutral" uiPrimaryAction>Добави</button>',
      imports: [UiButton],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toMatchObject({
        context,
        buttonStyle: 'glass',
        tint: 'neutral',
        controlSize: 'small',
      });
    }
  });

  it('keeps the accent with a style it names, so a named chip stays the chip it was', () => {
    // A top bar’s table brings the neutral tint with ITS style; a caller who
    // names the style gets the accent unless they name a tint too.
    const matrix = renderInEachContext({
      template:
        '<button type="button" uiButton uiButtonStyle="bordered">Филтри</button>',
      imports: [UiButton],
      contexts: ['topBar', 'listRow', 'notice'],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toMatchObject({
        buttonStyle: 'bordered',
        tint: 'accent',
        controlSize: BUTTON_LOOKS[context].controlSize,
      });
    }
  });

  it('takes a style set around it over the table, and its own input over that', () => {
    const around = renderInEachContext({
      template:
        '<div uiButtonStyle="plain" uiControlSize="large" uiTint="neutral"><button type="button" uiButton>Още</button></div>',
      imports: [
        UiButton,
        UiButtonStyleDirective,
        UiControlSizeDirective,
        UiTintDirective,
      ],
      select: 'button',
    });
    for (const context of around.contexts) {
      expect(stamped(around.at(context))).toMatchObject({
        buttonStyle: 'plain',
        tint: 'neutral',
        controlSize: 'large',
      });
    }

    const own = renderInEachContext({
      template:
        '<div uiButtonStyle="plain" uiControlSize="large"><button type="button" uiButton uiButtonStyle="bordered" uiControlSize="small">Още</button></div>',
      imports: [UiButton, UiButtonStyleDirective, UiControlSizeDirective],
      select: 'button',
    });
    for (const context of own.contexts) {
      expect(stamped(own.at(context))).toMatchObject({
        buttonStyle: 'bordered',
        controlSize: 'small',
      });
    }
  });

  it('asks where it stands again under `uiButtonStyle="automatic"` set around it', () => {
    const matrix = renderInEachContext({
      template:
        '<div uiButtonStyle="automatic"><button type="button" uiButton>Още</button></div>',
      imports: [UiButton, UiButtonStyleDirective],
      select: 'button',
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual(
        expected(context, BUTTON_LOOKS[context], false),
      );
    }
  });

  it('takes its on-media look from what is behind it: `uiBackdrop="media"` on it or around it', () => {
    const own = renderInEachContext({
      template:
        '<button type="button" uiButton uiBackdrop="media">Резервирай</button>',
      imports: [UiButton, UiBackdropDirective],
    });
    const around = renderInEachContext({
      template: '<button type="button" uiButton>Резервирай</button>',
      imports: [UiButton],
      backdrop: 'media',
    });
    const surface = renderInEachContext({
      template: '<button type="button" uiButton>Резервирай</button>',
      imports: [UiButton],
      backdrop: 'surface',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context)).onMedia).toBe(true);
      expect(stamped(around.at(context)).onMedia).toBe(true);
      expect(stamped(surface.at(context)).onMedia).toBe(false);
      // What is behind it changes the paint, not the look it takes.
      expect(stamped(own.at(context)).buttonStyle).toBe(
        BUTTON_LOOKS[context].buttonStyle,
      );
    }
  });

  it('takes a theme’s looks over the table, entry by entry', () => {
    const matrix = renderInEachContext({
      template: '<button type="button" uiButton>Още</button>',
      imports: [UiButton],
      providers: [
        provideUiLooks({
          button: {
            topBar: { buttonStyle: 'glass' },
            listRow: { buttonStyle: 'plain', tint: 'accent' },
          },
        }),
      ],
    });

    // The theme's field wins; the table's other fields stay.
    expect(stamped(matrix.at('topBar'))).toMatchObject({
      buttonStyle: 'glass',
      tint: BUTTON_LOOKS.topBar.tint,
      controlSize: BUTTON_LOOKS.topBar.controlSize,
    });
    expect(stamped(matrix.at('listRow'))).toMatchObject({
      buttonStyle: 'plain',
      tint: 'accent',
      controlSize: BUTTON_LOOKS.listRow.controlSize,
    });
    // Every other context is the table's.
    for (const context of UI_CONTEXTS.filter(
      (c) => c !== 'topBar' && c !== 'listRow',
    )) {
      expect(stamped(matrix.at(context))).toEqual(
        expected(context, BUTTON_LOOKS[context], false),
      );
    }
  });

  it('turns its busy ring at the size it resolved, a step down from large', () => {
    const matrix = renderInEachContext({
      template:
        '<button type="button" uiButton [uiLoading]="true">Запази</button>',
      imports: [UiButton],
      contexts: ['content', 'floatingBar', 'listRow', 'alert'],
    });
    const ring = (context: UiContext) =>
      matrix
        .at(context)
        .querySelector('ui-progress-view')
        ?.getAttribute('data-control-size');

    expect(ring('content')).toBe('small');
    expect(ring('listRow')).toBe('small');
    expect(ring('floatingBar')).toBe('regular');
    expect(ring('alert')).toBe('regular');
  });
});
