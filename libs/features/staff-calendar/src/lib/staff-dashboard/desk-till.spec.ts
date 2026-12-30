import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BookingLifecycle,
  SeatOutcome,
  TillAction,
  type TillCall,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  cents,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  LocalDate,
  OperationId,
  PriceCents,
  Result,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { TillSystem } from '@creativo/domains/booking/systems';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import {
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { StaffDayStore } from '../staff-day.store';
import { DeskTill } from './desk-till';
import { AgendaRow } from './staff-day.vm';

const worked = seatFixture({ outcome: SeatOutcome.worked(now) });
const other = seatFixture({
  seatId: SeatId.of('second-seat'),
  outcome: SeatOutcome.worked(now),
});
const visit = appointmentFixture({
  seats: [worked, other],
  lifecycle: BookingLifecycle.complete(now),
});
const items = [worked, other].map((seat, i) => ({
  agendaRow: AgendaRow.Visit,
  appointmentId: visit.id,
  startLabel: '10:00',
  clientLabel: 'Booking contact',
  people: [{ id: seat.seatId, avatarSrc: i ? null : '/eva.jpg' }],
  legs: [
    {
      seatId: seat.seatId,
      clientId: seat.seatId,
      workedClient: i ? 'Alex' : 'Eva',
    },
  ],
}));

function desk() {
  const lanes = signal([{ appointments: [visit] }]);
  const dayKey = signal(visit.localDate);
  const entries: TillCall.Entry[] = [];
  const check = vi.fn(async () =>
    Result.ok({
      entries,
      credits: lanes().flatMap((lane) =>
        lane.appointments.map((item) =>
          TillSystem.credit(item, PriceCents.ZERO),
        ),
      ),
      shift: null,
      closed: null,
    }),
  );
  TestBed.configureTestingModule({
    providers: [
      { provide: StaffDayStore, useValue: { lanes, dayKey } },
      { provide: CatalogContentService, useValue: { locations: () => [] } },
      { provide: CatalogWording, useValue: {} },
      { provide: TranslocoService, useValue: { getActiveLang: () => 'en' } },
      { provide: GATEWAY_PORTS, useValue: { callableClient: () => check } },
      {
        provide: ID_PORTS,
        useValue: { nextId: () => 'operation-desk-1234567' },
      },
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: { observeReadAs: () => of(null) },
      },
    ],
  });
  // Exercise the inspection state independently from opening a disclosure.
  TestBed.overrideComponent(DeskTill, { set: { template: '', imports: [] } });
  const fixture = TestBed.createComponent(DeskTill);
  const till = fixture.componentInstance;
  fixture.componentRef.setInput('reconcile', true);
  fixture.componentRef.setInput('inventory', true);
  fixture.componentRef.setInput('refunds', true);
  function show(count: number) {
    fixture.componentRef.setInput('groups', [{ items: items.slice(0, count) }]);
    fixture.detectChanges();
  }
  show(2);
  return { till, check, dayKey, show, lanes, entries, fixture };
}

afterEach(() => TestBed.resetTestingModule());

