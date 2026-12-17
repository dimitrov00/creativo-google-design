import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Component,
  DestroyRef,
  Directive,
  inject,
  signal,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { UiListGroup } from '../list-group/list-group';
import { UiListRow } from '../list-row/list-row';
import { UiMenu, UiMenuItem, UiMenuTrigger } from './menu';
import { UI_POPOVER_SURFACE } from './popover-surface';

@Component({
  imports: [UiMenu, UiMenuItem, UiMenuTrigger],
  template: `
    <ui-menu
      [uiPresented]="open()"
      uiLabel="Photo actions"
      (uiDismissed)="dismissed = dismissed + 1; open.set(false)"
    >
      <button uiMenuTrigger type="button" (click)="open.set(true)">Edit</button>
      <button uiMenuItem type="button" (click)="chose = chose + 1">
        Choose photo
      </button>
      <button
        uiMenuItem
        uiMenuItemRole="destructive"
        type="button"
        (click)="removed = removed + 1"
      >
        Remove photo
      </button>
    </ui-menu>
  `,
})
class Host {
  readonly open = signal(false);
  dismissed = 0;
  chose = 0;
  removed = 0;
}

async function render() {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

function surface(host: HTMLElement): HTMLElement {
  return host.querySelector<HTMLElement>('.ui-menu__surface')!;
}

function items(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>('.ui-menu__item'));
}

