import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterEveryRender,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  injectUiWords,
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
  UiIcon,
  type UiIconName,
} from '@creativo/ui/foundations';
import { UiLabel } from '@creativo/ui/layout-and-organization';

/**
 * What the notice is about, carried by its glyph and its wash — never by
 * the title's ink. `neutral` is a fact (a pinned note, saved data, a module
 * that did not load, a suggestion: nothing has happened yet); `accent` a
 * thing in progress (a pending approval); `warning` a restriction in force
 * (a pause); `destructive` a refusal.
 */
export type UiNoticeTone = 'neutral' | 'accent' | 'warning' | 'destructive';

/**
 * Whether the notice speaks when it appears. `off` (the default) is a
 * standing fact, read in order with the page (`role="note"`); `polite` a
 * status a reader hears when it lands (`role="status"`); `assertive` a
 * refusal that interrupts (`role="alert"`) — composer refusals only.
 */
export type UiNoticeAnnounce = 'off' | 'polite' | 'assertive';

/**
 * The mark a tone wears when the consumer names none. A warning and a
 * refusal are told apart from a plain fact at a glance, on every screen,
 * by the same two glyphs — never by a wash alone, which a reader in a
 * hurry (or one who does not see the hue) takes for a note. A fact and a
 * thing in progress have no mark of their own: theirs is the consumer's
 * (a cloud, a cake), or none.
 */
const TONE_GLYPH: Readonly<Record<UiNoticeTone, UiIconName | null>> = {
  neutral: null,
  accent: null,
  warning: 'notice.warning',
  destructive: 'notice.refusal',
};

let nextTitleId = 0;

/**
 * THE NOTICE — a standing fact in the flow of a page: a pause in force, a
 * pinned note, data read offline, a module that failed with its retry, a
 * refusal. The one retry grammar of the stack: a page or a module that
 * could not load says so here, with «Опитай пак» projected as its action.
 *
 * A sibling of the list segments, not a card: the grouped segment's fill
 * (a tone washes it at `--sys-alpha-tint`, opaque, never translucent), the
 * segment's prominent corner, no border, no shadow. The glyph and the wash
 * carry the tone: the glyph is bare, in the tone's own colour — the same
 * in every tone — and the wash is that tone over white. A warning and a
 * refusal ALWAYS wear their mark, so they are never mistaken for a note; the TITLE and the FACTS stay in the foreground ink in
 * every tone, because the tone's own text cut drops under AA on its own
 * wash, and a title that changed colour with the tone would read as a
 * different thing each time.
 *
 * Slots: `[uiNoticeTitle]` (the consumer's `h3` or `p`, in its outline —
 * with `tabindex="-1"` when focus may need to land on it), the default
 * slot for the fact lines, `[uiNoticeActions]` for the consumer's
 * `uiButton`s. Without a title the notice is COMPACT — one line of facts,
 * its action beside it — and `uiLabel` names it («Закачена бележка»); with
 * one, the title names it (`aria-labelledby`, the title's own id or one the
 * notice gives it).
 *
 * ITS ACTION IS THE ACCENT'S BORDERED BUTTON at the regular size (owner
 * ruling R11, 2026-12-16; ≙ `.buttonStyle(.bordered)` tinted with the app's
 * accent, `.controlSize(.regular)`): the accent wash under the primary ink,
 * 44 and never small, the same «Опитай пак» on every page and module that
 * failed — an analytics module's, its zone's, the inbox's. The notice
 * writes that style once inside itself, as a custom SwiftUI view does:
 * SwiftUI has no notice, so it is no context and stands wherever it is
 * put. The accent law holds on every tone's wash: the wash is the colour,
 * the label is ink (`libs/ui/support/tokens/accent-rule.spec.ts`, «3 · the
 * notice's action», measures it on every ground the notice paints). A
 * caller writes a style
 * on the button only to differ on purpose.
 *
 * Its neutral fill is a knob, never a place's (`--ui-notice-fill`): SwiftUI
 * has no notice, so no container restyles one. A caller whose notice
 * stands on a ground the segment grey matches (an elevated card in dark)
 * sets the fill on its own element, as a custom view takes a
 * `backgroundStyle`. A tone's wash stays the tone's.
 *
 * It never hides itself, never floats and never holds a disabled action: a
 * notice with nothing left for the viewer to do shows its facts alone. It
 * does not animate itself either — a consumer inserting or removing one
 * live runs the motion on its own element (a fold: the notice stands in
 * the page's flow, so what follows it moves).
 *
 * DISMISSIBLE, ON ITS CALLER'S WORD (2026-12-18; ≙ a TipKit `TipView`'s
 * close button). `uiDismissible` draws a quiet ✕ at the trailing top: the
 * plain button at the small rung (36, answering 44), in the description's
 * secondary ink, its glyph `role.close`, named with the design
 * system's own word (`provideUiWords`, «Скрий» in the product). Pressed,
 * it says `uiDismiss` — and that is all: the notice stays until its caller
 * takes it out, as a `TipView` stays until the tip is invalidated. The
 * caller decides what a dismissal means (an invitation put away for a
 * week on this device, say) and where focus goes after it. Only an
 * INVITATION is dismissible — a suggestion or a setup nudge the person may
 * decline. A FACT never is: a restriction in force, a refusal, a failed
 * load with its retry or data read offline stays until the fact changes,
 * because hiding it would not change it.
 *
 * @uiPurpose A standing message in the flow of a page (a pause, a warning,
 *   a failed load with its retry) that stays until the fact changes; an
 *   invitation (finish your profile) may carry a ✕ its caller answers.
 * @uiSwiftUI none
 * @uiAliases banner, callout, inline alert, info box, error message, retry,
 *   tip, dismissible banner, setup reminder
 * @uiNotThis A receipt that leaves by itself is `ui-toast`; a question that
 *   blocks the screen until it is answered is `ui-alert`.
 * @uiCssVar --ui-notice-fill The neutral notice's fill, the ground its words
 *   are measured against, set by a caller on its own element. Inherited;
 *   the segment grey where unset. A tone's wash ignores it.
 */
