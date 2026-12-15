import { Directive, computed, input } from '@angular/core';
import {
  provideUiEnvironmentModifier,
  type UiButtonStyle,
  type UiButtonTint,
  type UiControlSize,
  type UiEnvironmentModifier,
  type UiLabelStyle,
} from './environment';

/*
 * THE ENVIRONMENT MODIFIERS (≙ SwiftUI's `.controlSize(_:)`, `.buttonStyle(_:)`,
 * `.labelStyle(_:)` and `.tint(_:)` on a container): a style set once on any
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
 * takes unless it names its own.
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
  readonly environmentValues = computed(() => ({
    buttonStyle: this.uiButtonStyle(),
  }));
}

/**
 * ≙ SwiftUI `.labelStyle(_:)` on a container: whether the labels inside show
 * their title, their icon or both.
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
  readonly environmentValues = computed(() => ({
    labelStyle: this.uiLabelStyle(),
  }));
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
