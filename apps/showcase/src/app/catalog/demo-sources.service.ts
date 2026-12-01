import { Injectable, signal } from '@angular/core';

/**
 * The markup of every demo, generated from the page templates
 * (`demo-sources.generated.ts`, `pnpm showcase:code`) and loaded on demand:
 * nobody needs it to paint a page, only to read a demo's code.
 */
@Injectable({ providedIn: 'root' })
export class DemoSources {
  private readonly loaded = signal<Readonly<Record<string, string>>>({});

  constructor() {
    void import('./demo-sources.generated').then((module) =>
      this.loaded.set(module.DEMO_SOURCES),
    );
  }

  /** The markup of the demo at `<route>#<anchor>`, once it has arrived. */
  sourceOf(route: string, anchor: string): string | null {
    return this.loaded()[`${route}#${anchor}`] ?? null;
  }
}
