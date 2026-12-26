import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  type UiAvatarDisplaySize,
  type UiAvatarOrbitFace,
  type UiAvatarSize,
  AVATAR_LOOKS,
  UiAvatar,
  UiAvatarGroup,
  UiAvatarOrbit,
} from '@creativo/ui/content';
import type { UiControlSize } from '@creativo/ui/foundations';
import { UiChip } from '@creativo/ui/selection-and-input';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import {
  UiLabel,
  UiFlow,
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { ScContextTable } from '@creativo/showcase/shared/context-table';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface AvatarImageSample {
  readonly size: UiAvatarSize;
  readonly src: string;
}

/**
 * The demo photos are the showcase's own files (`public/avatars/`), so the
 * page draws the same picture with or without a network. Each is a square
 * cut of a photo the repository already holds: three of the seed's invented
 * barbers (`tools/seed/media/barbers/`) and the client in the web app's
 * `work/finishing-touch.jpg`, the only face among its work photos.
 */
const PHOTO = {
  niko: '/avatars/niko.jpg',
  stefan: '/avatars/stefan.jpg',
  ivan: '/avatars/ivan.jpg',
  client: '/avatars/client.jpg',
} as const;

@Component({
  selector: 'cr-avatar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    UiCard,
    UiListGroup,
    UiListRow,
    UiToolbar,
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiAvatar,
    UiAvatarGroup,
    UiAvatarOrbit,
    UiButton,
    UiChip,
    UiFlow,
    UiLabel,
    UiStack,
  ],
  templateUrl: './avatar.page.html',
  styleUrl: './avatar.page.css',
})
export class AvatarPage {
  /** The «In context» table: the element's own, read as it resolves. */
  protected readonly looks = AVATAR_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-avatar__fallback',
      label: 'Initial',
      note: 'Shown while the photo loads, or when there is none.',
    },
    {
      target: 'ui-avatar',
      label: 'Disc',
      note: 'Always round; the photo covers it.',
      side: 'bottom',
      at: 0.8,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'ui-avatar', axis: 'block' },
  ];

  /** The full avatar ladder — extraLarge is the avatar-only portrait tier. */
  protected readonly sizes: UiAvatarSize[] = [
    'small',
    'regular',
    'large',
    'extraLarge',
  ];

  protected readonly imageSamples: AvatarImageSample[] = [
    { size: 'small', src: PHOTO.client },
    { size: 'regular', src: PHOTO.stefan },
    { size: 'large', src: PHOTO.ivan },
    { size: 'extraLarge', src: PHOTO.niko },
  ];

  /** The group rides the shared control ladder — no portrait tier for a cluster. */
  protected readonly groupSizes: UiControlSize[] = [
    'small',
    'regular',
    'large',
  ];

  /** The orbit's centre: the one the picture is about. */
  protected readonly orbitCenter: UiAvatarOrbitFace = {
    id: 'center',
    name: 'Ada Lovelace',
    avatarSrc: PHOTO.niko,
  };

  /** Eight people around her — five seated, the count in the sixth seat. */
  protected readonly orbitFaces: readonly UiAvatarOrbitFace[] = [
    { id: 'p1', name: 'Grace Hopper', avatarSrc: PHOTO.stefan },
    { id: 'p2', name: 'Edsger Dijkstra', avatarSrc: null },
    { id: 'p3', name: 'Alan Turing', avatarSrc: PHOTO.client },
    { id: 'p4', name: 'Barbara Liskov', avatarSrc: PHOTO.ivan },
    { id: 'p5', name: 'Donald Knuth', avatarSrc: null },
    { id: 'p6', name: 'Frances Allen', avatarSrc: null },
    { id: 'p7', name: 'Ken Thompson', avatarSrc: null },
    { id: 'p8', name: 'Radia Perlman', avatarSrc: null },
  ];

  /** Two around her: the inner orbit's first seats. */
  protected readonly orbitPair = this.orbitFaces.slice(0, 2);

  /** Guaranteed-to-fail source — demonstrates the error → placeholder path. */
  protected readonly brokenSrc = 'https://example.invalid/x.png';

  /** A display tier (`tile`, `extraLarge`) goes on `uiDisplaySize`; a rung
   *  of the control scale on `uiControlSize`. */
  protected isDisplaySize(size: UiAvatarSize): size is UiAvatarDisplaySize {
    return size === 'tile' || size === 'extraLarge';
  }
  protected controlSizeOf(size: UiAvatarSize): UiControlSize | undefined {
    return this.isDisplaySize(size) ? undefined : size;
  }
  protected displaySizeOf(size: UiAvatarSize): UiAvatarDisplaySize | undefined {
    return this.isDisplaySize(size) ? size : undefined;
  }
  /** The input a size is written on, for the figure's code. */
  protected inputOf(size: UiAvatarSize): string {
    return this.isDisplaySize(size) ? 'uiDisplaySize' : 'uiControlSize';
  }
}
