import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideTransloco,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { type Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { FIXTURE_TODAY as today } from '@creativo/domains/contracts/testing';
import { LocalDate, Result } from '@creativo/domains/foundation/primitives';
import { TierAction } from '@creativo/domains/loyalty/components';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import { AdminTiers } from './admin-tiers';

@Injectable()
class Loader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

describe('AdminTiers', () => {
  it('keeps the draft on a lost response and checks the scheduled revision before further edits', async () => {
    const active = {
      version: 1,
      silver: 6,
      gold: 12,
      platinum: 20,
      effectiveFromLocalDate: today,
    };
    const next = {
      ...active,
      version: 2,
      silver: 7,
      effectiveFromLocalDate: LocalDate.addDays(today, 1),
    };
    const calls: GatewayCall[] = [];
    let saved = false;
    const gateway = scriptedGatewayPorts(
      {
        [Callables.ManageTiers]: (input) => {
          if (input.tierAction === TierAction.Schedule) {
            saved = true;
            return Result.err(
              PipelineError.bare(PipelineErrorCode.Unavailable),
            );
          }
          return Result.ok({
            today,
            visits: null,
            rules: saved ? [active, next] : [active],
          });
        },
      },
      calls,
    );
    TestBed.configureTestingModule({
      imports: [AdminTiers],
      providers: [
        { provide: GATEWAY_PORTS, useValue: gateway },
        ...provideTransloco({
          config: {
            defaultLang: 'en',
            availableLangs: ['bg', 'en'],
            missingHandler: { logMissingKey: false },
          },
          loader: Loader,
        }),
      ],
    });
    const fixture = TestBed.createComponent(AdminTiers);
    const host: HTMLElement = fixture.nativeElement;
    const find = (name: string) =>
      host.querySelector<HTMLElement>('[data-testid="tier-' + name + '"]');
    await fixture.whenStable();
    expect(calls).toEqual([]);
    find('open')?.click();
    await fixture.whenStable();
    const threshold = host.querySelector<HTMLInputElement>(
      '[data-testid="tier-silver"]',
    );
    if (!threshold) throw new Error('Missing tier editor.');
    expect(threshold.closest('ui-unit-field')).not.toBeNull();
    threshold.value = '';
    threshold.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(find('invalid')).not.toBeNull();
    expect(find('schedule')).toBeNull();
    threshold.value = '7';
    threshold.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(find('preview')).not.toBeNull();
    find('schedule')?.click();
    await fixture.whenStable();
    expect(calls[1]?.input).toEqual({
      tierAction: TierAction.Schedule,
      baseVersion: 1,
      silver: 7,
      gold: 12,
      platinum: 20,
      effectiveFromLocalDate: next.effectiveFromLocalDate,
    });
    expect(find('failed')).not.toBeNull();
    expect(fixture.componentInstance.dirty()).toBe(true);
    expect(threshold.value).toBe('7');
    find('open')?.click();
    await fixture.whenStable();
    expect(find('planned')).not.toBeNull();
    expect(find('schedule')).toBeNull();
    expect(find('failed')).toBeNull();
    expect(fixture.componentInstance.dirty()).toBe(false);
    expect(calls).toHaveLength(3);
  });
});
