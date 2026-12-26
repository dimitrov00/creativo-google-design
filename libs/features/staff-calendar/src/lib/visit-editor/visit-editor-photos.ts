import { computed, signal, type ElementRef, type Signal } from '@angular/core';
import type {
  AppointmentPhotoId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import type { CLOCK_PORTS } from '@creativo/infrastructure/port-tokens';
import {
  type PhotoMomentVm,
  photoMomentOf,
} from '@creativo/features/visit-browser';
import {
  type CameraCaptureState,
  isCameraSupported,
  type UiCameraCapture,
} from '@creativo/ui/patterns';
import { photoDoors, photoPersonOf } from './visit-editor.presenter';
import {
  EditorPage,
  PhotoDoor,
  type VisitEditorWords,
} from './visit-editor.vm';
import type {
  EditorStackPage,
  PageArrival,
  VisitEditorBarberOption,
  VisitEditorClientOption,
  VisitEditorGalleryPick,
  VisitEditorLibraryImage,
  VisitEditorPhoto,
  VisitEditorVm,
} from './visit-editor.types';

type ClockPort =
  typeof CLOCK_PORTS extends import('@angular/core').InjectionToken<infer V>
    ? V
    : never;

export interface VisitEditorPhotosDeps {
  readonly vm: Signal<VisitEditorVm>;
  readonly page: Signal<EditorStackPage | null>;
  readonly words: Signal<VisitEditorWords>;
  readonly intlLocale: Signal<string>;
  readonly uiLibrary: Signal<readonly VisitEditorLibraryImage[]>;
  readonly uiBarbers: Signal<readonly VisitEditorBarberOption[]>;
  readonly uiCamera: Signal<boolean | null>;
  readonly pickedClients: Signal<readonly VisitEditorClientOption[]>;
  readonly camera: Signal<UiCameraCapture | undefined>;
  readonly libraryInput: Signal<ElementRef<HTMLInputElement> | undefined>;
  readonly clock: ClockPort;
  readonly findPastCut: (
    photoKey: string | null,
    faceOfPicked: (clientKey: string | null) => string | null,
  ) => VisitEditorPhoto | null;
  readonly pastCutBarTitle: (photoKey: string) => string | null;
  readonly push: (
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
    arrival?: PageArrival,
  ) => void;
  readonly pop: () => void;
  readonly emitPhotoPicked: (file: File) => void;
  readonly emitPhotoRemoved: (photoKey: AppointmentPhotoId) => void;
  readonly emitPhotoToGallery: (pick: VisitEditorGalleryPick) => void;
  readonly emitLibraryPicked: (image: VisitEditorLibraryImage) => void;
}

export function createVisitEditorPhotos(deps: VisitEditorPhotosDeps) {
  function faceOfPicked(clientKey: string | null): string | null {
    if (clientKey === null) return null;
    return (
      deps.pickedClients().find((client) => client.id === clientKey)
        ?.avatarSrc ?? null
    );
  }

  /** The photo whose page is up, or `null`. */
  const currentPhoto = computed<VisitEditorPhoto | null>(() => {
    const page = deps.page();
    if (page?.editorPage !== EditorPage.Photo) return null;
    return (
      deps.vm().photos?.find((photo) => photo.id === page.subjectId) ??
      deps.findPastCut(page.subjectId, faceOfPicked)
    );
  });

  /** A past cut belongs to its own visit, so it is read-only here. */
  const photoReadOnly = computed(() => {
    const page = deps.page();
    return (
      page?.editorPage === EditorPage.Photo &&
      !(deps.vm().photos ?? []).some((photo) => photo.id === page.subjectId)
    );
  });

  function photoMoment(photo: VisitEditorPhoto): PhotoMomentVm | null {
    const { timeZone, now } = deps.vm();
    return timeZone === null || now === null
      ? null
      : photoMomentOf(photo.takenAtUtcMs, timeZone, now, deps.intlLocale());
  }

  function photoWhen(photo: VisitEditorPhoto): string {
    return photoMoment(photo)?.when ?? '';
  }

  function photoDay(photo: VisitEditorPhoto): string {
    return photoMoment(photo)?.day ?? '';
  }

  function photoTime(photo: VisitEditorPhoto): string {
    return photoMoment(photo)?.time ?? '';
  }

  function photoRatio(photo: VisitEditorPhoto): string {
    return photo.width !== null &&
      photo.height !== null &&
      photo.width > 0 &&
      photo.height > 0
      ? `${photo.width} / ${photo.height}`
      : '4 / 3';
  }

  function photoTitle(photo: VisitEditorPhoto): string {
    return photoReadOnly()
      ? (deps.pastCutBarTitle(photo.id) ?? photoDay(photo))
      : photoDay(photo);
  }

  function openPhoto(photoKey: AppointmentPhotoId): void {
    deps.push(EditorPage.Photo, photoKey, `staff-visit-photo-${photoKey}`);
  }

  function photoChairRow(photo: VisitEditorPhoto): {
    readonly label: string;
    readonly avatarSrc: string | null;
    readonly tone: number | null;
  } | null {
    const chair = deps.uiBarbers().find((entry) => entry.id === photo.barberId);
    if (chair !== undefined) {
      return {
        label: chair.label,
        avatarSrc: chair.avatarSrc,
        tone: chair.tone,
      };
    }
    return photo.barberName === null
      ? null
      : { label: photo.barberName, avatarSrc: null, tone: null };
  }

  function photoClientFace(photo: VisitEditorPhoto): string | null {
    if (photo.clientAvatarSrc != null) return photo.clientAvatarSrc;
    return (
      photoPersonOf(photo, deps.pickedClients(), deps.vm())?.avatarSrc ?? null
    );
  }

  /** «Добави снимка» opens its doors — the camera, upload, or gallery. */
  const photoMenuOpen = signal(false);

  const photoDoorsVm = computed(() =>
    photoDoors(deps.words(), deps.uiCamera() ?? isCameraSupported()),
  );

  const cameraState = signal<CameraCaptureState>('starting');
  const shutterBusy = signal(false);

  const libraryUrls = computed(() =>
    deps.uiLibrary().map((image) => image.url),
  );
  const librarySelection = signal<ReadonlySet<string>>(new Set());
  const librarySelected = computed(() => [...librarySelection()]);

  function openPhotoDoor(id: PhotoDoor): void {
    photoMenuOpen.set(false);
    switch (id) {
      case PhotoDoor.Camera:
        cameraState.set('starting');
        deps.push(EditorPage.Camera, null, 'staff-visit-add-photo');
        return;
      case PhotoDoor.Upload:
        deps.libraryInput()?.nativeElement.click();
        return;
      case PhotoDoor.System:
        librarySelection.set(new Set());
        deps.push(EditorPage.Library, null, 'staff-visit-add-photo');
        return;
    }
  }

  async function shoot(): Promise<void> {
    const camera = deps.camera();
    if (camera === undefined || shutterBusy()) return;
    shutterBusy.set(true);
    try {
      await camera.shoot();
    } finally {
      shutterBusy.set(false);
    }
  }

  function shot(picture: Blob): void {
    deps.emitPhotoPicked(
      new File([picture], `photo-${deps.clock.nowUtcMs()}.jpg`, {
        type: 'image/jpeg',
      }),
    );
    deps.pop();
  }

  function toggleLibraryImage(url: string): void {
    librarySelection.update((selection) => {
      const next = new Set(selection);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  }

  function adoptSelected(): void {
    const selection = librarySelection();
    for (const image of deps.uiLibrary()) {
      if (selection.has(image.url)) deps.emitLibraryPicked(image);
    }
    librarySelection.set(new Set());
    deps.pop();
  }

  function pickPhotos(event: Event): void {
    photoMenuOpen.set(false);
    const input = event.target as HTMLInputElement;
    for (const file of Array.from(input.files ?? [])) {
      deps.emitPhotoPicked(file);
    }
    input.value = '';
  }

  function removePhoto(): void {
    const photo = currentPhoto();
    if (photo === null || photoReadOnly()) return;
    deps.emitPhotoRemoved(photo.id);
    deps.pop();
  }

  /** «Добави в галерията на услугата» opens its menu — the services on offer. */
  const galleryMenuOpen = signal(false);

  /**
   * The photo on the page into `serviceId`'s gallery — one of the services
   * its offer names, never a past cut's (read-only here) and never while
   * an add is on its way. The page stays; the notice says where it went.
   */
  function addToGallery(serviceId: ServiceId): void {
    galleryMenuOpen.set(false);
    const photo = currentPhoto();
    const gallery = photo?.gallery ?? null;
    if (
      photo === null ||
      photoReadOnly() ||
      gallery === null ||
      gallery.busy ||
      !gallery.services.some((service) => service.id === serviceId)
    ) {
      return;
    }
    deps.emitPhotoToGallery({ photoId: photo.id, serviceId });
  }

  function clearLibrarySelection(): void {
    librarySelection.set(new Set());
  }

  return {
    currentPhoto,
    photoReadOnly,
    photoTitle,
    openPhoto,
    photoChairRow,
    photoClientFace,
    faceOfPicked,
    photoMenuOpen,
    photoDoors: photoDoorsVm,
    openPhotoDoor,
    cameraState,
    shutterBusy,
    shoot,
    shot,
    libraryUrls,
    librarySelected,
    toggleLibraryImage,
    adoptSelected,
    pickPhotos,
    removePhoto,
    galleryMenuOpen,
    addToGallery,
    photoWhen,
    photoDay,
    photoTime,
    photoRatio,
    clearLibrarySelection,
  };
}
