import {
  ChangeDetectionStrategy,
  Component,
  input,
  type Provider,
  type Type,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  UI_CONTEXTS,
  provideUiEnvironment,
  uiEnvironment,
  type UiBackdrop,
  type UiContext,
  type UiEnvironmentSource,
} from '@creativo/ui/foundations';

/**
 * A stand-in for the design-system container that provides `uiContext`, for
 * specs: the element under test stands in it as it would in the real one.
 * (The real containers provide their contexts from contextual-styling
 * Phase 2; a context that resets, a menu's, resets here too.)
 */
@Component({
  selector: 'ui-context-stage',
  template: '<ng-content />',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideUiEnvironment(UiContextStage)],
  host: { '[attr.data-ui-provides]': 'environment().context' },
})
export class UiContextStage implements UiEnvironmentSource {
  readonly uiContext = input.required<UiContext>();
  readonly uiBackdrop = input<UiBackdrop | undefined>(undefined);
  readonly uiBackgroundProminence = input<'standard' | 'increased' | undefined>(
    undefined,
  );
  readonly environment = uiEnvironment(() => ({
    context: this.uiContext(),
    backdrop: this.uiBackdrop(),
    backgroundProminence: this.uiBackgroundProminence(),
  }));
}

export type UiContextMatrixOptions = {
  /** The element's markup, the same in every cell:
   *  `<button uiButton>Добави</button>`. */
  readonly template: string;
  /** What the markup uses: the element, any modifier. */
  readonly imports?: readonly Type<unknown>[];
  /** The element under test inside a cell; the cell's first element when
   *  unset. */
  readonly select?: string;
  /** The contexts to render, in order: every `UiContext` when unset. */
  readonly contexts?: readonly UiContext[];
  /** What is behind every cell: inherited when unset. */
  readonly backdrop?: UiBackdrop;
  /** Providers above every cell: a theme's `provideUiLooks`. */
  readonly providers?: readonly Provider[];
};

export type UiContextMatrix = {
  readonly fixture: ComponentFixture<unknown>;
  /** The contexts rendered, in order. */
  readonly contexts: readonly UiContext[];
  /** The element under test where it stands in `context`. */
  readonly at: (context: UiContext) => HTMLElement;
};

/**
 * Renders one piece of markup once in each context (a `ui-context-stage`
 * per context, side by side), so a spec can read what the element resolved
 * in every one: `matrix.at('topBar').dataset['buttonStyle']`.
 */
export function renderInEachContext(
  options: UiContextMatrixOptions,
): UiContextMatrix {
  const contexts = options.contexts ?? UI_CONTEXTS;
  const backdrop =
    options.backdrop === undefined ? '' : ` uiBackdrop="${options.backdrop}"`;
  const template = contexts
    .map(
      (context) =>
        `<ui-context-stage data-ui-cell="${context}" uiContext="${context}"${backdrop}>${options.template}</ui-context-stage>`,
    )
    .join('');
  // Built at run time, so it is compiled just in time (the specs load the
  // compiler); a decorator would be compiled ahead of time from a literal.
  const host = Component({
    selector: 'ui-context-matrix',
    template,
    imports: [UiContextStage, ...(options.imports ?? [])],
    providers: [...(options.providers ?? [])],
  })(class {});
  const fixture = TestBed.createComponent<unknown>(host);
  fixture.detectChanges();

  const at = (context: UiContext): HTMLElement => {
    const root = fixture.nativeElement as HTMLElement;
    const cell = root.querySelector(`[data-ui-cell="${context}"]`);
    const element =
      options.select === undefined
        ? cell?.firstElementChild
        : cell?.querySelector(options.select);
    if (!(element instanceof HTMLElement)) {
      throw new Error(
        `renderInEachContext: no element under test in the ${context} cell (${options.select ?? 'its first element'})`,
      );
    }
    return element;
  };
  return { fixture, contexts, at };
}
