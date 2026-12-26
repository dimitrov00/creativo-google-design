import { Location } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  Router,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Customer } from '@creativo/domains/customers/entities';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  type ClientListBedOptions,
  clientFixture,
  clientListBed,
  erasedClient,
  figuresFixture,
  settled,
} from '../client-list-bed.spec-support';
import { ClientOnList } from '../client-on-list/client-on-list';
import { StaffClients } from './staff-clients';

const ANNA = clientFixture('cus_anna', 'Анна Петрова', '+359888000001');
const BORIS = clientFixture('cus_boris', 'Борис Колев');

/** The card's place: who it is given, and the two things it says back. */
@Component({
  selector: 'lib-client-on-list',
  template: `<div
    data-testid="card"
    [attr.data-closing]="uiClosing() ? '' : null"
  >
    {{ uiCustomer().displayName }}
  </div>`,
})
class CardStub {
  readonly uiCustomer = input.required<Customer>();
  readonly uiClosing = input(false);
  readonly dismissed = output<void>();
  readonly closeFinished = output<void>();
}

@Component({ template: 'профил' })
class ProfileStub {}

async function visit(
  url: string,
  options: ClientListBedOptions = { customers: [BORIS, ANNA] },
  before?: (bed: ReturnType<typeof clientListBed>) => void,
) {
  const bed = clientListBed(options);
  before?.(bed);
  TestBed.configureTestingModule({
    providers: [
      ...bed.providers,
      provideRouter(
        [
          { path: 'staff/clients', component: StaffClients },
          { path: 'account/profile', component: ProfileStub },
        ],
        withComponentInputBinding(),
      ),
    ],
  });
  // Back is heard as the app hears it (its first navigation starts this).
  TestBed.inject(Router).setUpLocationChangeListener();
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const host = harness.fixture.nativeElement as HTMLElement;
  const render = async (): Promise<void> => {
    await settled();
    harness.detectChanges();
    await settled();
    harness.detectChanges();
  };
  await render();
  const byId = (testId: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  return {
    bed,
    host,
    render,
    byId,
    textOf: (testId: string) =>
      byId(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    rows: () => [
      ...host.querySelectorAll<HTMLElement>(
        '[data-testid="staff-clients-list"] [uiListRow], [data-testid="staff-clients-list"] a',
      ),
    ],
    press: async (testId: string) => {
      const target = byId(testId);
      if (target === null) throw new Error(`no ${testId}`);
      target.click();
      await render();
    },
    card: () =>
      harness.fixture.debugElement.query(
        (node) => node.componentInstance instanceof CardStub,
      )?.componentInstance as CardStub | undefined,
    url: () => TestBed.inject(Router).url,
  };
}

beforeEach(() => {
  TestBed.overrideComponent(StaffClients, {
    remove: { imports: [ClientOnList] },
    add: { imports: [CardStub] },
  });
});

describe('StaffClients — the list', () => {
  it('lists the clients by name, each with their number and what their visits come to', async () => {
    const page = await visit('/staff/clients', {
      customers: [BORIS, ANNA],
      stats: [
        figuresFixture(ANNA, {
          lifetimeVisitsCompleted: 12,
          lifetimeNoShows: 1,
          lastVisitLocalDate: unwrapOk(LocalDate.parse('2026-09-04')),
        }),
      ],
    });
    expect(page.byId('staff-clients')?.dataset['load']).toBe('READY');
    expect(page.textOf('staff-client-cus_anna')).toContain('Анна Петрова');
    expect(page.textOf('staff-client-cus_anna')).toContain('+359 88 800 0001');
    expect(page.textOf('staff-client-cus_anna-facts')).toContain(
      '12 посещения',
    );
    expect(page.textOf('staff-client-cus_anna-facts')).toContain('1 неявяване');
    expect(page.textOf('staff-client-cus_boris-facts')).toBe(
      'Още няма посещения',
    );
    expect(page.byId('staff-clients-more')).toBeNull();
  });

  it('says the shop has no clients yet, and that a read failed — with the way on', async () => {
    const empty = await visit('/staff/clients', { customers: [] });
    expect(empty.byId('staff-clients-empty')).not.toBeNull();
    TestBed.resetTestingModule();
    TestBed.overrideComponent(StaffClients, {
      remove: { imports: [ClientOnList] },
      add: { imports: [CardStub] },
    });

    const failed = await visit('/staff/clients', { customers: [ANNA] }, (bed) =>
      bed.fails('list'),
    );
    expect(failed.byId('staff-clients-failed')).not.toBeNull();
    failed.bed.fails('list', false);
    await failed.press('staff-clients-retry');
    expect(failed.byId('staff-clients-failed')).toBeNull();
    expect(failed.byId('staff-client-cus_anna')).not.toBeNull();
    expect(failed.byId('staff-clients-figures-failed')).toBeNull();
  });

  it('keeps the rows when their figures did not load, and asks for them again', async () => {
    const page = await visit('/staff/clients', { customers: [ANNA] }, (bed) =>
      bed.fails('figures'),
    );
    expect(page.byId('staff-client-cus_anna')).not.toBeNull();
    expect(page.byId('staff-client-cus_anna-facts')).toBeNull();
    page.bed.fails('figures', false);
    await page.press('staff-clients-figures-retry');
    expect(page.byId('staff-clients-figures-failed')).toBeNull();
    expect(page.byId('staff-client-cus_anna-facts')).not.toBeNull();
  });

  it('leads nowhere from a row while the card is off, and ignores an address that names one', async () => {
    const page = await visit('/staff/clients?client=cus_anna', {
      customers: [ANNA],
      card: false,
    });
    expect(page.card()).toBeUndefined();
    const row = page.byId('staff-client-cus_anna');
    expect(row?.getAttribute('href')).toBeNull();
    expect(row?.querySelector('.ui-list-row__disclosure')).toBeNull();
  });
});

describe('StaffClients — a client opened', () => {
  it('opens from the row with the client in the address, and Back is the way out', async () => {
    const page = await visit('/staff/clients');
    expect(
      page
        .byId('staff-client-cus_anna')
        ?.querySelector('.ui-list-row__disclosure'),
    ).not.toBeNull();
    await page.press('staff-client-cus_anna');
    expect(page.url()).toBe('/staff/clients?client=cus_anna');
    expect(page.textOf('card')).toBe('Анна Петрова');

    page.card()?.dismissed.emit();
    await page.render();
    expect(page.url()).toBe('/staff/clients');
    // Still there, leaving: the sheet plays its exit before it goes.
    expect(page.byId('card')?.dataset['closing']).toBe('');
    page.card()?.closeFinished.emit();
    await page.render();
    expect(page.byId('card')).toBeNull();
    expect(page.byId('staff-client-cus_anna')).not.toBeNull();
  });

  it('opens from the address, and closing it stays on the list', async () => {
    const page = await visit('/staff/clients?client=cus_boris');
    expect(page.textOf('card')).toBe('Борис Колев');
    page.card()?.dismissed.emit();
    await page.render();
    expect(page.url()).toBe('/staff/clients');
    expect(TestBed.inject(Location).path()).toBe('/staff/clients');
  });

  it('says so when the address names nobody, and tries a failed read again', async () => {
    const gone = await visit('/staff/clients?client=cus_anna', {
      customers: [erasedClient(ANNA), BORIS],
    });
    expect(gone.byId('staff-clients-missing')).not.toBeNull();
    expect(gone.byId('card')).toBeNull();
    TestBed.resetTestingModule();
    TestBed.overrideComponent(StaffClients, {
      remove: { imports: [ClientOnList] },
      add: { imports: [CardStub] },
    });

    const failed = await visit(
      '/staff/clients?client=cus_zara',
      { customers: [ANNA, clientFixture('cus_zara', 'Зара')] },
      (bed) => {
        bed.fails('list');
        bed.fails('record');
      },
    );
    expect(failed.byId('staff-clients-open-failed')).not.toBeNull();
    failed.bed.fails('record', false);
    await failed.press('staff-clients-open-retry');
    expect(failed.textOf('card')).toBe('Зара');
  });
});
