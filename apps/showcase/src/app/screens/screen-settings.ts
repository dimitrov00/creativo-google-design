import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import {
  type UiChoiceOption,
  UiChoiceMenu,
  type UiSegment,
  UiSegmentedControl,
} from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiMenuTrigger } from '@creativo/ui/patterns';
import { ScreenChoice } from './screen-choice';
import {
  DataState,
  FrameLanguage,
  FrameTheme,
  PERSONA_WORDS,
  PermissionPreset,
  Persona,
  isStaffPersona,
} from './world/frame-settings';

/** The menu's row for «each screen's own person». */
const OWN = 'own';

const PERSONAS: readonly Persona[] = Object.values(Persona);

/**
 * The bar over a Screens page: who is looking, what the owner lets their
 * level do, what the shop's data looks like, and the language and theme of
 * the app inside. Every change is a new choice; the page puts it in its
 * address, and each phone boots again with it.
 */
@Component({
  selector: 'sc-screen-settings',
  imports: [
    UiButton,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiIcon,
    UiMenuTrigger,
    UiSegmentedControl,
    UiTextDirective,
  ],
  template: `
    <div class="sc-screen-settings" data-testid="screen-settings">
      @if (!scLookOnly()) {
        <div class="sc-screen-settings__field">
          <span uiText uiFont="footnote" uiForegroundStyle="secondary"
            >Person</span
          >
          <ui-choice-menu
            uiLabel="Person"
            [uiOptions]="people()"
            [uiSelectedId]="scChoice().persona ?? own"
            [(uiPresented)]="peopleOpen"
            (uiPicked)="pickPerson($event)"
          >
            <button
              uiMenuTrigger
              type="button"
              uiButton
              uiButtonStyle="bordered"
              uiTint="neutral"
              uiControlSize="small"
              data-testid="screen-person"
              [attr.aria-label]="'Person: ' + personLabel()"
              (click)="peopleOpen.set(true)"
            >
              <span>{{ personLabel() }}</span>
              <ui-icon uiName="field.popUp" />
            </button>
          </ui-choice-menu>
        </div>

        @if (staffMayBeLooking()) {
          <div class="sc-screen-settings__field">
            <span uiText uiFont="footnote" uiForegroundStyle="secondary">
              Staff permissions
            </span>
            <ui-segmented-control
              uiLabel="Staff permissions"
              class="sc-screen-settings__permissions"
              data-testid="screen-permissions"
              [uiSegments]="permissions"
              [uiSelectedId]="scChoice().permissions"
              (uiPicked)="pickFrom('permissions', $event)"
            />
          </div>
        }

        <div class="sc-screen-settings__field">
          <span uiText uiFont="footnote" uiForegroundStyle="secondary"
            >Data</span
          >
          <ui-segmented-control
            uiLabel="Data"
            class="sc-screen-settings__data"
            data-testid="screen-data"
            [uiSegments]="dataSegments()"
            [uiSelectedId]="scChoice().data"
            (uiPicked)="pickFrom('data', $event)"
          />
        </div>
      }

      <div class="sc-screen-settings__field">
        <span uiText uiFont="footnote" uiForegroundStyle="secondary"
          >Language</span
        >
        <ui-segmented-control
          uiLabel="Language of the app"
          class="sc-screen-settings__language"
          data-testid="screen-language"
          [uiSegments]="languages"
          [uiSelectedId]="scChoice().language"
          (uiPicked)="pickFrom('language', $event)"
        />
      </div>

      <div class="sc-screen-settings__field">
        <span uiText uiFont="footnote" uiForegroundStyle="secondary"
          >Theme</span
        >
        <ui-segmented-control
          uiLabel="Theme of the app"
          class="sc-screen-settings__theme"
          data-testid="screen-theme"
          [uiSegments]="themes"
          [uiSelectedId]="scChoice().theme"
          (uiPicked)="pickFrom('theme', $event)"
        />
      </div>
    </div>
  `,
  styles: `
    .sc-screen-settings {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: 0.75rem 1.25rem;
    }

    .sc-screen-settings__field {
      display: grid;
      gap: 0.375rem;
      justify-items: start;
    }

    /* A segmented control shares its width among its segments: each is
       given room for its longest word. */
    .sc-screen-settings__permissions {
      inline-size: 18rem;
    }

    .sc-screen-settings__data {
      inline-size: 22rem;
    }

    .sc-screen-settings__language {
      inline-size: 6rem;
    }

    .sc-screen-settings__theme {
      inline-size: 9rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScScreenSettings {
  readonly scChoice = input.required<ScreenChoice>();
  /**
   * The people this page is for, first the one it opens as: their rows lead
   * the menu. Empty on the gallery, which offers «each screen's own» first.
   */
  readonly scPersonas = input<readonly Persona[]>([]);
  /** The data states that apply; every state when the page shows many screens. */
  readonly scData = input<readonly DataState[]>(Object.values(DataState));
  /**
   * Only the look of the app inside: its language and theme. A journey's
   * steps fix who is looking and the shop, so its pages offer only these.
   */
  readonly scLookOnly = input(false);
  readonly scChoiceChange = output<ScreenChoice>();

  protected readonly own = OWN;
  protected readonly peopleOpen = signal(false);

  protected readonly people = computed((): readonly UiChoiceOption[] => {
    const mine = this.scPersonas();
    const rowOf = (persona: Persona, forThis: boolean): UiChoiceOption => ({
      id: persona,
      label: PERSONA_WORDS[persona].label,
      description: forThis
        ? `${PERSONA_WORDS[persona].summary} Made for this screen.`
        : PERSONA_WORDS[persona].summary,
      testId: `person-${persona}`,
    });
    const head: readonly UiChoiceOption[] =
      mine.length === 0
        ? [
            {
              id: OWN,
              label: 'Each screen’s own',
              description: 'Every screen as the first person it is made for.',
              testId: 'person-own',
            },
          ]
        : mine.map((persona) => rowOf(persona, true));
    return [
      ...head,
      ...PERSONAS.filter((persona) => !mine.includes(persona)).map((persona) =>
        rowOf(persona, false),
      ),
    ];
  });

  protected readonly personLabel = computed(() => {
    const persona = this.scChoice().persona ?? this.scPersonas()[0] ?? null;
    return persona === null
      ? 'Each screen’s own'
      : PERSONA_WORDS[persona].label;
  });

  /** The cells matter only when someone at the shop may be the one looking. */
  protected readonly staffMayBeLooking = computed(() => {
    const persona = this.scChoice().persona ?? this.scPersonas()[0] ?? null;
    return persona === null || isStaffPersona(persona);
  });

  protected readonly permissions: readonly UiSegment[] = [
    { id: PermissionPreset.Default, label: 'Default' },
    { id: PermissionPreset.Granted, label: 'All granted' },
    { id: PermissionPreset.Withheld, label: 'None' },
  ];

  protected readonly dataSegments = computed((): readonly UiSegment[] => {
    const offered = this.scData();
    const words: Readonly<Record<DataState, string>> = {
      [DataState.LivedIn]: 'Lived-in',
      [DataState.Empty]: 'Empty',
      [DataState.Loading]: 'Loading',
      [DataState.Error]: 'Error',
    };
    return Object.values(DataState).map((state) => ({
      id: state,
      label: words[state],
      disabled: !offered.includes(state),
    }));
  });

  protected readonly languages: readonly UiSegment[] = [
    { id: FrameLanguage.Bg, label: 'BG' },
    { id: FrameLanguage.En, label: 'EN' },
  ];

  protected readonly themes: readonly UiSegment[] = [
    { id: FrameTheme.Light, label: 'Light' },
    { id: FrameTheme.Dark, label: 'Dark' },
  ];

  protected pickPerson(id: string): void {
    const persona = PERSONAS.find((candidate) => candidate === id) ?? null;
    this.pick({ persona });
  }

  /** A segment picked: its word, read back through the setting's own dictionary. */
  protected pickFrom(
    setting: 'permissions' | 'data' | 'language' | 'theme',
    id: string,
  ): void {
    const words: Readonly<Record<typeof setting, readonly string[]>> = {
      permissions: Object.values(PermissionPreset),
      data: Object.values(DataState),
      language: Object.values(FrameLanguage),
      theme: Object.values(FrameTheme),
    };
    if (!words[setting].includes(id)) return;
    this.scChoiceChange.emit({ ...this.scChoice(), [setting]: id });
  }

  private pick(change: { readonly persona: Persona | null }): void {
    this.scChoiceChange.emit({ ...this.scChoice(), ...change });
  }
}
