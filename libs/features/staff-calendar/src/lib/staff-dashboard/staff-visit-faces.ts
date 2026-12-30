import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiAvatar, UiAvatarGroup } from '@creativo/ui/content';

export type StaffVisitFace = {
  readonly name: string;
  readonly src: string | null;
};

/** A visit's named participants, in the same order as the adjacent text.
 * Names stay in that text for assistive technology, including the overflow. */
@Component({
  selector: 'lib-staff-visit-faces',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiAvatar, UiAvatarGroup],
  host: { 'aria-hidden': 'true' },
  template: `
    @if (people().length > 1) {
      <ui-avatar-group
        uiControlSize="small"
        [uiOverflow]="people().length > 2 ? people().length - 2 : 0"
      >
        @for (person of people().slice(0, 2); track $index) {
          <ui-avatar uiDecorative [uiName]="person.name" [uiSrc]="person.src" />
        }
      </ui-avatar-group>
    } @else if (people()[0]; as person) {
      <ui-avatar
        uiDecorative
        uiControlSize="small"
        [uiName]="person.name"
        [uiSrc]="person.src"
      />
    }
  `,
})
export class StaffVisitFaces {
  readonly people = input.required<readonly StaffVisitFace[]>();
}
