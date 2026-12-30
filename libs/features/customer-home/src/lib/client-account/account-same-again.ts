import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { UiBadge } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAsyncImage, UiAvatar, UiAvatarGroup } from '@creativo/ui/content';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiStack, UiCard } from '@creativo/ui/layout-and-organization';

import { UiNotice } from '@creativo/ui/presentation';
import type { SameAgainVm } from './same-again.vm';

/**
 * «ЗАПАЗИ ПАК» (Home, round 10's «P, for every booking», 2026-12-21): the
 * latest booking — had, or still ahead — offered again, worded so that
 * nobody has to guess.
 *
 * - The first line says which booking it copies and when that is
 *   («Последно посещение: 6 декември», «Предстоящ час: 28 декември»), so
 *   the day never reads as the one being booked. A client with a visit
 *   booked books the same again after it, to line several up.
 * - Every service is a line led by its OWN cover (owner, 2026-12-21: two
 *   distinct services are two pictures, never one standing for both) —
 *   44, the regular rung, a thing's tile with the catalogue row's radius
 *   and placeholder — then its name and the variant chosen in it as a
 *   badge (the booking review's token). The picture is decoration; the
 *   words name the service. In a party, each person's lines sit under
 *   «За теб» / «За Мартин».
 * - The barber is a line, never a portrait: a small face (24, a mark
 *   beside the words, ≙ `.frame(width: 24, height: 24)` on the image),
 *   centred under the pictures, and «с Иван» 8 after it, a `Label`'s
 *   icon-to-title step (owner, 2026-12-21: the face under the pictures,
 *   the name close beside it) — ONCE under everything when the whole visit had one barber,
 *   per group only when it had several. A seat left open shows the
 *   «anyone» mark and «с първия свободен бръснар».
 * - What changed is a warning notice, never a quiet footnote: its mark
 *   leading the title at the top, «Какво ще е различно», and every change
 *   a sentence under it.
 * - The primary repeat action follows the details and any warning so the
 *   client knows what will be copied. A separate row starts a fresh booking.
 */
@Component({
  selector: 'lib-account-same-again',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    UiAsyncImage,
    UiAvatar,
    UiAvatarGroup,
    UiBadge,
    UiButton,
    UiCard,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiNotice,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
  ],
  template: `
    @let again = vm();
    <ui-card data-testid="account-same-again">
      <ui-stack uiSpacing="regular" uiAlignment="leading">
        <span
          uiText
          uiFont="subheadline"
          uiForegroundStyle="secondary"
          data-testid="account-same-again-when"
          >{{ again.when }}</span
        >
        <ui-stack
          uiSpacing="compact"
          uiAlignment="leading"
          uiFrame
          uiFrameMaxWidth="infinity"
        >
          <ul
            class="account-same-again__people"
            role="list"
            uiFrame
            uiFrameMaxWidth="infinity"
          >
            @for (person of again.people; track $index) {
              <li
                class="account-same-again__person"
                data-testid="account-same-again-person"
              >
                @if (person.forWhom) {
                  <ui-stack
                    uiAxis="horizontal"
                    uiAlignment="center"
                    uiSpacing="compact"
                  >
                    <ui-avatar
                      aria-hidden="true"
                      uiControlSize="small"
                      [uiName]="person.name"
                      [uiSrc]="person.avatarSrc"
                    />
                    <span
                      uiText
                      uiFont="footnote"
                      uiForegroundStyle="secondary"
                      data-testid="account-same-again-for"
                      >{{ person.forWhom }}</span
                    >
                  </ui-stack>
                }
                @for (group of person.groups; track $index) {
                  @for (service of group.services; track $index) {
                    <span class="account-same-again__service">
                      <!-- Its own cover, as the owner uploaded it. None (or
                           still resolving): the catalogue's placeholder
                           glyph at the same size, so nothing jumps. -->
                      <ui-async-image
                        class="account-same-again__thumb"
                        uiRadius="regular"
                        uiRatio="1"
                        [uiSrc]="service.coverSrc"
                        [uiAlt]="''"
                        data-testid="account-same-again-cover"
                      >
                        <span
                          uiPlaceholder
                          class="account-same-again__fallback"
                        >
                          <ui-icon
                            uiName="service.placeholder"
                            uiForegroundStyle="secondary"
                          />
                        </span>
                      </ui-async-image>
                      <span class="account-same-again__name">
                        <span
                          uiText
                          uiFont="headline"
                          data-testid="account-same-again-service"
                          >{{ service.name }}</span
                        >
                        @if (service.variant) {
                          <span
                            uiBadge
                            data-testid="account-same-again-variant"
                            >{{ service.variant }}</span
                          >
                        }
                      </span>
                    </span>
                  }
                  @if (group.barber; as barber) {
                    <ng-container
                      [ngTemplateOutlet]="barberLine"
                      [ngTemplateOutletContext]="{ $implicit: barber }"
                    />
                  }
                }
              </li>
            }
          </ul>
          @if (again.barber; as barber) {
            <ng-container
              [ngTemplateOutlet]="barberLine"
              [ngTemplateOutletContext]="{ $implicit: barber }"
            />
          }
        </ui-stack>

        @if (again.notes.length > 0) {
          <ui-notice
            uiTone="warning"
            uiFrame
            uiFrameMaxWidth="infinity"
            data-testid="account-same-again-notice"
          >
            <p uiNoticeTitle>{{ again.notesTitle }}</p>
            @if (again.awayFaces.length) {
              <ui-avatar-group aria-hidden="true" uiControlSize="small">
                @for (face of again.awayFaces; track $index) {
                  <ui-avatar [uiName]="face.name" [uiSrc]="face.src" />
                }
              </ui-avatar-group>
            }
            @for (note of again.notes; track $index) {
              <p
                class="account-same-again__note"
                data-testid="account-same-again-note"
              >
                {{ note }}
              </p>
            }
          </ui-notice>
        }
        <a
          uiButton
          uiPrimaryAction
          class="account-same-again__repeat"
          routerLink="/book"
          [queryParams]="{ repeat: again.visitId }"
          data-testid="account-same-again-book"
          ><ui-icon uiName="visit.repeat" />{{ again.book }}</a
        >
      </ui-stack>
    </ui-card>

    <ng-template #barberLine let-barber>
      <span
        class="account-same-again__barber"
        data-testid="account-same-again-barber"
      >
        @if (barber.anyBarber) {
          <ui-avatar
            class="account-same-again__face"
            uiControlSize="small"
            uiIcon="booking.anyBarber"
            aria-hidden="true"
          />
        } @else {
          <ui-avatar
            class="account-same-again__face"
            uiControlSize="small"
            [uiSrc]="barber.avatarSrc"
            [uiName]="barber.name"
            aria-hidden="true"
          />
        }
        <span
          uiText
          uiFont="subheadline"
          uiForegroundStyle="secondary"
          data-testid="account-same-again-who"
          >{{ barber.withWhom }}</span
        >
      </span>
    </ng-template>
  `,
  styleUrl: './account-same-again.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSameAgain {
  /** The card's words (`sameAgainVm`). */
  readonly vm = input.required<SameAgainVm>();
}
