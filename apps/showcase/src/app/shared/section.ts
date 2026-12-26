import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { anchorOf, listInToc } from './toc';

/**
 * One titled section of a page: a heading that is its own link, an
 * optional line about it ([scAbout]) and the content. It lists itself in
 * the page's «On this page» rail. `sc-demo` is this plus a canvas.
 */
@Component({
  selector: 'sc-section',
  imports: [RouterLink, UiStack],
  template: `
    <section [id]="anchor()" class="sc-section">
      <ui-stack uiSpacing="regular">
        <ui-stack uiSpacing="compact">
          <h2 class="sc-section__title">
            <a
              [routerLink]="[]"
              [fragment]="anchor()"
              queryParamsHandling="preserve"
              class="sc-section__anchor"
              >{{ scTitle() }}</a
            >
          </h2>
          <p class="sc-section__about">
            <ng-content select="[scAbout]" />
          </p>
        </ui-stack>
        <ng-content />
      </ui-stack>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-section {
      /* A jump to the fragment clears the sticky bar. */
      scroll-margin-block-start: calc(var(--sc-top-bar) + 1.5rem);
    }
    .sc-section__title {
      margin: 0;
      font: 700 clamp(1.625rem, 4vw, 2rem) / 1.125
        var(--sys-font-family-display);
      font-variant-numeric: tabular-nums;
    }
    .sc-section__anchor {
      color: inherit;
      text-decoration: none;
    }
    .sc-section__anchor::after {
      content: '#';
      margin-inline-start: 0.4em;
      color: var(--sys-color-tertiary-label);
      opacity: 0;
      transition: opacity var(--sys-motion-duration-instant)
        var(--sys-motion-ease-standard);
    }
    .sc-section__anchor:hover::after,
    .sc-section__anchor:focus-visible::after {
      opacity: 1;
    }
    .sc-section__about {
      margin: 0;
      font: 400 1.0625rem/1.5 var(--sys-font-family-text);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-foreground);
    }
    .sc-section__about:empty {
      display: none;
    }
    .sc-section__about ::ng-deep code {
      font-family: var(--sys-font-family-mono);
      font-size: 0.92em;
      padding: 0.1em 0.35em;
      border-radius: 0.375rem;
      background: var(--sys-color-fill);
      color: var(--sys-color-foreground);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScSection implements OnInit {
  readonly scTitle = input.required<string>();
  /** The fragment, when the title alone would not be a good one. */
  readonly scAnchor = input<string | null>(null);
  /** Its owner lists it in the rail itself (`sc-demo` does). */
  readonly scUnlisted = input(false, { transform: booleanAttribute });

  protected readonly anchor = computed(
    () => this.scAnchor() ?? anchorOf(this.scTitle()),
  );

  private readonly listed = listInToc(this.anchor, this.scTitle);

  ngOnInit(): void {
    if (!this.scUnlisted()) this.listed();
  }
}
