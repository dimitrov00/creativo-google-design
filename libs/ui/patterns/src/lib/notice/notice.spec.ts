import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, type Provider, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UI_DEFAULT_WORDS, provideUiWords } from '@creativo/ui/environment';
import { UiNotice, type UiNoticeAnnounce, type UiNoticeTone } from './notice';

const css = readFileSync(resolve(__dirname, 'notice.css'), 'utf8');

@Component({
  imports: [UiNotice],
  template: `
    <ui-notice
      [uiTone]="tone()"
      [uiIcon]="icon()"
      [uiAnnounce]="announce()"
      [uiDismissible]="dismissible()"
      uiLabel="Закачена бележка"
      data-testid="notice"
      (uiDismiss)="dismissals = dismissals + 1"
    >
      @if (titled()) {
        <h3 uiNoticeTitle tabindex="-1" [attr.id]="titleId()">
          Онлайн записването е спряно
        </h3>
      }
      <p>до 12.10 · 3 неявявания за 60 дни</p>
      @if (retry()) {
        <button uiNoticeActions type="button" (click)="retries = retries + 1">
          Опитай пак
        </button>
      }
    </ui-notice>
  `,
})
class Host {
  readonly tone = signal<UiNoticeTone>('warning');
  readonly icon = signal<'loyalty.freeze' | null>('loyalty.freeze');
  readonly announce = signal<UiNoticeAnnounce>('off');
  readonly titled = signal(true);
  readonly titleId = signal<string | null>(null);
  readonly retry = signal(false);
  readonly dismissible = signal(false);
  retries = 0;
  dismissals = 0;
}

function render(providers: Provider[] = []) {
  TestBed.configureTestingModule({
    imports: [Host],
    providers,
    errorOnUnknownElements: true,
    errorOnUnknownProperties: true,
  });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const notice = fixture.nativeElement.querySelector(
    '[data-testid="notice"]',
  ) as HTMLElement;
  const settle = () => {
    fixture.detectChanges();
    fixture.detectChanges();
  };
  settle();
  return { fixture, notice, settle };
}

