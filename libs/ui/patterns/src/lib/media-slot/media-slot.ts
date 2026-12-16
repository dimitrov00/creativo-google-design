import { signal, type Signal } from '@angular/core';
import type { UiEnvironment } from '@creativo/ui/environment';

/**
 * What a slot drawn on a photograph or a solid field gives what stands in
 * it (`[uiHeadlinePlate]`, `[uiPassBadge]`, `[uiOccasionDetail]`): the
 * media behind it, so the badge there takes its on-media look with nothing
 * written. One value, shared: it never changes.
 */
export const UI_MEDIA_SLOT_ENVIRONMENT: Signal<Partial<UiEnvironment>> = signal<
  Partial<UiEnvironment>
>({ backdrop: 'media' }).asReadonly();
