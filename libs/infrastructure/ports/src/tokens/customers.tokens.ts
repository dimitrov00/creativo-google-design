import { InjectionToken } from '@angular/core';
import type {
  AppointmentNotePorts,
  AppointmentPhotoPorts,
} from '@creativo/domains/customers/ports';

/** A visit's note (`AppointmentNotePorts`). */
export const APPOINTMENT_NOTE_PORTS = new InjectionToken<AppointmentNotePorts>(
  'APPOINTMENT_NOTE_PORTS',
);

/** A visit's photos, the upload and a client record's strip (`AppointmentPhotoPorts`). */
export const APPOINTMENT_PHOTO_PORTS =
  new InjectionToken<AppointmentPhotoPorts>('APPOINTMENT_PHOTO_PORTS');
