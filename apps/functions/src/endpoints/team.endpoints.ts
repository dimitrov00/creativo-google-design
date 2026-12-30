import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  activateBarber as activateBarberPipeline,
  addBarber as addBarberPipeline,
  closeEndedPeriods,
  createInvitation as createInvitationPipeline,
  deleteDraftBarber as deleteDraftBarberPipeline,
  editBarber as editBarberPipeline,
  listTeam as listTeamPipeline,
  redeemInvitation as redeemInvitationPipeline,
  setBarberPhoto as setBarberPhotoPipeline,
  setRoles as setRolesPipeline,
  staffInvite as staffInvitePipeline,
  setLocationHours as setLocationHoursPipeline,
  setBookingPolicy as setBookingPolicyPipeline,
  setStaffPermissions as setStaffPermissionsPipeline,
} from '@creativo/domains/team/pipelines';
import { replayProtectedOptions } from '../lib/app-check';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  LOG_DIGEST_SECRETS,
  STAFF_INVITE_OPTIONS,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import { decodeStaffInvite } from '../wire/staff-invite.wire';
import {
  decodeSetRoles,
  decodeSetLocationHours,
  decodeSetBookingPolicy,
  decodeSetStaffPermissions,
} from '../wire/governance.wire';
import {
  decodeCreateInvitation,
  decodeRedeemInvitation,
} from '../wire/invitation.wire';
import {
  decodeActivateBarber,
  decodeAddBarber,
  decodeDeleteDraftBarber,
  decodeEditBarber,
  decodeListTeam,
  decodeSetBarberPhoto,
} from '../wire/team.wire';
import { failOnRefusal } from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

