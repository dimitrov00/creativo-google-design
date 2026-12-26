import type { Params } from '@angular/router';
import type { Screen } from './screens';
import {
  DataState,
  FrameLanguage,
  FrameSettings,
  FrameTheme,
  PermissionPreset,
  Persona,
} from './world/frame-settings';

/**
 * WHAT THE READER PICKED on a Screens page — the frame settings, except that
 * nobody may be picked: then each screen opens as its own first person
 * (`Screen.personas[0]`), which is what the gallery starts with. Kept in the
 * page's own query string (`/screens/schedule?persona=owner&data=empty`), so
 * a link to a screen in a state is a link anyone can open.
 */
export type ScreenChoice = {
  /** `null`: each screen's own first person. */
  readonly persona: Persona | null;
  readonly permissions: PermissionPreset;
  readonly data: DataState;
  readonly language: FrameLanguage;
  readonly theme: FrameTheme;
};

const has = <T extends string>(
  dictionary: Readonly<Record<string, T>>,
  value: unknown,
): value is T =>
  typeof value === 'string' &&
  (Object.values(dictionary) as readonly string[]).includes(value);

export const ScreenChoice = {
  /**
   * The choice a Screens page's query string carries. A missing or unknown
   * word keeps its default: the screen's own person, the default cells, the
   * lived-in shop, and the language and theme the showcase is read in.
   */
  fromQuery(
    query: Params,
    language: FrameLanguage,
    theme: FrameTheme,
  ): ScreenChoice {
    const base = FrameSettings.DEFAULT;
    return {
      persona: has(Persona, query['persona']) ? query['persona'] : null,
      permissions: has(PermissionPreset, query['permissions'])
        ? query['permissions']
        : base.permissions,
      data: has(DataState, query['data']) ? query['data'] : base.data,
      language: has(FrameLanguage, query['lang']) ? query['lang'] : language,
      theme: has(FrameTheme, query['theme']) ? query['theme'] : theme,
    };
  },

  /** The query string of `choice` — `null` drops a key, so the address stays short. */
  toQuery(choice: ScreenChoice): Params {
    const base = FrameSettings.DEFAULT;
    return {
      persona: choice.persona,
      permissions:
        choice.permissions === base.permissions ? null : choice.permissions,
      data: choice.data === base.data ? null : choice.data,
      lang: choice.language,
      theme: choice.theme,
    };
  },

  /** What one phone boots with: the choice, the screen's own person when none is picked. */
  settingsFor(screen: Screen, choice: ScreenChoice): FrameSettings {
    return {
      persona: choice.persona ?? screen.personas[0] ?? Persona.Visitor,
      permissions: choice.permissions,
      data: choice.data,
      language: choice.language,
      theme: choice.theme,
      acts: null,
    };
  },

  /** The frame address of `screen` under `choice`. */
  frameUrlOf(screen: Screen, choice: ScreenChoice): string {
    return FrameSettings.frameUrl(
      screen.url,
      ScreenChoice.settingsFor(screen, choice),
    );
  },
} as const;
