import { Directive } from '@angular/core';
import { UiFontDirective } from './font.directive';
import { UiWeightDirective } from './weight.directive';
import { UiForegroundStyleDirective } from '../color/foreground.directive';
import { UiLineLimitDirective } from './line-limit.directive';

/**
 * ≙ SwiftUI `Text("…").font(.title).fontWeight(.bold).foregroundStyle(.accent)`
 * — bundles the common text modifiers via `hostDirectives` composition
 * instead of a monolithic typography directive; each atomic modifier still
 * writes its own `data-*` attribute independently. It carries
 * `uiLineLimit` (≙ `.lineLimit(_:)`) too.
 *
 * @uiPurpose Sets font, weight and colour on a piece of text in one attribute.
 * @uiSwiftUI `Text` with `.font(_:)`, `.fontWeight(_:)`,
 *   `.foregroundStyle(_:)` and `.lineLimit(_:)`
 * @uiAliases text, typography, label, heading, paragraph
 */
@Directive({
  selector: '[uiText]',
  hostDirectives: [
    { directive: UiFontDirective, inputs: ['uiFont'] },
    { directive: UiWeightDirective, inputs: ['uiWeight'] },
    { directive: UiForegroundStyleDirective, inputs: ['uiForegroundStyle'] },
    { directive: UiLineLimitDirective, inputs: ['uiLineLimit'] },
  ],
})
export class UiTextDirective {}
