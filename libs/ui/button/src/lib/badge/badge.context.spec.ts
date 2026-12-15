import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  UI_CONTEXTS,
  UI_CONTEXT_RESETS_STYLES,
  UI_DEFAULT_ENVIRONMENT,
  UiBackdropDirective,
  UiBadgeProminenceDirective,
  provideUiLooks,
  type UiContext,
} from '@creativo/ui/environment';
import {
  UiContextStage,
  renderInEachContext,
} from '@creativo/ui/environment/testing';
import { UiBadge } from './badge';
import {
  BADGE_LOOKS,
  resolveBadgeLook,
  type BadgeInputs,
  type BadgeLook,
} from './badge.context';

/*
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 3.4, § 5.3): the
 * badge rendered once in every context, read back from the attributes the
 * stylesheet keys on. Each cell is checked against the table itself, so the
 * table and the element cannot drift apart.
 */

/** What the stylesheet reads off a badge. */
function stamped(badge: HTMLElement) {
  return {
    context: badge.dataset['uiContext'],
    prominence: badge.dataset['prominence'],
    tone: badge.dataset['tone'],
    onMedia: badge.hasAttribute('data-on-media'),
  };
}

/** The look `look` says a badge takes, as the attributes say it. */
function expected(context: UiContext, look: BadgeLook, corner: boolean) {
  return {
    context,
    prominence: corner ? look.cornerProminence : look.prominence,
    tone: corner ? look.cornerTone : look.tone,
    onMedia: false,
  };
}

describe('uiBadge · where it stands', () => {
  it('takes the table’s look in every context with nothing written, and says where it stands', () => {
    const matrix = renderInEachContext({
      template: '<span uiBadge>3</span>',
      imports: [UiBadge],
    });

    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual(
        expected(context, BADGE_LOOKS[context], false),
      );
    }
  });

  it('keeps the neutral capsule in content and on a card, is the accent’s capsule as a row’s count, and quiet words in a menu', () => {
    const matrix = renderInEachContext({
      template: '<span uiBadge>3</span>',
      imports: [UiBadge],
      contexts: ['content', 'card', 'listRow', 'menu'],
    });

    expect(stamped(matrix.at('content'))).toMatchObject({
      prominence: 'standard',
      tone: 'neutral',
    });
    expect(stamped(matrix.at('card'))).toMatchObject({
      prominence: 'standard',
      tone: 'neutral',
    });
    expect(stamped(matrix.at('listRow'))).toMatchObject({
      prominence: 'standard',
      tone: 'accent',
    });
    expect(stamped(matrix.at('menu'))).toMatchObject({
      prominence: 'decreased',
      tone: 'neutral',
    });
  });

  it('never picks a tone that means something: a status is the caller’s', () => {
    for (const context of UI_CONTEXTS) {
      const look = BADGE_LOOKS[context];
      expect(['neutral', 'accent']).toContain(look.tone);
      expect(['neutral', 'accent']).toContain(look.cornerTone);
    }
  });

  it('lets an input written on the badge win everywhere', () => {
    const matrix = renderInEachContext({
      template:
        '<span uiBadge uiTone="destructive" uiProminence="increased">2</span>',
      imports: [UiBadge],
    });

    for (const context of matrix.contexts) {
      expect(stamped(matrix.at(context))).toEqual({
        context,
        prominence: 'increased',
        tone: 'destructive',
        onMedia: false,
      });
    }
  });

  it('takes a prominence set around it over the table, its own over that, and a menu, an alert and the tab bar reset it', () => {
    const around = renderInEachContext({
      template:
        '<div uiBadgeProminence="increased"><span uiBadge>3</span></div>',
      imports: [UiBadge, UiBadgeProminenceDirective],
      select: '.ui-badge',
    });
    for (const context of around.contexts) {
      expect(stamped(around.at(context)).prominence).toBe('increased');
    }

    const own = renderInEachContext({
      template:
        '<div uiBadgeProminence="increased"><span uiBadge uiProminence="decreased">3</span></div>',
      imports: [UiBadge, UiBadgeProminenceDirective],
      select: '.ui-badge',
    });
    for (const context of own.contexts) {
      expect(stamped(own.at(context)).prominence).toBe('decreased');
    }

    // Set above the container: the ones that reset draw their own.
    const host = Component({
      selector: 'ui-test-reset',
      template: UI_CONTEXTS.map(
        (context) =>
          `<div uiBadgeProminence="increased"><ui-context-stage uiContext="${context}"><span uiBadge data-cell="${context}">3</span></ui-context-stage></div>`,
      ).join(''),
      imports: [UiBadge, UiBadgeProminenceDirective, UiContextStage],
    })(class {});
    const fixture = TestBed.createComponent<unknown>(host);
    fixture.detectChanges();
    for (const context of UI_CONTEXTS) {
      const badge = (fixture.nativeElement as HTMLElement).querySelector(
        `[data-cell="${context}"]`,
      ) as HTMLElement;
      expect(stamped(badge).prominence).toBe(
        UI_CONTEXT_RESETS_STYLES[context]
          ? BADGE_LOOKS[context].prominence
          : 'increased',
      );
    }
  });

  it('draws the count on a control’s corner as the solid accent count in every context, whatever is set around it', () => {
    const matrix = renderInEachContext({
      template:
        '<div uiBadgeProminence="decreased"><span uiBadge uiCorner>2</span></div>',
      imports: [UiBadge, UiBadgeProminenceDirective],
      select: '.ui-badge',
    });

    for (const context of matrix.contexts) {
      const badge = matrix.at(context);
      expect(stamped(badge)).toEqual(
        expected(context, BADGE_LOOKS[context], true),
      );
      expect(stamped(badge)).toMatchObject({
        prominence: 'increased',
        tone: 'accent',
      });
      expect(badge.hasAttribute('data-corner')).toBe(true);
    }
  });

  it('takes its on-media look from what is behind it: `uiBackdrop="media"` on it or around it', () => {
    const own = renderInEachContext({
      template: '<span uiBadge uiBackdrop="media">12 май</span>',
      imports: [UiBadge, UiBackdropDirective],
    });
    const around = renderInEachContext({
      template: '<span uiBadge>12 май</span>',
      imports: [UiBadge],
      backdrop: 'media',
    });
    const surface = renderInEachContext({
      template: '<span uiBadge>12 май</span>',
      imports: [UiBadge],
      backdrop: 'surface',
    });

    for (const context of UI_CONTEXTS) {
      expect(stamped(own.at(context)).onMedia).toBe(true);
      expect(stamped(around.at(context)).onMedia).toBe(true);
      expect(stamped(surface.at(context)).onMedia).toBe(false);
      // What is behind it changes the paint, not the look it takes.
      expect(stamped(own.at(context))).toMatchObject({
        prominence: BADGE_LOOKS[context].prominence,
        tone: BADGE_LOOKS[context].tone,
      });
    }
  });

  it('takes a theme’s looks over the table, entry by entry', () => {
    const matrix = renderInEachContext({
      template: '<span uiBadge>3</span>',
      imports: [UiBadge],
      providers: [
        provideUiLooks({
          badge: {
            listRow: { prominence: 'increased' },
            tabBar: { cornerTone: 'neutral' },
          },
        }),
      ],
    });

    // The theme's field wins; the table's other fields stay.
    expect(stamped(matrix.at('listRow'))).toMatchObject({
      prominence: 'increased',
      tone: BADGE_LOOKS.listRow.tone,
    });
    for (const context of UI_CONTEXTS.filter((c) => c !== 'listRow')) {
      expect(stamped(matrix.at(context))).toEqual(
        expected(context, BADGE_LOOKS[context], false),
      );
    }
  });
});

