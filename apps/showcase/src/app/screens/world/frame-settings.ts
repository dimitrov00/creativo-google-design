/**
 * WHAT ONE PHONE SHOWS, beside the screen itself: who is looking, what the
 * owner let their level do, what the data looks like, and the language and
 * theme. The screen page writes it into the frame's query string; the frame
 * reads it once, at boot (`/frame?persona=barber&data=lived-in#/staff/schedule`),
 * so every combination is a clean boot of the app.
 *
 * The values are the words of the address, kebab-case, so a frame URL is
 * readable and can be pasted into another tab or a phone on the network.
 */

/** Who is signed in — one of the app's people, or nobody. */
export const Persona = {
  Visitor: 'visitor',
  Onboarding: 'onboarding',
  Client: 'client',
  Barber: 'barber',
  Receptionist: 'receptionist',
  ContentManager: 'content-manager',
  Owner: 'owner',
  Support: 'support',
} as const;
export type Persona = (typeof Persona)[keyof typeof Persona];

/**
 * How the Screens pages name each person, and one line on what they reach.
 * Kept here, apart from their accounts (`people.ts`, built from test
 * fixtures), so the showcase's pages name them without loading the shop.
 */
export const PERSONA_WORDS: Readonly<
  Record<Persona, { readonly label: string; readonly summary: string }>
> = {
  [Persona.Visitor]: {
    label: 'Visitor',
    summary: 'Not signed in: the public pages and the way in.',
  },
  [Persona.Onboarding]: {
    label: 'New sign-up',
    summary: 'Signed in by phone, the account not finished yet.',
  },
  [Persona.Client]: {
    label: 'Client',
    summary: 'Petar, a regular: visits behind him and one booked ahead.',
  },
  [Persona.Barber]: {
    label: 'Barber',
    summary: 'Ivan, on his own chair: his day, his figures, his page.',
  },
  [Persona.Receptionist]: {
    label: 'Front desk',
    summary: 'Elena works the book for every chair; no chair of her own.',
  },
  [Persona.ContentManager]: {
    label: 'Content editor',
    summary: 'Nina keeps the programs, courses and events; never the book.',
  },
  [Persona.Owner]: {
    label: 'Owner',
    summary: 'Everything: the shop’s figures, the team and its rights.',
  },
  [Persona.Support]: {
    label: 'Support',
    summary: 'The vendor’s support: reads the app as a person to help them.',
  },
};

/** What the owner's permission cells say for a staff level. */
export const PermissionPreset = {
  /** Every cell at its default, as a new shop starts. */
  Default: 'default',
  /** Every cell at its widest: the level may do all the owner can grant. */
  Granted: 'granted',
  /** Every cell refused: the level keeps only what is its own by role. */
  Withheld: 'withheld',
} as const;
export type PermissionPreset =
  (typeof PermissionPreset)[keyof typeof PermissionPreset];

/** What the shop's data looks like to the screen. */
export const DataState = {
  /** A shop at work: barbers, services, a full day, visits past and ahead. */
  LivedIn: 'lived-in',
  /** A shop on its first day, and a person with nothing yet. */
  Empty: 'empty',
  /** Every read still on its way: what the screen draws while it waits. */
  Loading: 'loading',
  /** Every read failed: what the screen says when the store cannot answer. */
  Error: 'error',
} as const;
export type DataState = (typeof DataState)[keyof typeof DataState];

/** The app's two languages (`Locale` of the i18n library). */
export const FrameLanguage = { Bg: 'bg', En: 'en' } as const;
export type FrameLanguage = (typeof FrameLanguage)[keyof typeof FrameLanguage];

export const FrameTheme = { Light: 'light', Dark: 'dark' } as const;
export type FrameTheme = (typeof FrameTheme)[keyof typeof FrameTheme];

export type FrameSettings = {
  readonly persona: Persona;
  readonly permissions: PermissionPreset;
  readonly data: DataState;
  readonly language: FrameLanguage;
  readonly theme: FrameTheme;
  /**
   * The acts the phone opens after, by name (`shop-acts.ts`) — a journey's
   * steps so far. Even an empty list is an isolated journey. Only `null`
   * opts into the ordinary gallery tab's shared journal.
   */
  readonly acts: readonly string[] | null;
};

export const FrameSettings = {
  DEFAULT: {
    persona: Persona.Client,
    permissions: PermissionPreset.Default,
    data: DataState.LivedIn,
    language: FrameLanguage.Bg,
    theme: FrameTheme.Light,
    acts: null,
  } satisfies FrameSettings as FrameSettings,

  /** The settings a frame address carries; a missing or unknown word keeps the default. */
  fromQuery(query: URLSearchParams): FrameSettings {
    const pick = <T extends string>(
      key: string,
      dictionary: Readonly<Record<string, T>>,
      fallback: T,
    ): T => {
      const value = query.get(key);
      return (Object.values(dictionary) as readonly string[]).includes(
        value ?? '',
      )
        ? (value as T)
        : fallback;
    };
    const base = FrameSettings.DEFAULT;
    return {
      persona: pick('persona', Persona, base.persona),
      permissions: pick('permissions', PermissionPreset, base.permissions),
      data: pick('data', DataState, base.data),
      language: pick('lang', FrameLanguage, base.language),
      theme: pick('theme', FrameTheme, base.theme),
      acts: query.get('acts')?.split(',').filter(Boolean) ?? null,
    };
  },

  /** The frame's address for `url` (an app path, `/staff/schedule`) under `settings`. */
  frameUrl(url: string, settings: FrameSettings): string {
    const query = new URLSearchParams({
      persona: settings.persona,
      permissions: settings.permissions,
      data: settings.data,
      lang: settings.language,
      theme: settings.theme,
    });
    if (settings.acts !== null) query.set('acts', settings.acts.join(','));
    return `/frame?${query.toString()}#${url}`;
  },
} as const;

/** Whether `persona` works at the shop — the people a permission preset applies to. */
export function isStaffPersona(persona: Persona): boolean {
  return (
    persona === Persona.Barber ||
    persona === Persona.Receptionist ||
    persona === Persona.ContentManager ||
    persona === Persona.Owner ||
    persona === Persona.Support
  );
}
