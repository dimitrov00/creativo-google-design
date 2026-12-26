import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  Injector,
  computed,
  inject,
  input,
  signal,
  type Provider,
  type TemplateRef,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  UiContextStage,
  renderInEachContext,
} from '@creativo/ui/foundations/testing';
import {
  UI_CONTEXTS,
  UI_CONTEXT_RESETS_STYLES,
  UI_DEFAULT_ENVIRONMENT,
  createUiEnvironmentInjector,
  injectUiEnvironment,
  mergeUiEnvironment,
  provideUiEnvironment,
  provideUiOuterEnvironment,
  uiEnvironment,
  type UiContext,
  type UiControlSize,
  type UiEnvironment,
  type UiEnvironmentSource,
} from './environment';
import {
  UiBackdropDirective,
  UiBadgeProminenceDirective,
  UiButtonStyleDirective,
  UiControlSizeDirective,
  UiHeaderProminenceDirective,
  UiImageScaleDirective,
  UiLabelStyleDirective,
  UiSymbolVariantDirective,
  UiTintDirective,
} from './environment-modifiers';
import {
  injectUiLooks,
  mergeUiLooks,
  provideUiLooks,
  uiLookAt,
  type UiLookOverrides,
} from './looks';

/*
 * A look for this spec's probe, added to the registry the way an element's
 * library adds its own, by module augmentation. An element's library names
 * `@creativo/ui/foundations`, which it imports; inside this library the spec
 * names the file that declares the registry.
 */
type ProbeLook = {
  readonly tone: 'quiet' | 'loud';
  readonly controlSize: UiControlSize;
};

declare module './looks' {
  interface UiLooks {
    probe: ProbeLook;
  }
}

/** An element that reads the environment and prints it. */
@Component({
  selector: 'ui-probe',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-environment]': 'printed()' },
})
class UiProbe {
  readonly environment = injectUiEnvironment();
  readonly looks = injectUiLooks();
  readonly printed = computed(() => JSON.stringify(this.environment()));
}

/** A container that is also an element: it stands in one context and gives
 *  its content another (a list row). */
@Component({
  selector: 'ui-test-row',
  template: '<ng-content />',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideUiEnvironment(UiTestRow)],
  host: {
    '[attr.data-ui-context]': 'standsIn().context',
    '[attr.data-ui-provides]': 'environment().context',
  },
})
class UiTestRow implements UiEnvironmentSource {
  readonly standsIn = injectUiEnvironment();
  readonly environment = uiEnvironment(() => ({ context: 'listRow' }));
}

/** A menu: it projects its trigger and its items through one host. */
@Component({
  selector: 'ui-test-menu',
  template: '<ng-content />',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideUiEnvironment(UiTestMenu)],
})
class UiTestMenu implements UiEnvironmentSource {
  readonly environment = uiEnvironment(() => ({
    context: 'menu',
    backdrop: 'material',
  }));
}

/** The menu's trigger: it stands where the menu stands. */
@Directive({
  selector: '[uiTestMenuTrigger]',
  providers: [provideUiOuterEnvironment()],
})
class UiTestMenuTrigger {}

/** A control whose popover surface draws a caller's template
 *  (`ui-choice-menu`'s leading slot). The control is no container: it stands
 *  in its bar or row, and only its surface is a menu, so it hands the
 *  template that environment through the outlet's injector, or does not. */
