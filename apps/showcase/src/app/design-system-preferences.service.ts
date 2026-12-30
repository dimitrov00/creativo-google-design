import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';
import type { UiDensity, UiTheme } from '@creativo/ui/foundations/tokens';

export const SHOWCASE_THEME_KEY = 'showcase-theme';
const DENSITY_KEY = 'showcase-density';

/** Drives `data-theme`/`data-density` on `<html>` for the new sys-* design system (§3, §3.1). */
@Injectable({ providedIn: 'root' })
export class DesignSystemPreferences {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;

  /** Whether the reader chose a theme here; until then the system's holds. */
  private chosen = this.readStored(SHOWCASE_THEME_KEY) !== null;
  readonly theme = signal<UiTheme>(this.readTheme());
  readonly density = signal<UiDensity>(this.readDensity());

  constructor() {
    effect(() => {
      const theme = this.theme();
      this.document.documentElement.setAttribute('data-theme', theme);
      // Only a choice is remembered: storing what the system said froze
      // the site on it, whatever the system said later.
      if (this.chosen) this.store(SHOWCASE_THEME_KEY, theme);
    });

    this.matchMediaSafe('(prefers-color-scheme: light)')?.addEventListener?.(
      'change',
      (event) => {
        if (!this.chosen) this.theme.set(event.matches ? 'light' : 'dark');
      },
    );

    effect(() => {
      const density = this.density();
      if (density === 'regular') {
        this.document.documentElement.removeAttribute('data-density');
      } else {
        this.document.documentElement.setAttribute('data-density', density);
      }
      this.store(DENSITY_KEY, density);
    });
  }

  toggleTheme(): void {
    this.chosen = true;
    this.theme.set(this.theme() === 'dark' ? 'light' : 'dark');
  }

  setDensity(density: UiDensity): void {
    this.density.set(density);
  }

  private readTheme(): UiTheme {
    const stored = this.readStored(SHOWCASE_THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    const prefersLight = this.matchMediaSafe(
      '(prefers-color-scheme: light)',
    )?.matches;
    return prefersLight ? 'light' : 'dark';
  }

  private readDensity(): UiDensity {
    const stored = this.readStored(DENSITY_KEY);
    if (stored === 'compact' || stored === 'regular' || stored === 'spacious') {
      return stored;
    }
    return 'regular';
  }

  private matchMediaSafe(query: string): MediaQueryList | undefined {
    return typeof this.window?.matchMedia === 'function'
      ? this.window.matchMedia(query)
      : undefined;
  }

  private readStored(key: string): string | null {
    try {
      return typeof this.window?.localStorage?.getItem === 'function'
        ? this.window.localStorage.getItem(key)
        : null;
    } catch {
      return null;
    }
  }

  private store(key: string, value: string): void {
    try {
      this.window?.localStorage?.setItem?.(key, value);
    } catch {
      // non-critical persistence — ignore (SSR shim / privacy mode)
    }
  }
}
