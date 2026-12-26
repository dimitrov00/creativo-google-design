import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Camera capture and Code scanner pages, as the product
 * says them in the visit editor (`staff.visit.*` of `bg.json` / `en.json`).
 * `[bg, en]`.
 *
 * The camera's lines are `cameraStarting`, `cameraReady`, `cameraDenied`
 * and `cameraUnsupported`; its buttons are `addPhoto`, `photoShutter` and
 * `photoUpload`, and the picture's name is `photo`. The scanner's lines are
 * `scanScanning`, `scanDenied` and `scanUnsupported`; its buttons are
 * `scan` and `scanTypeInstead`, and the field's hint is
 * `voucherCodePlaceholder`.
 *
 * Two of the product's words are left out, because one thing has one name
 * here. English says «Starting the camera…» for both viewfinders, where
 * Bulgarian has «Камерата се включва…» for the camera and «Пускам
 * камерата…» for the scanner: the samples say the camera's line in both.
 * Bulgarian says «Снимай» for the door to the camera («Take a photo») and
 * for the shutter («Take the photo»): the samples open the camera with
 * «Add a photo» and keep «Снимай» for the shutter.
 *
 * Words these pages share with earlier ones are not said again: «Ваучер /
 * Купон» (`selection.words.ts`). The samples added with these pages to the
 * Toast, Icon and Avatar pages say nothing new either: their words are
 * pairs `presentation.words.ts`, `common.words.ts` and `patterns.words.ts`
 * already hold.
 */
export const CAPTURE_WORDS: readonly WordPair[] = [
  // ── Camera capture ────────────────────────────────────────────────────
  ['Камерата се включва…', 'Starting the camera…'],
  ['Насочи и снимай.', 'Frame it and shoot.'],
  [
    'Няма достъп до камерата. Разреши я в настройките или качи снимка от телефона.',
    'No access to the camera. Allow it in the settings, or upload from the phone.',
  ],
  [
    'Тук няма камера — качи снимка от телефона.',
    'No camera here — upload from the phone.',
  ],
  ['Добави снимка', 'Add a photo'],
  ['Снимай', 'Take the photo'],
  ['От устройството', 'From this device'],
  ['Снимка', 'Photo'],

  // ── Code scanner ──────────────────────────────────────────────────────
  ['Търся код…', 'Looking for a code…'],
  [
    'Няма достъп до камерата. Въведи кода на ръка.',
    'No access to the camera. Type the code instead.',
  ],
  [
    'Това устройство не сканира. Въведи кода на ръка.',
    'This device cannot scan. Type the code instead.',
  ],
  ['Сканирай', 'Scan'],
  ['Въведи на ръка', 'Type it instead'],
  ['напр. GIFT2025', 'e.g. GIFT2025'],
];
