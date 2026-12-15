import { Directive, computed, input } from '@angular/core';
import {
  provideUiEnvironmentModifier,
  type UiBackdrop,
  type UiBadgeProminence,
  type UiButtonStyle,
  type UiButtonTint,
  type UiControlSize,
  type UiEnvironmentModifier,
  type UiHeaderProminence,
  type UiLabelStyle,
} from './environment';

/*
 * THE ENVIRONMENT MODIFIERS (≙ SwiftUI's `.controlSize(_:)`, `.buttonStyle(_:)`,
 * `.labelStyle(_:)`, `.tint(_:)`, `.badgeProminence(_:)` and
 * `.headerProminence(_:)` on a container): a style set once on any
 * element reaches the element and everything inside it, unless a nearer
 * modifier, a context that resets (a menu, an alert, the tab bar) or an
 * element's own input says otherwise.
 *
 * Each sits under the name the elements already use for the same input, so on
 * a control Angular hands the binding to both: `uiControlSize="large"` on a
 * button sizes the button and what is inside it, as in SwiftUI. Unset (or
 * undefined) sets nothing: the subtree keeps what it inherits.
 */

/**
 * ≙ SwiftUI `.controlSize(_:)` on a container: the size every control inside
 * takes unless it names its own.
 *
 * @uiPurpose Sets the control size (small, regular, large) for an element and
 *   every control inside it.
 * @uiSwiftUI `.controlSize(_:)`
 * @uiAliases control size, size, small controls, large controls, environment
 */
@Directive({
  selector: '[uiControlSize]',
  providers: [provideUiEnvironmentModifier(UiControlSizeDirective)],
})
export class UiControlSizeDirective implements UiEnvironmentModifier {
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  readonly environmentValues = computed(() => ({
    controlSize: this.uiControlSize(),
  }));
}

/**
 * ≙ SwiftUI `.buttonStyle(_:)` on a container: the style every button inside
 * takes unless it names its own. `automatic` sets nothing: the buttons ask
 * where they stand, as they do with no modifier.
 *
 * @uiPurpose Sets the button style for every button inside an element.
 * @uiSwiftUI `.buttonStyle(_:)`
 * @uiAliases button style, buttons, environment
 */
@Directive({
  selector: '[uiButtonStyle]',
  providers: [provideUiEnvironmentModifier(UiButtonStyleDirective)],
})
export class UiButtonStyleDirective implements UiEnvironmentModifier {
  readonly uiButtonStyle = input<UiButtonStyle | undefined>(undefined);
  readonly environmentValues = computed(() => {
    const style = this.uiButtonStyle();
    return { buttonStyle: style === 'automatic' ? undefined : style };
  });
}

/**
 * ≙ SwiftUI `.labelStyle(_:)` on a container: whether the labels inside show
 * their title, their icon or both. `automatic` sets nothing: the labels ask
 * where they stand, as they do with no modifier.
 *
 * @uiPurpose Sets whether the labels inside an element show their title, their
 *   icon or both.
 * @uiSwiftUI `.labelStyle(_:)`
 * @uiAliases label style, icon only, title only, environment
 */
@Directive({
  selector: '[uiLabelStyle]',
  providers: [provideUiEnvironmentModifier(UiLabelStyleDirective)],
})
export class UiLabelStyleDirective implements UiEnvironmentModifier {
  readonly uiLabelStyle = input<UiLabelStyle | undefined>(undefined);
  readonly environmentValues = computed(() => {
    const style = this.uiLabelStyle();
    return { labelStyle: style === 'automatic' ? undefined : style };
  });
}

/**
 * ≙ SwiftUI `.tint(_:)` on a container: the tint every control inside takes
 * unless it names its own.
 *
 * @uiPurpose Sets the tint (neutral) for every control inside an element.
 * @uiSwiftUI `.tint(_:)`
 * @uiAliases tint, neutral, gray buttons, environment
 */
@Directive({
  selector: '[uiTint]',
  providers: [provideUiEnvironmentModifier(UiTintDirective)],
})
export class UiTintDirective implements UiEnvironmentModifier {
  readonly uiTint = input<UiButtonTint | undefined>(undefined);
  readonly environmentValues = computed(() => ({ tint: this.uiTint() }));
}

/**
 * ≙ what is behind a view (`backgroundStyle`, Liquid Glass adapting to what
 * is under it): says once that an element and everything inside it stand
 * over a photograph or a video (`media`), so each element inside resolves
 * its on-media look (a button's white pill and film) instead of being told
 * one by one. Unset (or undefined) sets nothing: the subtree keeps what it
 * inherits, so a binding can turn it on and off
 * (`[uiBackdrop]="solid() ? undefined : 'media'"`).
 *
 * @uiPurpose Says that an element and everything inside it stand over a
 *   photograph or a video, so the controls inside take their on-media look.
 * @uiSwiftUI `.backgroundStyle(_:)`
 * @uiAliases backdrop, on media, over photo, over video, hero, environment
 */
@Directive({
  selector: '[uiBackdrop]',
  providers: [provideUiEnvironmentModifier(UiBackdropDirective)],
})
export class UiBackdropDirective implements UiEnvironmentModifier {
  readonly uiBackdrop = input<UiBackdrop | undefined>(undefined);
  readonly environmentValues = computed(() => ({
    backdrop: this.uiBackdrop(),
  }));
}

/**
 * ≙ SwiftUI `.badgeProminence(_:)` on a container: how loudly every badge
 * inside speaks unless it names its own `uiProminence` (a list group's quiet
 * counts, `decreased`). A menu, an alert and the tab bar reset it; a corner
 * count (`uiBadgeCount`) keeps its own.
 *
 * @uiPurpose Sets how prominent (decreased, standard, increased) every badge
 *   inside an element is.
 * @uiSwiftUI `.badgeProminence(_:)`
 * @uiAliases badge prominence, quiet badges, counts, environment
 */
@Directive({
  selector: '[uiBadgeProminence]',
  providers: [provideUiEnvironmentModifier(UiBadgeProminenceDirective)],
})
export class UiBadgeProminenceDirective implements UiEnvironmentModifier {
  readonly uiBadgeProminence = input<UiBadgeProminence | undefined>(undefined);
  readonly environmentValues = computed(() => ({
    badgeProminence: this.uiBadgeProminence(),
  }));
}

/**
 * ≙ SwiftUI `.headerProminence(_:)` on a container: how every section header
 * inside speaks unless it names its own (`increased`, the module heading;
 * `standard`, the list label). A sheet's body sets `standard` by itself. On
 * a `ui-section-header` it sits under the header's own input, so Angular
 * hands the binding to both.
 *
 * @uiPurpose Sets whether the section headers inside an element are list
 *   labels or module headings.
 * @uiSwiftUI `.headerProminence(_:)`
 * @uiAliases header prominence, section headings, environment
 */
@Directive({
  selector: '[uiHeaderProminence]',
  providers: [provideUiEnvironmentModifier(UiHeaderProminenceDirective)],
})
export class UiHeaderProminenceDirective implements UiEnvironmentModifier {
  readonly uiHeaderProminence = input<UiHeaderProminence | undefined>(
    undefined,
  );
  readonly environmentValues = computed(() => ({
    headerProminence: this.uiHeaderProminence(),
  }));
}
