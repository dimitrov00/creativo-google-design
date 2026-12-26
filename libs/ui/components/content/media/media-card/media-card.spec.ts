import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiBadge } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiContextStage,
  uiEnvironmentAt,
} from '@creativo/ui/foundations/testing';
import { UiSectionHeader } from '@creativo/ui/layout-and-organization';
import { UiMediaCard } from './media-card';

@Component({
  imports: [UiMediaCard],
  template: `
    <ui-media-card
      data-testid="card"
      uiRadius="prominent"
      uiRatio="1 / 1"
      [uiSrc]="src()"
      uiAlt="cover"
    >
      <span uiPlaceholder class="motif">scissors</span>
      <span uiCaption class="name">Classic cut</span>
      <span uiCaption class="meta">from 13 €</span>
      @if (bundle()) {
        <span uiOverlayTrailing class="chip">layers</span>
      }
      <span uiOverlayLeading class="info">i</span>
    </ui-media-card>
  `,
})
class HostComponent {
  src = signal<string | null>('/cover.jpg');
  bundle = signal(true);
}

/** The client card's photo tile: a date capsule projected straight into the caption. */
@Component({
  imports: [UiMediaCard, UiBadge],
  template: `
    <ui-media-card uiRatio="4 / 5" [uiSrc]="null" [uiScrim]="false">
      <span uiBadge uiCaption class="date">7.08</span>
      <span uiCaption class="line">Фейд</span>
    </ui-media-card>
  `,
})
class PhotoTileHost {}

describe('UiMediaCard', () => {
  let fixture: ComponentFixture<HostComponent>;
  let card: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    card = fixture.nativeElement.querySelector('[data-testid="card"]');
  });

  it('stamps the host class, the on-media context and the composed radius', () => {
    expect(card.classList.contains('ui-media-card')).toBe(true);
    expect(card.hasAttribute('data-on-media')).toBe(true);
    // Radius rides the shared uiRadius modifier via hostDirectives.
    expect(card.getAttribute('data-radius')).toBe('prominent');
  });

  it('drives ui-async-image from its own source/ratio inputs', () => {
    const image: HTMLElement | null = card.querySelector('ui-async-image');
    expect(image?.style.aspectRatio).toBe('1 / 1');
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/cover.jpg');
  });

  it('forwards projected placeholder art into the image placeholder slot', () => {
    // The wrapper carries uiPlaceholder so ui-async-image matches it — a
    // bare nested <ng-content select> would never reach the child's slot.
    const placeholder = card.querySelector(
      '.ui-async-image__placeholder > .ui-media-card__placeholder',
    );
    expect(placeholder).not.toBeNull();
    expect(placeholder?.querySelector('.motif')).not.toBeNull();
  });

  it('collects every caption line into the one inset stack, in order', () => {
    const caption = card.querySelector('.ui-media-card__caption');
    expect(
      Array.from(caption?.children ?? []).map((el) => el.className),
    ).toEqual(['name', 'meta']);
  });

  it('renders the media scrim only while a caption is shown', () => {
    expect(card.querySelector('[data-overlay="scrim-media"]')).not.toBeNull();
  });

  it('projects corner accessories as direct children, conditionals included', () => {
    expect(card.querySelector(':scope > .info')).not.toBeNull();
    expect(card.querySelector(':scope > .chip')).not.toBeNull();

    fixture.componentInstance.bundle.set(false);
    fixture.detectChanges();
    expect(card.querySelector('.chip')).toBeNull();
  });
});

