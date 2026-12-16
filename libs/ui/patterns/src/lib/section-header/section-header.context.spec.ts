import {
  UI_CONTEXTS,
  UI_DEFAULT_ENVIRONMENT,
  UiBackdropDirective,
  UiHeaderProminenceDirective,
  provideUiLooks,
} from '@creativo/ui/environment';
import { renderInEachContext } from '@creativo/ui/environment/testing';
import { UiSectionHeader } from './section-header';
import {
  SECTION_HEADER_LOOKS,
  resolveSectionHeaderLook,
} from './section-header.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.9): the
 * heading rendered once in every context, read back from the attributes the
 * stylesheet keys on, and checked against the table itself. (A sheet's body
 * says `standard` for its headings: `[uiHeaderProminence]` around stands in
 * for it here, as the sheets live in a library above this one; their own
 * environment specs hold what they provide.)
 */

const HEADING =
  '<ui-section-header><h2 uiTitle>Посещения</h2><span uiSectionDetail>9</span></ui-section-header>';

/** What the stylesheet reads off a heading. */
function stamped(header: HTMLElement) {
  return {
    context: header.dataset['uiContext'],
    headerProminence: header.dataset['headerProminence'] ?? null,
    onMedia: header.hasAttribute('data-on-media'),
  };
}

describe('ui-section-header · where it stands', () => {
  it('takes the table’s voice in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: HEADING,
      imports: [UiSectionHeader],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        headerProminence: SECTION_HEADER_LOOKS[context].headerProminence,
        onMedia: false,
      });
      // Where it stands, and what it gives its action: two attributes.
      expect(matrix.at(context).dataset['uiProvides']).toBe('sectionHeader');
    }
  });

  it('keeps the landing trio wherever it stands with nothing set around it, except in a form: there it is the list label', () => {
    const matrix = renderInEachContext({
      template: HEADING,
      imports: [UiSectionHeader],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context)).headerProminence).toBe(
        context === 'form' ? 'standard' : null,
      );
    }
  });

  it('in a form, gives way to a voice set around it and to its own input', () => {
    const around = renderInEachContext({
      template: `<div uiHeaderProminence="increased">${HEADING}</div>`,
      imports: [UiSectionHeader, UiHeaderProminenceDirective],
      select: 'ui-section-header',
      contexts: ['form'],
    });
    const own = renderInEachContext({
      template:
        '<ui-section-header uiHeaderProminence="increased"><h2 uiTitle>Снимки</h2></ui-section-header>',
      imports: [UiSectionHeader],
      contexts: ['form'],
    });

    expect(stamped(around.at('form')).headerProminence).toBe('increased');
    expect(stamped(own.at('form')).headerProminence).toBe('increased');
  });

  it('speaks as a container above it says (a sheet’s body), and as its own input says over that', () => {
    const sheet = renderInEachContext({
      template: `<div uiHeaderProminence="standard">${HEADING}</div>`,
      imports: [UiSectionHeader, UiHeaderProminenceDirective],
      select: 'ui-section-header',
    });
    const own = renderInEachContext({
      template:
        '<div uiHeaderProminence="standard"><ui-section-header uiHeaderProminence="increased"><h2 uiTitle>Снимки</h2></ui-section-header></div>',
      imports: [UiSectionHeader, UiHeaderProminenceDirective],
      select: 'ui-section-header',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(sheet.at(context)).headerProminence).toBe('standard');
      expect(stamped(own.at(context)).headerProminence).toBe('increased');
      // The module heading's glyph slot and pin follow what it resolved.
      expect(sheet.at(context).hasAttribute('data-pinned')).toBe(false);
    }
  });

  it('takes the on-media words from what is behind it: `uiBackdrop="media"` on it or around it', () => {
    const own = renderInEachContext({
      template:
        '<ui-section-header uiBackdrop="media"><h2 uiTitle>Курсове</h2></ui-section-header>',
      imports: [UiSectionHeader, UiBackdropDirective],
    });
    const around = renderInEachContext({
      template: HEADING,
      imports: [UiSectionHeader],
      backdrop: 'media',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context)).onMedia).toBe(true);
      expect(stamped(around.at(context)).onMedia).toBe(true);
      // What is behind it changes the ink, not the voice.
      expect(stamped(own.at(context)).headerProminence).toBe(
        SECTION_HEADER_LOOKS[context].headerProminence,
      );
    }
  });

  it('takes a theme’s looks over the table', () => {
    const matrix = renderInEachContext({
      template: HEADING,
      imports: [UiSectionHeader],
      providers: [
        provideUiLooks({
          sectionHeader: {
            card: { headerProminence: 'increased' },
            menu: { headerProminence: 'standard' },
          },
        }),
      ],
    });

    expect(stamped(matrix.at('card')).headerProminence).toBe('increased');
    expect(stamped(matrix.at('menu')).headerProminence).toBe('standard');
    for (const context of UI_CONTEXTS.filter(
      (c) => c !== 'card' && c !== 'menu',
    )) {
      expect(stamped(matrix.at(context)).headerProminence).toBe(
        SECTION_HEADER_LOOKS[context].headerProminence,
      );
    }
  });
});

describe('resolveSectionHeaderLook', () => {
  it('is pure, and takes the input, then the environment, then the look', () => {
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      headerProminence: 'standard',
    } as const;
    const once = resolveSectionHeaderLook(
      { headerProminence: undefined },
      environment,
      SECTION_HEADER_LOOKS.content,
    );
    expect(once).toEqual({ headerProminence: 'standard', onMedia: false });
    expect(
      resolveSectionHeaderLook(
        { headerProminence: undefined },
        environment,
        SECTION_HEADER_LOOKS.content,
      ),
    ).toEqual(once);
    expect(environment).toEqual({
      ...UI_DEFAULT_ENVIRONMENT,
      headerProminence: 'standard',
    });
    expect(
      resolveSectionHeaderLook(
        { headerProminence: 'increased' },
        environment,
        SECTION_HEADER_LOOKS.content,
      ),
    ).toEqual({ headerProminence: 'increased', onMedia: false });
    expect(
      resolveSectionHeaderLook(
        { headerProminence: undefined },
        UI_DEFAULT_ENVIRONMENT,
        SECTION_HEADER_LOOKS.content,
      ),
    ).toEqual({ headerProminence: null, onMedia: false });
  });
});
