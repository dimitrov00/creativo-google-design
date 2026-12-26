import {
  UI_CONTEXTS,
  UI_DEFAULT_ENVIRONMENT,
  UiBackdropDirective,
  UiControlSizeDirective,
  provideUiLooks,
} from '@creativo/ui/foundations';
import { renderInEachContext } from '@creativo/ui/foundations/testing';
import { UiAvatar } from './avatar';
import { AVATAR_LOOKS, resolveAvatarLook } from './avatar.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.10): the
 * avatar rendered once in every context, read back from the attributes the
 * stylesheet keys on, and checked against the table itself.
 */

/** What the stylesheet reads off an avatar. */
function stamped(avatar: HTMLElement) {
  return {
    context: avatar.dataset['uiContext'],
    controlSize: avatar.dataset['controlSize'],
    onMedia: avatar.hasAttribute('data-on-media'),
  };
}

describe('ui-avatar · where it stands', () => {
  it('takes the table’s size in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" />',
      imports: [UiAvatar],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        controlSize: AVATAR_LOOKS[context].controlSize,
        onMedia: false,
      });
    }
  });

  it('fills a bar button’s box and a row’s leading column at regular, and a menu’s at small', () => {
    const matrix = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" />',
      imports: [UiAvatar],
      contexts: ['content', 'topBar', 'bottomBar', 'listRow', 'menu'],
    });

    for (const context of [
      'content',
      'topBar',
      'bottomBar',
      'listRow',
    ] as const) {
      expect(stamped(matrix.at(context)).controlSize).toBe('regular');
    }
    expect(stamped(matrix.at('menu')).controlSize).toBe('small');
  });

  it('lets a size written on it win everywhere, and a size set around it win over the table', () => {
    const own = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" uiControlSize="large" />',
      imports: [UiAvatar],
    });
    const around = renderInEachContext({
      template:
        '<div uiControlSize="small"><ui-avatar uiName="Ана Чек" /></div>',
      imports: [UiAvatar, UiControlSizeDirective],
      select: 'ui-avatar',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context)).controlSize).toBe('large');
      expect(stamped(around.at(context)).controlSize).toBe('small');
    }
  });

  it('draws a display tier wherever it stands, over its own control size and anything set around it (Q6)', () => {
    for (const tier of ['tile', 'extraLarge'] as const) {
      const matrix = renderInEachContext({
        template: `<div uiControlSize="small"><ui-avatar uiName="Ана Чек" uiControlSize="large" uiDisplaySize="${tier}" /></div>`,
        imports: [UiAvatar, UiControlSizeDirective],
        select: 'ui-avatar',
      });
      for (const context of UI_CONTEXTS) {
        expect(stamped(matrix.at(context)).controlSize).toBe(tier);
      }
    }
  });

  it('stamps that it stands over media, from what is behind it: `uiBackdrop="media"` on it or around it', () => {
    const own = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" uiBackdrop="media" />',
      imports: [UiAvatar, UiBackdropDirective],
    });
    const around = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" />',
      imports: [UiAvatar],
      backdrop: 'media',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context)).onMedia).toBe(true);
      expect(stamped(around.at(context)).onMedia).toBe(true);
      // What is behind it changes the ink, not the size.
      expect(stamped(own.at(context)).controlSize).toBe(
        AVATAR_LOOKS[context].controlSize,
      );
    }
  });

  it('takes a theme’s looks over the table', () => {
    const matrix = renderInEachContext({
      template: '<ui-avatar uiName="Ана Чек" />',
      imports: [UiAvatar],
      providers: [
        provideUiLooks({ avatar: { listRow: { controlSize: 'large' } } }),
      ],
    });

    expect(stamped(matrix.at('listRow')).controlSize).toBe('large');
    for (const context of UI_CONTEXTS.filter((c) => c !== 'listRow')) {
      expect(stamped(matrix.at(context)).controlSize).toBe(
        AVATAR_LOOKS[context].controlSize,
      );
    }
  });
});

describe('resolveAvatarLook', () => {
  it('is pure, and takes the display tier, the input, the environment, then the look', () => {
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      controlSize: 'large',
    } as const;
    const unset = { controlSize: undefined, displaySize: undefined };
    const once = resolveAvatarLook(unset, environment, AVATAR_LOOKS.menu);
    expect(once).toEqual({ size: 'large', onMedia: false });
    expect(resolveAvatarLook(unset, environment, AVATAR_LOOKS.menu)).toEqual(
      once,
    );
    expect(unset).toEqual({ controlSize: undefined, displaySize: undefined });
    expect(
      resolveAvatarLook(unset, UI_DEFAULT_ENVIRONMENT, AVATAR_LOOKS.menu),
    ).toEqual({ size: 'small', onMedia: false });
    expect(
      resolveAvatarLook(
        { controlSize: 'small', displaySize: 'extraLarge' },
        environment,
        AVATAR_LOOKS.content,
      ),
    ).toEqual({ size: 'extraLarge', onMedia: false });
  });
});
