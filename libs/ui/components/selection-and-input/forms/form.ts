import { Directive } from '@angular/core';
import {
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/foundations';

/**
 * ≙ SwiftUI `Form` with `.formStyle(.grouped)`: says that what stands in a
 * native `<form>` stands in a form, so its fields, toggles and pickers take
 * their form look (docs/designs/contextual-styling.md § 4, § 5.4–5.6).
 *
 * A directive on the native element, not a wrapper (owner, 2026-12-15, the
 * plan's Q4): `<form>` already carries the semantics — submission, implicit
 * submit on Return, the `form` landmark once it is named — so the design
 * system adds only where its content stands. It gives its content `form`
 * (stamped as `data-ui-provides`); what is behind it is what is behind the
 * form. The form itself draws nothing.
 *
 * Labels and errors stay bound to their fields by the caller: they are
 * meaning, and WCAG's job.
 *
 * ```html
 * <form uiForm (submit)="save($event)">
 *   <input uiTextField placeholder="Име" aria-label="Име" />
 * </form>
 * ```
 *
 * The form's looks are new (a field in a form is plain): they are shown on
 * the showcase's Contexts page before any screen adopts them.
 *
 * @uiPurpose Makes a native form a context: the fields, toggles and pickers in
 *   it take their form look.
 * @uiSwiftUI `Form` with `.formStyle(.grouped)`
 * @uiAliases form, form context, grouped form, settings form, fields
 * @uiNotThis The rows a form groups are `ui-list-group` and `ui-list-row`.
 */
@Directive({
  selector: 'form[uiForm]',
  providers: [provideUiEnvironment(UiForm)],
  host: {
    class: 'ui-form',
    '[attr.data-ui-provides]': 'environment().context',
  },
})
export class UiForm implements UiEnvironmentSource {
  /** What the form gives what stands in it: the form, over what is behind it. */
  readonly environment = uiEnvironment(() => ({ context: 'form' }));
}
