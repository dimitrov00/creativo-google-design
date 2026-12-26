import {
  InjectionToken,
  Injector,
  computed,
  inject,
  runInInjectionContext,
  signal,
  type Provider,
  type Signal,
} from '@angular/core';
import type { UiContext } from './environment';

/*
 * A THEME'S LOOKS: which look each element takes in each context. The
 * elements' own context tables (`<element>.context.ts`, from
 * contextual-styling Phase 3) are the default theme; an app changes only the
 * entries that differ with `provideUiLooks` at its root. The other half of a
 * theme, what that look measures and paints there, is the `--ui-*` knobs
 * `libs/ui/support/tokens/theme-contexts.css` sets (docs/designs/contextual-styling.md
 * § 3.6).
 */

/**
 * Each element's look type, by the element's name. Empty here: an element's
 * library adds its own by module augmentation, so a theme can name only the
 * elements and the looks that exist:
 *
 *   declare module '@creativo/ui/foundations' {
 *     interface UiLooks {
 *       button: ButtonLook;
 *     }
 *   }
 */
// eslint-disable-next-line @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type -- an open registry: each element's library adds its look by module augmentation, which only an interface allows.
export interface UiLooks {}

/** A theme's entries for one element: per context, the parts of its look
 *  that differ from the element's table. */
export type UiElementLookOverrides<Look> = {
  readonly [Context in UiContext]?: Partial<Look>;
};

/** A theme's looks: per element, per context, only what differs. */
export type UiLookOverrides = {
  readonly [Element in keyof UiLooks]?: UiElementLookOverrides<
    UiLooks[Element]
  >;
};

type LooseLooks = Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, unknown>>>>>
>;

const NO_LOOKS: UiLookOverrides = {};

const UI_LOOKS = new InjectionToken<Signal<UiLookOverrides>>('UiLooks', {
  providedIn: 'root',
  factory: () => signal(NO_LOOKS).asReadonly(),
});

/** The defined values of `entry`: an undefined one sets nothing. */
function definedEntries(
  entry: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(entry ?? {}).filter(([, value]) => value !== undefined),
  );
}

/**
 * `near` over `far`, entry by entry: for each element and context, the keys
 * `near` sets win and the rest of `far`'s entry stays.
 */
export function mergeUiLooks(
  far: UiLookOverrides,
  near: UiLookOverrides,
): UiLookOverrides {
  // The element names are an open registry (`UiLooks`), so the merge walks
  // the records as plain data and states the type once, here.
  const merged = new Map(Object.entries(far as LooseLooks));
  for (const [element, nearContexts] of Object.entries(near as LooseLooks)) {
    const contexts = new Map(Object.entries(merged.get(element) ?? {}));
    for (const [context, entry] of Object.entries(nearContexts)) {
      contexts.set(context, {
        ...definedEntries(contexts.get(context)),
        ...definedEntries(entry),
      });
    }
    merged.set(element, Object.fromEntries(contexts));
  }
  return Object.fromEntries(merged) as UiLookOverrides;
}

/** A theme given as a function, not as the record itself. (A record of
 *  looks is never a function, but `{}` admits one, so the type says so.) */
function isRead(
  looks: UiLookOverrides | (() => UiLookOverrides),
): looks is () => UiLookOverrides {
  return typeof looks === 'function';
}

/**
 * A theme's choice of look per element and context, over the looks provided
 * above it (the nearest wins, key by key). `looks` may be a function: it is
 * read in an injection context and again whenever a signal it reads changes,
 * so a switch can change the theme while the page runs.
 *
 *   provideUiLooks({ button: { topBar: { buttonStyle: 'glass' } } })
 */
export function provideUiLooks(
  looks: UiLookOverrides | (() => UiLookOverrides),
): Provider {
  return {
    provide: UI_LOOKS,
    useFactory: (): Signal<UiLookOverrides> => {
      const above =
        inject(UI_LOOKS, { skipSelf: true, optional: true }) ??
        signal(NO_LOOKS).asReadonly();
      if (!isRead(looks)) {
        return computed(() => mergeUiLooks(above(), looks));
      }
      const injector = inject(Injector);
      return computed(() =>
        mergeUiLooks(above(), runInInjectionContext(injector, looks)),
      );
    },
  };
}

/** The looks the theme chose, as provided nearest this element. */
export function injectUiLooks(): Signal<UiLookOverrides> {
  return inject(UI_LOOKS);
}

/**
 * The look an element takes in `context` before any caller sets one: the
 * theme's entry over the element's own table (contextual styling's
 * precedence, steps 3 and 4).
 */
export function uiLookAt<Look extends object>(
  table: Readonly<Record<UiContext, Look>>,
  theme: UiElementLookOverrides<Look> | undefined,
  context: UiContext,
): Look {
  const entry = theme?.[context];
  if (entry === undefined) return table[context];
  return { ...table[context], ...definedEntries(entry) };
}