async function open(
  fixture: { detectChanges(): void; whenStable(): Promise<unknown> },
  component: Host,
) {
  component.open.set(true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('UiMenu', () => {
  it('stamps the APG menu-button relationship on the trigger', async () => {
    const { host } = await render();
    const trigger = host.querySelector('[uiMenuTrigger]');

    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the surface mounted but hidden while closed, so items stay out of the tab order', async () => {
    const { host } = await render();

    expect(surface(host)).not.toBeNull();
    expect(surface(host).hasAttribute('data-open')).toBe(false);
    expect(surface(host).getAttribute('role')).toBe('menu');
    expect(surface(host).getAttribute('aria-label')).toBe('Photo actions');
    // Every item is a real menuitem, never reachable by Tab (visibility
    // does that; tabindex -1 keeps them out even mid-transition).
    for (const item of items(host)) {
      expect(item.getAttribute('role')).toBe('menuitem');
      expect(item.getAttribute('tabindex')).toBe('-1');
    }
  });

  it('opens on the trigger and flips aria-expanded', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    expect(surface(host).hasAttribute('data-open')).toBe(true);
    expect(
      host.querySelector('[uiMenuTrigger]')?.getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('moves focus onto the first item when it opens, so the keyboard model is live immediately', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    expect(document.activeElement).toBe(items(host)[0]);
  });

  it('marks the destructive item, which HIG places last', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    const all = items(host);
    expect(all[0]?.getAttribute('data-role')).toBe('default');
    expect(all.at(-1)?.getAttribute('data-role')).toBe('destructive');
  });

  it('says its commands are drawn by the menu', async () => {
    const { host } = await render();

    for (const item of items(host)) {
      expect(item.getAttribute('data-menu-item-style')).toBe('command');
    }
  });

  it('moves focus between items with the arrow keys, wrapping around', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    const all = items(host);
    all[0]?.focus();
    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    expect(document.activeElement).toBe(all[1]);

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    expect(document.activeElement).toBe(all[0]);

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
    );
    expect(document.activeElement).toBe(all.at(-1));
  });

  /*
   * ── THE TRIGGER'S KEYS (APG menu button; ≙ a SwiftUI `Menu` driven by a
   * hardware keyboard) ─────────────────────────────────────────────────
   * Return and Space are the trigger's native press. ↓ and ↑ are the
   * menu's: they press the trigger, so the consumer's own `(click)` opens
   * it, and the opening lands on the first item or, for ↑, the last.
   */
  async function keyOnTrigger(
    fixture: ComponentFixture<Host>,
    host: HTMLElement,
    key: string,
  ): Promise<KeyboardEvent> {
    const trigger = host.querySelector<HTMLElement>('[uiMenuTrigger]')!;
    trigger.focus();
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    trigger.dispatchEvent(event);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return event;
  }

  it('opens from ↓ on its trigger, on the first item, and scrolls nothing behind it', async () => {
    const { fixture, host } = await render();
    const event = await keyOnTrigger(fixture, host, 'ArrowDown');

    expect(event.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.open()).toBe(true);
    expect(surface(host).hasAttribute('data-open')).toBe(true);
    expect(document.activeElement).toBe(items(host)[0]);
  });

  it('opens from ↑ on its trigger, on the last item', async () => {
    const { fixture, host } = await render();
    await keyOnTrigger(fixture, host, 'ArrowUp');

    expect(fixture.componentInstance.open()).toBe(true);
    expect(document.activeElement).toBe(items(host).at(-1));
  });

  it('opens on the first item again after ↑, from a press or from Return', async () => {
    const { fixture, host } = await render();
    await keyOnTrigger(fixture, host, 'ArrowUp');
    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    // Return on the trigger: its native press, which the key precedes.
    await keyOnTrigger(fixture, host, 'Enter');
    host.querySelector<HTMLElement>('[uiMenuTrigger]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.activeElement).toBe(items(host)[0]);
  });

  it('moves into an open menu from ↓ on its trigger, without pressing it shut', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);
    await keyOnTrigger(fixture, host, 'ArrowDown');

    expect(fixture.componentInstance.open()).toBe(true);
    expect(fixture.componentInstance.dismissed).toBe(0);
    expect(document.activeElement).toBe(items(host)[0]);
  });

  it('plays out on its reveal every visibility the opening set running, and nothing else (Reduce Motion gives each item a 1ms one)', async () => {
    const { fixture, host } = await render();
    const played: string[] = [];
    const running = (property: string) =>
      ({
        transitionProperty: property,
        finish: () => played.push(property),
      }) as unknown as Animation;
    surface(host).getAnimations = () => [
      running('visibility'),
      running('opacity'),
      running('visibility'),
    ];
    await open(fixture, fixture.componentInstance);

    expect(played).toEqual(['visibility', 'visibility']);
    expect(document.activeElement).toBe(items(host)[0]);
  });

  it('leaves every other key on its trigger alone', async () => {
    const { fixture, host } = await render();
    const event = await keyOnTrigger(fixture, host, 'ArrowRight');

    expect(event.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('dismisses on Escape and hands focus back to the trigger', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();

    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(document.activeElement).toBe(host.querySelector('[uiMenuTrigger]'));
  });

  it('keeps Escape to itself — a sheet around it must not close on the same press', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);
    // Stand-in for the dialog's own keydown listener, an ancestor.
    let reachedAncestor = 0;
    const onAncestor = (event: KeyboardEvent) => {
      if (event.key === 'Escape') reachedAncestor += 1;
    };
    host.addEventListener('keydown', onAncestor);

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    host.removeEventListener('keydown', onAncestor);

    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(reachedAncestor).toBe(0);
  });

  it('closes on Escape from its own trigger too, and keeps that press to itself', async () => {
    // A surface with nothing to focus — a calendar, a search — leaves
    // focus on the trigger, where the surface's handler cannot hear the
    // key; it went on to close the sheet around the menu (2026-09-10).
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);
    let reachedAncestor = 0;
    const onAncestor = (event: KeyboardEvent) => {
      if (event.key === 'Escape') reachedAncestor += 1;
    };
    host.addEventListener('keydown', onAncestor);

    host
      .querySelector('[uiMenuTrigger]')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    fixture.detectChanges();
    host.removeEventListener('keydown', onAncestor);

    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(reachedAncestor).toBe(0);
  });

  it('rides the top layer as a popover, placed from its trigger', async () => {
    const { fixture, host } = await render();
    // A `popover` element: `showPopover()` lifts it above every stacking
    // context and clip on the page; the coordinates are fixed, from the
    // trigger's rect, written on open.
    expect(surface(host).getAttribute('popover')).toBe('manual');
    await open(fixture, fixture.componentInstance);
    expect(surface(host).style.top).not.toBe('');
    expect(surface(host).style.left).not.toBe('');
    expect(
      surface(host).style.getPropertyValue('--ui-menu-anchor-width'),
    ).not.toBe('');
  });

  it('dismisses on an outside press but not on a press inside', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    surface(host).dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    );
    expect(fixture.componentInstance.dismissed).toBe(0);

    document.body.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    );
    expect(fixture.componentInstance.dismissed).toBe(1);
  });

  /*
   * ── MODAL TO THE PAGE BEHIND IT (2026-09-11) ──────────────────────────
   * A menu on the platform is modal: the touch that dismisses it goes to
   * nothing else, and nothing behind it scrolls while it is open. Without
   * this the first touch outside both closed the menu and scrolled the sheet
   * under it, so the trigger slid away from the fading surface.
   */
  it('swallows a touch and a wheel outside, and lets both through inside', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    const outsideTouch = new Event('touchstart', {
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(outsideTouch);
    expect(outsideTouch.defaultPrevented).toBe(true);

    const insideTouch = new Event('touchstart', {
      bubbles: true,
      cancelable: true,
    });
    surface(host).dispatchEvent(insideTouch);
    expect(insideTouch.defaultPrevented).toBe(false);

    const outsideWheel = new Event('wheel', {
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(outsideWheel);
    expect(outsideWheel.defaultPrevented).toBe(true);

    const insideWheel = new Event('wheel', { bubbles: true, cancelable: true });
    items(host)[0]?.dispatchEvent(insideWheel);
    expect(insideWheel.defaultPrevented).toBe(false);

    // Closed, it listens for nothing.
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    const afterClose = new Event('touchstart', {
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(afterClose);
    expect(afterClose.defaultPrevented).toBe(false);
  });

  it('resolves one side per presentation and states it on the surface', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);
    expect(surface(host).getAttribute('data-placement')).toMatch(
      /^(bottom|top)$/,
    );
    expect(surface(host).getAttribute('data-alignment')).toBe('leading');
    // The window's usable width reaches the stylesheet, so the surface can
    // never be forced wider than the screen by its own minimum.
    expect(
      surface(host).style.getPropertyValue('--ui-menu-window-inline'),
    ).toMatch(/px$/);
  });

  it('runs the item action and closes — every item is a one-shot command', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    items(host)[0]?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.chose).toBe(1);
    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(surface(host).hasAttribute('data-open')).toBe(false);
  });

  it('light-dismisses when focus tabs out', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    expect(fixture.componentInstance.dismissed).toBe(1);
  });

  /*
   * ── THE SURFACE IS BOUNDED BOTH WAYS ──────────────────────────────────
   *
   * The inline size was constrained from the start and the block size never
   * was, so a menu with more items than the room below its trigger grew
   * straight off the screen — the tail of a long catalogue unreachable, with
   * nothing to say it was there.
   */
  it('caps its own height and scrolls, rather than growing off the screen', async () => {
    const { fixture, host } = await render();
    await open(fixture, fixture.componentInstance);

    const cap = surface(host).style.getPropertyValue('--ui-menu-max-block');
    expect(cap).toMatch(/^\d+(\.\d+)?px$/);

    /*
     * ⚠ The CLAMP is the part under test, not the arithmetic.
     *
     * `room` is derived from a rect, and a rect read against a host that has
     * moved — a sheet mid-scroll, a transform in flight — can be arbitrarily
     * large. That is not hypothetical: measuring inside the opening effect
     * rather than after render produced a 1163px cap on an 812px screen, and
     * the menu it was meant to bound ran off the bottom of the phone.
     *
     * jsdom reports every rect as zero, so the raw `room` here is the whole
     * viewport — which is exactly the shape of that bug, and the ceiling is
     * what has to survive it.
     */
    const ceiling = window.innerHeight * 0.55;
    expect(Number.parseFloat(cap)).toBeLessThanOrEqual(ceiling + 0.01);
    // Never taller than the screen, whatever the arithmetic says.
    expect(Number.parseFloat(cap)).toBeLessThan(window.innerHeight);
  });
});

