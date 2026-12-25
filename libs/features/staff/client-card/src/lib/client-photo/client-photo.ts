import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { UiAsyncImage, UiAvatar } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/modifiers';
import { UiListGroup, UiListRow } from '@creativo/ui/patterns';
import type { ClientCardCatalog } from '../client-card.contracts';
import { ClientCardStore } from '../client-card.store';

/** The shape a picture with no stored size is drawn in. */
const UNKNOWN_RATIO = '4 / 3';

/**
 * ONE PAST CUT, read-only: the picture in its own shape and the barber who
 * made it. The sheet's bar names its day, so the page has no large title.
 * The visit's own photo page, with what can be done to a photo, is the
 * visit editor's.
 */
@Component({
  selector: 'lib-client-photo',
  imports: [
    TranslocoDirective,
    UiAsyncImage,
    UiAvatar,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  templateUrl: './client-photo.html',
  styleUrl: './client-photo.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientPhotoPage {
  /** The `h2`'s id: the sheet's page container is labelled by it. */
  readonly titleId = input.required<string>();
  readonly photoId = input.required<string>();
  readonly catalog = input.required<ClientCardCatalog>();

  private readonly store = inject(ClientCardStore);

  protected readonly photo = computed(() =>
    this.store.photoById(this.photoId()),
  );
  protected readonly ratio = computed(() => {
    const photo = this.photo();
    return photo?.width && photo.height
      ? `${photo.width} / ${photo.height}`
      : UNKNOWN_RATIO;
  });
  protected readonly barber = computed(() => {
    const barberId = this.photo()?.barberId ?? null;
    const name = barberId === null ? null : this.catalog().barberName(barberId);
    return barberId === null || name === null
      ? null
      : { name, avatarSrc: this.catalog().barberAvatarSrc(barberId) };
  });
}
