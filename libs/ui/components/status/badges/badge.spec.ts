import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  UiBackdropDirective,
  type UiBadgeProminence,
  type UiIconName,
} from '@creativo/ui/foundations';

import {
  contrastRatio,
  parseHex,
  UI_THEMES,
} from '@creativo/ui/foundations/tokens';
import { UiBadge } from './badge';
import { BADGE_LOOKS, type UiBadgeTone } from './badge.context';

@Component({
  imports: [UiBadge],
  template: `<span uiBadge [uiTone]="tone()">New</span>`,
})
class HostComponent {
  readonly tone = signal<UiBadgeTone>('neutral');
}

describe('UiBadge', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  it('defaults to the neutral tone as a data-* attribute', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('span');
    expect(el.classList.contains('ui-badge')).toBe(true);
    expect(el.getAttribute('data-tone')).toBe('neutral');
  });

  it('writes tone as a data-* attribute when changed', async () => {
    fixture.detectChanges();
    fixture.componentInstance.tone.set('destructive');
    fixture.detectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement.querySelector('span');
    expect(el.getAttribute('data-tone')).toBe('destructive');
  });

  it('draws no glyph and no media flag unless asked — the badge it always was', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('span');
    expect(el.querySelector('ui-icon')).toBeNull();
    expect(el.childElementCount).toBe(0);
    expect(el.textContent?.trim()).toBe('New');
    expect(el.hasAttribute('data-on-media')).toBe(false);
  });
});

/** The glyph grammar and the label over media (2026-09-28): what is
 *  behind it, said on it or around it (`uiBackdrop`). */
@Component({
  imports: [UiBadge, UiBackdropDirective],
  template: `
    <span
      uiBadge
      data-testid="badge"
      uiTone="accent"
      [uiIcon]="icon()"
      [uiBackdrop]="onMedia() ? 'media' : undefined"
      >Злато</span
    >
  `,
})
class GlyphHost {
  readonly icon = signal<UiIconName | null>('loyalty.tier');
  readonly onMedia = signal(false);
}

describe('UiBadge · glyph and media', () => {
  let fixture: ComponentFixture<GlyphHost>;
  const badge = (): HTMLElement =>
    fixture.nativeElement.querySelector('[data-testid="badge"]');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GlyphHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    fixture = TestBed.createComponent(GlyphHost);
    fixture.detectChanges();
  });

  it('leads with a decorative glyph that rides the caption size', () => {
    const glyph = badge().firstElementChild as HTMLElement;
    expect(glyph.tagName).toBe('UI-ICON');
    expect(glyph.classList.contains('ui-badge__glyph')).toBe(true);
    expect(glyph.getAttribute('data-name')).toBe('loyalty.tier');
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
    // Unscaled: 1em of the caption face, never a ladder rung of its own.
    expect(glyph.hasAttribute('data-scale')).toBe(false);
    expect(badge().textContent?.trim()).toBe('Злато');

    fixture.componentInstance.icon.set(null);
    fixture.detectChanges();
    expect(badge().querySelector('ui-icon')).toBeNull();
  });

  it('stamps data-on-media for a label over media, from what is behind it', () => {
    expect(badge().hasAttribute('data-on-media')).toBe(false);
    fixture.componentInstance.onMedia.set(true);
    fixture.detectChanges();
    expect(badge().getAttribute('data-on-media')).toBe('');
  });
});

/*
 * OVER A PRESSABLE SURFACE'S LAYER (owner, 2026-12-11: «Yes, solid
 * capsules»): the capsule says on itself that it stands over the hover and
 * press layer — a solid green, amber or red one, from its own resolved
 * look — and the shared grammar lifts what carries the stamp
 * (modifiers.css), naming no element.
 */
@Component({
  imports: [UiBadge],
  template: `<span
    uiBadge
    data-testid="badge"
    [uiTone]="tone()"
    [uiProminence]="prominence()"
    >3</span
  >`,
})
class LayerHost {
  readonly tone = signal<UiBadgeTone>('neutral');
  readonly prominence = signal<UiBadgeProminence | undefined>(undefined);
}

