import {
  BarberId,
  type ClientOperationId,
  type LocalDate,
  type LocationId,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { AuthoredText } from '@creativo/domains/foundation/components';
import {
  BarberActivation,
  type BarberActivationAnswer,
} from './barber-activation.data';
import type { BarberLifecycle } from './barber-lifecycle.data';
import type { BarberOffering } from '@creativo/domains/catalog/components';
import { CallAnswer } from '@creativo/domains/contracts/components';
import { StaffSetupItem } from './staff-setup-item.data';
import { TeamMember } from './team-member.data';

/**
 * Which part of a barber record an `editBarber` call replaces — the ONLY
 * source of these strings, the field `barberEdit`. One callable, six
 * acts: five editors, each saving one part whole, and the return of a
 * record that has left.
 */
export const BarberEdit = {
  /** The public profile: name, title, bio, Instagram, experience. */
  Profile: 'PROFILE',
  /** The shops they work at. */
  Shops: 'SHOPS',
  /** The working period: the start day and the last working day. */
  Period: 'PERIOD',
  /** In or out of the «Който и да е» pool. */
  Pool: 'POOL',
  /** Who may book them: staff only, or everyone. */
  Access: 'ACCESS',
  /** «Върни в екипа» — a record that has left, back with a new working period. */
  Return: 'RETURN',
  /**
   * «Опитай пак» — the sessions of a leaver's account, ended now: the
   * revoke a close still owes, tried again without waiting for the night.
   */
  EndSessions: 'END_SESSIONS',
} as const;
export type BarberEdit = (typeof BarberEdit)[keyof typeof BarberEdit];

/**
 * The edit half of an `editBarber` call — flat variants on `barberEdit`,
 * each carrying the whole part it replaces.
 */
export type BarberEditRequest =
  | BarberEditRequest.Profile
  | BarberEditRequest.Shops
  | BarberEditRequest.Period
  | BarberEditRequest.Pool
  | BarberEditRequest.Access
  | BarberEditRequest.Return
  | BarberEditRequest.EndSessions;

export namespace BarberEditRequest {
  export type Profile = {
    readonly barberEdit: typeof BarberEdit.Profile;
    readonly name: AuthoredText;
    /** `null` or a blank Bulgarian is "none". */
    readonly title: AuthoredText | null;
    readonly bio: AuthoredText | null;
    /** With or without the leading `@`; `null` or blank is "none". */
    readonly instagramHandle: string | null;
    readonly yearsExperience: number | null;
  };
  export type Shops = {
    readonly barberEdit: typeof BarberEdit.Shops;
    /** `[]` is every shop. */
    readonly locationIds: readonly LocationId[];
  };
  export type Period = {
    readonly barberEdit: typeof BarberEdit.Period;
    readonly barberStartsLocalDate: LocalDate;
    readonly barberLastWorkingLocalDate: LocalDate | null;
  };
  export type Pool = {
    readonly barberEdit: typeof BarberEdit.Pool;
    readonly barberJoinsAnyPool: boolean;
  };
  export type Access = {
    readonly barberEdit: typeof BarberEdit.Access;
    /** A draft's status once it goes live; a live record's status now. */
    readonly barberStatus: BarberLifecycle.LiveStatus;
  };
  export type Return = {
    readonly barberEdit: typeof BarberEdit.Return;
    /** The first day of the new working period: after the last day worked. */
    readonly barberStartsLocalDate: LocalDate;
  };
  /** Nothing but the act: the record is named by the call. */
  export type EndSessions = {
    readonly barberEdit: typeof BarberEdit.EndSessions;
  };
}

/**
 * How a `setBarberOfferings` call says what a barber performs — the ONLY
 * source of these strings, the field `offeringsEdit`.
 */
export const OfferingsEdit = {
  /** The COMPLETE list, as the editor shows it: a service left out is no longer theirs. */
  Set: 'SET',
  /** «Копирай цените от» — a colleague's terms on every service that colleague performs. */
  Copy: 'COPY',
} as const;
export type OfferingsEdit = (typeof OfferingsEdit)[keyof typeof OfferingsEdit];

/** The request half of a `setBarberOfferings` call — flat variants on `offeringsEdit`. */
export type OfferingsRequest = OfferingsRequest.Set | OfferingsRequest.Copy;

export namespace OfferingsRequest {
  export type Set = {
    readonly offeringsEdit: typeof OfferingsEdit.Set;
    /** Every service the barber performs, each once, at the terms typed. */
    readonly offerings: readonly BarberOffering.Entry[];
  };
  export type Copy = {
    readonly offeringsEdit: typeof OfferingsEdit.Copy;
    /** The colleague whose terms are copied — a one-time snapshot. */
    readonly copyFromBarberId: BarberId;
  };
}

/**
 * THE TEAM WIRE (team onboarding D5, D9, D10,
 * `docs/designs/team-onboarding.md`) — the barber record's callables. The
 * root is `addBarber`: a new record as a `DRAFT`. Every call names its act
 * (`operationId`, minted by the web once per save, WS-4.1): a retried or
 * double-tapped call is the same act and writes nothing twice — and
 * `addBarber`'s id IS the new record's id, as a booking attempt's is the
 * appointment's.
 */
export type TeamCall = {
  readonly name: AuthoredText;
  /** The shops they work at; `[]` is every shop. */
  readonly locationIds: readonly LocationId[];
  readonly barberStartsLocalDate: LocalDate;
  readonly barberLastWorkingLocalDate: LocalDate | null;
  /** Where the record goes when its needed items are done. */
  readonly barberDraftTargetStatus: BarberLifecycle.LiveStatus;
  readonly barberJoinsAnyPool: boolean;
  /** The act's name — and the new record's id. */
  readonly operationId: ClientOperationId;
};

export const TeamCall = {
  /** The answer of `addBarber`, `editBarber`, `setBarberOfferings` and `deleteDraftBarber`: the record, or nothing usable. */
  decodeSaved(raw: unknown): Result<TeamCall.Saved, PipelineError> {
    const answer = CallAnswer.read(raw);
    const barberId =
      answer === null
        ? null
        : CallAnswer.parsed(answer, 'barberId', BarberId.parse);
    return barberId === null ? CallAnswer.unusable() : Result.ok({ barberId });
  },

  /**
   * `listTeam`'s answer: every member, each re-read by `TeamMember.read`.
   * One member that cannot be read makes the whole answer unusable — a
   * Team page that silently drops a person would be worse than none.
   */
  decodeListed(raw: unknown): Result<TeamCall.Listed, PipelineError> {
    const answer = CallAnswer.read(raw);
    const sent =
      answer === null ? undefined : StoredFields.field(answer, 'members');
    if (!Array.isArray(sent)) return CallAnswer.unusable();
    const members: TeamMember[] = [];
    for (const entry of sent as readonly unknown[]) {
      const member = TeamMember.read(entry);
      if (member === null) return CallAnswer.unusable();
      members.push(member);
    }
    return Result.ok({ members });
  },

  /**
   * `activateBarber`'s answer: the record and what the step came to — a
   * record that is not ready names the first needed item still missing.
   */
  decodeActivation(raw: unknown): Result<TeamCall.Activation, PipelineError> {
    const answer = CallAnswer.read(raw);
    if (answer === null) return CallAnswer.unusable();
    const barberId = CallAnswer.parsed(answer, 'barberId', BarberId.parse);
    const barberActivation = CallAnswer.tag(
      answer,
      'barberActivation',
      BarberActivation,
    );
    if (barberId === null || barberActivation === null) {
      return CallAnswer.unusable();
    }
    if (barberActivation !== BarberActivation.NotReady) {
      return Result.ok({ barberId, barberActivation });
    }
    const staffSetupItem = CallAnswer.tag(
      answer,
      'staffSetupItem',
      StaffSetupItem,
    );
    return staffSetupItem === null
      ? CallAnswer.unusable()
      : Result.ok({ barberId, barberActivation, staffSetupItem });
  },
} as const;

export namespace TeamCall {
  /** `editBarber` — one part of one record, replaced whole. */
  export type Edit = BarberEditRequest & {
    readonly barberId: BarberId;
    /** The act's name — the web mints one per save. */
    readonly operationId: ClientOperationId;
  };
  /** `setBarberOfferings` — a barber's services and prices: one list, or a colleague's copied. */
  export type Offerings = OfferingsRequest & {
    readonly barberId: BarberId;
    /** The act's name — the web mints one per save. */
    readonly operationId: ClientOperationId;
  };
  /**
   * `setBarberPhoto` — a barber's ONE photo, replaced: the picture the
   * caller staged under their own account, by its name, and its pixel size
   * as the browser measured it. The bytes never ride the call.
   */
  export type Photo = {
    readonly barberId: BarberId;
    /** The staged file's name under `pending/{caller}/`. */
    readonly stagedName: string;
    readonly mediaWidth: number;
    readonly mediaHeight: number;
    /** The act's name — and the new photo object's. */
    readonly operationId: ClientOperationId;
  };
  /** A call that names a record and nothing else — `activateBarber`, `deleteDraftBarber`. */
  export type Named = {
    readonly barberId: BarberId;
    readonly operationId: ClientOperationId;
  };
  /**
   * `listTeam` — the Team page's one read. It names nothing: the caller's
   * account says what they may see.
   */
  export type ListRequest = Readonly<Record<string, never>>;
  /** `listTeam`'s answer: the barber records in team order, then the staff accounts with no record. */
  export type Listed = { readonly members: readonly TeamMember[] };
  /** The record a call wrote (or, for a replay, had already written). */
  export type Saved = { readonly barberId: BarberId };
  /** `activateBarber`'s answer. */
  export type Activation = BarberActivationAnswer & {
    readonly barberId: BarberId;
  };
}