describe('DeskTill inspection scope', () => {
  it('keeps the paid receipt visible, clearing a correction when refunds are withdrawn', async () => {
    const { till, check, entries, fixture } = desk();
    entries.push({
      ...TillSystem.price(visit)!,
      tillAction: TillAction.Card,
      previousId: null,
      operationId: unwrapOk(ClientOperationId.parse('desk-test-payment-0001')),
      recordedBy: UserId.of('desk'),
      utcEpochMs: now,
    });
    await till['refresh']();
    till['selected'].set(visit.id);
    expect(till['question']()).toMatchObject({ paid: true, canAct: true });
    fixture.componentRef.setInput('refunds', false);
    fixture.detectChanges();
    expect(till['rows']()?.[0]).toMatchObject({ paid: true, canAct: false });
    expect(till['question']()).toBeFalsy();
    fixture.componentRef.setInput('refunds', true);
    fixture.detectChanges();
    expect(till['question']()).toBeFalsy();
    await till['save'](TillAction.Refunded);
    expect(check).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('reconcile', false);
    fixture.detectChanges();
    expect(till['available']()).toBe(false);
    expect(till['retailVisits']()).toEqual([]);
    expect(till['rows']()).toBeNull();
  });
  it('never offers collection on a missing or unresolved deposit and presents just the credited remainder', async () => {
    const { till, check, lanes, show } = desk();
    const single = appointmentFixture({
      seats: [{ ...worked, priceCents: cents(1000) }],
      lifecycle: BookingLifecycle.complete(now),
    });
    lanes.set([{ appointments: [single] }]);
    show(1);
    const quote = TillSystem.credit(single, cents(200));
    const inspect = {
      entries: [],
      shift: null,
      closed: null,
      credits: [quote],
    };
    check.mockResolvedValueOnce(Result.ok({ ...inspect, credits: [] }));
    await till['refresh']();
    expect(till['rows']()).toBeNull();
    check.mockResolvedValueOnce(
      Result.ok({ ...inspect, credits: [TillSystem.credit(single, null)] }),
    );
    await till['refresh']();
    expect(till['rows']()?.[0]).toMatchObject({
      bill: null,
      depositReview: true,
      canAct: false,
    });
    check.mockResolvedValueOnce(Result.ok(inspect));
    await till['refresh']();
    till['selected'].set(single.id);
    expect(till['question']()).toMatchObject({
      bill: { balanceDueCents: 800, depositCents: 200 },
      depositReview: false,
      canAct: true,
    });
  });

  it('reloads a visible comparison once on roster recovery, without replaying a confirmation', async () => {
    const { till, check, show, dayKey } = desk();
    till['comparing'].set(true);
    show(2);
    await Promise.resolve();
    show(2);
    expect(check).toHaveBeenCalledTimes(1);
    till['selected'].set(visit.id);
    expect(till['question']()).toBeTruthy();
    show(0);
    expect(till['rows']()).toBeNull();
    show(2);
    await Promise.resolve();
    show(2);
    expect(till['rows']()).toHaveLength(1);
    expect(till['question']()).toBeFalsy();
    expect(check).toHaveBeenCalledTimes(2);
    dayKey.set(LocalDate.addDays(visit.localDate, 1));
    show(2);
    expect(till['comparing']()).toBe(false);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('keeps an unacknowledged tender blocked through a roster change until one explicit inspection', async () => {
    const { till, check, show } = desk();
    till['comparing'].set(true);
    show(2);
    await Promise.resolve();
    show(2);
    till['selected'].set(visit.id);
    // The response contains no receipt. The roster drops while the call is in flight.
    const save = till['save'](TillAction.Card);
    show(0);
    show(2);
    await save;
    show(2);
    show(0);
    show(2);
    expect(till['failed']()).toBe(true);
    expect(till['rows']()).toBeNull();
    expect(check).toHaveBeenCalledTimes(2);
    await till['refresh']();
    show(2);
    expect(till['failed']()).toBe(false);
    expect(till['rows']()).toHaveLength(1);
    expect(till['question']()).toBeFalsy();
    expect(check).toHaveBeenCalledTimes(3);
  });

  it('only names worked recipients with a complete view and clears old answers after returning to a filter', async () => {
    const { till, show, lanes } = desk();
    await till['refresh']();
    expect(till['rows']()?.at(0)).toMatchObject({
      client: '10:00 · Eva + Alex',
      canAct: true,
    });
    const recipients = [
      { name: 'Eva', src: '/eva.jpg' },
      { name: 'Alex', src: null },
    ];
    expect(till['rows']()?.[0]?.people).toEqual(recipients);
    expect(till['retailVisits']()[0]?.people).toEqual(recipients);
    show(0);
    show(2);
    expect(till['rows']()).toBeNull();
    show(1);
    await till['refresh']();
    expect(till['rows']()?.at(0)).toMatchObject({
      client: null,
      canAct: false,
      partial: true,
      people: [],
    });
    expect(till['retailVisits']()).toEqual([]);
    show(2);
    await till['refresh']();
    lanes.set([
      {
        appointments: [
          { ...visit, writeOperationId: OperationId.of('changed') },
        ],
      },
    ]);
    expect(till['rows']()).toBeNull();
    await till['refresh']();
    lanes.set([{ appointments: [{ ...visit, revision: visit.revision + 1 }] }]);
    expect(till['rows']()).toBeNull();
  });

  it('keeps the confirmation through a redraw but never carries it to a new bill or inspection', async () => {
    const { till, show, lanes } = desk();
    await till['refresh']();
    till['selected'].set(visit.id);
    const original = till['question']();
    expect(original?.appointmentId).toBe(visit.id);
    show(2);
    expect(till['question']()).not.toBe(original);
    expect(till['question']()?.appointmentId).toBe(visit.id);
    lanes.set([{ appointments: [{ ...visit }] }]);
    expect(till['question']()?.appointmentId).toBe(visit.id);
    lanes.set([
      {
        appointments: [
          { ...visit, writeOperationId: OperationId.of('new-event') },
        ],
      },
    ]);
    expect(till['question']()).toBeFalsy();
    await till['refresh']();
    expect(till['selected']()).toBeNull();
    till['selected'].set(visit.id);
    expect(till['question']()?.appointmentId).toBe(visit.id);
    await till['refresh']();
    expect(till['question']()).toBeNull();
  });

  it('ignores a pending inspection when the desk moves away and back to the same date', async () => {
    const { till, dayKey, show } = desk();
    const inFlight = till['refresh']();
    dayKey.set(LocalDate.addDays(visit.localDate, 1));
    show(2);
    dayKey.set(visit.localDate);
    show(2);
    await inFlight;
    expect(till['rows']()).toBeNull();
    await till['refresh']();
    expect(till['rows']()).toHaveLength(1);
  });
});
