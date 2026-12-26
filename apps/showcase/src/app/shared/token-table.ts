import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { TokenSpecs } from '@creativo/showcase/catalog/token-specs.service';
import type { UiTokenDoc } from '@creativo/showcase/catalog/ui-token-doc';

/** How a token's value is drawn beside its name. */
export type ScTokenPreview =
  'swatch' | 'text' | 'length' | 'corner' | 'shadow' | 'motion' | 'value';

/**
 * A family of tokens as a specification table, the way the HIG closes a
 * foundation: each token's name, a drawing of its value and the value as
 * declared, read from the generated token records so the table cannot
 * state a value the stylesheet does not hold.
 *
 * `swatch` draws a colour in BOTH themes, whichever the page is in;
 * `length` adds the size the browser resolves, which follows the density
 * toggle; `motion` plays the duration, easing or spring on a press.
 */
@Component({
  selector: 'sc-token-table',
  imports: [UiButton, UiLabel],
  templateUrl: './token-table.html',
  styleUrl: './token-table.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScTokenTable {
  /** The token family: `color`, `space`, `motion` … */
  readonly scGroup = input.required<string>();
  readonly scPreview = input<ScTokenPreview>('value');
  /** The table's accessible name. */
  readonly scLabel = input.required<string>();
  /** Keep only tokens whose name contains this (`-duration-`). */
  readonly scOnly = input<string | null>(null);

  protected readonly specs = inject(TokenSpecs);
  private readonly document = inject(DOCUMENT);
  private readonly probe = viewChild<ElementRef<HTMLElement>>('probe');

  protected readonly rows = computed<readonly UiTokenDoc[]>(() => {
    const only = this.scOnly();
    return this.specs
      .groupOf(this.scGroup())
      .filter((token) => only === null || token.name.includes(only));
  });

  /** A column is shown only when some row has something to put in it. */
  protected readonly hasDark = computed(
    () =>
      this.scPreview() !== 'swatch' &&
      this.rows().some((token) => token.dark !== null),
  );
  protected readonly hasDensity = computed(() =>
    this.rows().some((token) => token.compact !== null),
  );

  /** What each length resolves to right now, in pixels. */
  protected readonly resolved = signal<Readonly<Record<string, string>>>({});
  /** The motion rows whose dot is at the far end of its track. */
  protected readonly played = signal<ReadonlySet<string>>(new Set());

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.measure();
      // The density and theme toggles restamp the root: measure again.
      if (typeof MutationObserver !== 'function') return;
      const observer = new MutationObserver(() => this.measure());
      observer.observe(this.document.documentElement, {
        attributes: true,
        attributeFilter: ['data-density', 'data-theme'],
      });
      destroyRef.onDestroy(() => observer.disconnect());
    });
    effect(() => {
      this.rows();
      untracked(() => queueMicrotask(() => this.measure()));
    });
  }

  protected play(name: string): void {
    const next = new Set(this.played());
    if (!next.delete(name)) next.add(name);
    this.played.set(next);
  }

  /** How a motion token is spent on the dot's move. */
  protected transitionOf(token: UiTokenDoc): string {
    const name = `var(${token.name})`;
    if (token.name.includes('-duration-')) {
      return `translate ${name} var(--sys-motion-ease-standard)`;
    }
    if (token.name.includes('-ease-') || token.name.endsWith('-easing')) {
      return `translate var(--sys-motion-duration-slowest) ${name}`;
    }
    return `translate ${name}`;
  }

  /** A length token resolved by the browser, off a hidden probe. */
  private measure(): void {
    const probe = this.probe()?.nativeElement;
    if (probe === undefined || this.scPreview() !== 'length') return;
    const resolved: Record<string, string> = {};
    for (const token of this.rows()) {
      probe.style.inlineSize = `var(${token.name})`;
      const width = probe.getBoundingClientRect().width;
      resolved[token.name] =
        width > 0 ? `${Math.round(width * 100) / 100}px` : '';
    }
    probe.style.inlineSize = '0';
    this.resolved.set(resolved);
  }
}
