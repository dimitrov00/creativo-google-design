import { InjectionToken } from '@angular/core';
import type {
  SchedulingReadPorts,
  StaffPermissionsStreamPorts,
  AppointmentReadPorts,
  BarberAheadPorts,
  WaitlistReadPorts,
  ScheduleWaitlistPorts,
  ClientStatsReadPorts,
  GatewayPorts,
} from '@creativo/domains/scheduling/ports';

/** The booking store's raw entity streams (`SchedulingReadPorts`). */
export const SCHEDULING_READ_PORTS = new InjectionToken<SchedulingReadPorts>(
  'SCHEDULING_READ_PORTS',
);

/**
 * What each staff level may do, live (`StaffPermissionsStreamPorts`) — the
 * one copy `StaffAccessService` reads; staff sessions only.
 */
export const STAFF_PERMISSIONS_PORTS =
  new InjectionToken<StaffPermissionsStreamPorts>('STAFF_PERMISSIONS_PORTS');

/** The appointment readers and the staff search window (`AppointmentReadPorts`). */
export const APPOINTMENT_READ_PORTS = new InjectionToken<AppointmentReadPorts>(
  'APPOINTMENT_READ_PORTS',
);

/**
 * What lies ahead of one barber: the days they are booked on, and a day's
 * visits (`BarberAheadPorts`) — the bookings a last working day would
 * leave behind.
 */
export const BARBER_AHEAD_PORTS = new InjectionToken<BarberAheadPorts>(
  'BARBER_AHEAD_PORTS',
);

/** An account's own waitlist requests (`WaitlistReadPorts`). */
export const WAITLIST_READ_PORTS = new InjectionToken<WaitlistReadPorts>(
  'WAITLIST_READ_PORTS',
);

export const SCHEDULE_WAITLIST_PORTS =
  new InjectionToken<ScheduleWaitlistPorts>('SCHEDULE_WAITLIST_PORTS');

/** The client-stats readers, keyed by the client record (`ClientStatsReadPorts`). */
export const CLIENT_STATS_READ_PORTS = new InjectionToken<ClientStatsReadPorts>(
  'CLIENT_STATS_READ_PORTS',
);

/** The one typed callable client (`GatewayPorts`) — eager. */
export const GATEWAY_PORTS = new InjectionToken<GatewayPorts>('GATEWAY_PORTS');
