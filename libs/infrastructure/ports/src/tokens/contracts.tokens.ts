import { InjectionToken, inject } from '@angular/core';
import { FeatureFlags } from '@creativo/domains/contracts/components';
import { CLIENT_ISSUE_REPORTER } from '@creativo/infrastructure/diagnostics';
import type {
  ClockPorts,
  IdPorts,
  ClientIssuePorts,
  BookingDraftPorts,
  FlagsPorts,
  AvatarPorts,
  StagedUploadPorts,
  ProgramImageResolvePorts,
  MediaResolvePorts,
  TimerPorts,
} from '@creativo/domains/contracts/ports';

/** The browser's clock, as an absolute instant (`ClockPorts`). */
export const CLOCK_PORTS = new InjectionToken<ClockPorts>('CLOCK_PORTS');

/** The browser's fresh document ids (`IdPorts`). */
export const ID_PORTS = new InjectionToken<IdPorts>('ID_PORTS');

/**
 * The page's client issue sink (`ClientIssuePorts`, OR-34) — the one
 * reporter of `CLIENT_ISSUE_REPORTER`, narrowed to what a feature may call:
 * a store reports a condition it saw (a capped search window) and never
 * the reporter's `connect`.
 */
export const CLIENT_ISSUE_PORTS = new InjectionToken<ClientIssuePorts>(
  'CLIENT_ISSUE_PORTS',
  { providedIn: 'root', factory: () => inject(CLIENT_ISSUE_REPORTER) },
);

/** The `/book` flow's draft in `sessionStorage` (`BookingDraftPorts`). */
export const BOOKING_DRAFT_PORTS = new InjectionToken<BookingDraftPorts>(
  'BOOKING_DRAFT_PORTS',
);

/**
 * The manifest's feature flags (`FlagsPorts`) — bound by `provideFlags`
 * from the environment's manifest; every flag OFF unless a root binds it
 * (test beds and secondary roots, as the legacy `FEATURE_FLAGS` defaulted).
 */
export const FLAGS_PORTS = new InjectionToken<FlagsPorts>('FLAGS_PORTS', {
  factory: () => {
    const flags = FeatureFlags.defaults();
    return { flagOn: (key) => FeatureFlags.flagOn(flags, key) };
  },
});

/** A person's avatar in Storage (`AvatarPorts`) — lazy. */
export const AVATAR_PORTS = new InjectionToken<AvatarPorts>('AVATAR_PORTS');

/** A picture staged for a callable (`stagedUploadPorts`) — the barber's photo. */
export const STAGED_UPLOAD_PORTS = new InjectionToken<StagedUploadPorts>(
  'STAGED_UPLOAD_PORTS',
);

/** A description's pictures, by id, in Storage (`programImageResolvePorts`) — lazy. */
export const PROGRAM_IMAGE_RESOLVE_PORTS =
  new InjectionToken<ProgramImageResolvePorts>('PROGRAM_IMAGE_RESOLVE_PORTS');

/** A catalogue image's renditions in Storage (`MediaResolvePorts`) — lazy. */
export const MEDIA_RESOLVE_PORTS = new InjectionToken<MediaResolvePorts>(
  'MEDIA_RESOLVE_PORTS',
);

/** The browser's timer (`TimerPorts`) — the session's refresh back-off. */
export const TIMER_PORTS = new InjectionToken<TimerPorts>('TIMER_PORTS');
