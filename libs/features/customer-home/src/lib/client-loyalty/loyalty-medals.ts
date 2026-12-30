import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import type { Locale } from '@creativo/domains/foundation/primitives';
import type { ClientAchievement } from '@creativo/domains/loyalty/systems';
import { UiCard } from '@creativo/ui/layout-and-organization';
import { UiMedal } from '@creativo/ui/loyalty';
import { barberFaces } from '../client-achievements/barber-faces';
import { clientMedalVm } from '../client-achievements/client-achievements.presenter';

/** The medals closest to a level, as the achievements page draws them. */
@Component({
  selector: 'lib-loyalty-medals',
  imports: [UiCard, UiMedal],
  template: `
    <ui-card uiTone="elevated" uiPadding="regular">
      <div class="loyalty-medals">
        @for (medal of medals(); track medal.id) {
          @let face = medal.barberId ? faces().get(medal.barberId) : null;
          <ui-medal
            [uiState]="medal.state"
            [uiIcon]="medal.icon"
            [uiSrc]="face?.src ?? null"
            [uiMonogram]="face?.monogram ?? null"
            [uiLevel]="medal.level"
            [uiTitle]="medal.title"
            [uiCaption]="medal.caption"
            [uiValue]="medal.value"
            [uiLabel]="medal.label"
          />
        }
      </div>
    </ui-card>
  `,
  styleUrl: './loyalty-medals.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoyaltyMedals {
  readonly entries = input.required<readonly ClientAchievement[]>();
  readonly lang = input.required<Locale>();

  private readonly transloco = inject(TranslocoService);
  protected readonly faces = barberFaces(this.entries, this.lang);
  protected readonly medals = computed(() =>
    this.entries().map((entry) =>
      clientMedalVm(entry, this.lang(), (key, values) =>
        this.transloco.translate(
          `account.achievements.${key}`,
          values,
          this.lang(),
        ),
      ),
    ),
  );
}
