import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { PartyMember } from '@creativo/domains/booking/components';
import type { BookingCartSystem } from '@creativo/domains/booking/systems';
import type {
  BarberId,
  LocalDate,
} from '@creativo/domains/foundation/primitives';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { SessionIdentityService } from '@creativo/features/shell';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import {
  BOOKER_SEAT,
  barberNameOf,
  bookerLabelOf,
  personLabelOf,
} from './booking-people.words';
import { formatBookingTime } from './booking-wall-clock';

/** The time sheet and the receipt identify the same seats and keep every start. */
@Component({
  selector: 'lib-booking-party-times',
  imports: [
    TranslocoDirective,
    UiAvatar,
    UiForegroundStyleDirective,
    UiTextDirective,
    UiListGroup,
    UiListRow,
    UiStack,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-list-group *transloco="let t">
      @if (shared(); as barber) {
        <ui-list-row uiLabelWraps>
          <ui-avatar
            uiLeading
            aria-hidden="true"
            uiControlSize="small"
            [uiName]="barber.name"
            [uiSrc]="barber.src"
          />
          {{ t('booking.review.withBarber', { name: barber.name }) }}
        </ui-list-row>
      }
      @for (person of people(); track person.key) {
        <ui-list-row uiAlignment="leading" uiLabelWraps>
          @if (person.label) {
            <ui-avatar
              uiLeading
              aria-hidden="true"
              uiControlSize="small"
              [uiName]="person.name"
              [uiSrc]="person.src"
            />
          }
          <ui-stack uiSpacing="tight">
            @if (person.label) {
              <span uiText uiFont="body">{{ person.label }}</span>
            }
            @for (line of person.lines; track line.key) {
              <ui-stack
                uiAxis="horizontal"
                uiSpacing="compact"
                uiAlignment="center"
              >
                @if (line.barber; as barber) {
                  @if (line.first) {
                    <ui-avatar
                      aria-hidden="true"
                      uiControlSize="small"
                      [uiName]="barber.name"
                      [uiSrc]="barber.src"
                    />
                  }
                  <span uiText uiFont="footnote" uiForegroundStyle="secondary">
                    {{ barber.name }}
                  </span>
                }
                <span uiText uiFont="subheadline">{{ line.time }}</span>
              </ui-stack>
            }
          </ui-stack>
        </ui-list-row>
      }
    </ui-list-group>
  `,
})
export class BookingPartyTimes {
  readonly layout =
    input.required<ReturnType<typeof BookingCartSystem.partyAssignments>>();
  readonly day = input.required<LocalDate>();
  readonly guests = input.required<readonly PartyMember.Guest[]>();
  private readonly words = inject(CatalogWording);
  private readonly catalog = inject(CatalogContentService);
  private readonly identity = inject(SessionIdentityService);
  private readonly transloco = inject(TranslocoService);

  protected readonly shared = computed(() => {
    const id = this.layout().sharedBarberId;
    return id === null ? null : this.barber(id);
  });

  protected readonly people = computed(() => {
    const booker = bookerLabelOf(
      this.identity.displayName(),
      this.transloco.translate('booking.party.you'),
    );
    return this.layout().groups.map(({ seatKey, services }) => {
      const self = seatKey === BOOKER_SEAT;
      const label =
        seatKey === null ? '' : personLabelOf(seatKey, this.guests(), booker);
      return {
        key: seatKey,
        label,
        name: self ? this.identity.displayName() : label,
        src: self ? this.identity.avatarUrl() : null,
        lines: services.map((line) => ({
          key: line.lineId,
          first: line.firstForBarber,
          barber:
            !this.shared() && line.startsChair
              ? this.barber(line.barberId)
              : null,
          time: formatBookingTime(
            this.day(),
            line.startMinutes,
            this.words.locale(),
          ),
        })),
      };
    });
  });

  private barber(id: BarberId) {
    return {
      name: barberNameOf(this.catalog.barbers(), id, (name) =>
        this.words.text(name),
      ),
      src:
        this.catalog.barberVms().find((barber) => barber.id === id)
          ?.avatarSrc ?? null,
    };
  }
}