describe('media-card.css · the caption, and nothing round the card', () => {
  // jsdom lays nothing out, so the stylesheet is the contract.
  const css = readFileSync(resolve(__dirname, 'media-card.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  it('names no wrapper: the card is never the control, and uiInteractive strips the chrome of the one that is', () => {
    expect(css).not.toMatch(/:has\(/);
    expect(css).not.toMatch(/(^|[\s,(}])(button|a)[\s:,)[{]/);
  });

  it('stacks the caption at the leading edge: a badge hugs its label, never stretching across the tile', () => {
    // The caption is a grid, and a grid item stretches by default: the
    // photo rail's «7.08» ran edge to edge. ≙ VStack(alignment: .leading),
    // said once for the slot, so no rule names what is projected.
    const caption = /\.ui-media-card__caption \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(caption).toContain('justify-items: start;');
    expect(
      /\.ui-media-card__caption > \* \{([^}]*)\}/.exec(css)?.[1] ?? '',
    ).toContain('max-inline-size: 100%;');
    expect(css).not.toMatch(/\.ui-badge/);

    TestBed.configureTestingModule({
      imports: [PhotoTileHost],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    });
    const fixture = TestBed.createComponent(PhotoTileHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const badge = root.querySelector('.date') as HTMLElement;
    expect(badge.classList.contains('ui-badge')).toBe(true);
    expect(badge.hasAttribute('data-on-media')).toBe(true);
    expect(badge.parentElement?.classList).toContain('ui-media-card__caption');
  });

  it('hands its zoom to its own picture, and to no picture nested deeper (A.9, R10)', () => {
    // Registered NOT inheriting, as the image's own knob is: set on one
    // card, it never reaches a card nested inside.
    const registration =
      /@property --ui-media-card-zoom \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(registration).toBe(
      " syntax: '<number> | none'; inherits: false; initial-value: none; ",
    );
    // The host restates its own knob in an inherited name…
    const host = /\.ui-media-card \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(host).toContain(
      '--ui-media-card-scale: var(--ui-media-card-zoom, none);',
    );
    // …that its OWN picture (its part, never `.ui-async-image`) takes as
    // the image's knob; the image gates it to a hover (async-image.css).
    const media = /\.ui-media-card__media \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(media).toContain(
      '--ui-async-image-zoom: var(--ui-media-card-scale, none);',
    );
    expect(css).not.toMatch(/\.ui-async-image/);
    expect(css).not.toMatch(/[\s;{](transform|scale):/);
  });

  it('quiets a secondary line with the white ramp through the quiet-ink channel', () => {
    const caption = /\.ui-media-card__caption \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(caption).toContain(
      '--ui-quiet-ink: var(--sys-color-on-media-muted);',
    );
    // Nothing restyles the foreground modifier by its stamp.
    expect(css).not.toContain('data-foreground-style');
  });
});

/** Everything a card holds, written with nothing on it about the photo. */
@Component({
  imports: [UiMediaCard, UiBadge, UiButton, UiSectionHeader, UiContextStage],
  template: `
    <ui-context-stage uiContext="card">
      <ui-media-card [uiSrc]="null">
        <span uiBadge uiOverlayTrailing data-testid="count">+3</span>
        <button uiButton uiOverlayLeading type="button" data-testid="pick">
          Избери
        </button>
        <ui-section-header uiCaption data-testid="heading">
          <h3 uiTitle>Фейд</h3>
        </ui-section-header>
      </ui-media-card>
      <span uiBadge data-testid="outside">Ново</span>
    </ui-context-stage>
  `,
})
class OnMediaHost {}

describe('UiMediaCard · what it holds stands on its picture (§ 5.3)', () => {
  it('gives its badges, buttons and headings their on-media look, where the card stands', () => {
    TestBed.configureTestingModule({ imports: [OnMediaHost] });
    const fixture = TestBed.createComponent(OnMediaHost);
    fixture.detectChanges();

    const at = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(
        `[data-testid="${id}"]`,
      ) as HTMLElement;
    expect(uiEnvironmentAt(fixture, '[data-testid="count"]')).toMatchObject({
      context: 'card',
      backdrop: 'media',
    });
    for (const id of ['count', 'pick', 'heading']) {
      expect(at(id).hasAttribute('data-on-media')).toBe(true);
      expect(at(id).dataset['uiContext']).toBe('card');
    }
    // Beside the card, not in it: what is behind is the card's surface.
    expect(at('outside').hasAttribute('data-on-media')).toBe(false);
  });
});