export function createTeamEndpoints() {
  const staffInvite = onCall(
    {
      ...STAFF_INVITE_OPTIONS,
      ...replayProtectedOptions(Callables.StaffInvite),
    },
    wiredCallable(
      plain(Callables.StaffInvite, null),
      root.staffInvite,
      decodeStaffInvite,
      (ports, cmd) => staffInvitePipeline(ports)(cmd),
      refusalOf,
    ),
  );
  /**
   * The Team page's one read (team onboarding D8): every barber record,
   * whatever its lifecycle, and every staff account, as the page's rows —
   * each with its status, the account linked to it, its one note and its
   * setup progress. Read-only, in one transaction. The whole list is the
   * team manager's (`TEAM_MANAGE`); an editor of every barber's profile or
   * offerings is answered the barber records only, with no account.
   */
  const listTeam = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ListTeam, null),
      root.ports,
      decodeListTeam,
      (ports, cmd) => listTeamPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * «Добави» — a new barber record as a `DRAFT` (team onboarding D5,
   * `docs/designs/team-onboarding.md`): the record and its
   * `TEAM_BARBER_ADDED` row in one commit. The act's operation id is the new
   * record's id, so a retried call writes nothing twice.
   */
  const addBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.AddBarber, null),
      root.ports,
      decodeAddBarber,
      (ports, cmd) => addBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * One part of a barber record replaced whole — the profile, the shops, the
   * working period, the «Който и да е» flag or who may book them: the record
   * and its `TEAM_BARBER_*` row in one commit. A profile is any admitted
   * editor's (the content editor, the admin, the barber's own account); the
   * rest are the team manager's. A working period whose last day has already
   * passed is closed at once, by the daily job's own close — hence the
   * period's ports, which can end the leaver's sessions.
   */
  const editBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.EditBarber, null),
      root.period,
      decodeEditBarber,
      (ports, cmd) => editBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * The idempotent go-live step (team onboarding D9): a `DRAFT` whose needed
   * items are done goes live at the status its admin set, with its
   * `TEAM_BARBER_STATUS_CHANGED` row; anything else answers what is missing,
   * or that nothing changed, and writes nothing.
   */
  const activateBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ActivateBarber, null),
      root.ports,
      decodeActivateBarber,
      (ports, cmd) => activateBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * «Изтрий» — a record that never went live, removed with its roster, its
   * account lock and link and its offerings, beside its
   * `TEAM_BARBER_DELETED` row, in one commit (team onboarding D10).
   */
  const deleteDraftBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.DeleteDraftBarber, null),
      root.ports,
      decodeDeleteDraftBarber,
      (ports, cmd) => deleteDraftBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A barber's ONE photo, replaced from a picture the caller staged under
   * their own account: copied into the shop's media, set on the record beside
   * its `TEAM_BARBER_PHOTO_CHANGED` row, and copied onto the linked account's
   * avatar, so the two never differ
   * (`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`).
   */
  const setBarberPhoto = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetBarberPhoto, null),
      root.photo,
      decodeSetBarberPhoto,
      (ports, cmd) => setBarberPhotoPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * 02:30 — before the capacity sweep, so the sweep counts no leaver's
   * chair: every barber whose last working day is behind the shop's today
   * leaves the team (team onboarding D10). A record that could not close is
   * logged and tried again by the next run; the run itself fails only when
   * the shop's clock or the team cannot be read.
   */
  const closeEndedPeriodsDaily = onSchedule(
    { schedule: 'every day 02:30', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await closeEndedPeriods(root.period())());
    },
  );

  /** A registered client's own invitation to share — made the first time, answered as it is after. */
  const createInvitation = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.CreateInvitation, null),
      root.referral,
      decodeCreateInvitation,
      (ports, cmd) => createInvitationPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** A signed-in user accepts an invitation (4A-3 (5)) — the only writer of its count and of a new referral. */
  const redeemInvitation = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RedeemInvitation, null),
      root.referral,
      decodeRedeemInvitation,
      (ports, cmd) => redeemInvitationPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * An admin changes one account's roles (security hardening S-WS-E) —
   * `users.roles` and its `PROFILE_ROLES_CHANGED` row in one commit, then the
   * target's sessions revoked so their next token is minted from the written
   * roles (S-RU-10). The only callable that writes `users.roles`.
   */
  const setRoles = onCall(
    { ...LOG_DIGEST_SECRETS, ...replayProtectedOptions(Callables.SetRoles) },
    wiredCallable(
      plain(Callables.SetRoles, null),
      root.roles,
      decodeSetRoles,
      (ports, cmd) => setRolesPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * The owner changes what a staff level may do (staff permissions P6) —
   * `settings/staffPermissions` SET whole and its `TEAM_PERMISSIONS_CHANGED`
   * row in one commit. The document's only writer. Every converted callable
   * reads it inside its own transaction, so a changed cell applies to the
   * next call and nobody is signed out.
   */
  const setStaffPermissions = onCall(
    {
      ...LOG_DIGEST_SECRETS,
      ...replayProtectedOptions(Callables.SetStaffPermissions),
    },
    wiredCallable(
      plain(Callables.SetStaffPermissions, null),
      root.ports,
      decodeSetStaffPermissions,
      (ports, cmd) => setStaffPermissionsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  const setLocationHours = onCall(
    {
      ...LOG_DIGEST_SECRETS,
      ...replayProtectedOptions(Callables.SetLocationHours),
    },
    wiredCallable(
      plain(Callables.SetLocationHours, null),
      root.ports,
      decodeSetLocationHours,
      (ports, cmd) => setLocationHoursPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const setBookingPolicy = onCall(
    {
      ...LOG_DIGEST_SECRETS,
      ...replayProtectedOptions(Callables.SetBookingPolicy),
    },
    wiredCallable(
      plain(Callables.SetBookingPolicy, null),
      root.ports,
      decodeSetBookingPolicy,
      (ports, cmd) => setBookingPolicyPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  return {
    listTeam,
    addBarber,
    editBarber,
    activateBarber,
    deleteDraftBarber,
    setBarberPhoto,
    closeEndedPeriodsDaily,
    createInvitation,
    redeemInvitation,
    setRoles,
    staffInvite,
    setLocationHours,
    setBookingPolicy,
    setStaffPermissions,
  };
}
