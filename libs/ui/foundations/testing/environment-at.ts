import { runInInjectionContext, type DebugElement } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import {
  injectUiEnvironment,
  type UiEnvironment,
} from '@creativo/ui/foundations';

/**
 * The environment an element at `selector` reads, for specs: what
 * `injectUiEnvironment()` returns in that element's injector, so a spec can
 * ask any element — one a consumer projected, one a container draws in its
 * own template, a template outlet's — without a probe of its own. On a
 * container's own element it is where the container stands; on an element
 * inside it, what the container gives.
 */
export function uiEnvironmentAt(
  fixture: ComponentFixture<unknown>,
  selector: string,
): UiEnvironment {
  const debug: DebugElement | null = fixture.debugElement.query(
    (node) =>
      node.nativeElement instanceof Element &&
      node.nativeElement.matches(selector),
  );
  if (debug === null) {
    throw new Error(`uiEnvironmentAt: no element matches ${selector}`);
  }
  return runInInjectionContext(debug.injector, () => injectUiEnvironment())();
}
