import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
} from '@angular/core';
import { UiBadge } from '@creativo/ui/button';
import type { UiIconName } from '@creativo/ui/icons';
import { UiFlow, UiStack } from '@creativo/ui/layout';
import { UiSectionHeader } from '@creativo/ui/patterns';

/** One display capsule — an optional semantic glyph beside its label. */
export interface CapsuleVm {
  readonly label: string;
  /** Semantic icon key (registry); omitted for capsules with no mark. */
  readonly icon?: UiIconName;
}

/**
 * Headed capsule list — the service sheet's "options" section: an h3
 * heading over a wrapping row of non-interactive display capsules. The
 * heading is a `ui-section-header`, so it speaks as its container says
 * (the sheet's sections say `increased`: a module head, client card #10).
 *
 * Capsules are for OPTIONS: mutually-exclusive, descriptive choices that
 * re-price one service. A manifest of things that exist elsewhere in the
 * app (a bundle's members) is NOT this shape — that's a navigable list
 * with a disclosure chevron (HIG, App Store bundle pages), which is why
 * the includes section left this component.
 *
 * All DS: `span[uiBadge]` at the large size tier (`uiSize="large"`, the
 * chunky display rhythm — list-row naming precedent) inside `ui-flow`
 * (the wrapping chip cluster). Capsules HUG their labels on every width —
 * the buttons-hug ruling — so no column morph, no local layout CSS. The
 * list semantics ride ARIA roles (item count still announced to AT). The
 * glyph is the badge's own `uiIcon` (2026-09-28): one grammar for a glyph
 * on a capsule, never a `ui-icon` projected by hand.
 */
@Component({
  selector: 'cr-capsule-list',
  imports: [UiBadge, UiFlow, UiSectionHeader, UiStack],
  template: `
    <ui-stack uiSpacing="compact">
      <ui-section-header>
        <h3 uiTitle>{{ heading() }}</h3>
      </ui-section-header>
      <ui-flow uiSpacing="compact" uiAlignment="leading" role="list">
        @for (item of items(); track $index) {
          <span
            uiBadge
            uiSize="large"
            role="listitem"
            [uiIcon]="item.icon ?? null"
            >{{ item.label }}</span
          >
        }
      </ui-flow>
    </ui-stack>
  `,
  // Unscoped (landing sheet-section convention for DS-composed internals).
  encapsulation: ViewEncapsulation.None,
  styleUrl: './capsule-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CapsuleListComponent {
  readonly heading = input.required<string>();
  readonly items = input.required<readonly CapsuleVm[]>();
}