@Component({
  selector: 'ui-notice',
  imports: [UiButton, UiIcon, UiLabel],
  template: `
    @if (glyph(); as icon) {
      <ui-icon class="ui-notice__glyph" [uiName]="icon" uiImageScale="medium" />
    }
    <div class="ui-notice__content">
      <ng-content select="[uiNoticeTitle]" />
      <div class="ui-notice__facts"><ng-content /></div>
      <div class="ui-notice__actions">
        <ng-content select="[uiNoticeActions]" />
      </div>
    </div>
    @if (uiDismissible()) {
      <!-- The ✕ (≙ a TipView's close button): plain, small, in the
           description's secondary ink (notice.css), centred on the title's
           first line at the trailing corner. Its style is written here,
           against the bordered accent the notice gives its actions: it is
           the notice's own control, not one of them. The glyph steps down
           to the small rung, as the toast's ✕ does, so it reads as a way
           out, not an action. -->
      <button
        type="button"
        uiButton
        uiRole="close"
        uiButtonStyle="plain"
        uiControlSize="small"
        class="ui-notice__dismiss"
        (click)="uiDismiss.emit()"
      >
        <ui-label uiLabelStyle="iconOnly">
          <ui-icon uiLabelIcon uiName="role.close" uiImageScale="small" />
          {{ words().dismiss }}
        </ui-label>
      </button>
    }
  `,
  styleUrl: './notice.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every pattern: `.ui-notice__*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiNotice)],
  host: {
    class: 'ui-notice',
    '[attr.data-tone]': 'uiTone()',
    '[attr.role]': 'role()',
    '[attr.aria-labelledby]': 'titleId()',
    '[attr.aria-label]': 'titleId() ? null : uiLabel()',
  },
})
export class UiNotice implements UiEnvironmentSource {
  readonly uiTone = input<UiNoticeTone>('neutral');
  /**
   * The glyph, leading, aligned to the first line. Left out, a warning and
   * a refusal wear their tone's own mark (`TONE_GLYPH`), so every one of
   * them reads the same; a consumer names one only when the notice is
   * about a particular thing (data read offline, a birthday).
   */
  readonly uiIcon = input<UiIconName | null>(null);
  readonly uiAnnounce = input<UiNoticeAnnounce>('off');
  /** The accessible name when no title is projected (a compact notice). */
  readonly uiLabel = input<string | null>(null);
  /**
   * Draws the ✕ that asks to put the notice away (≙ a `TipView`'s close
   * button). For an invitation only — never for a fact (a restriction, a
   * refusal, a failed load).
   */
  readonly uiDismissible = input(false, { transform: booleanAttribute });

  /**
   * The ✕ was pressed. The notice stays where it is: its caller decides
   * what a dismissal means and takes it out.
   */
  readonly uiDismiss = output<void>();

  /** The design system's own words: the ✕'s name. */
  protected readonly words = injectUiWords();

  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The projected title's id, once it is there; the title then names the notice. */
  protected readonly titleId = signal<string | null>(null);

  /** The consumer's glyph, else the tone's own. */
  protected readonly glyph = computed(
    () => this.uiIcon() ?? TONE_GLYPH[this.uiTone()],
  );

  /** The style it writes for its action, once (≙ `.buttonStyle(.bordered)`,
   *  `.tint(.accentColor)` and `.controlSize(.regular)` inside a custom
   *  SwiftUI view; owner ruling R11): where it stands and what is behind it
   *  are inherited. */
  readonly environment = uiEnvironment(() => ({
    buttonStyle: 'bordered',
    tint: 'accent',
    controlSize: 'regular',
  }));

  protected readonly role = computed(() => {
    switch (this.uiAnnounce()) {
      case 'polite':
        return 'status';
      case 'assertive':
        return 'alert';
      default:
        return 'note';
    }
  });

  constructor() {
    // The title is a projected attribute-marked element, not an imported
    // directive, so a content query cannot see it: the notice reads its
    // own content after each render and keeps the name pointing at the
    // title that is there — a title added or removed later re-points it.
    afterEveryRender({
      write: () => {
        const title = this.host.querySelector<HTMLElement>(
          ':scope > .ui-notice__content > [uiNoticeTitle]',
        );
        if (title && !title.id) {
          title.id = `ui-notice-title-${nextTitleId++}`;
        }
        const id = title?.id ?? null;
        if (id !== this.titleId()) this.titleId.set(id);
      },
    });
  }
}
