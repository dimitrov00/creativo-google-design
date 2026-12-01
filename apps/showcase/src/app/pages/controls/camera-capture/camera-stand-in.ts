import { Directive, HostAttributeToken, inject } from '@angular/core';
import { CAMERA_MEDIA } from '@creativo/ui/patterns';

/**
 * How a stand-in camera answers the viewfinder that asks for it: `picture`
 * hands over a stream, `waiting` never answers, `refused` is a person's or
 * a policy's no, and `missing` is a device with no camera to give.
 */
export type CameraStandIn = 'picture' | 'waiting' | 'refused' | 'missing';

/** Draws a stand-in's one frame on a canvas of the given size. */
export type StandInPainter = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) => void;

/** The stand-in's frame: a phone's back camera held upright, 3 to 4. */
const WIDTH = 720;
const HEIGHT = 960;

/** One canvas per picture; every viewfinder that asks is handed a stream of it. */
const canvases = new Map<StandInPainter, HTMLCanvasElement>();

/** What the engine throws when a camera cannot be had, by its name. */
const failure = (name: string): Error =>
  Object.assign(new Error(name), { name });

/**
 * A live stream of a drawn picture, or `null` where the engine cannot
 * capture a canvas. No device is asked for anything.
 */
function pictureStream(paint: StandInPainter): MediaStream | null {
  let canvas = canvases.get(paint) ?? null;
  if (canvas === null) {
    canvas = document.createElement('canvas');
    if (typeof canvas.captureStream !== 'function') return null;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    canvases.set(paint, canvas);
  }
  const context = canvas.getContext('2d');
  if (context === null) return null;
  const draw = (): void => paint(context, WIDTH, HEIGHT);
  draw();
  const stream = canvas.captureStream();
  // A capture sends a frame when its canvas is painted: the picture is
  // painted again once the stream is taken, so the viewfinder has a first
  // frame to show.
  requestAnimationFrame(() => {
    draw();
    requestAnimationFrame(draw);
  });
  setTimeout(draw, 250);
  return stream;
}

/**
 * A camera for the samples, in the shape of `CAMERA_MEDIA`: the answer a
 * viewfinder gets when it asks. The documentation site has no camera to
 * ask a reader for when a page opens, so the samples are driven the way
 * the elements' own specs drive them, with a double. An engine that cannot
 * make the picture answers as a device with no camera.
 */
export function standInCamera(
  answer: CameraStandIn,
  paint: StandInPainter,
): Promise<MediaStream> {
  switch (answer) {
    case 'waiting':
      // Never settles: the view stays in its first state.
      return new Promise<MediaStream>(() => undefined);
    case 'refused':
      return Promise.reject(failure('NotAllowedError'));
    case 'missing':
      return Promise.reject(failure('NotFoundError'));
    case 'picture': {
      const stream = pictureStream(paint);
      return stream === null
        ? Promise.reject(failure('NotFoundError'))
        : Promise.resolve(stream);
    }
  }
}

/**
 * The camera sample's picture: a head and shoulders against a wall, in
 * greys, as a visit's photo is framed. Drawn, so it is nobody's portrait.
 */
export const paintPortrait: StandInPainter = (context, width, height) => {
  context.fillStyle = '#d2d2d2';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#bdbdbd';
  context.fillRect(0, height * 0.8, width, height * 0.2);
  context.fillStyle = '#6f6f6f';
  // The shoulders: the upper half of an ellipse that stands on the floor.
  context.beginPath();
  context.ellipse(width / 2, height, width * 0.4, height * 0.38, 0, Math.PI, 0);
  context.fill();
  // The neck, then the head over it.
  context.fillRect(width * 0.43, height * 0.5, width * 0.14, height * 0.16);
  context.beginPath();
  context.arc(width / 2, height * 0.42, width * 0.2, 0, Math.PI * 2);
  context.fill();
};

const ANSWERS: readonly CameraStandIn[] = [
  'picture',
  'waiting',
  'refused',
  'missing',
];

/** The attribute's value as an answer; anything else is a missing camera. */
export function cameraAnswer(value: string | null): CameraStandIn {
  return ANSWERS.find((answer) => answer === value) ?? 'missing';
}

/**
 * Hands the `ui-camera-capture` it stands on a stand-in camera in place of
 * the device's: `crCameraStandIn="picture"`, `"waiting"`, `"refused"` or
 * `"missing"`. The value is read as a plain attribute when the viewfinder
 * is made, so it is written as one, never bound.
 */
@Directive({
  selector: '[crCameraStandIn]',
  providers: [
    {
      provide: CAMERA_MEDIA,
      useFactory: () => {
        const answer = cameraAnswer(
          inject(new HostAttributeToken('crCameraStandIn'), { optional: true }),
        );
        return () => standInCamera(answer, paintPortrait);
      },
    },
  ],
})
export class CrCameraStandIn {}