/*
 * ── A SURFACE THAT IS NOT A MENU (2026-10-06) ─────────────────────────
 * The staff day pills hang a month off a capsule. Announced as a `menu`
 * that is an empty menu to a reader (axe: aria-required-children,
 * critical) and the arrow-key model fought the grid. `uiRole="dialog"`
 * presents the same popover as a non-modal dialog.
 */
@Component({
  imports: [UiMenu, UiMenuTrigger],
  template: `
    <button type="button" id="before">Before</button>
    <ui-menu
      uiRole="dialog"
      [uiPresented]="open()"
      uiLabel="Октомври 2026 г."
      (uiDismissed)="dismissed = dismissed + 1; open.set(false)"
    >
      <button uiMenuTrigger type="button" (click)="open.set(true)">
        вт, 6.10
      </button>
      <div class="month">
        <button type="button" class="day" (click)="picked = picked + 1">
          6
        </button>
        <button type="button" class="day">7</button>
      </div>
    </ui-menu>
    <button type="button" id="after">After</button>
  `,
})
class DialogHost {
  readonly open = signal(false);
  dismissed = 0;
  picked = 0;
}

async function renderDialog() {
  await TestBed.configureTestingModule({
    imports: [DialogHost],
  }).compileComponents();
  const fixture = TestBed.createComponent(DialogHost);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  fixture.componentInstance.open.set(true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const trigger = host.querySelector<HTMLElement>('[uiMenuTrigger]');
  if (!trigger) throw new Error('the dialog host has no trigger');
  return { fixture, host, trigger };
}

/**
 * A menu that holds a choice (≙ a `Picker` with `.pickerStyle(.menu)`):
 * its options are `menuitemradio`, and it opens on the chosen one, as
 * `NSPopUpButton` does — not on the first.
 */
@Component({
  imports: [UiMenu, UiMenuItem, UiMenuTrigger],
  template: `
    <ui-menu [uiPresented]="open()" (uiDismissed)="open.set(false)">
      <button uiMenuTrigger type="button" (click)="open.set(true)">
        Repeats
      </button>
      @for (option of options; track option) {
        <button
          uiMenuItem
          type="button"
          [uiSelected]="option === chosen()"
          (click)="chosen.set(option)"
        >
          {{ option }}
        </button>
      }
    </ui-menu>
  `,
})
class ChoiceHost {
  readonly options = ['Never', 'Daily', 'Weekly', 'Monthly'];
  readonly open = signal(false);
  readonly chosen = signal('Weekly');
}

describe('UiMenu holding a choice', () => {
  async function renderChoice() {
    await TestBed.configureTestingModule({
      imports: [ChoiceHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChoiceHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  async function press(
    fixture: ComponentFixture<ChoiceHost>,
    host: HTMLElement,
    key: string | null,
  ): Promise<void> {
    const trigger = host.querySelector<HTMLElement>('[uiMenuTrigger]')!;
    trigger.focus();
    if (key === null) trigger.click();
    else
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('opens on the chosen option, from a press and from ↓', async () => {
    const { fixture, host } = await renderChoice();
    await press(fixture, host, null);
    expect(document.activeElement?.textContent?.trim()).toBe('Weekly');
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');

    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    await press(fixture, host, 'ArrowDown');
    expect(document.activeElement?.textContent?.trim()).toBe('Weekly');
  });

  it('opens on the last option from ↑, and on the first with nothing chosen', async () => {
    const { fixture, host } = await renderChoice();
    await press(fixture, host, 'ArrowUp');
    expect(document.activeElement?.textContent?.trim()).toBe('Monthly');

    fixture.componentInstance.open.set(false);
    fixture.componentInstance.chosen.set('');
    fixture.detectChanges();
    await fixture.whenStable();
    await press(fixture, host, null);
    expect(document.activeElement?.textContent?.trim()).toBe('Never');
  });
});

describe('UiMenu as a dialog surface', () => {
  it('presents a non-modal dialog, not a menu — and the trigger says what it opens', async () => {
    const { host, trigger } = await renderDialog();

    expect(surface(host).getAttribute('role')).toBe('dialog');
    expect(surface(host).getAttribute('aria-modal')).toBe('false');
    expect(surface(host).getAttribute('aria-label')).toBe('Октомври 2026 г.');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // Nothing in it is a menuitem: the days are the content's own buttons.
    expect(items(host)).toEqual([]);
  });

  it('takes focus as a container on open, and hands it back to the trigger on Escape', async () => {
    const { fixture, host, trigger } = await renderDialog();

    expect(document.activeElement).toBe(surface(host));

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();

    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(document.activeElement).toBe(trigger);
  });

  it('leaves the arrow keys and Tab to its content', async () => {
    const { fixture, host } = await renderDialog();

    const arrow = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    surface(host).dispatchEvent(arrow);
    expect(arrow.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(surface(host));

    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    expect(fixture.componentInstance.dismissed).toBe(0);
  });

  it('dismisses when focus leaves it for somewhere outside, not for the trigger', async () => {
    const { fixture, host, trigger } = await renderDialog();
    const leave = (relatedTarget: EventTarget | null) =>
      surface(host).dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget }),
      );

    leave(trigger);
    expect(fixture.componentInstance.dismissed).toBe(0);
    // A blur to nowhere is not a move: the pointer listener owns that case.
    leave(null);
    expect(fixture.componentInstance.dismissed).toBe(0);

    leave(host.querySelector('#after'));
    expect(fixture.componentInstance.dismissed).toBe(1);
  });

  it('keeps open on a press inside: a day is not a one-shot command', async () => {
    const { fixture, host } = await renderDialog();

    host.querySelector<HTMLElement>('.day')?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.picked).toBe(1);
    expect(fixture.componentInstance.dismissed).toBe(0);
    expect(surface(host).hasAttribute('data-open')).toBe(true);
  });
});

/*
 * ── THE OPTIONS OF A FIELD (2026-12-01) ───────────────────────────────
 * The rich text editor's «/» menu: a listbox the field keeps the focus
 * over, hung from the caret rather than from the menu's own host.
 */
@Component({
  imports: [UiMenu, UiMenuItem],
  template: `
    <div id="field" tabindex="0" role="textbox" aria-label="Text"></div>
    <ui-menu
      uiRole="listbox"
      uiLabel="Insert"
      [uiPresented]="open()"
      [uiAnchor]="anchor"
      (uiDismissed)="dismissed = dismissed + 1; open.set(false)"
    >
      @for (word of words; track word; let i = $index) {
        <button
          uiMenuItem
          type="button"
          [id]="'option-' + i"
          [uiSelected]="i === active()"
          (click)="picked = picked + 1"
        >
          {{ word }}
        </button>
      }
    </ui-menu>
  `,
})
class ListboxHost {
  readonly open = signal(false);
  readonly active = signal(0);
  readonly words = ['Text', 'Heading'];
  dismissed = 0;
  picked = 0;
  /** The caret's box, as the field reports it. */
  readonly anchor = () => ({ top: 300, left: 140, width: 0, height: 20 });
}

describe('UiMenu as the listbox of a field', () => {
  async function renderListbox() {
    await TestBed.configureTestingModule({
      imports: [ListboxHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(ListboxHost);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    const field = host.querySelector<HTMLElement>('#field');
    if (!field) throw new Error('the listbox host has no field');
    field.focus();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, host, field };
  }

  it('offers options and leaves the focus in the field', async () => {
    const { host, field } = await renderListbox();

    expect(surface(host).getAttribute('role')).toBe('listbox');
    expect(surface(host).getAttribute('aria-label')).toBe('Insert');
    expect(surface(host).id).toMatch(/^ui-menu-surface-\d+$/);
    expect(
      items(host).map((item) => [
        item.getAttribute('role'),
        item.getAttribute('aria-selected'),
        item.getAttribute('tabindex'),
        item.getAttribute('aria-checked'),
      ]),
    ).toEqual([
      ['option', 'true', '-1', null],
      ['option', 'false', '-1', null],
    ]);
    expect(document.activeElement).toBe(field);
  });

  it('lights the option the field moves to', async () => {
    const { fixture, host } = await renderListbox();

    fixture.componentInstance.active.set(1);
    fixture.detectChanges();

    expect(
      items(host).map((item) => item.getAttribute('aria-selected')),
    ).toEqual(['false', 'true']);
  });

  it('keeps the focus in the field on a press inside, and closes on a pick', async () => {
    const { fixture, host, field } = await renderListbox();
    const press = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });

    items(host)[1]?.dispatchEvent(press);
    items(host)[1]?.click();
    fixture.detectChanges();

    expect(press.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.picked).toBe(1);
    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(document.activeElement).toBe(field);
  });

  it('hangs from the box it is handed, not from its own host', async () => {
    const { host } = await renderListbox();

    // Under the caret's line: its top, its height, the anchor gap.
    expect(surface(host).style.top).toBe('324px');
    expect(surface(host).style.left).toBe('140px');
  });
});

/*
 * ── TOOLS OVER A FIELD (2026-12-01) ───────────────────────────────────
 * The rich text editor's tools of a selection: a row of buttons the field
 * keeps the focus under, shown and hidden by its owner alone.
 */
@Component({
  imports: [UiMenu],
  template: `
    <div id="field" tabindex="0" role="textbox" aria-label="Text"></div>
    <ui-menu
      uiRole="toolbar"
      uiLabel="Formatting"
      uiControlSize="small"
      [uiPresented]="open()"
      [uiAnchor]="anchor"
      (uiDismissed)="dismissed = dismissed + 1"
    >
      <button id="bold" type="button" (click)="pressed = pressed + 1">
        Bold
      </button>
      <input id="address" aria-label="Address" />
    </ui-menu>
  `,
})
class ToolbarHost {
  readonly open = signal(false);
  dismissed = 0;
  pressed = 0;
  readonly anchor = () => ({ top: 300, left: 140, width: 80, height: 20 });
}

describe('UiMenu as the tools of a field', () => {
  async function renderToolbar() {
    await TestBed.configureTestingModule({
      imports: [ToolbarHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(ToolbarHost);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    const field = host.querySelector<HTMLElement>('#field');
    if (!field) throw new Error('the toolbar host has no field');
    field.focus();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, host, field };
  }

  it('is a toolbar the field keeps the focus under', async () => {
    const { host, field } = await renderToolbar();

    expect(surface(host).getAttribute('role')).toBe('toolbar');
    expect(surface(host).getAttribute('aria-label')).toBe('Formatting');
    expect(surface(host).getAttribute('data-control-size')).toBe('small');
    expect(surface(host).hasAttribute('data-open')).toBe(true);
    expect(document.activeElement).toBe(field);
  });

  it('keeps the focus on a press on a tool, and gives it to a field inside', async () => {
    const { fixture, host, field } = await renderToolbar();
    const press = (target: Element | null) => {
      const event = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      target?.dispatchEvent(event);
      return event;
    };

    expect(press(host.querySelector('#bold')).defaultPrevented).toBe(true);
    host.querySelector<HTMLElement>('#bold')?.click();
    expect(fixture.componentInstance.pressed).toBe(1);
    expect(document.activeElement).toBe(field);

    expect(press(host.querySelector('#address')).defaultPrevented).toBe(false);
  });

  it('is neither modal nor light-dismissed: the page behind it stays live', async () => {
    const { fixture, host } = await renderToolbar();

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true });
    document.body.dispatchEvent(wheel);
    const touch = new Event('touchstart', { bubbles: true, cancelable: true });
    document.body.dispatchEvent(touch);
    fixture.detectChanges();

    expect(fixture.componentInstance.dismissed).toBe(0);
    expect(wheel.defaultPrevented).toBe(false);
    expect(touch.defaultPrevented).toBe(false);
    expect(surface(host).hasAttribute('data-open')).toBe(true);
  });

  it('still reports Esc pressed inside it, and keeps the key from the sheet', async () => {
    const { fixture, host } = await renderToolbar();
    let reachedSheet = 0;
    const sheet = (event: KeyboardEvent) => {
      if (event.key === 'Escape') reachedSheet += 1;
    };
    host.addEventListener('keydown', sheet);

    host
      .querySelector('#address')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    host.removeEventListener('keydown', sheet);

    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(reachedSheet).toBe(0);
  });
});

/*
 * ── THE DOCK (2026-10-06) ─────────────────────────────────────────────
 * A sheet's action bar floats over the body's last rows and the window
 * knows nothing of it: the block sheet's month fitted "below" its pill and
 * landed under «Запази». The bars of the sheet the trigger lives in raise
 * the window's floor; a sheet stacked over it and the page's own bar are
 * not this surface's business.
 */
@Component({
  imports: [UiMenu, UiMenuItem, UiMenuTrigger],
  template: `
    <div class="ui-sheet__surface">
      <ui-menu
        [uiPresented]="open()"
        uiLabel="Sort"
        (uiDismissed)="open.set(false)"
      >
        <button uiMenuTrigger type="button" (click)="open.set(true)">
          Sort by
        </button>
        <button uiMenuItem type="button">Newest</button>
      </ui-menu>
      <div class="ui-sheet__surface">
        <div class="ui-sheet-action-bar" data-visible id="stacked"></div>
      </div>
      <div class="ui-sheet-action-bar" data-visible id="dock"></div>
      <div class="ui-sheet-action-bar" id="hidden"></div>
    </div>
    <div class="ui-page-action-bar" id="page"></div>
  `,
})
class DockedHost {
  readonly open = signal(false);
}

/** A bar's box, as `getBoundingClientRect` reports it — jsdom reports zero. */
function dockAt(element: HTMLElement | null, top: number): void {
  if (!element) throw new Error('no such bar');
  element.getBoundingClientRect = () =>
    ({
      top,
      bottom: top + 68,
      left: 0,
      right: 390,
      width: 390,
      height: 68,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe('UiMenu beside a docked bar', () => {
  async function renderDocked() {
    await TestBed.configureTestingModule({
      imports: [DockedHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(DockedHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const openIt = async () => {
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return Number.parseFloat(
        surface(host).style.getPropertyValue('--ui-menu-max-block'),
      );
    };
    return { fixture, host, openIt };
  }

  it('raises the window’s floor to its own sheet’s bar', async () => {
    const { host, openIt } = await renderDocked();
    // jsdom: the anchor's box is zero and the screen is 768 tall, so the
    // cap is the 55 % ceiling either way — of the screen without a dock
    // (422), of the room above the bar with one from 300 down (165).
    dockAt(host.querySelector('#dock'), 300);
    expect(await openIt()).toBe(Math.round(300 * 0.55));
  });

  it('ignores a stacked sheet’s bar, a hidden bar and the page’s bar', async () => {
    const { host, openIt } = await renderDocked();
    dockAt(host.querySelector('#stacked'), 200);
    dockAt(host.querySelector('#hidden'), 220);
    dockAt(host.querySelector('#page'), 250);
    expect(await openIt()).toBe(Math.round(window.innerHeight * 0.55));
  });
});

/*
 * ── A LABEL ITEM ANSWERS THE KEYBOARD (2026-12-01) ────────────────────
 * The file picker's item is a `label` round a hidden input. The menu makes
 * it focusable, and a focused label has no activation of its own: Enter and
 * Space did nothing, so the picker could not be reached without a pointer.
 * The key becomes the click the label does answer; a button keeps its own.
 */
@Component({
  imports: [UiMenu, UiMenuItem, UiMenuTrigger],
  template: `
    <ui-menu
      [uiPresented]="open()"
      uiLabel="Photo"
      (uiDismissed)="open.set(false)"
    >
      <button uiMenuTrigger type="button" (click)="open.set(true)">Edit</button>
      <button uiMenuItem type="button" (click)="took = took + 1">
        Take photo
      </button>
      <label uiMenuItem>
        Choose photo
        <input type="file" />
      </label>
    </ui-menu>
  `,
})
class PickerHost {
  readonly open = signal(false);
  took = 0;
}

describe('UiMenu — a label item', () => {
  let fixture: ComponentFixture<PickerHost>;
  let host: HTMLElement;
  let label: HTMLElement;
  /** Clicks that landed on the label itself, not the one it hands its input. */
  let clicks = 0;

  const press = (key: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement?.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PickerHost],
    }).compileComponents();
    fixture = TestBed.createComponent(PickerHost);
    fixture.detectChanges();
    await fixture.whenStable();
    host = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const found = host.querySelector<HTMLElement>('label.ui-menu__item');
    if (!found) throw new Error('the picker host has no label item');
    label = found;
    clicks = 0;
    label.addEventListener('click', (event) => {
      if (event.target === label) clicks += 1;
    });
  });

  it('is chosen with Enter, and the menu closes behind it as behind any item', () => {
    label.focus();
    const enter = press('Enter');

    expect(clicks).toBe(1);
    expect(enter.defaultPrevented).toBe(true);
    expect(surface(host).hasAttribute('data-open')).toBe(false);
  });

  it('is chosen with Space, which scrolls nothing', () => {
    label.focus();
    const space = press(' ');

    expect(clicks).toBe(1);
    expect(space.defaultPrevented).toBe(true);
  });

  it('leaves a button its own keys: no second click is made for it', () => {
    // Focus opened on the button, the first item.
    expect(document.activeElement).toBe(items(host)[0]);

    expect(press('Enter').defaultPrevented).toBe(false);
    expect(press(' ').defaultPrevented).toBe(false);
    expect(fixture.componentInstance.took).toBe(0);
    expect(clicks).toBe(0);
  });

  it('stands down when the item answered the key itself', () => {
    label.addEventListener('keydown', (event) => event.preventDefault());
    label.focus();
    press('Enter');

    expect(clicks).toBe(0);
  });
});

/*
 * ── THE ARROW KEYS BRING THEIR ROW INTO VIEW (2026-12-01) ─────────────
 * A menu taller than its room scrolls, and focus moves with `preventScroll`
 * so the sheet behind is never dragged along. That left the keys walking
 * onto rows nobody could see. A key move scrolls the SURFACE alone, by its
 * own `scrollTop`; the opening focus scrolls nothing.
 */
describe('UiMenu — a key move in a menu that scrolls', () => {
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  /** A box as `getBoundingClientRect` reports it — jsdom reports zero. */
  const boxAt = (element: HTMLElement, top: number, height: number): void => {
    element.getBoundingClientRect = () =>
      ({
        top,
        bottom: top + height,
        left: 0,
        right: 200,
        width: 200,
        height,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
  };
  const key = (name: string): void => {
    surface(host).dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true }),
    );
  };
  /** The nth row of the menu; the host has two. */
  const row = (index: number): HTMLElement => {
    const found = items(host).at(index);
    if (!found) throw new Error(`the menu has no row ${index}`);
    return found;
  };

  beforeEach(async () => {
    ({ fixture, host } = await render());
    // A surface 60 tall with 4 of padding round two 44-tall rows: the
    // second row is cut. (Stated inline, in px, as a browser computes it —
    // jsdom's own popover default is in em.)
    surface(host).style.padding = '4px';
    boxAt(surface(host), 100, 60);
    Object.defineProperty(surface(host), 'clientHeight', {
      configurable: true,
      value: 60,
    });
    boxAt(row(0), 104, 44);
    boxAt(row(1), 148, 44);
  });

  it('scrolls the surface down to a row below its edge, clear of the padding', async () => {
    await open(fixture, fixture.componentInstance);
    expect(surface(host).scrollTop).toBe(0);

    key('ArrowDown');

    expect(document.activeElement).toBe(items(host)[1]);
    // The row ends at 192; the surface at 160, its padding 4 inside that.
    expect(surface(host).scrollTop).toBe(36);
  });

  it('scrolls it back up to a row above its edge', async () => {
    await open(fixture, fixture.componentInstance);
    key('End');
    expect(surface(host).scrollTop).toBe(36);
    // As the rows stand once scrolled by 36: the first begins above the edge.
    boxAt(row(0), 68, 44);
    boxAt(row(1), 112, 44);

    key('Home');

    expect(document.activeElement).toBe(items(host)[0]);
    expect(surface(host).scrollTop).toBe(0);
  });

  it('leaves a row that is whole where it is', async () => {
    await open(fixture, fixture.componentInstance);
    boxAt(row(1), 110, 44);

    key('ArrowDown');

    expect(surface(host).scrollTop).toBe(0);
  });

  it('scrolls nothing for the focus that opens it', async () => {
    // The first row stands above the edge, as in a menu left scrolled.
    boxAt(row(0), 40, 44);
    surface(host).scrollTop = 12;

    await open(fixture, fixture.componentInstance);

    expect(document.activeElement).toBe(items(host)[0]);
    expect(surface(host).scrollTop).toBe(12);
  });
});

/** A picker's items: list rows on the menu, one destructive by the row's own role. */
@Component({
  imports: [UiMenu, UiMenuItem, UiMenuTrigger, UiListRow],
  template: `
    <ui-menu [uiPresented]="true" uiLabel="Seat">
      <button uiMenuTrigger type="button">Seat</button>
      <button uiMenuItem uiListRow type="button">Rename</button>
      <button uiMenuItem uiListRow uiRole="destructive" type="button">
        Remove
      </button>
    </ui-menu>
  `,
})
class RowsHost {}

describe('UiMenu — an item a list row draws', () => {
  async function renderRows() {
    await TestBed.configureTestingModule({
      imports: [RowsHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(RowsHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('says a list row draws it: the item is made of one, wherever it stands', async () => {
    const host = await renderRows();

    for (const item of items(host)) {
      expect(item.getAttribute('data-menu-item-style')).toBe('row');
    }
  });

  it('carries one role: the row’s own outranks the item’s default', async () => {
    const host = await renderRows();

    const [rename, remove] = items(host);
    expect(rename?.getAttribute('data-role')).toBe('default');
    expect(remove?.getAttribute('data-role')).toBe('destructive');
  });
});

/** A run that counts itself in on the surface it stands on, while it lives. */
@Directive({ selector: '[uiHeldRun]' })
class HeldRun {
  constructor() {
    const surface = inject(UI_POPOVER_SURFACE, { optional: true });
    if (surface === null) return;
    surface.holdsList.update((count) => count + 1);
    inject(DestroyRef).onDestroy(() =>
      surface.holdsList.update((count) => count - 1),
    );
  }
}

@Component({
  imports: [UiMenu, UiMenuTrigger, HeldRun],
  template: `
    <ui-menu [uiPresented]="true" uiLabel="Add">
      <button uiMenuTrigger type="button">Add</button>
      @if (run()) {
        <div uiHeldRun></div>
      }
    </ui-menu>
  `,
})
class HeldRunHost {
  readonly run = signal(true);
}

@Component({
  imports: [UiMenu, UiMenuTrigger, UiListGroup, UiListRow],
  template: `
    <ui-menu [uiPresented]="true" uiLabel="Pick">
      <button uiMenuTrigger type="button">Pick</button>
      <ui-list-group>
        <button uiListRow type="button">One</button>
      </ui-list-group>
    </ui-menu>
  `,
})
class ListGroupOnSurfaceHost {}

describe('UiMenu — a surface that holds a run', () => {
  it('stamps its own part while a run stands on it, and clears it when the run goes', async () => {
    await TestBed.configureTestingModule({
      imports: [HeldRunHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(HeldRunHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(surface(host).hasAttribute('data-holds-list')).toBe(true);

    fixture.componentInstance.run.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(surface(host).hasAttribute('data-holds-list')).toBe(false);
  });

  it('stamps nothing where no run stands on it', async () => {
    const { host } = await render();

    expect(surface(host).hasAttribute('data-holds-list')).toBe(false);
  });

  it('is told by a real list group standing on it (one token, both sides)', async () => {
    await TestBed.configureTestingModule({
      imports: [ListGroupOnSurfaceHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(ListGroupOnSurfaceHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(surface(host).hasAttribute('data-holds-list')).toBe(true);
  });
});

/*
 * THE ROW'S RING AND ITS FLOOR, READ FROM THE STYLESHEET. The ring is the
 * house's ink ring — the accent it was reads 3.04:1 on white — and a
 * command row is the regular rung, 44, at which the rows stack.
 */
describe('menu.css', () => {
  let css = '';
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`menu.css has no «${selector}» rule`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  beforeEach(() => {
    css = readFileSync(resolve(__dirname, 'menu.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
  });

  it('rings a focused item in the ink ring, never in the accent', () => {
    const ring = rule('.ui-menu__item[data-menu-item-style]:focus-visible');
    expect(ring).toContain(
      'outline: var(--sys-focus-ring-width) solid var(--sys-color-ring);',
    );
    expect(css).not.toMatch(/outline[^;]*--sys-color-accent/);
  });

  it('keeps a command row on the 44 rung', () => {
    expect(rule(".ui-menu__item[data-menu-item-style='command']")).toContain(
      'min-block-size: var(--control-size-regular);',
    );
  });

  it('keys every item rule on the item’s own stamp, never on a list row or a coupon card', () => {
    expect(css).not.toMatch(/\.ui-list-row|\.ui-coupon-card|\[uileading\]/);
    expect(rule(".ui-menu__item[data-role='destructive']")).toContain(
      'color: var(--sys-color-destructive-label);',
    );
  });

  it('keeps a lit option on its layer while it is pressed', () => {
    expect(css).toContain(
      ".ui-menu__item[data-menu-item-style='command']:not( [aria-selected='true'], [disabled], [aria-disabled='true'] ):active {",
    );
  });

  it('draws a section caption in the footnote and the secondary ink itself', () => {
    const caption = rule('.ui-menu__caption');
    expect(caption).toContain('font: var(--sys-font-footnote);');
    expect(caption).toContain('color: var(--sys-color-secondary-label);');
  });

  it('paints the popover’s list recipe on its own surface, from its own stamp', () => {
    const held = rule('.ui-menu__surface[data-holds-list]');
    expect(held).toContain('padding: var(--sys-space-tight);');
    expect(held).toContain('background-color: var(--sys-material-fill);');
    expect(held).toContain(
      'border-radius: calc( var(--control-radius-prominent) + var(--sys-space-tight) );',
    );
  });

  it('shows its surface at once on the way in: the entrance transitions no visibility, so even the reduced-motion 1ms cannot refuse the opening focus', () => {
    const entrance = rule('.ui-menu__surface[data-open]');
    expect(entrance).toContain('visibility: visible;');
    expect(entrance).toMatch(/transition: [^;]*opacity/);
    expect(entrance).not.toMatch(/transition: [^;]*visibility/);
    // The exit still holds it visible for the length of its fade.
    expect(rule('.ui-menu__surface')).toMatch(
      /transition: [^;]*visibility var\(--sys-motion-duration-instant\)/,
    );
    // The reason: under Reduce Motion every duration is 1ms, `!important`.
    const reduced = readFileSync(
      resolve(__dirname, '../../../../tokens/reduced-motion.css'),
      'utf8',
    );
    expect(reduced).toContain('transition-duration: 1ms !important;');
  });

  it('takes the row’s width standing in a list, as a Menu row of a List does', () => {
    expect(rule(".ui-menu[data-ui-context='list']")).toContain(
      'display: block;',
    );
  });
});
