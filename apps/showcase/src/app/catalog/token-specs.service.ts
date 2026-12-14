import { Injectable, computed, signal } from '@angular/core';
import type { UiTokenDoc } from './ui-token-doc';

/**
 * Every design token with its declared values, generated from the token
 * stylesheets (`tokens.generated.ts`, `pnpm showcase:tokens`) and loaded
 * on demand: only the Foundations pages read it.
 */
@Injectable({ providedIn: 'root' })
export class TokenSpecs {
  private readonly loaded = signal<readonly UiTokenDoc[]>([]);

  readonly tokens = this.loaded.asReadonly();

  /**
   * Each theme as the custom properties it sets, so a swatch can be drawn
   * in a theme the page is not in: set on an element, they make every
   * `var(--sys-color-*)` under it resolve as that theme would.
   */
  readonly light = computed(() => this.scopeOf((token) => token.value));
  readonly dark = computed(() =>
    this.scopeOf((token) => token.dark ?? token.value),
  );

  constructor() {
    void import('./tokens.generated').then((module) =>
      this.loaded.set(module.UI_TOKENS),
    );
  }

  /** The tokens of one family, in the order the stylesheet declares them. */
  groupOf(group: string): readonly UiTokenDoc[] {
    return this.loaded().filter((token) => token.group === group);
  }

  private scopeOf(
    valueOf: (token: UiTokenDoc) => string,
  ): Readonly<Record<string, string>> {
    const scope: Record<string, string> = {};
    for (const token of this.loaded()) {
      // Colours and the alphas their mixes read: nothing else a swatch
      // draws differs by theme (an interactive card's two elevation tokens
      // do, and their table prints the dark value as text).
      if (!THEMED.has(token.group)) continue;
      scope[token.name] = valueOf(token);
    }
    return scope;
  }
}

const THEMED = new Set(['color', 'alpha', 'state', 'material', 'separator']);
