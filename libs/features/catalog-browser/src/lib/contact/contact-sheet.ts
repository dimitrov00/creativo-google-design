import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { ContactLink } from '@creativo/domains/marketing/components';
import { UiModalSheet, UiSheetHeadline } from '@creativo/ui/presentation';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { UiRichText, type UiRichImageSource } from '@creativo/ui/content';
import { opensNewTab } from './program-contact.presenter';
import { CONTACT_ICON, type ContactSheetVm } from './program-contact.vm';

/**
 * A role, a course or an event, opened: the picture its description opens
 * with as the header, its name, where it is worked, its
 * words in full and its description (`ui-rich-text`) when the page hands
 * them over, then the ways to answer
 * it — each a row that opens a call, a mail, the Instagram profile or the
 * link. Every row of `/careers`, `/courses` and `/events` opens it: the
 * row is the door to the thing, however many ways it is answered.
 *
 * It closes itself: a dismissal plays the sheet's exit, then `uiClosed`
 * tells the page to let go of the row.
 */
@Component({
  selector: 'cr-contact-sheet',
  imports: [
    TranslocoDirective,
    UiForegroundStyleDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiRichText,
    UiSheetHeadline,
    UiTextDirective,
  ],
  template: `
    <ng-container *transloco="let t">
      @if (uiContact(); as contact) {
        <ui-modal-sheet
          sheetId="contact-sheet"
          labelledBy="contact-sheet-title"
          uiPresentationSizing="automatic"
          [fitted]="true"
          [closeLabel]="t('programs.contact.close')"
          [open]="!closing()"
          [closing]="closing()"
          data-testid="contact-sheet"
          (dismissed)="closing.set(true)"
          (closeFinished)="finish()"
        >
          <span sheet-title>{{ contact.title }}</span>
          <div class="cr-contact-sheet">
            @if (contact.cover; as cover) {
              <!-- THE HEADER PICTURE: the one the description opens with.
                   Its place is held from the size its id carries. -->
              <figure
                class="cr-contact-sheet__cover"
                [style.aspect-ratio]="cover.aspectRatio"
                data-testid="contact-sheet-cover"
              >
                @if (uiImageSource()?.(cover.imageId); as address) {
                  <img decoding="async" [src]="address" [alt]="cover.alt" />
                }
              </figure>
            }
            <ui-sheet-headline>
              <h2
                id="contact-sheet-title"
                uiSheetLargeTitle
                uiText
                uiFont="largeTitle"
              >
                {{ contact.title }}
              </h2>
              <!-- When and where, each a Label whose glyph keeps to the
                   first line when its words wrap
                   (≙ HStack(alignment: .firstTextBaseline)), as the row
                   that opened the sheet says it. -->
              @if (contact.whenLine; as when) {
                <p
                  uiText
                  uiFont="subheadline"
                  uiForegroundStyle="secondary"
                  class="cr-contact-sheet__where"
                  data-testid="contact-sheet-when"
                >
                  <ui-label
                    uiIcon="view.calendar"
                    uiAlignment="firstTextBaseline"
                    >{{ when }}</ui-label
                  >
                </p>
              }
              @if (contact.workplaceTag || contact.shopsLine) {
                <p
                  uiText
                  uiFont="subheadline"
                  uiForegroundStyle="secondary"
                  class="cr-contact-sheet__where"
                  data-testid="contact-sheet-where"
                >
                  <ui-label
                    uiIcon="location.place"
                    uiAlignment="firstTextBaseline"
                  >
                    @if (contact.workplaceTag; as tag) {
                      {{ t('programs.workplace.' + tag) }}
                    }
                    @if (contact.workplaceTag && contact.shopsLine) {
                      ·
                    }
                    {{ contact.shopsLine }}</ui-label
                  >
                </p>
              }
            </ui-sheet-headline>
            @if (contact.summary; as summary) {
              <p
                class="cr-contact-sheet__summary"
                data-testid="contact-sheet-summary"
              >
                {{ summary }}
              </p>
            }
            @if (contact.body?.length) {
              <ui-rich-text
                [uiBlocks]="contact.body"
                [uiHeadingLevel]="3"
                [uiImageSource]="uiImageSource()"
                data-testid="contact-sheet-body"
              />
            }
            <h3 uiText uiFont="headline" class="cr-contact-sheet__ways">
              {{ t('programs.contact.choose') }}
            </h3>
            <ui-list-group>
              @for (link of contact.contacts; track link.contactMethod) {
                <a
                  uiListRow
                  uiSize="large"
                  [uiInteractive]="true"
                  [href]="link.href"
                  [attr.target]="newTab(link) ? '_blank' : null"
                  rel="noopener"
                  [attr.data-testid]="'contact-link-' + link.contactMethod"
                >
                  <span uiLeading>
                    <ui-icon
                      [uiName]="icons[link.contactMethod]"
                      aria-hidden="true"
                    />
                  </span>
                  {{ t('programs.contact.action.' + link.contactMethod) }}
                </a>
              }
            </ui-list-group>
          </div>
        </ui-modal-sheet>
      }
    </ng-container>
  `,
  styleUrl: './contact-sheet.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactSheetComponent {
  /** The thing to answer; `null` while no row is open. */
  readonly uiContact = input<ContactSheetVm | null>(null);
  /** Turns a picture the description names into its address; `null` holds its place empty. */
  readonly uiImageSource = input<UiRichImageSource | null>(null);
  /** The sheet has left: the page lets go of the row. */
  readonly uiClosed = output<void>();

  protected readonly icons = CONTACT_ICON;
  protected readonly closing = signal(false);

  protected newTab(link: ContactLink): boolean {
    return opensNewTab(link);
  }

  protected finish(): void {
    this.closing.set(false);
    this.uiClosed.emit();
  }
}
