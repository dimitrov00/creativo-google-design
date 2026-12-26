import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  UiSegmentedControl,
  type UiSegment,
} from '@creativo/ui/selection-and-input';
import { DemoSources } from '@creativo/showcase/catalog/demo-sources.service';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { ScCode } from './code';
import { ScSection } from './section';
import { ScToc, anchorOf, listInToc } from './toc';

/* An icon pill, as every view toggle in the system is: two glyphs a
   developer knows, with the words kept as each segment's name. */
const VIEWS: readonly UiSegment[] = [
  { id: 'preview', label: 'Preview', icon: 'docs.preview', iconOnly: true },
  { id: 'code', label: 'Code', icon: 'docs.code', iconOnly: true },
];

/**
 * Demo section — a titled spec block whose canvas puts the rendered
 * primitives on a Figma-style dot grid. Wide content scrolls INSIDE the
 * canvas (never the page), and `scTone="media"` flips the canvas to the
 * dark media surface for on-media/glass demos. `scCanvasOverflow="visible"`
 * lets content escape the canvas instead — for a page whose demos are never
 * wider than it and hold an anchored popover the scroll box would clip.
 *
 * Every demo offers «Preview | Code». The code is the demo's own markup,
 * read out of the page's template (or, on a page written from a docs file,
 * out of the example's) by `pnpm showcase:code`, so nobody writes a snippet
 * and none can drift; `scCode` overrides it for the rare demo
 * whose markup is not what a reader should copy. The preview is hidden, not
 * destroyed, while the code is read: a demo keeps its state.
 */
@Component({
  selector: 'sc-demo',
  imports: [ScCode, ScSection, UiSegmentedControl],
  template: `
    <sc-section [scTitle]="scTitle()" [scAnchor]="anchor()" scUnlisted>
      <ng-container ngProjectAs="[scAbout]">
        <ng-content select="[scAbout]" />
      </ng-container>
      <div class="sc-demo__frame">
        @if (code() !== null) {
          <div class="sc-demo__bar">
            <ui-segmented-control
              [uiLabel]="scTitle() + ': preview or code'"
              [uiSegments]="views"
              [uiSelectedId]="view()"
              (uiPicked)="view.set($event === 'code' ? 'code' : 'preview')"
            />
          </div>
        }
        <div
          class="sc-demo__canvas"
          data-sc-sample
          [hidden]="view() === 'code'"
          [attr.data-tone]="scTone()"
          [attr.data-canvas-overflow]="
            scCanvasOverflow() === 'visible' ? 'visible' : null
          "
        >
          <ng-content />
        </div>
        @if (view() === 'code') {
          @if (code(); as source) {
            <sc-code [scCode]="source" />
          }
        }
      </div>
    </sc-section>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-demo__frame {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--sys-space-compact);
    }
    /* The switch stands at the trailing end, over the canvas it switches. */
    .sc-demo__bar {
      display: flex;
      justify-content: flex-end;
    }
    .sc-demo__canvas {
      border: 1px solid var(--sys-color-separator);
      border-radius: var(--control-radius-prominent);
      corner-shape: var(--sys-corner-shape);
      padding: var(--sys-space-loose) var(--sys-space-comfortable);
      background-color: var(--sys-color-surface);
      /* Figma-style dot grid, from the ink at whisper strength. */
      background-image: radial-gradient(
        color-mix(in srgb, var(--sys-color-foreground) 9%, transparent) 1px,
        transparent 1px
      );
      background-size: 16px 16px;
      /* Wide demos scroll inside the canvas — the page never overflows. */
      overflow-x: auto;
    }
    .sc-demo__canvas[hidden] {
      display: none;
    }
    /* A canvas that scrolls (overflow-x: auto) clips on both axes, which
       would swallow an anchored popover; a page with nothing wider than the
       canvas lets it escape. */
    .sc-demo__canvas[data-canvas-overflow='visible'] {
      overflow-x: visible;
    }
    .sc-demo__canvas[data-tone='media'] {
      background-color: var(--sys-color-media-canvas);
      background-image: radial-gradient(
        color-mix(in srgb, var(--sys-color-on-media) 14%, transparent) 1px,
        transparent 1px
      );
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScDemo implements OnInit {
  readonly scTitle = input.required<string>();
  /**
   * The fragment, when it is not the title's: a page written from a docs
   * file names each example, and the name outlives a reworded title.
   */
  readonly scAnchor = input<string | null>(null);
  readonly scTone = input<'default' | 'media'>('default');
  /**
   * `scroll` (the default): wide content scrolls inside the canvas.
   * `visible`: nothing is clipped — an anchored popover escapes the canvas.
   */
  readonly scCanvasOverflow = input<'scroll' | 'visible'>('scroll');
  /** Markup to show in place of the demo's own, generated one. */
  readonly scCode = input<string | null>(null);

  protected readonly views = VIEWS;
  protected readonly view = signal<'preview' | 'code'>('preview');
  protected readonly anchor = computed(
    () => this.scAnchor() ?? anchorOf(this.scTitle()),
  );

  private readonly sources = inject(DemoSources);
  private readonly language = inject(SampleLanguage);
  private readonly page = inject(ScToc, { optional: true });

  /** The demo's markup: the override, else what the generator read, with
   *  its words in the language the samples speak. */
  protected readonly code = computed(() => {
    const source =
      this.scCode() ??
      (this.page === null
        ? null
        : this.sources.sourceOf(this.page.route(), this.anchor()));
    return source === null ? null : this.language.inCode(source);
  });

  /** Listed from here, not from the inner section: this constructor runs
   *  in the page's own template order, beside its plain sections. */
  private readonly listed = listInToc(this.anchor, this.scTitle);

  ngOnInit(): void {
    this.listed();
  }
}
