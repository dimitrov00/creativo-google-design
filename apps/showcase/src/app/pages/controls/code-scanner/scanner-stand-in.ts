import { Directive, HostAttributeToken, inject } from '@angular/core';
import {
  CODE_SCANNER_DETECTOR,
  CODE_SCANNER_MEDIA,
  type CodeDetector,
} from '@creativo/ui/patterns';
import {
  type StandInPainter,
  cameraAnswer,
  standInCamera,
} from '../camera-capture/camera-stand-in';

/** The code the stand-in reader finds. */
export const STAND_IN_CODE = 'GIFT2025';

/** The frames the `reads` stand-in looks at before it finds the code. */
const FRAMES_BEFORE_THE_CODE = 8;

/** The modules along one side of the drawn code. */
const MODULES = 21;
/** A finder pattern's side, in modules. */
const FINDER = 7;

/** Whether a module of the drawn code is dark: a fixed pattern, never random. */
function isDark(column: number, row: number): boolean {
  return (column * 7 + row * 13 + column * row) % 3 === 0;
}

/** One of the three corner squares a code is found by. */
function paintFinder(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  module: number,
): void {
  context.fillStyle = '#1f1f1f';
  context.fillRect(left, top, module * FINDER, module * FINDER);
  context.fillStyle = '#ffffff';
  context.fillRect(
    left + module,
    top + module,
    module * (FINDER - 2),
    module * (FINDER - 2),
  );
  context.fillStyle = '#1f1f1f';
  context.fillRect(
    left + module * 2,
    top + module * 2,
    module * (FINDER - 4),
    module * (FINDER - 4),
  );
}

/**
 * The scanner sample's picture: a printed ticket with a square code on it,
 * held to the camera. The code is a drawing in a code's shape. It says
 * nothing, and no reader could read it.
 */
export const paintTicket: StandInPainter = (context, width, height) => {
  context.fillStyle = '#8a8a8a';
  context.fillRect(0, 0, width, height);
  const side = width * 0.62;
  const left = (width - side) / 2;
  const top = (height - side) / 2;
  const margin = side * 0.12;
  context.fillStyle = '#ffffff';
  context.fillRect(
    left - margin,
    top - margin,
    side + margin * 2,
    side + margin * 2,
  );
  const module = side / MODULES;
  context.fillStyle = '#1f1f1f';
  for (let row = 0; row < MODULES; row += 1) {
    for (let column = 0; column < MODULES; column += 1) {
      const inFinder =
        (column < FINDER + 1 && row < FINDER + 1) ||
        (column >= MODULES - FINDER - 1 && row < FINDER + 1) ||
        (column < FINDER + 1 && row >= MODULES - FINDER - 1);
      if (inFinder || !isDark(column, row)) continue;
      context.fillRect(
        left + column * module,
        top + row * module,
        module,
        module,
      );
    }
  }
  paintFinder(context, left, top, module);
  paintFinder(context, left + side - module * FINDER, top, module);
  paintFinder(context, left, top + side - module * FINDER, module);
};

/** A reader that never finds a code: the scan goes on. */
const blindDetector: CodeDetector = {
  detect: () => Promise.resolve([]),
};

/** A reader that finds the code once it has looked at a few frames. */
function readingDetector(): CodeDetector {
  let frames = 0;
  return {
    detect: () => {
      frames += 1;
      return Promise.resolve(
        frames < FRAMES_BEFORE_THE_CODE ? [] : [{ rawValue: STAND_IN_CODE }],
      );
    },
  };
}

/** The attribute's value as written on the scanner. */
function standInOf(): string | null {
  return inject(new HostAttributeToken('crScannerStandIn'), {
    optional: true,
  });
}

/**
 * Hands the `ui-code-scanner` it stands on a stand-in camera and a
 * stand-in reader in place of the device's. `crScannerStandIn` takes the
 * camera's four answers (`picture`, `waiting`, `refused`, `missing`), where
 * `picture` is a camera that shows a code the reader never finds, and two
 * of its own: `reads`, a reader that finds the code after a few frames, and
 * `noDetector`, an engine with nothing to read a frame with. The value is
 * read as a plain attribute when the scanner is made, so it is written as
 * one, never bound.
 */
@Directive({
  selector: '[crScannerStandIn]',
  providers: [
    {
      provide: CODE_SCANNER_MEDIA,
      useFactory: () => {
        const standIn = standInOf();
        const answer = standIn === 'reads' ? 'picture' : cameraAnswer(standIn);
        return () => standInCamera(answer, paintTicket);
      },
    },
    {
      provide: CODE_SCANNER_DETECTOR,
      useFactory: () => {
        const standIn = standInOf();
        if (standIn === 'noDetector') return null;
        return () => (standIn === 'reads' ? readingDetector() : blindDetector);
      },
    },
  ],
})
export class CrScannerStandIn {}
