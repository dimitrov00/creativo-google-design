import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  provideTransloco,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { of, type Observable } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  CompanionAction,
  type CompanionCall,
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import {
  type GatewayCall,
  type GatewayScript,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import { UiChoiceMenu, UiUnitField } from '@creativo/ui/selection-and-input';
import { AdminCompanion } from './admin-companion';
import { AdminCompanionStage } from './admin-companion-stage';

@Injectable()
class Loader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

const active: CompanionCall.AdminAnswer = {
  companionAction: CompanionAction.Inspect,
  version: 0,
  companionMode: CompanionMode.Automatic,
  fixedStyle: CompanionStyle.Awake,
  awake: 1,
  styled: 100,
  dapper: 500,
  golden: 1000,
};

async function editor(
  handle: NonNullable<GatewayScript[typeof Callables.ManageCompanion]>,
  staged = false,
) {
  const calls: GatewayCall[] = [];
  const gateway = scriptedGatewayPorts(
    { [Callables.ManageCompanion]: handle },
    calls,
  );
  TestBed.configureTestingModule({
    imports: [AdminCompanion],
    providers: [
      { provide: GATEWAY_PORTS, useValue: gateway },
      { provide: SHEET_STAGED, useValue: staged },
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
  const fixture = TestBed.createComponent(AdminCompanion);
  const component = fixture.componentInstance;
  const find = (name: string) =>
    document.querySelector<HTMLElement>(
      '[data-testid="admin-pip-' + name + '"]',
    );
  async function click(name: string) {
    const button =
      name === 'close'
        ? document.querySelector<HTMLElement>(
            '#admin-pip-sheet button[data-role="close"]',
          )
        : find(name);
    if (!button) throw new Error('Missing button ' + name);
    button.click();
    await fixture.whenStable();
  }
  async function choose(value: CompanionMode) {
    fixture.debugElement
      .query(By.directive(UiChoiceMenu))
      .injector.get(UiChoiceMenu)
      .uiPicked.emit(value);
    await fixture.whenStable();
  }
  async function enter(name: string, value: string) {
    const field = find(name);
    if (!(field instanceof HTMLInputElement))
      throw new Error('Missing input ' + name);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }
  await fixture.whenStable();
  expect(calls).toEqual([]);
  await click('open');
  return { calls, component, fixture, find, click, choose, enter };
}

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('AdminCompanion', () => {
  it('presents the sheet before the form and cancels pending rows on a fast dismissal', async () => {
    const { choose, find, fixture } = await editor(
      () => Result.ok(active),
      true,
    );
    expect(document.getElementById('admin-pip-title')).not.toBeNull();
    expect(find('awake')).toBeNull();
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    for (let i = 0; i < 6; i++) {
      await frame();
      await fixture.whenStable();
    }
    expect(find('awake')).not.toBeNull();
    await choose(CompanionMode.Fixed);
    const stage = fixture.debugElement
      .queryAll(By.directive(AdminCompanionStage))
      .at(-1)
      ?.injector.get(AdminCompanionStage);
    expect(stage?.stage()).toBe(0);
    fixture.destroy();
    await frame();
    await frame();
    expect(stage?.stage()).toBe(0);
  });

  it('keeps the zero baseline fixed and validates in order before publishing the version read', async () => {
    const { fixture, calls, component, enter, find, click } = await editor(
      (input) =>
        Result.ok(
          input.companionAction === CompanionAction.Publish
            ? { ...input, version: 1 }
            : active,
        ),
    );
    expect(
      fixture.debugElement.queryAll(By.directive(UiUnitField)),
    ).toHaveLength(4);
    expect(find('sleeping')).toBeNull();
    expect(find('save')).toBeNull();
    for (const raw of ['', '0', '100', '2.5']) {
      await enter('awake', raw);
      expect(find('invalid')).not.toBeNull();
      expect(find('save')?.hasAttribute('disabled')).toBe(true);
    }
    await enter('awake', '1');
    expect(component.dirty()).toBe(false);
    await enter('golden', '1000001');
    expect(find('invalid')).not.toBeNull();
    await enter('golden', '1000000');
    expect(find('invalid')).toBeNull();
    await click('save');
    expect(calls.map((call) => call.input)).toEqual([
      { companionAction: CompanionAction.Inspect },
      { ...active, companionAction: CompanionAction.Publish, golden: 1000000 },
    ]);
    expect(component.dirty()).toBe(false);
  });

  it('previews every fixed look and blocks duplicate saves and dismissal until acknowledged', async () => {
    let finish!: () => void;
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const { fixture, calls, component, choose, find, click } = await editor(
      async (input) => {
        if (input.companionAction !== CompanionAction.Publish)
          return Result.ok(active);
        await wait;
        return Result.ok({ ...input, version: 1 });
      },
    );
    await choose(CompanionMode.Fixed);
    expect(
      document.querySelectorAll(
        '[data-testid^="admin-pip-look-"] ui-pass-companion',
      ),
    ).toHaveLength(5);
    await click('look-golden');
    expect(find('look-golden')?.getAttribute('aria-pressed')).toBe('true');
    find('save')?.click();
    find('save')?.click();
    component.discard();
    expect(component.pending()).toBe(true);
    expect(component.dirty()).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.input).toEqual({
      ...active,
      companionAction: CompanionAction.Publish,
      companionMode: CompanionMode.Fixed,
      fixedStyle: CompanionStyle.Golden,
    });
    finish();
    await wait;
    await fixture.whenStable();
    expect(component.pending()).toBe(false);
    expect(component.dirty()).toBe(false);
  });

  it('keeps the local draft through a conflict and a failed reload, then publishes Off against the fresh version', async () => {
    let reads = 0;
    const { calls, component, enter, find, choose, click } = await editor(
      (input) => {
        if (input.companionAction === CompanionAction.Publish) {
          return input.version === 0
            ? Result.err(PipelineError.bare(PipelineErrorCode.CatalogChanged))
            : Result.ok({ ...input, version: 2 });
        }
        reads++;
        if (reads === 2)
          return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
        return Result.ok(
          reads === 1 ? active : { ...active, version: 1, styled: 75 },
        );
      },
    );
    await enter('styled', '80');
    await click('save');
    expect(find('error')).not.toBeNull();
    expect(find('save')?.hasAttribute('disabled')).toBe(true);
    await click('reload');
    expect(component.dirty()).toBe(true);
    expect(find('styled')).toHaveProperty('value', '80');
    await click('reload');
    expect(find('styled')).toHaveProperty('value', '75');
    expect(component.dirty()).toBe(false);
    await choose(CompanionMode.Off);
    expect(find('styled')).toBeNull();
    await click('save');
    expect(calls.at(-1)?.input).toEqual({
      ...active,
      companionAction: CompanionAction.Publish,
      companionMode: CompanionMode.Off,
      version: 1,
      styled: 75,
    });
  });

  it('retries an initial failure and asks before discarding a draft, including a hidden mode change', async () => {
    let retry = false;
    const { calls, component, enter, find, choose, click } = await editor(() =>
      retry
        ? Result.ok(active)
        : Result.err(PipelineError.bare(PipelineErrorCode.Unavailable)),
    );
    expect(find('error')).not.toBeNull();
    retry = true;
    await click('reload');
    await enter('styled', '');
    await choose(CompanionMode.Off);
    expect(find('invalid')).not.toBeNull();
    await click('close');
    await click('keep');
    expect(component.dirty()).toBe(true);
    await click('close');
    await click('confirm-discard');
    expect(component.dirty()).toBe(false);
    expect(calls).toHaveLength(2);
  });
});