@Component({
  selector: 'ui-test-surface',
  imports: [NgTemplateOutlet],
  template: `<div class="surface">
    <ng-container
      [ngTemplateOutlet]="uiItem()"
      [ngTemplateOutletInjector]="uiHandsItsEnvironment() ? itemInjector : null"
    />
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class UiTestSurface {
  readonly uiItem = input.required<TemplateRef<unknown>>();
  readonly uiHandsItsEnvironment = input(false);
  readonly standsIn = injectUiEnvironment();
  readonly surface = computed(() =>
    mergeUiEnvironment(this.standsIn(), {
      context: 'menu',
      backdrop: 'material',
    }),
  );
  readonly itemInjector = createUiEnvironmentInjector(
    this.surface,
    inject(Injector),
  );
}

/** A subtree with a theme of its own, nearer than the root's. */
@Component({
  selector: 'ui-test-themed',
  template: '<ui-probe id="near" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    provideUiLooks({
      probe: {
        topBar: { controlSize: 'large' },
        card: { tone: 'quiet' },
      },
    }),
  ],
  imports: [UiProbe],
})
class UiTestThemed {}

const MODIFIERS = [
  UiControlSizeDirective,
  UiButtonStyleDirective,
  UiLabelStyleDirective,
  UiTintDirective,
  UiBadgeProminenceDirective,
  UiHeaderProminenceDirective,
  UiImageScaleDirective,
  UiSymbolVariantDirective,
];

function render(
  template: string,
  providers: readonly Provider[] = [],
): ComponentFixture<unknown> {
  const host = Component({
    selector: 'ui-test-host',
    template,
    imports: [
      UiProbe,
      UiContextStage,
      UiTestRow,
      UiTestMenu,
      UiTestMenuTrigger,
      UiTestSurface,
      ...MODIFIERS,
    ],
    providers: [...providers],
  })(class {});
  const fixture = TestBed.createComponent<unknown>(host);
  fixture.detectChanges();
  return fixture;
}

function element(
  fixture: ComponentFixture<unknown>,
  selector: string,
): HTMLElement {
  const found = (fixture.nativeElement as HTMLElement).querySelector(selector);
  if (!(found instanceof HTMLElement)) {
    throw new Error(`no ${selector}`);
  }
  return found;
}

/** What the probe at `selector` read. */
function read(
  fixture: ComponentFixture<unknown>,
  selector: string,
): UiEnvironment {
  return JSON.parse(
    element(fixture, selector).dataset['environment'] ?? 'null',
  ) as UiEnvironment;
}

describe('the environment', () => {
  it('is the content default where no container stands above', () => {
    const fixture = render('<ui-probe id="p" />');
    expect(read(fixture, '#p')).toEqual(UI_DEFAULT_ENVIRONMENT);
    expect(UI_DEFAULT_ENVIRONMENT).toEqual({
      context: 'content',
      backdrop: 'surface',
      backgroundProminence: 'standard',
    });
  });

  it('names every context once, and only the menu, the alert and the tab bar reset', () => {
    expect(new Set(UI_CONTEXTS).size).toBe(UI_CONTEXTS.length);
    expect(UI_CONTEXTS).toEqual(Object.keys(UI_CONTEXT_RESETS_STYLES));
    expect(UI_CONTEXTS.filter((c) => UI_CONTEXT_RESETS_STYLES[c])).toEqual([
      'menu',
      'alert',
      'tabBar',
    ]);
  });

  describe('nearest wins', () => {
    it('reads the nearest container, through any element that is not one', () => {
      const fixture = render(`
        <ui-context-stage uiContext="topBar">
          <ui-probe id="bar" />
          <ui-context-stage uiContext="card">
            <div><span><ui-probe id="card" /></span></div>
          </ui-context-stage>
        </ui-context-stage>`);
      expect(read(fixture, '#bar').context).toBe('topBar');
      expect(read(fixture, '#card').context).toBe('card');
    });

    it('a modifier nearer the element wins over one further up', () => {
      const fixture = render(`
        <div uiControlSize="small">
          <ui-probe id="far" />
          <section uiControlSize="large"><ui-probe id="near" /></section>
        </div>`);
      expect(read(fixture, '#far').controlSize).toBe('small');
      expect(read(fixture, '#near').controlSize).toBe('large');
    });

    it('a modifier on the element itself reaches the element', () => {
      const fixture = render(
        '<ui-probe id="p" uiButtonStyle="plain" uiControlSize="small" />',
      );
      expect(read(fixture, '#p')).toMatchObject({
        buttonStyle: 'plain',
        controlSize: 'small',
        context: 'content',
      });
    });

    it('`uiBadgeProminence` and `uiHeaderProminence` reach the element and everything inside it', () => {
      const fixture = render(`
        <section uiBadgeProminence="decreased" uiHeaderProminence="increased">
          <ui-probe id="inside" />
          <div uiBadgeProminence="increased" [uiHeaderProminence]="undefined">
            <ui-probe id="nearer" />
          </div>
        </section>
        <ui-probe id="outside" />`);
      expect(read(fixture, '#inside')).toMatchObject({
        badgeProminence: 'decreased',
        headerProminence: 'increased',
      });
      expect(read(fixture, '#nearer')).toMatchObject({
        badgeProminence: 'increased',
        headerProminence: 'increased',
      });
      expect(read(fixture, '#outside')).toEqual(UI_DEFAULT_ENVIRONMENT);
    });

    it('`uiImageScale` and `uiSymbolVariant` reach the element and everything inside it', () => {
      const fixture = render(`
        <section uiImageScale="large" uiSymbolVariant="fill">
          <ui-probe id="inside" />
          <div uiImageScale="small" [uiSymbolVariant]="undefined">
            <ui-probe id="nearer" />
          </div>
          <div uiSymbolVariant="none"><ui-probe id="none" /></div>
        </section>
        <ui-probe id="self" uiImageScale="medium" />
        <ui-probe id="outside" />`);
      expect(read(fixture, '#inside')).toMatchObject({
        imageScale: 'large',
        symbolVariant: 'fill',
      });
      expect(read(fixture, '#nearer')).toMatchObject({
        imageScale: 'small',
        symbolVariant: 'fill',
      });
      expect(read(fixture, '#none').symbolVariant).toBe('none');
      expect(read(fixture, '#self').imageScale).toBe('medium');
      expect(read(fixture, '#outside')).toEqual(UI_DEFAULT_ENVIRONMENT);
    });

    it('`uiBackdrop` says what stands behind, on the element and everything inside it', () => {
      // Rendered without the context stage, whose own `uiBackdrop` input
      // would take the attribute too.
      const host = Component({
        selector: 'ui-test-backdrop',
        template: `
          <section uiBackdrop="media">
            <ui-probe id="inside" />
            <div uiBackdrop="surface"><ui-probe id="nearer" /></div>
          </section>
          <ui-probe id="self" uiBackdrop="media" />
          <section [uiBackdrop]="undefined"><ui-probe id="unset" /></section>`,
        imports: [UiProbe, UiBackdropDirective],
      })(class {});
      const fixture = TestBed.createComponent<unknown>(host);
      fixture.detectChanges();
      expect(read(fixture, '#inside')).toMatchObject({
        backdrop: 'media',
        context: 'content',
      });
      expect(read(fixture, '#nearer').backdrop).toBe('surface');
      expect(read(fixture, '#self').backdrop).toBe('media');
      expect(read(fixture, '#unset').backdrop).toBe(
        UI_DEFAULT_ENVIRONMENT.backdrop,
      );
    });

    it('follows a signal: a changed input re-resolves the subtree', async () => {
      const size = signal<UiControlSize>('small');
      const host = Component({
        selector: 'ui-test-live',
        template: '<div [uiControlSize]="size()"><ui-probe id="p" /></div>',
        imports: [UiProbe, UiControlSizeDirective],
      })(
        class {
          readonly size = size;
        },
      );
      const fixture = TestBed.createComponent<unknown>(host);
      fixture.detectChanges();
      expect(read(fixture, '#p').controlSize).toBe('small');
      size.set('large');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(read(fixture, '#p').controlSize).toBe('large');
    });
  });

  describe('merge', () => {
    it('a container sets only what it names; the rest inherits', () => {
      const fixture = render(`
        <ui-context-stage uiContext="content" uiBackdrop="media" uiBackgroundProminence="increased">
          <div uiTint="neutral" uiLabelStyle="iconOnly">
            <ui-context-stage uiContext="card"><ui-probe id="p" /></ui-context-stage>
          </div>
        </ui-context-stage>`);
      expect(read(fixture, '#p')).toEqual({
        context: 'card',
        backdrop: 'media',
        backgroundProminence: 'increased',
        tint: 'neutral',
        labelStyle: 'iconOnly',
      });
    });

    it('an undefined value inherits', () => {
      expect(
        mergeUiEnvironment(
          {
            ...UI_DEFAULT_ENVIRONMENT,
            backdrop: 'media',
            controlSize: 'small',
          },
          { context: 'topBar', backdrop: undefined, controlSize: undefined },
        ),
      ).toEqual({
        context: 'topBar',
        backdrop: 'media',
        backgroundProminence: 'standard',
        controlSize: 'small',
      });
    });

    it('is pure: one shape, and neither input changes', () => {
      const base: UiEnvironment = { ...UI_DEFAULT_ENVIRONMENT };
      const values = { context: 'card' } as const;
      const once = mergeUiEnvironment(base, values);
      expect(mergeUiEnvironment(base, values)).toEqual(once);
      expect(base).toEqual(UI_DEFAULT_ENVIRONMENT);
      expect(values).toEqual({ context: 'card' });
      expect(Object.keys(once)).toEqual(
        Object.keys(mergeUiEnvironment(once, { tint: 'neutral' })),
      );
    });

    it('modifiers on one element combine, and reach through a container on it', () => {
      const fixture = render(`
        <ui-context-stage uiContext="topBar" uiButtonStyle="glass" uiControlSize="small" uiTint="neutral">
          <ui-probe id="p" />
        </ui-context-stage>`);
      expect(read(fixture, '#p')).toMatchObject({
        context: 'topBar',
        buttonStyle: 'glass',
        controlSize: 'small',
        tint: 'neutral',
      });
    });
  });

  describe('reset', () => {
    it.each(['menu', 'alert', 'tabBar'] as const)(
      'a %s clears the styles set above it, and keeps the rest',
      (context) => {
        const fixture = render(`
          <ui-context-stage uiContext="card" uiBackdrop="media">
            <div uiControlSize="large" uiButtonStyle="plain" uiLabelStyle="iconOnly" uiTint="neutral" uiBadgeProminence="increased" uiImageScale="large" uiSymbolVariant="fill">
              <ui-context-stage uiContext="${context}">
                <ui-probe id="in" />
                <div uiControlSize="small"><ui-probe id="set-again" /></div>
              </ui-context-stage>
            </div>
          </ui-context-stage>`);
        expect(read(fixture, '#in')).toEqual({
          context,
          backdrop: 'media',
          backgroundProminence: 'standard',
        });
        expect(read(fixture, '#set-again').controlSize).toBe('small');
      },
    );

    it('a container that does not reset keeps them', () => {
      const fixture = render(`
        <div uiControlSize="large" uiBadgeProminence="decreased" uiImageScale="small" uiSymbolVariant="fill">
          <ui-context-stage uiContext="topBar"><ui-probe id="p" /></ui-context-stage>
        </div>`);
      expect(read(fixture, '#p')).toMatchObject({
        controlSize: 'large',
        badgeProminence: 'decreased',
        imageScale: 'small',
        symbolVariant: 'fill',
      });
    });

    it('the header prominence is no style: a menu keeps it', () => {
      const fixture = render(`
        <div uiHeaderProminence="standard">
          <ui-context-stage uiContext="menu"><ui-probe id="p" /></ui-context-stage>
        </div>`);
      expect(read(fixture, '#p').headerProminence).toBe('standard');
    });
  });

  describe('skipSelf', () => {
    it('a container stands in its parent, gives its content its own, and never sees itself', () => {
      const fixture = render(`
        <ui-context-stage uiContext="list">
          <ui-test-row id="row"><ui-probe id="accessory" /></ui-test-row>
        </ui-context-stage>`);
      const row = element(fixture, '#row');
      expect(row.dataset['uiContext']).toBe('list');
      expect(row.dataset['uiProvides']).toBe('listRow');
      expect(read(fixture, '#accessory').context).toBe('listRow');
    });

    it('a container nested in its own kind merges over the outer one', () => {
      const fixture = render(`
        <ui-test-row id="outer">
          <ui-test-row id="inner"><ui-probe id="p" /></ui-test-row>
        </ui-test-row>`);
      expect(element(fixture, '#outer').dataset['uiContext']).toBe('content');
      expect(element(fixture, '#inner').dataset['uiContext']).toBe('listRow');
      expect(read(fixture, '#p').context).toBe('listRow');
    });

    it('a modifier on a container reaches where the container stands too', () => {
      const fixture = render(
        '<ui-test-row id="row" uiControlSize="small"><ui-probe id="p" /></ui-test-row>',
      );
      expect(read(fixture, '#p').controlSize).toBe('small');
      expect(element(fixture, '#row').dataset['uiContext']).toBe('content');
    });
  });

  describe('a menu trigger', () => {
    const MENU = `
      <ui-context-stage uiContext="topBar" uiBackdrop="surface">
        <div uiButtonStyle="bordered">
          <ui-test-menu uiControlSize="small">
            <ui-probe id="trigger" uiTestMenuTrigger />
            <ui-probe id="item" />
          </ui-test-menu>
        </div>
      </ui-context-stage>`;

    it('stands where the menu stands, with what a caller set on the menu', () => {
      const fixture = render(MENU);
      expect(read(fixture, '#trigger')).toEqual({
        context: 'topBar',
        backdrop: 'surface',
        backgroundProminence: 'standard',
        buttonStyle: 'bordered',
        controlSize: 'small',
      });
    });

    it('while the items stand in the menu, its styles reset', () => {
      const fixture = render(MENU);
      expect(read(fixture, '#item')).toEqual({
        context: 'menu',
        backdrop: 'material',
        backgroundProminence: 'standard',
      });
    });

    it('a modifier on the trigger itself still reaches it', () => {
      const fixture = render(`
        <ui-context-stage uiContext="listRow">
          <ui-test-menu>
            <ui-probe id="trigger" uiTestMenuTrigger uiTint="neutral" />
          </ui-test-menu>
        </ui-context-stage>`);
      expect(read(fixture, '#trigger')).toMatchObject({
        context: 'listRow',
        tint: 'neutral',
      });
    });

    it('with no container above the menu, stands in content', () => {
      const fixture = render(
        '<ui-test-menu><ui-probe id="trigger" uiTestMenuTrigger /></ui-test-menu>',
      );
      expect(read(fixture, '#trigger')).toEqual(UI_DEFAULT_ENVIRONMENT);
    });
  });

  describe('an ngTemplateOutlet', () => {
    const OUTLET = (hands: boolean): string => `
      <ui-context-stage uiContext="listRow">
        <ng-template #item>
          <ui-probe id="drawn" />
          <ui-test-row id="row"><ui-probe id="in-row" /></ui-test-row>
        </ng-template>
        <ui-test-surface [uiItem]="item" [uiHandsItsEnvironment]="${hands}" />
      </ui-context-stage>`;

    it('keeps the injector of the place its template was declared', () => {
      const fixture = render(OUTLET(false));
      expect(read(fixture, '#drawn').context).toBe('listRow');
      expect(element(fixture, '#row').dataset['uiContext']).toBe('listRow');
    });

    it('stands in the environment its injector hands it', () => {
      const fixture = render(OUTLET(true));
      expect(read(fixture, '#drawn')).toEqual({
        context: 'menu',
        backdrop: 'material',
        backgroundProminence: 'standard',
      });
      // A container at the template's root reads it too: skipSelf passes
      // its own node, not the outlet's injector.
      expect(element(fixture, '#row').dataset['uiContext']).toBe('menu');
      expect(read(fixture, '#in-row').context).toBe('listRow');
    });
  });
});

describe('provideUiLooks', () => {
  const ROOT: UiLookOverrides = {
    probe: { topBar: { tone: 'loud', controlSize: 'small' } },
  };

  /** What the probe at `selector` was given. */
  function looksAt(
    fixture: ComponentFixture<unknown>,
    selector: string,
  ): UiLookOverrides {
    const debug = fixture.debugElement.query(
      (node) => node.nativeElement === element(fixture, selector),
    );
    return debug.injector.get(UiProbe).looks();
  }

  it('is empty unless a theme provides it', () => {
    const fixture = render('<ui-probe id="p" />');
    expect(looksAt(fixture, '#p')).toEqual({});
  });

  it('merges over the looks above it, the nearest winning key by key', () => {
    const host = Component({
      selector: 'ui-test-host',
      template: '<ui-probe id="far" /><ui-test-themed />',
      imports: [UiProbe, UiTestThemed],
    })(class {});
    TestBed.configureTestingModule({ providers: [provideUiLooks(ROOT)] });
    const fixture = TestBed.createComponent<unknown>(host);
    fixture.detectChanges();

    expect(looksAt(fixture, '#far')).toEqual(ROOT);
    expect(looksAt(fixture, '#near')).toEqual({
      probe: {
        topBar: { tone: 'loud', controlSize: 'large' },
        card: { tone: 'quiet' },
      },
    });
  });

  it('may be a function, read in an injection context and again when its signals change', async () => {
    const sample = signal(false);
    const SAMPLE_THEME: UiLookOverrides = {
      probe: { listRow: { tone: 'quiet' } },
    };
    const fixture = render('<ui-probe id="p" />', [
      provideUiLooks(() => {
        // An injection context: a theme switch is a service it injects.
        const injector = inject(Injector);
        expect(injector).toBeTruthy();
        return sample() ? SAMPLE_THEME : {};
      }),
    ]);
    expect(looksAt(fixture, '#p')).toEqual({});
    sample.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(looksAt(fixture, '#p')).toEqual(SAMPLE_THEME);
  });

  it('an undefined entry sets nothing', () => {
    expect(
      mergeUiLooks(ROOT, { probe: { topBar: { tone: undefined } } }),
    ).toEqual(ROOT);
  });

  describe('uiLookAt', () => {
    const TABLE: Readonly<Record<UiContext, ProbeLook>> = {
      content: { tone: 'loud', controlSize: 'regular' },
      topBar: { tone: 'quiet', controlSize: 'regular' },
      bottomBar: { tone: 'quiet', controlSize: 'regular' },
      floatingBar: { tone: 'loud', controlSize: 'large' },
      sectionHeader: { tone: 'quiet', controlSize: 'small' },
      card: { tone: 'loud', controlSize: 'regular' },
      list: { tone: 'quiet', controlSize: 'regular' },
      listRow: { tone: 'quiet', controlSize: 'small' },
      form: { tone: 'quiet', controlSize: 'regular' },
      menu: { tone: 'quiet', controlSize: 'regular' },
      alert: { tone: 'quiet', controlSize: 'regular' },
      tabBar: { tone: 'quiet', controlSize: 'regular' },
    };

    it("is the element's table where the theme says nothing", () => {
      expect(uiLookAt(TABLE, undefined, 'card')).toBe(TABLE.card);
      expect(uiLookAt(TABLE, ROOT.probe, 'card')).toBe(TABLE.card);
    });

    it("lays the theme's entry over the table at that context", () => {
      expect(uiLookAt(TABLE, ROOT.probe, 'topBar')).toEqual({
        tone: 'loud',
        controlSize: 'small',
      });
      expect(TABLE.topBar).toEqual({ tone: 'quiet', controlSize: 'regular' });
    });
  });
});

describe('renderInEachContext', () => {
  it('stands the same markup in every context', () => {
    const matrix = renderInEachContext({
      template: '<ui-probe />',
      imports: [UiProbe],
    });
    expect(matrix.contexts).toEqual(UI_CONTEXTS);
    for (const context of UI_CONTEXTS) {
      const environment = JSON.parse(
        matrix.at(context).dataset['environment'] ?? 'null',
      ) as UiEnvironment;
      expect(environment.context).toBe(context);
    }
  });

  it('takes a backdrop, a selector and a theme', () => {
    const matrix = renderInEachContext({
      template: '<div><ui-probe uiControlSize="small" /></div>',
      imports: [UiProbe, UiControlSizeDirective],
      select: 'ui-probe',
      contexts: ['topBar', 'menu'],
      backdrop: 'media',
      providers: [provideUiLooks({ probe: { menu: { tone: 'loud' } } })],
    });
    expect(matrix.contexts).toEqual(['topBar', 'menu']);
    const menu = JSON.parse(
      matrix.at('menu').dataset['environment'] ?? 'null',
    ) as UiEnvironment;
    expect(menu).toMatchObject({
      context: 'menu',
      backdrop: 'media',
      controlSize: 'small',
    });
    const probe = matrix.fixture.debugElement.query(
      (node) => node.nativeElement === matrix.at('menu'),
    );
    expect(probe.injector.get(UiProbe).looks()).toEqual({
      probe: { menu: { tone: 'loud' } },
    });
  });
});
