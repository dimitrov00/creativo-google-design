import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiPassCompanion, type UiCompanionLook } from '@creativo/ui/loyalty';
import {
  UiModalSheet,
  UiSheetGrabber,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiSwitch } from '@creativo/ui/selection-and-input';
import { CompanionMotionStore } from './companion-motion.store';

/** Show only today's companion. Motion preferences apply immediately. */
@Component({
  selector: 'lib-companion-guide',
  imports: [
    TranslocoDirective,
    UiPassCompanion,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetGrabber,
    UiSheetHeadline,
    UiStack,
    UiSwitch,
    UiTextDirective,
  ],
  templateUrl: './companion-guide.html',
  styleUrl: './companion-guide.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionGuide {
  readonly look = input.required<UiCompanionLook>();
  readonly closed = output<void>();
  protected readonly motion = inject(CompanionMotionStore);
  protected readonly closing = signal(false);
}
