import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiCodeField } from '@creativo/ui/controls';
import { UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { type CodeScannerState, UiCodeScanner } from '@creativo/ui/patterns';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { CrScannerStandIn } from './scanner-stand-in';

const VIEWFINDER: ScAnatomyPart = {
  target: '.ui-code-scanner__view',
  label: 'Viewfinder',
  note: 'A square the camera fills. Black until the stream is up.',
  at: 0.1,
};

const FRAME: ScAnatomyPart = {
  target: '.ui-code-scanner__frame',
  label: 'Frame',
  note: 'A light frame over the live picture that says where to hold the code. Drawn only while scanning.',
};

const STATUS: ScAnatomyPart = {
  target: '.ui-code-scanner__status',
  label: 'Status line',
  note: 'The state in the host’s words, in a polite status region.',
  side: 'bottom',
};

/** The pieces at rest, and with the frame the scanner draws while it scans. */
const PARTS_AT_REST: readonly ScAnatomyPart[] = [VIEWFINDER, STATUS];
const PARTS_SCANNING: readonly ScAnatomyPart[] = [VIEWFINDER, FRAME, STATUS];

@Component({
  selector: 'cr-code-scanner-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CrScannerStandIn,
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCodeField,
    UiCodeScanner,
    UiLabel,
    UiStack,
  ],
  templateUrl: './code-scanner.page.html',
  styleUrl: './code-scanner.page.css',
})
export class CodeScannerPage {
  /** What the diagram's own scanner last reported. */
  protected readonly heroState = signal<CodeScannerState>('starting');

  /**
   * The element's pieces, found on the live element by selector. The frame
   * is in the DOM only while the scanner scans, so it is named only then.
   */
  protected readonly anatomyParts = computed(() =>
    this.heroState() === 'scanning' ? PARTS_SCANNING : PARTS_AT_REST,
  );
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-code-scanner__view', axis: 'block' },
    { target: '.ui-code-scanner__view', axis: 'inline' },
  ];

  /** Usage: whether the scanner is up. The host renders it on a press. */
  protected readonly scanning = signal(false);
  /** What the open scanner last reported; `null` while it is not up. */
  protected readonly state = signal<CodeScannerState | null>(null);
  /** The field's code: typed, or put there by a scan. */
  protected readonly code = signal('');
  /** What `uiDetected` handed over, read out under the demo. */
  protected readonly detected = signal('none yet');

  /** The press that asks for the camera: the scanner is rendered now. */
  protected open(): void {
    this.state.set('starting');
    this.scanning.set(true);
  }

  /** The one value: into the field, and the scanner taken down. */
  protected scanned(code: string): void {
    this.code.set(code);
    this.detected.set(code);
    this.scanning.set(false);
  }
}
