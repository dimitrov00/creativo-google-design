import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LocalizedText } from '@creativo/domains/catalog/components';
import { Email } from '@creativo/domains/foundation/components';
import type { BarberId } from '@creativo/domains/foundation/primitives';
import { Role, Roles } from '@creativo/domains/identity/components';
import {
  StaffInviteAction,
  StaffInviteAnswer,
  type StaffInviteCall,
  StaffInviteDelivery,
} from '@creativo/domains/team/components';
import { StaffInviteSystem } from '@creativo/domains/team/systems';
import { STAFF_INVITE_PORTS } from '@creativo/infrastructure/ports';
import { injectTeamPortraits } from '../admin-permissions/team-portraits';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiAvatar } from '@creativo/ui/content';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiAlert,
  UiModalSheet,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiChoiceMenu, UiTextField } from '@creativo/ui/selection-and-input';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { invitationExpiry } from '../team.format';
import { TeamWording } from '../team-wording.service';
import { TeamStore } from '../team.store';

/** The owner reviews the email before sending. A pending invite keeps
 * the original roles and barber on resend, even if the form changed. */
@Component({
  selector: 'lib-staff-invite-sheet',
  imports: [
    UiAlert,
    UiAvatar,
    UiChoiceMenu,
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiModalSheet,
    UiSheetHeadline,
    UiTextDirective,
    UiTextField,
    UiListGroup,
    UiListRow,
  ],
  templateUrl: './staff-invite-sheet.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffInviteSheet {
  readonly dismissed = output<void>();
  private readonly call = inject(STAFF_INVITE_PORTS).staffInvite;
  private readonly team = inject(TeamStore);
  private readonly wording = inject(TeamWording);
  protected readonly portraits = injectTeamPortraits();
  protected readonly records = computed(() =>
    StaffInviteSystem.availableRecords(this.team.members() ?? []).map(
      (member) => ({
        id: member.barberId,
        name: LocalizedText.pick(member.memberName, this.wording.locale()),
      }),
    ),
  );
  protected readonly roleOptions = computed(() => {
    const words = this.wording.words();
    return words
      ? Roles.INVITABLE.map((id) => ({
          id,
          label: words.roles.get(id) ?? '',
          testId: 'staff-invite-role-' + id,
        }))
      : [];
  });
  protected readonly chairOptions = computed(() =>
    this.records().map((record) => ({
      id: record.id,
      label: record.name,
      avatarSrc: this.portraits().get(record.id) ?? null,
      testId: 'staff-invite-chair-' + record.id,
    })),
  );
  protected readonly Role = Role;
  protected readonly sent = StaffInviteDelivery.Sent;
  protected readonly address = signal('');
  protected readonly name = signal('');
  protected readonly role = signal<Role | null>(null);
  protected readonly barberId = signal<BarberId | null>(null);
  protected readonly checked = signal<Email | null>(null);
  protected readonly offer = signal<StaffInviteCall.Offer | null>(null);
  protected readonly expiry = computed(() => {
    const offer = this.offer();
    return offer
      ? invitationExpiry(offer.expiresAtUtcMs, this.wording.locale())
      : '';
  });
  protected readonly busy = signal(false);
  protected readonly confirmRevoke = signal(false);
  protected readonly message = signal<string | null>(null);
  protected readonly issue = signal<string | null>(null);

  protected chooseRole(value: string): void {
    const role = Roles.INVITABLE.find((role) => role === value);
    if (!role || this.busy() || this.role() === role) return;
    this.role.set(role);
    this.barberId.set(null);
    this.issue.set(null);
  }

  protected chooseChair(value: string): void {
    const record = this.records().find((record) => record.id === value);
    if (!record || this.busy() || this.role() !== Role.Barber) return;
    this.barberId.set(record.id);
    this.issue.set(null);
  }

  protected withdraw(answer: string): void {
    if (!this.confirmRevoke()) return;
    this.confirmRevoke.set(false);
    if (answer === 'withdraw') void this.modify(true);
  }

  protected editAddress(event: Event): void {
    this.reset();
    this.address.set((event.target as HTMLInputElement).value);
  }

  protected editName(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected reset(): void {
    this.name.set('');
    this.role.set(null);
    this.barberId.set(null);
    this.offer.set(null);
    this.checked.set(null);
    this.issue.set(null);
    this.message.set(null);
    this.confirmRevoke.set(false);
  }

  protected async check(): Promise<void> {
    const inviteeEmail = Email.parse(this.address());
    if (!inviteeEmail) {
      this.issue.set('staffInvite.emailError');
      return;
    }
    if (
      await this.send({
        staffInviteAction: StaffInviteAction.Check,
        inviteeEmail,
      })
    ) {
      this.checked.set(inviteeEmail);
    }
  }

  protected async create(): Promise<void> {
    const inviteeEmail = this.checked();
    const role = this.role();
    const inviteeFirstName = this.name().trim();
    const barberId = role === Role.Barber ? this.barberId() : null;
    if (
      !role ||
      !inviteeEmail ||
      !inviteeFirstName ||
      (role === Role.Barber && !barberId)
    ) {
      this.issue.set('staffInvite.missing');
      return;
    }
    const ok = await this.send({
      staffInviteAction: StaffInviteAction.Create,
      inviteeEmail,
      inviteeFirstName,
      grantedRoles: [role],
      barberId,
    });
    if (ok) this.message.set('staffInvite.sent');
  }

  protected async modify(revoke: boolean): Promise<void> {
    const inviteeEmail = this.checked();
    const offer = this.offer();
    if (!inviteeEmail || !offer) return;
    const ok = await this.send({
      staffInviteAction: revoke
        ? StaffInviteAction.Revoke
        : StaffInviteAction.Resend,
      revision: offer.revision,
      inviteeEmail,
    });
    if (ok) {
      if (revoke) this.reset();
      this.message.set(revoke ? 'staffInvite.revoked' : 'staffInvite.sent');
    }
  }

  private async send(cmd: StaffInviteCall): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.issue.set(null);
    this.message.set(null);
    this.confirmRevoke.set(false);
    try {
      const answer = await this.call(cmd);
      if (!answer.ok) {
        this.issue.set(
          answer.error.serverErrorCode?.startsWith('TEAM_')
            ? 'errors.' + answer.error.serverErrorCode
            : 'staffInvite.failed',
        );
        this.checked.set(null);
        this.offer.set(null);
        return false;
      }
      this.offer.set(
        answer.value.staffInviteAnswer === StaffInviteAnswer.Offer
          ? answer.value
          : null,
      );
      return true;
    } finally {
      this.busy.set(false);
    }
  }
}
