import { InjectionToken } from '@angular/core';

/** Present only in the emulator composition root. Never a release flag. */
export const DEPOSIT_REHEARSAL = new InjectionToken<boolean>(
  'DEPOSIT_REHEARSAL',
);
