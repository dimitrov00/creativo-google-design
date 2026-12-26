import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAsyncImage } from '@creativo/ui/content';
import { UiIcon } from '@creativo/ui/foundations';
import { UiLabel, UiStack } from '@creativo/ui/layout-and-organization';

import { type CameraCaptureState, UiCameraCapture } from '@creativo/ui/inputs';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';
import { CrCameraStandIn } from './camera-stand-in';

/** Bytes in a kilobyte, for the caption that reads the picture's size out. */
const KILOBYTE = 1024;

@Component({
  selector: 'cr-camera-capture-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CrCameraStandIn,
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiAsyncImage,
    UiButton,
    UiCameraCapture,
    UiIcon,
    UiLabel,
    UiStack,
  ],
  templateUrl: './camera-capture.page.html',
  styleUrl: './camera-capture.page.css',
})
export class CameraCapturePage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-camera-capture__view',
      label: 'Viewfinder',
      note: 'The picture’s own shape, 3 to 4 unless uiRatio says otherwise. Black until the stream is up.',
    },
    {
      target: '.ui-camera-capture__status',
      label: 'Status line',
      note: 'The state in the host’s words, in a polite status region.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-camera-capture__view', axis: 'block' },
    { target: '.ui-camera-capture__view', axis: 'inline' },
  ];

  /** Usage: whether the viewfinder is up. The host renders it on a press. */
  protected readonly taking = signal(false);
  /** What the open viewfinder last reported; `null` while it is not up. */
  protected readonly cameraState = signal<CameraCaptureState | null>(null);
  /** The picture taken, as an object URL the page owns. */
  protected readonly picture = signal<string | null>(null);
  /** What `uiCaptured` handed over, read out under the demo. */
  protected readonly taken = signal('none yet');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.release());
  }

  /** The press that asks for the camera: the viewfinder is rendered now. */
  protected open(): void {
    this.cameraState.set('starting');
    this.taking.set(true);
  }

  /** The one picture: kept, shown, and the viewfinder taken down. */
  protected keep(picture: Blob): void {
    this.release();
    this.picture.set(URL.createObjectURL(picture));
    this.taken.set(
      `${picture.type}, ${Math.round(picture.size / KILOBYTE)} kB`,
    );
    this.taking.set(false);
  }

  /** Lets the last picture's object URL go. */
  private release(): void {
    const url = this.picture();
    if (url !== null) URL.revokeObjectURL(url);
  }
}
