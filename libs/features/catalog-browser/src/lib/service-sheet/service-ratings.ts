import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  resource,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { FeedbackCall } from '@creativo/domains/customers/components';
import type {
  BarberId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { FEEDBACK_CALL_PORTS } from '@creativo/infrastructure/ports';
import {
  UiTextDirective,
  UiForegroundStyleDirective,
} from '@creativo/ui/foundations';
import {
  UiChoiceMenu,
  type UiChoiceOption,
} from '@creativo/ui/selection-and-input';
import {
  UiDisclosureGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { CatalogWording } from '../content/catalog-wording.service';
import type { BarberVm } from '../content/catalog.vm';
import { ratingsVm } from './service-ratings.presenter';

@Component({
  selector: 'cr-service-ratings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './service-ratings.html',
  imports: [
    UiNotice,
    TranslocoDirective,
    UiButton,
    UiChoiceMenu,
    UiDisclosureGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
    UiForegroundStyleDirective,
  ],
})
export class ServiceRatings {
  readonly serviceId = input.required<ServiceId>();
  readonly allLabel = input.required<string>();
  readonly performers =
    input.required<readonly { readonly barber: BarberVm }[]>();
  protected readonly words = inject(CatalogWording);
  private readonly injector = inject(Injector);
  protected readonly open = linkedSignal(() => {
    this.serviceId();
    return false;
  });
  private readonly chosen = linkedSignal<BarberId | null>(() => {
    this.serviceId();
    return null;
  });
  protected readonly selected = computed(() => {
    const performers = this.performers();
    return performers.length > 1
      ? (performers.find(({ barber }) => barber.id === this.chosen())?.barber
          .id ?? null)
      : null;
  });
  protected readonly options = computed<readonly UiChoiceOption[]>(() => [
    { id: '', label: this.allLabel(), testId: 'ratings-all' },
    ...this.performers().map(({ barber }) => ({
      id: barber.id,
      label: this.words.text(barber.name),
      avatarSrc: barber.avatarSrc || null,
      testId: 'ratings-for-' + barber.id,
    })),
  ]);
  protected choose(id: string): void {
    this.chosen.set(
      this.performers().find(({ barber }) => barber.id === id)?.barber.id ??
        null,
    );
  }
  protected readonly request = resource({
    params: () =>
      this.open()
        ? { serviceId: this.serviceId(), barberId: this.selected() }
        : undefined,
    loader: ({ params }) =>
      this.injector.get(FEEDBACK_CALL_PORTS).readServiceRatings(params),
  });
  protected readonly report = computed(() => {
    const answer = this.request.hasValue() ? this.request.value() : null;
    return answer?.ok
      ? ratingsVm(
          answer.value,
          FeedbackCall.summary(answer.value),
          this.words.locale(),
        )
      : null;
  });
}
