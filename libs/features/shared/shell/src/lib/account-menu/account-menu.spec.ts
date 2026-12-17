import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Component,
  EnvironmentProviders,
  Injectable,
  input,
  output,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { UiPageActionBar } from '@creativo/ui/patterns';
import { SessionIdentityService } from '../identity/session-identity.service';
import { SiteMenuComponent } from '../menu/site-menu';
import { AccountMenuComponent } from './account-menu';

const bg: Translation = { landing: { nav: { menu: 'Меню' } } };

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of(bg);
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg'],
      defaultLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

/** The site menu, inert: its own suite proves what it draws. */
@Component({ selector: 'cr-site-menu', template: '' })
class InertSiteMenu {
  readonly open = input.required<boolean>();
  readonly closeButton = input(false);
  readonly isAuthed = input(false);
  readonly isStaffMember = input(false);
  readonly worksTheBook = input(false);
  readonly managesCatalog = input(false);
  readonly isAdmin = input(false);
  readonly readsAnalytics = input(false);
  readonly opensTeam = input(false);
  readonly opensOwnProfile = input(false);
  readonly runsReadAs = input(false);
  readonly closed = output();
}

/** The owner who cuts hair: every flag the menu reads, from one identity. */
function ownerIdentity() {
  return {
    avatarUrl: signal<string | null>(null),
    displayName: signal('Иван Колев'),
    isAuthed: signal(true),
    isStaffMember: signal(true),
    worksTheBook: signal(true),
    managesCatalog: signal(true),
    isAdmin: signal(true),
    readsAnalytics: signal(true),
    opensTeam: signal(true),
    opensOwnProfile: signal(false),
    runsReadAs: signal(true),
  };
}

async function render(
  size?: 'regular' | 'large',
): Promise<ComponentFixture<AccountMenuComponent>> {
  TestBed.overrideComponent(AccountMenuComponent, {
    remove: { imports: [SiteMenuComponent] },
    add: { imports: [InertSiteMenu] },
  });
  await TestBed.configureTestingModule({
    imports: [AccountMenuComponent],
    providers: [
      ...provideTestI18n(),
      { provide: SessionIdentityService, useValue: ownerIdentity() },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(AccountMenuComponent);
  if (size !== undefined) fixture.componentRef.setInput('size', size);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function menuOf(
  fixture: ComponentFixture<AccountMenuComponent>,
): InertSiteMenu {
  return fixture.debugElement.query(By.directive(InertSiteMenu))
    .componentInstance as InertSiteMenu;
}

function triggerOf(
  fixture: ComponentFixture<AccountMenuComponent>,
): HTMLButtonElement {
  return fixture.nativeElement.querySelector(
    '[data-testid="account-menu-trigger"]',
  );
}

describe('AccountMenuComponent', () => {
  /** The face IS the button; its name is the word, never the face (WCAG 2.5.3). */
  it('is a button named «Меню», wearing the account face hidden from a reader', async () => {
    const fixture = await render();
    const trigger = triggerOf(fixture);

    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger.getAttribute('aria-label')).toBeNull();
    const title = trigger.querySelector('.ui-label__title');
    expect(title?.textContent?.trim()).toBe('Меню');
    expect(title?.hasAttribute('data-visually-hidden')).toBe(true);
    const face = trigger.querySelector('ui-avatar');
    expect(face?.getAttribute('aria-hidden')).toBe('true');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  /** The menu reads bookings, the inbox and the shops once it exists: not before anyone asks. */
  it('makes no menu until the first tap', async () => {
    const fixture = await render();
    expect(fixture.debugElement.query(By.directive(InertSiteMenu))).toBeNull();
  });

  it('opens the shared menu with its own ✕, handing it every flag the identity reads', async () => {
    const fixture = await render();

    triggerOf(fixture).click();
    fixture.detectChanges();

    const menu = menuOf(fixture);
    expect(menu.open()).toBe(true);
    expect(menu.closeButton()).toBe(true);
    expect(menu.isAuthed()).toBe(true);
    expect(menu.worksTheBook()).toBe(true);
    expect(menu.managesCatalog()).toBe(true);
    expect(menu.isAdmin()).toBe(true);
    expect(menu.opensTeam()).toBe(true);
    expect(menu.runsReadAs()).toBe(true);
    expect(triggerOf(fixture).getAttribute('aria-expanded')).toBe('true');
  });

  it('closes when the menu asks', async () => {
    const fixture = await render();
    triggerOf(fixture).click();
    fixture.detectChanges();

    menuOf(fixture).closed.emit();
    fixture.detectChanges();

    // Closed, but kept: its close plays out and hands the focus back.
    expect(menuOf(fixture).open()).toBe(false);
    expect(triggerOf(fixture).getAttribute('aria-expanded')).toBe('false');
  });

  /*
   * The face IS the button (≙ a toolbar item's
   * `.sharedBackgroundVisibility(.hidden)`), so the button draws no chrome
   * of its own; its look is its place's. On the schedule's floating bar
   * that is the bar's glass at the large rung (R13), and the face takes the
   * button's rung — nothing written on either.
   */
  it('draws no chrome of its own, and takes the floating bar’s look and rung from where it stands', async () => {
    @Component({
      imports: [AccountMenuComponent, UiPageActionBar],
      template: `<ui-page-action-bar><cr-account-menu /></ui-page-action-bar>`,
    })
    class InBar {}
    TestBed.overrideComponent(AccountMenuComponent, {
      remove: { imports: [SiteMenuComponent] },
      add: { imports: [InertSiteMenu] },
    });
    await TestBed.configureTestingModule({
      imports: [InBar],
      providers: [
        ...provideTestI18n(),
        { provide: SessionIdentityService, useValue: ownerIdentity() },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(InBar);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="account-menu-trigger"]',
    );

    expect(trigger?.getAttribute('data-shared-background')).toBe('hidden');
    expect(trigger?.getAttribute('data-ui-context')).toBe('floatingBar');
    expect(trigger?.getAttribute('data-button-style')).toBe('glass');
    expect(trigger?.getAttribute('data-control-size')).toBe('large');
    expect(
      trigger?.querySelector('ui-avatar')?.getAttribute('data-control-size'),
    ).toBe('large');
  });

  /*
   * With no chrome under it the face's film is see-through, and on the
   * schedule's bar it lies over a calendar of other faces. A contact's
   * monogram is an opaque disc (iOS), so the face, and only the face, takes
   * the avatar's documented ground knob in the page's background.
   */
  it('lays the face on an opaque ground, so what the bar floats over never shows through it', async () => {
    const fixture = await render('large');
    const face = triggerOf(fixture).querySelector('ui-avatar');
    expect(face?.classList.contains('cr-account-menu__face')).toBe(true);

    const css = readFileSync(resolve(__dirname, 'account-menu.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.cr-account-menu__face { --ui-avatar-ground: var(--sys-color-background); }',
    );
    // Nothing else in the sheet sets it: the menu's own avatar keeps its film.
    expect(css.match(/--ui-avatar-ground/g)).toHaveLength(1);
  });

  it('takes its bar’s rung on the 36/44/52 scale', async () => {
    const fixture = await render('large');
    const trigger = triggerOf(fixture);

    expect(trigger.getAttribute('data-control-size')).toBe('large');
    expect(
      trigger.querySelector('ui-avatar')?.getAttribute('data-control-size'),
    ).toBe('large');
  });
});
