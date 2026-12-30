import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  ClientImportCall,
  CustomerOrigin,
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { LocalDate, Result } from '@creativo/domains/foundation/primitives';
import {
  ID_PORTS,
  IMPORT_CLIENTS_CALL_PORTS,
} from '@creativo/infrastructure/ports';
import {
  BED_NOW_MS,
  clientFixture,
  clientListBed,
  figuresFixture,
  settled,
} from '../client-list-bed.spec-support';
import { ClientImportSheet } from './client-import-sheet';

const O = ClientImportCall.outcome;

const ben = {
  ...clientFixture('ben', 'Ben', '+359888000001'),
  customerOrigin: CustomerOrigin.StaffWalkIn,
  ...CustomerPhotoConsent.recorded(
    PhotoConsent.NotGiven,
    BED_NOW_MS,
    PhotoConsentSource.Staff,
  ),
};

async function render(outcome: ClientImportCall.Outcome = O.AddEmail) {
  const bed = clientListBed({
    customers: [ben],
    stats: [
      figuresFixture(ben, {
        lifetimeVisitsCompleted: 3,
        lastVisitLocalDate: unwrapOk(LocalDate.parse('2025-11-18')),
      }),
    ],
  });
  const calls: ClientImportCall[] = [];
  const saved = vi.fn();
  const importClients = async (call: ClientImportCall) => {
    calls.push(call);
    return Result.ok({
      outcomes: call.approvals.length
        ? [O.Skipped, O.Updated, O.Account]
        : [O.Create, outcome, O.Account],
    });
  };
  TestBed.configureTestingModule({
    providers: [
      ...bed.providers,
      {
        provide: ID_PORTS,
        useValue: { nextId: () => 'operation-0123456789ab' },
      },
      { provide: IMPORT_CLIENTS_CALL_PORTS, useValue: { importClients } },
    ],
  });
  const fixture = TestBed.createComponent(ClientImportSheet);
  fixture.componentInstance.saved.subscribe(saved);
  const root = fixture.nativeElement as HTMLElement;
  const byId = (id: string) =>
    root.querySelector<HTMLButtonElement>(
      `[data-testid="client-import-${id}"]`,
    );
  const update = async () => {
    fixture.detectChanges();
    await settled();
    fixture.detectChanges();
  };
  await update();
  const source = root.querySelector('textarea');
  if (!source) throw new Error('No import entry');
  source.value =
    'Ana,,a@example.test\nBen,+359888000001,b@example.test\nCara,,c@example.test';
  source.dispatchEvent(new Event('input'));
  await update();
  byId('submit')?.click();
  await update();
  return { bed, calls, saved, byId, update, source: source.value };
}

afterEach(() => TestBed.resetTestingModule());

describe('ClientImportSheet', () => {
  it('requires explicit selection after preview and reports every row', async () => {
    const { bed, calls, saved, byId, update } = await render();
    expect(calls.map((call) => call.approvals)).toEqual([[]]);
    expect(byId('submit')?.disabled).toBe(true);
    expect(byId('select-2')).toBeNull();
    expect(byId('select-1')).toBeNull();
    expect(bed.asked.prefixes).toEqual([]);
    byId('review-1')?.click();
    await update();
    expect(bed.asked.prefixes).toEqual(['359888000001', 'b@example.test']);
    expect(bed.asked.figures).toEqual([[ben.id]]);
    const details = byId('matches-1')?.textContent;
    expect(details).toContain('Завършени посещения · 3');
    expect(details).toContain('2025');
    expect(details).toContain('Отказано споделяне на снимки');
    expect(byId('submit')?.disabled).toBe(true);
    byId('select-1')?.click();
    await update();
    expect(byId('submit')?.disabled).toBe(false);
    byId('submit')?.click();
    await update();
    expect(calls.map((call) => call.approvals)).toEqual([
      [],
      [null, O.AddEmail, null],
    ]);
    expect(saved).toHaveBeenCalledOnce();
    expect(byId('summary')?.textContent).toContain('добавени имейли 1');
    expect(byId('summary')?.textContent).toContain('без промяна 2');
    expect(byId('submit')).toBeNull();
    expect(byId('select-0')).toBeNull();
  });

  it('keeps shared contacts and consent separate, including after a stale preview', async () => {
    for (const outcome of [O.Ambiguous, O.AddEmail]) {
      const { byId, update, bed } = await render(outcome);
      bed.holds([
        ben,
        {
          ...clientFixture('lee', 'Lee', ben.phone),
          ...CustomerPhotoConsent.recorded(
            PhotoConsent.Granted,
            BED_NOW_MS,
            PhotoConsentSource.Client,
          ),
        },
      ]);
      byId('review-1')?.click();
      await update();
      const details = byId('matches-1')?.textContent;
      expect(details).toContain('Ben');
      expect(details).toContain('Lee');
      expect(details).toContain('Отказано споделяне');
      expect(details).toContain('Разрешено споделяне');
      expect(byId('select-1')).toBeNull();
      expect(byId('submit')?.disabled).toBe(true);
      TestBed.resetTestingModule();
    }
  });

  it('requires a full successful comparison, allows retry and discards it on edit', async () => {
    const { byId, update, bed } = await render();
    for (const read of ['search', 'figures'] as const) {
      bed.fails(read);
      byId('review-1')?.click();
      await update();
      expect(byId('matches-1')).toBeNull();
      expect(byId('select-1')).toBeNull();
      bed.fails(read, false);
    }
    byId('review-1')?.click();
    await update();
    expect(byId('select-1')).not.toBeNull();
    byId('edit')?.click();
    await update();
    byId('submit')?.click();
    await update();
    expect(byId('matches-1')).toBeNull();
    expect(byId('select-1')).toBeNull();
  });

  it('editing the source clears previous approvals and requests another preview', async () => {
    const { calls, byId, update } = await render();
    byId('select-0')?.click();
    byId('edit')?.click();
    await update();
    byId('submit')?.click();
    await update();
    expect(calls.map((call) => call.approvals)).toEqual([[], []]);
    expect(byId('submit')?.disabled).toBe(true);
  });
});
