import { InjectionToken } from '@angular/core';
import type { FrameSettings } from '../world/frame-settings';

/** The settings this frame was booted with, read off its address once. */
export const FRAME_SETTINGS = new InjectionToken<FrameSettings>(
  'FRAME_SETTINGS',
);
