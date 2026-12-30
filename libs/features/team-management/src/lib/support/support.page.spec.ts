import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import {
  ImpersonationSessionId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { ReadAsClaims } from '@creativo/domains/governance/components';
import {
  ImpersonationScope,
  Role,
} from '@creativo/domains/identity/components';
import { userFixture } from '@creativo/domains/identity/testing';
import { AccountStateService } from '@creativo/features/session';
import { READ_AS_SESSION_PORTS } from '@creativo/infrastructure/ports';
import { teamBed } from '../team-bed.spec-support';
import { SupportPage } from './support.page';

describe('SupportPage draft isolation', () => {
  it('discards counts across identities and hides the review until the direct session settles', async () => {
    const readAs = new Subject<ReadAsClaims | null>();
    const role = signal<Role>(Role.Sysadmin);
    const userId = signal(UserId.of('reviewer-one'));
    const account = computed(() =>
      userFixture({ id: userId(), roles: [role()] }),
    );
    const accountSettled = signal(true);
    await TestBed.configureTestingModule({
      imports: [SupportPage],
      providers: [
        ...teamBed({}).providers,
        {
          provide: READ_AS_SESSION_PORTS,
          useValue: { observeReadAs: () => readAs },
        },
        {
          provide: AccountStateService,
          useValue: { userId, account, accountSettled },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SupportPage);
    const root = fixture.nativeElement as HTMLElement;
    const review = () => root.querySelector('[data-testid="support-review"]');
    const count = () =>
      root.querySelector<HTMLInputElement>('[data-testid="review-incidents"]');
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    expect(review()).toBeNull();
    readAs.next(null);
    await settle();
    expect(review()).not.toBeNull();
    const show = async () => {
      root
        .querySelector<HTMLButtonElement>('[data-testid^="support-review-"]')
        ?.click();
      await settle();
    };
    expect(count()).toBeNull();
    await show();
    const first = count();
    if (!first) throw new Error('Review field missing');
    first.value = '12';
    first.dispatchEvent(new Event('input'));
    await settle();
    expect(count()?.value).toBe('12');
    const recovered = root.querySelector<HTMLInputElement>(
      '[data-testid="review-recovered"]',
    );
    const minutes = root.querySelector<HTMLInputElement>(
      '[data-testid="review-minutes"]',
    );
    if (!recovered || !minutes) throw new Error('Review amounts missing');
    recovered.value = '10';
    minutes.value = '5';
    recovered.dispatchEvent(new Event('input'));
    minutes.dispatchEvent(new Event('input'));
    await settle();
    const preview = () => root.querySelector('[data-testid="review-preview"]');
    const save = () => root.querySelector('[data-testid="review-save"]');
    expect(save()).toBeNull();
    expect(preview()?.textContent).toContain('нерешени 2');
    root
      .querySelector<HTMLButtonElement>('[data-testid="review-observed"]')
      ?.click();
    await settle();
    expect(preview()?.textContent).toContain('Салонът има нерешени случаи');
    expect(save()).not.toBeNull();
    recovered.value = '11';
    recovered.dispatchEvent(new Event('input'));
    await settle();
    expect(preview()?.textContent).toContain('Само за упражнение');
    expect(save()).toBeNull();
    userId.set(UserId.of('reviewer-two'));
    await settle();
    expect(count()).toBeNull();
    await show();
    expect(count()?.value).toBe('');
    expect(preview()).toBeNull();
    readAs.next({
      readAsSessionId: ImpersonationSessionId.of('test-read-as'),
      readAsByUserId: UserId.of('support'),
      readAsScope: ImpersonationScope.Read,
      readAsExpiresAtUtcMs: FIXTURE_NOW_UTC_MS,
    });
    await settle();
    expect(review()).toBeNull();
    readAs.next(null);
    accountSettled.set(false);
    await settle();
    expect(review()).toBeNull();
    accountSettled.set(true);
    role.set(Role.Admin);
    await settle();
    expect(review()).toBeNull();
  });
});
