import { TestBed } from '@angular/core/testing';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import { Email } from '@creativo/domains/foundation/components';
import { OperationId, Result } from '@creativo/domains/foundation/primitives';
import type { StaffInviteCallPorts } from '@creativo/domains/governance/ports';
import { Role } from '@creativo/domains/identity/components';
import {
  StaffInviteAction,
  StaffInviteAnswer,
  type StaffInviteCall,
  StaffInviteDelivery,
} from '@creativo/domains/team/components';
import { STAFF_INVITE_PORTS } from '@creativo/infrastructure/ports';
import { teamBed } from '../team-bed.spec-support';
import { StaffInviteSheet } from './staff-invite-sheet';

const offer: StaffInviteCall.Offer = {
  staffInviteAnswer: StaffInviteAnswer.Offer,
  revision: OperationId.of('offer-1'),
  inviterFirstName: 'Ana',
  inviteeFirstName: 'Nina',
  grantedRoles: [Role.Receptionist],
  barberId: null,
  expiresAtUtcMs: FIXTURE_NOW_UTC_MS,
  staffInviteDelivery: StaffInviteDelivery.Sent,
};

async function render(pending = false) {
  const calls: StaffInviteCall[] = [];
  const ports: StaffInviteCallPorts = {
    staffInvite: async (cmd) => {
      calls.push(cmd);
      if (
        cmd.staffInviteAction === StaffInviteAction.Revoke ||
        (!pending && cmd.staffInviteAction === StaffInviteAction.Check)
      ) {
        return Result.ok({ staffInviteAnswer: StaffInviteAnswer.None });
      }
      return Result.ok(offer);
    },
  };
  await TestBed.configureTestingModule({
    imports: [StaffInviteSheet],
    providers: [
      ...teamBed({}).providers,
      { provide: STAFF_INVITE_PORTS, useValue: ports },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(StaffInviteSheet);
  const root = fixture.nativeElement as HTMLElement;
  const element = (part: string) =>
    root.querySelector<HTMLElement>(`[data-testid="staff-invite-${part}"]`);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const press = async (part: string) => {
    element(part)?.click();
    // Let both the scripted port and the sheet's check/modify handler finish.
    await Promise.resolve();
    await Promise.resolve();
    await settle();
  };
  const type = async (part: string, value: string) => {
    const field = element(part) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  await settle();
  return { calls, root, element, type, press };
}

describe('StaffInviteSheet', () => {
  it('clears the name and role before checking a different address', async () => {
    const { type, press, element, calls } = await render();
    await type('email', 'nina@example.test');
    await press('check');
    await type('name', 'Nina');
    await press('role');
    expect(element('role-admin')).toBeNull();
    expect(element('role-sysadmin')).toBeNull();
    await press('role-receptionist');
    expect(element('role-value')?.textContent).toBe('Рецепция');
    await type('email', 'ana@example.test');
    await press('check');
    expect((element('name') as HTMLInputElement).value).toBe('');
    expect(element('role-value')?.textContent).toBe('Избери');
    await press('send');
    expect(calls.map((cmd) => cmd.staffInviteAction)).toEqual([
      StaffInviteAction.Check,
      StaffInviteAction.Check,
    ]);
  });

  it('shows the deadline and asks twice before withdrawing the reviewed offer', async () => {
    const { type, press, element, calls, root } = await render(true);
    await type('email', 'nina@example.test');
    await press('check');
    expect(element('summary')?.textContent).toContain('Nina');
    expect(root.textContent).toMatch(/Поканата важи до .*2026/);
    await press('revoke');
    expect(calls).toHaveLength(1);
    await press('keep');
    expect(element('summary')?.textContent).toContain('Nina');
    expect(calls).toHaveLength(1);
    await press('revoke');
    await press('withdraw');
    expect(calls[1]).toEqual({
      staffInviteAction: StaffInviteAction.Revoke,
      inviteeEmail: Email.of('nina@example.test'),
      revision: offer.revision,
    });
    expect(element('summary')).toBeNull();
  });
});