describe('resolveBadgeLook', () => {
  const unset: BadgeInputs = {
    prominence: undefined,
    tone: undefined,
    corner: false,
  };

  it('is pure: the same answer twice, and no input changes', () => {
    const inputs = { ...unset };
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      badgeProminence: 'decreased',
    } as const;
    const look = BADGE_LOOKS.listRow;
    const once = resolveBadgeLook(inputs, environment, look);
    expect(resolveBadgeLook(inputs, environment, look)).toEqual(once);
    expect(inputs).toEqual(unset);
    expect(environment).toEqual({
      ...UI_DEFAULT_ENVIRONMENT,
      badgeProminence: 'decreased',
    });
    expect(once).toEqual({
      prominence: 'decreased',
      tone: 'accent',
      onMedia: false,
    });
  });

  it('the corner keeps its own look, and its own input over that', () => {
    const environment = {
      ...UI_DEFAULT_ENVIRONMENT,
      backdrop: 'media',
      badgeProminence: 'decreased',
    } as const;
    expect(
      resolveBadgeLook(
        { ...unset, corner: true },
        environment,
        BADGE_LOOKS.content,
      ),
    ).toEqual({ prominence: 'increased', tone: 'accent', onMedia: true });
    expect(
      resolveBadgeLook(
        { prominence: 'standard', tone: 'neutral', corner: true },
        environment,
        BADGE_LOOKS.content,
      ),
    ).toEqual({ prominence: 'standard', tone: 'neutral', onMedia: true });
  });
});