describe('UiNotice', () => {
  it('is a standing note named by its title, the tone on its host', () => {
    const { notice } = render();
    expect(notice.classList.contains('ui-notice')).toBe(true);
    expect(notice.getAttribute('role')).toBe('note');
    expect(notice.dataset['tone']).toBe('warning');
    const title = notice.querySelector('[uiNoticeTitle]') as HTMLElement;
    expect(title.id).toMatch(/^ui-notice-title-\d+$/);
    expect(notice.getAttribute('aria-labelledby')).toBe(title.id);
    // The title names it; the fallback label would say it twice.
    expect(notice.getAttribute('aria-label')).toBeNull();
  });

  it('keeps a title id the consumer already gave', () => {
    const { fixture, notice, settle } = render();
    fixture.componentInstance.titled.set(false);
    settle();
    fixture.componentInstance.titleId.set('pause-title');
    fixture.componentInstance.titled.set(true);
    settle();
    expect(notice.getAttribute('aria-labelledby')).toBe('pause-title');
  });

  it('is named by its label when compact — no title — and re-points when a title arrives', () => {
    const { fixture, notice, settle } = render();
    fixture.componentInstance.titled.set(false);
    settle();
    expect(notice.getAttribute('aria-labelledby')).toBeNull();
    expect(notice.getAttribute('aria-label')).toBe('Закачена бележка');
    fixture.componentInstance.titled.set(true);
    settle();
    expect(notice.getAttribute('aria-labelledby')).toMatch(/^ui-notice-title-/);
    expect(notice.getAttribute('aria-label')).toBeNull();
  });

  it('speaks only when asked: a status politely, a refusal as an alert', () => {
    const { fixture, notice } = render();
    fixture.componentInstance.announce.set('polite');
    fixture.detectChanges();
    expect(notice.getAttribute('role')).toBe('status');
    fixture.componentInstance.announce.set('assertive');
    fixture.detectChanges();
    expect(notice.getAttribute('role')).toBe('alert');
  });

  it('leads with the glyph the consumer names, as decoration', () => {
    const { notice } = render();
    const glyph = notice.querySelector('ui-icon.ui-notice__glyph');
    expect(glyph?.getAttribute('data-name')).toBe('loyalty.freeze');
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
  });

  // One vocabulary: a warning and a refusal are never a wash alone.
  it('gives a warning and a refusal their own mark when none is named, and a fact none', () => {
    const { fixture, notice } = render();
    const glyphName = () =>
      notice
        .querySelector('ui-icon.ui-notice__glyph')
        ?.getAttribute('data-name') ?? null;
    fixture.componentInstance.icon.set(null);
    fixture.detectChanges();
    expect(glyphName()).toBe('notice.warning');

    fixture.componentInstance.tone.set('destructive');
    fixture.detectChanges();
    expect(glyphName()).toBe('notice.refusal');

    for (const tone of ['neutral', 'accent'] as const) {
      fixture.componentInstance.tone.set(tone);
      fixture.detectChanges();
      expect(glyphName()).toBeNull();
    }
  });

  it('projects the title, the facts and the actions into their places', () => {
    const { fixture, notice } = render();
    fixture.componentInstance.retry.set(true);
    fixture.detectChanges();
    const content = notice.querySelector('.ui-notice__content') as HTMLElement;
    expect(content.firstElementChild?.hasAttribute('uiNoticeTitle')).toBe(true);
    expect(
      notice.querySelector('.ui-notice__facts > p')?.textContent?.trim(),
    ).toBe('до 12.10 · 3 неявявания за 60 дни');
    const retry = notice.querySelector(
      '.ui-notice__actions > button',
    ) as HTMLButtonElement;
    retry.click();
    expect(fixture.componentInstance.retries).toBe(1);
  });

  it('draws no ✕ unless its caller asks for one', () => {
    const { notice } = render();
    expect(notice.querySelector('.ui-notice__dismiss')).toBeNull();
  });

  // ≙ a TipView's close button: the notice says it was dismissed, and its
  // caller decides — the notice never hides itself.
  it('draws a quiet ✕ when dismissible, says so when pressed, and stays', () => {
    const { fixture, notice } = render();
    fixture.componentInstance.dismissible.set(true);
    fixture.detectChanges();
    const dismiss = notice.querySelector(
      ':scope > .ui-notice__dismiss',
    ) as HTMLButtonElement;
    expect(dismiss.tagName).toBe('BUTTON');
    expect(dismiss.type).toBe('button');
    // The plain small button (36 shown, 44 answered), the close role's
    // own, its glyph alone and its name the design system's word.
    expect(dismiss.dataset).toMatchObject({
      buttonStyle: 'plain',
      controlSize: 'small',
      role: 'close',
    });
    expect(dismiss.hasAttribute('data-icon-only')).toBe(true);
    expect(dismiss.querySelector('ui-icon')?.getAttribute('data-name')).toBe(
      'role.close',
    );
    expect(dismiss.textContent?.trim()).toBe(UI_DEFAULT_WORDS.dismiss);
    // The notice's own control comes after its content, trailing.
    expect(notice.lastElementChild).toBe(dismiss);

    dismiss.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.dismissals).toBe(1);
    expect(notice.isConnected).toBe(true);
    expect(notice.querySelector('.ui-notice__dismiss')).toBe(dismiss);
  });

  it('names its ✕ in the app’s words', () => {
    const { fixture, notice } = render([provideUiWords({ dismiss: 'Скрий' })]);
    fixture.componentInstance.dismissible.set(true);
    fixture.detectChanges();
    expect(
      notice.querySelector('.ui-notice__dismiss')?.textContent?.trim(),
    ).toBe('Скрий');
  });

  it('stamps every tone', () => {
    const { fixture, notice } = render();
    for (const tone of [
      'neutral',
      'accent',
      'warning',
      'destructive',
    ] as const) {
      fixture.componentInstance.tone.set(tone);
      fixture.detectChanges();
      expect(notice.dataset['tone']).toBe(tone);
    }
  });

  it('washes a tone at the one tint over the elevated surface — never the grey fill — with a foreground title over a secondary description', () => {
    expect(css).toMatch(
      /--ui-notice-ground:\s*color-mix\(\s*in srgb,\s*var\(--ui-notice-tone\) var\(--sys-alpha-tint\),\s*var\(--sys-color-surface-elevated\)\s*\)/,
    );
    // A warning is the sign's amber, never the darker cut made for words.
    const warning =
      /\.ui-notice\[data-tone='warning'\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(warning).toContain('--ui-notice-tone: var(--sys-color-caution)');
    // ONE rule for every mark: a bare glyph in the tone's colour — no disc
    // behind it in any tone.
    const glyph = /\.ui-notice__glyph\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(glyph).toContain('color: var(--ui-notice-tone)');
    expect(css).not.toMatch(/ui-notice__glyph[^{]*\{[^}]*background/);
    const title = /\[uiNoticeTitle\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(title).toContain('color: var(--sys-color-foreground)');
    expect(title).toContain('font-weight: 600');
    // The description: the foreground mixed into the very fill it sits on.
    const facts = /\.ui-notice__facts\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(facts).toMatch(
      /color:\s*color-mix\(\s*in srgb,\s*var\(--sys-color-foreground\) 72%,\s*var\(--ui-notice-ground\)\s*\)/,
    );
  });

  it('reads its neutral fill from a caller’s knob, the segment grey where none is set, and never declares it', () => {
    const own = /\.ui-notice\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(own).toMatch(
      /--ui-notice-ground:\s*var\(\s*--ui-notice-fill,\s*var\(--sys-color-surface-secondary\)\s*\)/,
    );
    expect(own).toMatch(/background:\s*var\(--ui-notice-ground\)/);
    // The knob is read, never set: a caller's value reaches the notice.
    expect(css).not.toMatch(/--ui-notice-fill\s*:/);
  });

  it('centres its ✕ on the title’s line at the trailing corner, in the description’s ink, and never grows the notice', () => {
    const dismiss = /\.ui-notice__dismiss\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    // Centred on the title's line (the leading glyph's, medium) …
    expect(dismiss).toMatch(
      /margin-block:\s*calc\(\s*\(var\(--ui-icon-medium\) - var\(--control-size-small\)\) \/ 2\s*\)/,
    );
    // … its own small glyph's ink on the padding's edge.
    expect(dismiss).toMatch(
      /margin-inline-end:\s*calc\(\s*\(var\(--ui-icon-small\) - var\(--control-size-small\)\) \/ 2\s*\)/,
    );
    // The button's documented ink knob, set to the facts' own ink.
    expect(dismiss).toMatch(
      /--ui-button-ink:\s*color-mix\(\s*in srgb,\s*var\(--sys-color-foreground\) 72%,\s*var\(--ui-notice-ground\)\s*\)/,
    );
  });

  it('stands in no context: SwiftUI has no notice, so no place restyles it', () => {
    const { notice } = render();
    expect(notice.hasAttribute('data-ui-context')).toBe(false);
    expect(css).not.toContain('data-ui-context');
  });
});
