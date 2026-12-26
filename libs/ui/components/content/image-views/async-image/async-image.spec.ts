import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiAsyncImage } from './async-image';

@Component({
  imports: [UiAsyncImage],
  template: `<ui-async-image
    [uiSrc]="src()"
    [uiAlt]="'Fade cut'"
    [uiRatio]="'4 / 5'"
    [uiRing]="true"
  />`,
})
class HostComponent {
  readonly src = signal<string | null>(null);
}

describe('UiAsyncImage', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  const host = (): HTMLElement =>
    fixture.nativeElement.querySelector('ui-async-image');

  it('renders the skeleton placeholder permanently when src is null', () => {
    fixture.detectChanges();
    const el = host();
    expect(el.classList.contains('ui-async-image')).toBe(true);
    expect(el.getAttribute('data-state')).toBe('idle');
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.ui-async-image__skeleton')).not.toBeNull();
  });

  it('writes ratio as an inline style and ring as a data-* attribute', () => {
    fixture.detectChanges();
    const el = host();
    expect(el.style.aspectRatio).toBe('4 / 5');
    expect(el.hasAttribute('data-ring')).toBe(true);
  });

  it('stamps data-state="loaded" once the image loads', async () => {
    fixture.detectChanges();
    fixture.componentInstance.src.set('https://example.com/cut.jpg');
    fixture.detectChanges();
    await fixture.whenStable();
    const img = host().querySelector<HTMLImageElement>(
      '.ui-async-image__image',
    );
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('Fade cut');
    expect(img?.getAttribute('loading')).toBe('lazy');

    img?.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(host().getAttribute('data-state')).toBe('loaded');
  });

  it('stamps data-state="error" and resets to idle when src changes', async () => {
    fixture.detectChanges();
    fixture.componentInstance.src.set('https://example.com/missing.jpg');
    fixture.detectChanges();
    await fixture.whenStable();
    host()
      .querySelector('.ui-async-image__image')
      ?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(host().getAttribute('data-state')).toBe('error');

    fixture.componentInstance.src.set('https://example.com/retry.jpg');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host().getAttribute('data-state')).toBe('idle');
  });
});

describe('async-image.css · the zoom knob', () => {
  const css = readFileSync(resolve(__dirname, 'async-image.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');
  /** The body of the first block opened by exactly `selector`. */
  const body = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`no block «${selector}» in async-image.css`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  it('scales the picture by its knob, none by default, and eases it on the slowest rung', () => {
    expect(body('.ui-async-image')).toContain(
      '--ui-async-image-scale: var(--ui-async-image-zoom, none);',
    );
    const image = body('.ui-async-image__image');
    expect(image).toContain(
      'scale var(--sys-motion-duration-slowest) var(--sys-motion-ease-standard)',
    );
    // Reduced motion drops the whole transition, the zoom's included.
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\) \{ \.ui-async-image__placeholder, \.ui-async-image__image \{ transition: none; \}/,
    );
  });

  it('zooms only where a pointer can hover: a hover’s zoom, never a press’s (R10)', () => {
    // The scale is said once, inside the hover gate: a touch screen, whose
    // `:hover` lingers after a tap and whose press is the state layer's,
    // never sees the picture move.
    expect(css.match(/scale: var\(--ui-async-image-scale\);/g)).toHaveLength(1);
    expect(css).toMatch(
      /@media \(hover: hover\) \{ \.ui-async-image__image \{ scale: var\(--ui-async-image-scale\); \}/,
    );
    expect(body('.ui-async-image__image')).not.toContain('scale: var(');
  });

  it('zooms only the image whose own host carries the knob: a nested image keeps its size', () => {
    // jsdom resolves no registration, so the cascade is read off the sheet.
    // The knob does not inherit: set on a gallery tile's ui-async-image, it
    // never reaches an avatar's or a media card's image inside that tile,
    // whose own host starts again at `none`.
    expect(body('@property --ui-async-image-zoom')).toBe(
      " syntax: '<number> | none'; inherits: false; initial-value: none; ",
    );
    // Every host restates what its picture reads from its OWN knob, so the
    // inherited hand-off is overwritten at each nested host.
    expect(body('.ui-async-image')).toContain(
      '--ui-async-image-scale: var(--ui-async-image-zoom, none);',
    );
    // The picture reads nothing but that hand-off.
    expect(css.match(/var\(--ui-async-image-zoom\b/g)).toHaveLength(1);
  });
});