describe('UiBadge · over the state layer', () => {
  it('stamps data-over-state-layer exactly on a solid success, warning or destructive capsule', async () => {
    await TestBed.configureTestingModule({
      imports: [LayerHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(LayerHost);
    const badge = (): HTMLElement =>
      fixture.nativeElement.querySelector('[data-testid="badge"]');
    const tones: readonly UiBadgeTone[] = [
      'neutral',
      'accent',
      'success',
      'warning',
      'destructive',
    ];
    const prominences: readonly (UiBadgeProminence | undefined)[] = [
      undefined,
      'decreased',
      'standard',
      'increased',
    ];
    for (const tone of tones) {
      for (const prominence of prominences) {
        fixture.componentInstance.tone.set(tone);
        fixture.componentInstance.prominence.set(prominence);
        fixture.detectChanges();
        const lifted =
          prominence === 'increased' &&
          (tone === 'success' || tone === 'warning' || tone === 'destructive');
        expect(
          badge().getAttribute('data-over-state-layer'),
          `${tone} · ${prominence ?? 'unset'}`,
        ).toBe(lifted ? '' : null);
        // The stamp follows the look it is drawn with.
        expect(badge().getAttribute('data-tone')).toBe(tone);
      }
    }
  });
});

/*
 * THE FACES, READ FROM THE STYLESHEET. jsdom resolves no `color-mix`, so the
 * wash is held where it is written — and where its token is.
 */
describe('badge.css', () => {
  function stylesheet(path: string): string {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the DS's own stylesheets.
    return readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
  }

  const css = stylesheet(resolve(__dirname, 'badge.css'));
  const tokens = stylesheet(
    resolve(__dirname, '../../../support/tokens/tokens.css'),
  );

  /** One rule's declarations, found by its exact (whitespace-folded) selector. */
  function rule(selector: string): Map<string, string> {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // eslint-disable-next-line security/detect-non-literal-regexp -- an escaped selector from this spec, over the DS's own stylesheet.
    const match = new RegExp(
      `(?:^|[{};])\\s*${escaped}\\s*\\{([^{}]*)\\}`,
    ).exec(css);
    if (!match) throw new Error(`no rule «${selector}» in badge.css`);
    const found = new Map<string, string>();
    for (const declaration of (match[1] as string).split(';')) {
      const colon = declaration.indexOf(':');
      if (colon < 0) continue;
      found.set(
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim(),
      );
    }
    return found;
  }

  it('sizes its glyph by its own caption, so a row’s slot never reaches into the capsule', () => {
    expect(rule('.ui-badge').get('--ui-icon-size')).toBe('1em');
  });

  it('washes every tone with the one tint token, still 14% — pixel-identical', () => {
    expect(tokens).toContain('--sys-alpha-tint: 14%;');
    expect(css).not.toMatch(/\b14%/);
    for (const tone of ['accent', 'success', 'warning', 'destructive']) {
      expect(
        rule(`.ui-badge[data-tone='${tone}']`).get('--ui-badge-tint'),
      ).toBe(
        `color-mix(in srgb, var(--sys-color-${tone}) var(--sys-alpha-tint), transparent)`,
      );
    }
  });

  /*
   * THE ACCENT LAW (2026-09-29): one orange; colour is a shape, words are
   * ink. The accent capsule's words are the primary ink on its wash, its
   * glyph is the main accent, and its solid face is the primary fill.
   */
  const ACCENT_GLYPH =
    ".ui-badge[data-tone='accent']:not([data-on-media]):not([data-prominence='increased']) .ui-badge__glyph";

  it('prints the accent tone’s words in the primary ink, on the accent’s wash', () => {
    const accent = rule(".ui-badge[data-tone='accent']");
    expect(accent.get('--ui-badge-ink')).toBe('var(--sys-color-foreground)');
    expect(accent.get('--ui-badge-tint')).toBe(
      'color-mix(in srgb, var(--sys-color-accent) var(--sys-alpha-tint), transparent)',
    );
    // No cut of the accent is mixed anywhere: there is one orange.
    expect(css).not.toMatch(/var\(--sys-color-accent\) 60%/);
    expect(css).not.toContain('--sys-color-accent-label');
  });

  it('keeps the other three tones on their own ink recipe, the tone at the one strength token, still 60% — pixel-identical at rest', () => {
    // The strength is a token so the shared hover/press grammar can lower
    // it while a capsule's surface wears the layer (owner, 2026-12-11:
    // «Yes, capsules too»; highlighted-ink.spec.ts holds the numbers).
    expect(tokens).toContain('--sys-tone-ink-strength: 60%;');
    expect(css).not.toMatch(/\b60%/);
    for (const tone of ['success', 'warning', 'destructive']) {
      const face = rule(`.ui-badge[data-tone='${tone}']`);
      expect(face.get('--ui-badge-ink')).toBe(
        `color-mix(in srgb, var(--sys-color-${tone}) var(--sys-tone-ink-strength), var(--sys-color-foreground))`,
      );
      expect(face.get('--ui-badge-solid')).toBe(`var(--sys-color-${tone})`);
    }
  });

  /*
   * INK ON A SOLID TONE (the `increased` face). The three tones shared the
   * on-accent white, which at caption size cleared AA on the red alone:
   * 4.32:1 / 3.08:1 on the success, 4.24:1 / 2.86:1 on the warning (light /
   * dark). Each reads the ink made for a tone fill now, and the ratios are
   * worked out from the theme files, so a tone that is retuned answers here.
   */
  const ON_SOLID: Readonly<Record<string, string>> = {
    success: '--sys-color-on-success',
    warning: '--sys-color-on-warning',
    destructive: '--sys-color-on-destructive',
  };
  /** The house floor for words: AA's 4.5:1 with a margin (contrast conventions). */
  const HOUSE_FLOOR = 4.6;

  /** One theme's `--sys-color-*` hex literal, read from its own file. */
  function themeHex(theme: string, token: string): string {
    const sheet = stylesheet(
      resolve(__dirname, `../../../support/tokens/theme-${theme}.css`),
    );
    // eslint-disable-next-line security/detect-non-literal-regexp -- a token name from this spec, over the DS's own theme file.
    const match = new RegExp(`${token}: (#[0-9a-fA-F]{6});`).exec(sheet);
    if (!match) throw new Error(`${token} is no hex literal in ${theme}`);
    return match[1] as string;
  }

  it.each(Object.entries(ON_SOLID))(
    'inks the solid %s badge in the tone’s own ink (%s), never the on-accent white',
    (tone, ink) => {
      const face = rule(`.ui-badge[data-tone='${tone}']`);
      expect(face.get('--ui-badge-on-solid')).toBe(`var(${ink})`);
      expect([...face.values()]).not.toContain('var(--sys-color-on-accent)');
    },
  );

  it.each(
    UI_THEMES.flatMap((theme) =>
      Object.entries(ON_SOLID).map(([tone, ink]) => [theme, tone, ink]),
    ),
  )(
    'reads at the house floor or better on the solid fill: %s theme, %s',
    (theme, tone, ink) => {
      const ratio = contrastRatio(
        parseHex(themeHex(theme, ink)),
        parseHex(themeHex(theme, `--sys-color-${tone}`)),
      );
      expect(ratio).toBeGreaterThanOrEqual(HOUSE_FLOOR);
    },
  );

  it('the white it replaced failed on both greens and both ambers: why the ink changed', () => {
    const white = parseHex('#ffffff');
    for (const theme of UI_THEMES) {
      expect(themeHex(theme, '--sys-color-on-accent')).toBe('#ffffff');
      for (const tone of ['success', 'warning']) {
        expect(
          contrastRatio(
            white,
            parseHex(themeHex(theme, `--sys-color-${tone}`)),
          ),
        ).toBeLessThan(4.5);
      }
    }
  });

  it('draws the accent tone’s solid face as the primary fill: a count is ink on ink', () => {
    const accent = rule(".ui-badge[data-tone='accent']");
    expect(accent.get('--ui-badge-solid')).toBe('var(--sys-color-primary)');
    expect(accent.get('--ui-badge-on-solid')).toBe(
      'var(--sys-color-on-primary)',
    );
    const increased = rule(".ui-badge[data-prominence='increased']");
    expect(increased.get('background')).toBe('var(--ui-badge-solid)');
    expect(increased.get('color')).toBe('var(--ui-badge-on-solid)');
    // The white on-accent ink is small text nowhere on the accent tone.
    expect([...accent.values()]).not.toContain('var(--sys-color-on-accent)');
  });

  it('draws the accent tone’s glyph in the main accent, and nowhere else', () => {
    expect(rule(ACCENT_GLYPH).get('color')).toBe('var(--sys-color-accent)');
    // The one rule in the sheet that paints the accent as `color`.
    expect(css.match(/(?<![\w-])color: var\(--sys-color-accent\)/g)).toEqual([
      'color: var(--sys-color-accent)',
    ]);
  });

  it('keeps ONE ink for words and glyph on the media capsule and on the solid face', () => {
    const badge = document.createElement('span');
    badge.className = 'ui-badge';
    badge.dataset['tone'] = 'accent';
    badge.dataset['prominence'] = 'standard';
    const glyph = badge.appendChild(document.createElement('ui-icon'));
    glyph.className = 'ui-icon ui-badge__glyph';
    expect(glyph.matches(ACCENT_GLYPH)).toBe(true);

    badge.dataset['prominence'] = 'decreased';
    expect(glyph.matches(ACCENT_GLYPH)).toBe(true);

    badge.dataset['prominence'] = 'increased';
    expect(glyph.matches(ACCENT_GLYPH)).toBe(false);

    badge.dataset['prominence'] = 'standard';
    badge.dataset['onMedia'] = '';
    expect(glyph.matches(ACCENT_GLYPH)).toBe(false);
    // …and the media capsule's one ink is the near-black of the canvas.
    expect(rule('.ui-badge[data-on-media]').get('--ui-badge-ink')).toBe(
      'var(--sys-color-media-canvas)',
    );

    // Another tone's glyph rides its capsule's ink, as it always did.
    delete badge.dataset['onMedia'];
    badge.dataset['tone'] = 'success';
    expect(glyph.matches(ACCENT_GLYPH)).toBe(false);
  });

  it('turns the standard face into the white media capsule, after every tone', () => {
    const media = rule('.ui-badge[data-on-media]');
    expect(media.get('--ui-badge-tint')).toBe('var(--sys-color-on-media)');
    expect(media.get('--ui-badge-ink')).toBe('var(--sys-color-media-canvas)');
    expect(css.indexOf('.ui-badge[data-on-media] {')).toBeGreaterThan(
      css.indexOf(".ui-badge[data-tone='destructive'] {"),
    );
    expect(
      rule(".ui-badge[data-prominence='decreased'][data-on-media]").get(
        'color',
      ),
    ).toBe('var(--sys-color-on-media-muted)');
  });

  it('lifts a neutral capsule off the secondary surface with the control fill — that grey is its face', () => {
    // The neutral face and the muted card are both surface-secondary: the
    // «Злато» tier vanished there until a feature repainted the tint.
    expect(rule('.ui-badge').get('--ui-badge-tint')).toBe(
      'var(--sys-color-surface-secondary)',
    );
    const cardCss = readFileSync(
      resolve(__dirname, '../../layout-and-organization/cards/card.css'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(cardCss).toMatch(
      /\.ui-card\[data-tone='muted'\] \{ background: var\(--sys-color-surface-secondary\);/,
    );
    // Keyed on the badge's own stamp of what is behind it, never on the
    // card around it: a muted card and a list group's rows alike.
    const onSecondary = rule(
      ".ui-badge[data-backdrop='surfaceSecondary'][data-tone='neutral']",
    );
    expect(onSecondary.get('--ui-badge-tint')).toBe('var(--sys-color-fill)');
    expect(onSecondary.get('--ui-badge-solid')).toBe('var(--sys-color-fill)');
    expect(css).not.toContain('.ui-card');
  });
});

/*
 * ITS WORDS ARE ITS OWN FOREGROUND (client card #4, owner ruling R13; ≙
 * `.badge(_:)`, whose text SwiftUI draws in the badge's own foreground at
 * each `.badgeProminence`). Decided from the code and held here: every
 * face says its words' ink on the badge itself, at a class's weight, and
 * a list row's quiet detail ink — a single type selector's weight — can
 * never repaint them. Only the quiet words of `decreased` answer to the
 * place, through the channel every quiet line reads.
 */
describe('UiBadge · its words are its own foreground', () => {
  function folded(path: string): string {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the DS's own stylesheets.
    return readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\(\s/g, '(')
      .replace(/\s\)/g, ')');
  }
  const badgeCss = folded(resolve(__dirname, 'badge.css'));
  // The row's sheets, in list-row.ts `styleUrls` order: the row, then what
  // its slots hold (the quiet detail's rule is the second's).
  const rowCss = ['list-row.css', 'list-row.slots.css']
    .map((name) =>
      folded(
        resolve(
          __dirname,
          '../../layout-and-organization/lists/list-row',
          name,
        ),
      ),
    )
    .join(' ');
  /** Every innermost rule of a sheet: its selector and its body. */
  const rulesOf = (text: string) =>
    [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
      selector: (match[1] ?? '').trim(),
      body: (match[2] ?? '').trim(),
    }));
  const colorOf = (body: string): string | undefined =>
    /(?:^|;)\s*color:\s*([^;]+)/.exec(body)?.[1]?.trim();

  it('says each prominence’s ink on itself: the tone’s on its tint, the solid face’s own, the quiet line’s', () => {
    const inks = new Map(
      rulesOf(badgeCss)
        .filter((rule) => colorOf(rule.body) !== undefined)
        .map((rule) => [rule.selector, colorOf(rule.body)]),
    );
    expect(inks.get('.ui-badge')).toBe('var(--ui-badge-ink)');
    expect(inks.get(".ui-badge[data-prominence='increased']")).toBe(
      'var(--ui-badge-on-solid)',
    );
    expect(inks.get(".ui-badge[data-prominence='decreased']")).toBe(
      'var(--ui-quiet-ink, var(--sys-color-secondary-label))',
    );
    // Every rule that inks its words names the badge's own class first: a
    // class's weight at the least, (0,1,0).
    for (const selector of inks.keys()) {
      expect(selector.startsWith('.ui-badge')).toBe(true);
    }
  });

  it('is never repainted by a list row’s quiet detail: that ink weighs one type selector', () => {
    const detail = rulesOf(rowCss).filter(
      (rule) =>
        colorOf(rule.body) ===
        'var(--ui-quiet-ink, var(--sys-color-secondary-label))',
    );
    expect(detail.length).toBeGreaterThan(0);
    for (const rule of detail) {
      // All of it inside `:where()` (no weight) but the `:not(svg)` after
      // it, which weighs its argument: one type selector, (0,0,1), under
      // the badge's (0,1,0).
      expect(rule.selector.startsWith(':where(')).toBe(true);
      let depth = 0;
      let end = -1;
      for (let at = ':where'.length; at < rule.selector.length; at++) {
        const char = rule.selector[at];
        if (char === '(') depth++;
        if (char === ')' && --depth === 0) {
          end = at;
          break;
        }
      }
      expect(rule.selector.slice(end + 1)).toBe(':not(svg)');
    }
  });

  it('stands in a row as the accent’s tinted capsule, whose words are the primary ink', () => {
    expect(BADGE_LOOKS.listRow).toMatchObject({
      prominence: 'standard',
      tone: 'accent',
    });
    const accent = new Map(
      rulesOf(badgeCss)
        .filter((rule) => rule.selector === ".ui-badge[data-tone='accent']")
        .flatMap((rule) =>
          rule.body.split(';').map((declaration) => {
            const colon = declaration.indexOf(':');
            return [
              declaration.slice(0, colon).trim(),
              declaration.slice(colon + 1).trim(),
            ] as const;
          }),
        ),
    );
    expect(accent.get('--ui-badge-ink')).toBe('var(--sys-color-foreground)');
  });
});

/*
 * WHAT IS BEHIND IT, read where it stands: the badge stamps the backdrop
 * the environment says (`data-backdrop`), which the secondary-surface rule
 * above keys on. Over media it is `media`, and that rule steps aside.
 */
@Component({
  imports: [UiBadge, UiBackdropDirective],
  template: `
    <div uiBackdrop="surfaceSecondary">
      <span uiBadge class="grey">Злато</span>
    </div>
    <div uiBackdrop="surfaceSecondary">
      <div uiBackdrop="media"><span uiBadge class="photo">Ново</span></div>
    </div>
    <span uiBadge class="bare">Ново</span>
  `,
})
class Grounds {}

describe('UiBadge · what is behind it', () => {
  it('stamps the backdrop it stands on: the surface where nothing says', () => {
    const fixture = TestBed.createComponent(Grounds);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const at = (name: string) =>
      host.querySelector<HTMLElement>(`.${name}`)?.dataset['backdrop'];
    expect(at('grey')).toBe('surfaceSecondary');
    expect(at('photo')).toBe('media');
    expect(at('bare')).toBe('surface');
  });
});
