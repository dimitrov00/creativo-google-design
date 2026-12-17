import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ServiceCardComponent } from './service-card';

@Component({
  imports: [ServiceCardComponent],
  template: `
    <cr-service-card
      uiServiceId="haircut"
      uiName="Класическо подстригване"
      uiMeta="45 мин · 30 лв."
      [uiCoverUrl]="coverUrl()"
      uiDetailsLabel="Детайли"
      uiBlockedLabel="Не се комбинира"
      [uiSelected]="selected()"
      [uiBlocked]="blocked()"
      [uiCapBlocked]="capBlocked()"
      [uiShowDetails]="showDetails()"
      [uiCaption]="caption()"
      [uiRatio]="ratio()"
      (uiPressed)="presses = presses + 1"
      (uiDetailsPressed)="detailPresses = detailPresses + 1"
    />
  `,
})
class HostComponent {
  readonly selected = signal(false);
  readonly blocked = signal(false);
  readonly capBlocked = signal(false);
  readonly showDetails = signal(true);
  readonly caption = signal<'overlay' | 'below'>('overlay');
  readonly ratio = signal('1 / 1');
  readonly coverUrl = signal<string | null>('/work/modern-cut.jpg');
  presses = 0;
  detailPresses = 0;
}

describe('ServiceCardComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  it('reads in on the shared ui-media-card surface, square and scrimmed', () => {
    const card = host.querySelector('.cr-service-card__select ui-media-card');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('data-radius')).toBe('prominent');
    expect(
      card?.querySelector('ui-async-image')?.getAttribute('style'),
    ).toContain('1 / 1');
    expect(card?.querySelector('[data-overlay="scrim-media"]')).not.toBeNull();
    // Name + meta are the card's own inset caption stack, not local copy.
    expect(
      card?.querySelector('.ui-media-card__caption')?.textContent?.trim(),
    ).toContain('Класическо подстригване');
  });

  it('puts the name and meta BELOW an unscrimmed cover of another ratio when asked', () => {
    fixture.componentInstance.caption.set('below');
    fixture.componentInstance.ratio.set('4 / 3');
    fixture.detectChanges();
    const card = host.querySelector('.cr-service-card__select ui-media-card');
    expect(
      card?.querySelector('ui-async-image')?.getAttribute('style'),
    ).toContain('4 / 3');
    expect(card?.querySelector('[data-overlay="scrim-media"]')).toBeNull();
    expect(
      card?.querySelector('.ui-media-card__caption')?.textContent?.trim(),
    ).toBe('');
    const below = host.querySelector(
      '.cr-service-card__select > .cr-service-card__below',
    );
    expect(below?.textContent).toContain('Класическо подстригване');
    expect(below?.textContent).toContain('45 мин · 30 лв.');
    expect(
      host.querySelector('cr-service-card')?.getAttribute('data-caption'),
    ).toBe('below');
  });

  it('rides the card corner slot for the selection chip and flips it when selected', () => {
    const check = host.querySelector('ui-media-card > .cr-service-card__check');
    expect(check).not.toBeNull();
    expect(check?.hasAttribute('data-selected')).toBe(false);

    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();
    expect(
      host
        .querySelector('.cr-service-card__check')
        ?.hasAttribute('data-selected'),
    ).toBe(true);
    expect(
      host.querySelector('.cr-service-card')?.hasAttribute('data-selected'),
    ).toBe(true);
  });

  it('a selected card shows the check and never a number', () => {
    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();
    // A seat holds a service once: the plain check, no count.
    const check = host.querySelector('.cr-service-card__check');
    expect(check?.querySelector('ui-icon')).not.toBeNull();
    expect(check?.textContent?.trim()).toBe('');
  });

  it('keeps the info pill a SIBLING of the select button (never nested)', () => {
    const select = host.querySelector('.cr-service-card__select');
    const info = host.querySelector('.cr-service-card__info');
    expect(select?.contains(info ?? null)).toBe(false);
    expect(info?.querySelector('.ui-label__title')?.textContent?.trim()).toBe(
      'Детайли',
    );
  });

  it('drops the info pill when the card’s own press opens details', () => {
    fixture.componentInstance.showDetails.set(false);
    fixture.detectChanges();
    // Booking's usage: no second affordance duplicating the card's job, and
    // no aria-pressed either — the press is navigation, not a toggle.
    expect(host.querySelector('.cr-service-card__info')).toBeNull();
    expect(
      host
        .querySelector('.cr-service-card__select')
        ?.hasAttribute('aria-pressed'),
    ).toBe(false);
  });

  it('emits press and details separately, and disables only the select at the cap', () => {
    host.querySelector<HTMLButtonElement>('.cr-service-card__select')?.click();
    host.querySelector<HTMLButtonElement>('.cr-service-card__info')?.click();
    expect(fixture.componentInstance.presses).toBe(1);
    expect(fixture.componentInstance.detailPresses).toBe(1);

    fixture.componentInstance.capBlocked.set(true);
    fixture.detectChanges();
    expect(
      host.querySelector<HTMLButtonElement>('.cr-service-card__select')
        ?.disabled,
    ).toBe(true);
    // Details stay reachable while the card itself is held.
    expect(
      host.querySelector<HTMLButtonElement>('.cr-service-card__info')?.disabled,
    ).toBe(false);
  });

  it('leaves a BLOCKED card fully pressable, muted, with the reason in the ring', () => {
    fixture.componentInstance.blocked.set(true);
    fixture.detectChanges();

    const select = host.querySelector<HTMLButtonElement>(
      '.cr-service-card__select',
    );
    // Blocked is not disabled: the press is how the explanation is reached.
    expect(select?.disabled).toBe(false);
    expect(
      host.querySelector('.cr-service-card')?.hasAttribute('data-blocked'),
    ).toBe(true);
    // The warning CAPSULE is gone: the whole card mutes, and the corner ring
    // that carries the checkmark when selected carries the "does not combine"
    // glyph instead. One slot, three states — the badge used to shout louder
    // than the selection it was qualifying.
    expect(host.querySelector('.cr-service-card__blocked')).toBeNull();
    // The ring is the design system's selection mark (R12): unavailable,
    // holding `nosign`, named with the reason.
    const ring = host.querySelector('.cr-service-card__check');
    expect(ring?.tagName.toLowerCase()).toBe('ui-selection-mark');
    expect(ring?.hasAttribute('data-unavailable')).toBe(true);
    expect(
      ring
        ?.querySelector('.ui-selection-mark__glyph')
        ?.getAttribute('data-name'),
    ).toBe('selection.unavailable');
    expect(ring?.getAttribute('role')).toBe('img');
    expect(ring?.getAttribute('aria-label')).toContain('Не се комбинира');

    select?.click();
    expect(fixture.componentInstance.presses).toBe(1);
    // Its title quiets with it, said on the title: secondary, the muted
    // on-media white over the photo.
    const title = host.querySelector(
      'ui-media-card [uicaption][uifont="callout"]',
    );
    expect(title?.getAttribute('data-foreground-style')).toBe('secondary');
  });

  it('keeps a free card’s title at full ink', () => {
    const title = host.querySelector(
      'ui-media-card [uicaption][uifont="callout"]',
    );
    expect(title?.textContent?.trim()).toBe('Класическо подстригване');
    expect(title?.hasAttribute('data-foreground-style')).toBe(false);
  });

  it('wraps the media card in the card’s own cover, the frame the ring and the scrim are drawn on', () => {
    for (const caption of ['overlay', 'below'] as const) {
      fixture.componentInstance.caption.set(caption);
      fixture.detectChanges();
      const cover = host.querySelector(
        '.cr-service-card__select > .cr-service-card__cover',
      );
      expect(cover?.getAttribute('data-radius')).toBe('prominent');
      expect(cover?.firstElementChild?.tagName.toLowerCase()).toBe(
        'ui-media-card',
      );
      // The words under a below-caption cover stand outside it.
      expect(
        cover?.contains(host.querySelector('.cr-service-card__below')),
      ).toBe(false);
    }
  });

  it('quiets a blocked below-caption card’s name too', () => {
    fixture.componentInstance.caption.set('below');
    fixture.componentInstance.blocked.set(true);
    fixture.detectChanges();
    const name = host.querySelector('.cr-service-card__below > [uitext]');
    expect(name?.getAttribute('data-foreground-style')).toBe('secondary');
  });

  it('draws the info pill as glass over the photo, no material of its own', () => {
    const info = host.querySelector('.cr-service-card__info');
    expect(info?.getAttribute('data-button-style')).toBe('glass');
    expect(info?.hasAttribute('data-on-media')).toBe(true);
    expect(info?.hasAttribute('data-material')).toBe(false);
  });

  it('draws the info pill as themed glass, not on-media, over a service with no photo', () => {
    // The fallback is a light themed fill: the white on-media film would
    // vanish on it.
    fixture.componentInstance.coverUrl.set(null);
    fixture.detectChanges();
    const info = host.querySelector('.cr-service-card__info');
    expect(info?.getAttribute('data-button-style')).toBe('glass');
    expect(info?.hasAttribute('data-on-media')).toBe(false);
  });

  it('gives the cover fallback its glyph in secondary ink, sized by the knob on the card’s own element', () => {
    const glyph = host.querySelector('.cr-service-card__fallback > ui-icon');
    expect(glyph?.getAttribute('data-name')).toBe('service.placeholder');
    expect(glyph?.getAttribute('data-foreground-style')).toBe('secondary');
    expect(glyph?.className).toBe('ui-icon');
    const css = readFileSync(resolve(__dirname, 'service-card.css'), 'utf8');
    expect(css).toMatch(
      /\.cr-service-card__fallback \{[^}]*--ui-icon-size: 2rem;/,
    );
  });

  it('names no design-system element from its sheet', () => {
    const css = readFileSync(
      resolve(__dirname, 'service-card.css'),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/\.ui-|\[ui[a-z]/);
    // The ring of a chosen below-caption card and the blocked scrim are on
    // the card's own cover.
    expect(css).toMatch(
      /\[data-caption='below'\]\[data-selected\]\s+\.cr-service-card__cover \{[^}]*outline: 2px solid var\(--sys-color-accent\);/,
    );
    expect(css).toMatch(
      /\[data-blocked\]\s+\.cr-service-card__cover::before \{[^}]*background: var\(--sys-color-scrim\);/,
    );
    expect(css).toMatch(
      /\[data-blocked\]\s+\.cr-service-card__cover \{[^}]*filter: saturate\(0\.25\);/,
    );
  });
});
