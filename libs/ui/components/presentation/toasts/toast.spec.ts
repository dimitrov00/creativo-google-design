import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiSheet, type UiSheetPlacement } from '../sheets/sheet/sheet';
import { UiSheetPresentations } from '../sheets/sheet/sheet-presentations';
import { UiToast } from './toast';

/**
 * A button's accessible name: its `ui-label`'s title, which stays in the
 * accessibility tree when only the glyph shows — or null when there is no
 * title or something above it hides it from assistive tech.
 */
const nameOf = (el: Element | null | undefined): string | null => {
  const title = el?.querySelector('.ui-label__title');
  return title && title.closest('[aria-hidden="true"]') === null
    ? (title.textContent?.trim() ?? null)
    : null;
};

@Component({
  imports: [UiToast],
  template: `
    <ui-toast
      [uiPresented]="presented()"
      uiLabel="Отбелязан като дошъл"
      uiActionLabel="Отмени"
      uiDismissLabel="Затвори"
      [uiDuration]="50"
      (uiAction)="acted = acted + 1"
      (uiDismissed)="dismissed = dismissed + 1"
    />
  `,
})
class Host {
  readonly presented = signal(false);
  acted = 0;
  dismissed = 0;
}

describe('UiToast', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
    }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  const surface = () =>
    fixture.nativeElement.querySelector('.ui-toast__surface') as HTMLElement;

  /*
   * ── THE REGION IS THERE BEFORE THE SENTENCE (2026-12-01) ──────────────
   * A live region created together with its text is announced unreliably;
   * the host is on the page, empty, from the first render, and the sentence
   * arrives into it. The surface inside is no region of its own.
   */
  it('is a polite status region from the first render, and the sentence arrives into it', () => {
    const region = fixture.nativeElement.querySelector(
      'ui-toast',
    ) as HTMLElement;
    expect(region.getAttribute('role')).toBe('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.textContent?.trim()).toBe('');

    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();

    expect(region.getAttribute('role')).toBe('status');
    expect(region.querySelectorAll('[role], [aria-live]')).toHaveLength(0);
    expect(surface().textContent).toContain('Отбелязан като дошъл');
    expect(surface().querySelector('button')?.textContent?.trim()).toBe(
      'Отмени',
    );
  });

  /*
   * ── ONE STYLE, WRITTEN ON THE SURFACE (2026-12-16) ────────────────────
   * SwiftUI has no toast placement, so the toast is no context: it writes
   * its buttons' style once on its surface, as a custom view does inside
   * itself, and each button resolves it from there.
   */
  it('draws both buttons plain on the small rung, from the style its surface sets', () => {
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();
    const buttons = Array.from(
      surface().querySelectorAll<HTMLElement>('.ui-button'),
    );
    expect(buttons.map((button) => button.className)).toEqual([
      expect.stringContaining('ui-toast__action'),
      expect.stringContaining('ui-toast__dismiss'),
    ]);
    for (const button of buttons) {
      expect(button.dataset['buttonStyle']).toBe('plain');
      expect(button.dataset['controlSize']).toBe('small');
    }
    const glyph = surface().querySelector<HTMLElement>(
      '.ui-toast__dismiss ui-icon',
    );
    expect(glyph?.dataset['scale']).toBe('small');
  });

  /*
   * ── THE DISMISS AND THE VISIBLE CLOCK (2026-09-11) ────────────────────
   * A ✕ that closes the toast at once, whose ring is the clock: it carries
   * the duration the timer runs on and freezes with the toast's own hold.
   */
  it('closes on its dismiss at once, named for assistive tech, and stops its clock', async () => {
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();
    const dismiss =
      surface().querySelector<HTMLButtonElement>('.ui-toast__dismiss');
    expect(nameOf(dismiss)).toBe('Затвори');
    // The ring inside it reads the toast's own duration.
    expect(surface().style.getPropertyValue('--ui-toast-duration')).toBe(
      '50ms',
    );
    expect(dismiss?.querySelector('.ui-toast__clock-left')).not.toBeNull();

    dismiss?.click();
    expect(fixture.componentInstance.dismissed).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 80));
    // Once, by the press — not again by the clock.
    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(fixture.componentInstance.acted).toBe(0);
  });

  it('marks itself paused while held, so the ring freezes with the clock', () => {
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();
    expect(surface().hasAttribute('data-paused')).toBe(false);
    surface().dispatchEvent(new Event('focusin'));
    fixture.detectChanges();
    expect(surface().hasAttribute('data-paused')).toBe(true);
    surface().dispatchEvent(new Event('focusout'));
    fixture.detectChanges();
    expect(surface().hasAttribute('data-paused')).toBe(false);
  });

  it('resumes with what was left of the clock, not from the top', () => {
    // The toast's own clock (setTimeout + performance.now()) runs on fake
    // time here: on a loaded runner a real 30 ms wait could overshoot the
    // 50 ms clock and dismiss the toast before the hold.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      fixture.componentInstance.presented.set(true);
      fixture.detectChanges();
      // 50ms clock: hold after 30, release, and it should go within ~20 more —
      // long before a restarted 50 would have.
      vi.advanceTimersByTime(30);
      surface().dispatchEvent(new Event('pointerenter'));
      vi.advanceTimersByTime(80);
      expect(fixture.componentInstance.dismissed).toBe(0);
      surface().dispatchEvent(new Event('pointerleave'));
      vi.advanceTimersByTime(19);
      expect(fixture.componentInstance.dismissed).toBe(0);
      vi.advanceTimersByTime(21);
      expect(fixture.componentInstance.dismissed).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('emits the action once and stops its own clock', async () => {
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();
    surface().querySelector('button')?.click();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(fixture.componentInstance.acted).toBe(1);
    expect(fixture.componentInstance.dismissed).toBe(0);
  });

  it('times out on its own, but not while someone is holding it', async () => {
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();
    surface().dispatchEvent(new Event('pointerenter'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(fixture.componentInstance.dismissed).toBe(0);
    surface().dispatchEvent(new Event('pointerleave'));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(fixture.componentInstance.dismissed).toBe(1);
  });

  it('renders nothing at all when not presented', () => {
    expect(surface()).toBeNull();
  });

  /*
   * ── THE WAY OUT IS A FADE (2026-09-11) ────────────────────────────────
   * The surface stays for its exit animation and is unmounted only once it
   * has finished — the same way whether the clock ran out or the ✕ was
   * pressed. jsdom has no Web Animations, so one is stubbed with a promise
   * the test holds and releases.
   */
  it('stays mounted, marked leaving, until its exit has played', async () => {
    let finish: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const animate = vi.fn(() => ({
      finished,
      cancel: () => undefined,
      pause: () => undefined,
      play: () => undefined,
    }));
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    const original = proto.animate;
    proto.animate = animate;
    try {
      fixture.componentInstance.presented.set(true);
      fixture.detectChanges();
      fixture.componentInstance.presented.set(false);
      fixture.detectChanges();
      // Still there, on its way out, and not accepting a press.
      expect(surface()).not.toBeNull();
      expect(surface().hasAttribute('data-leaving')).toBe(true);
      expect(animate).toHaveBeenCalledTimes(1);
      finish();
      await finished;
      await Promise.resolve();
      fixture.detectChanges();
      expect(surface()).toBeNull();
    } finally {
      proto.animate = original;
    }
  });

  it('leaves at once where nothing can animate it', () => {
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();
    fixture.componentInstance.presented.set(false);
    fixture.detectChanges();
    expect(surface()).toBeNull();
  });
});

/*
 * ── THE REFERENCE UNDER A REFUSAL (audit-hardening WS-4.5) ───────────────
 * A refused call's sentence may carry its id: a `ui-reference` under the
 * sentence, copied on a tap; without one the toast prints no line at all.
 */
@Component({
  imports: [UiToast],
  template: `
    <ui-toast
      [uiPresented]="true"
      uiLabel="Часът вече е зает."
      uiDismissLabel="Затвори"
      [uiReferenceValue]="reference()"
      [uiReferenceText]="'Код за справка: ' + reference()"
      uiReferenceCopiedText="Кодът е копиран."
    />
  `,
})
class RefusalHost {
  readonly reference = signal('op_7f3c2a9b41d84e0c');
}

describe('UiToast — the reference line', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  async function render(): Promise<ComponentFixture<RefusalHost>> {
    await TestBed.configureTestingModule({
      imports: [RefusalHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(RefusalHost);
    fixture.detectChanges();
    return fixture;
  }

  it('prints the id under the sentence and copies it on a tap', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const fixture = await render();
    const surface = fixture.nativeElement.querySelector(
      '.ui-toast__surface',
    ) as HTMLElement;
    const reference = surface.querySelector('.ui-toast__body ui-reference');

    expect(surface.textContent).toContain('Часът вече е зает.');
    expect(
      reference?.querySelector('.ui-reference__line')?.textContent?.trim(),
    ).toBe('Код за справка: op_7f3c2a9b41d84e0c');

    reference?.querySelector<HTMLButtonElement>('.ui-reference__line')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith('op_7f3c2a9b41d84e0c');
    expect(reference?.querySelector('.ui-reference__copied')?.textContent).toBe(
      'Кодът е копиран.',
    );
    // ONE live region: the toast's host — the confirmation rides inside
    // it, never a region nested in another.
    const region = fixture.nativeElement.querySelector(
      'ui-toast',
    ) as HTMLElement;
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(
      region.querySelectorAll('[aria-live], [role="status"]'),
    ).toHaveLength(0);
  });

  it('prints no line without an id', async () => {
    const fixture = await render();
    fixture.componentInstance.reference.set('');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ui-reference')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.ui-toast__surface').textContent,
    ).toContain('Часът вече е зает.');
  });
});

/*
 * ── THE VOICE, THE CLOCK AND THE WAY BACK (2026-12-01) ───────────────────
 * A refusal may interrupt (`uiAnnounce`); a sentence may stay until it is
 * answered (`uiDuration` 0); a pointer OR focus holds the clock; whoever
 * walked into the toast is put back where they came from; and Ctrl+Z is
 * the action from anywhere on the page but a field.
 */
@Component({
  imports: [UiToast],
  template: `
    <button type="button" id="before">Преди</button>
    <input id="field" />
    <p id="prose" contenteditable="true">Бележка</p>
    <ui-toast
      [uiPresented]="presented()"
      uiLabel="Часът е преместен"
      [uiActionLabel]="action()"
      uiDismissLabel="Затвори"
      [uiDuration]="duration()"
      [uiAnnounce]="announce()"
      (uiAction)="acted = acted + 1"
      (uiDismissed)="dismissed = dismissed + 1"
    />
  `,
})
class ReachHost {
  readonly presented = signal(true);
  readonly action = signal('Отмени');
  readonly duration = signal(50);
  readonly announce = signal<'polite' | 'assertive'>('polite');
  acted = 0;
  dismissed = 0;
}

describe('UiToast — the voice, the clock and the way back', () => {
  let fixture: ComponentFixture<ReachHost>;
  let page: HTMLElement;

  const region = () => page.querySelector('ui-toast') as HTMLElement;
  const surface = () => page.querySelector('.ui-toast__surface') as HTMLElement;
  const action = () =>
    page.querySelector('.ui-toast__action') as HTMLButtonElement;
  const close = () =>
    page.querySelector('.ui-toast__dismiss') as HTMLButtonElement;
  const before = () => page.querySelector('#before') as HTMLButtonElement;
  const held = () => {
    fixture.detectChanges();
    return surface().hasAttribute('data-paused');
  };
  /** Ctrl+Z (or what `init` says instead), pressed on `target`. */
  const undoKey = (
    target: EventTarget = document.body,
    init: KeyboardEventInit = {},
  ): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: 'z',
      code: 'KeyZ',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReachHost],
    }).compileComponents();
    fixture = TestBed.createComponent(ReachHost);
    fixture.detectChanges();
    page = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('interrupts as an alert when the consumer says the sentence is a refusal', () => {
    expect(region().getAttribute('role')).toBe('status');

    fixture.componentInstance.announce.set('assertive');
    fixture.detectChanges();

    expect(region().getAttribute('role')).toBe('alert');
    expect(region().getAttribute('aria-live')).toBe('assertive');
  });

  it('runs no clock at a duration of 0: it stays until answered, and the ring draws no arc', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    fixture.componentInstance.presented.set(false);
    fixture.componentInstance.duration.set(0);
    fixture.detectChanges();
    fixture.componentInstance.presented.set(true);
    fixture.detectChanges();

    vi.advanceTimersByTime(60_000);
    // A hold let go must not start one either.
    surface().dispatchEvent(new Event('pointerenter'));
    surface().dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(60_000);

    expect(fixture.componentInstance.dismissed).toBe(0);
    expect(surface().querySelector('.ui-toast__clock-track')).not.toBeNull();
    expect(surface().querySelector('.ui-toast__clock-left')).toBeNull();

    close().click();
    expect(fixture.componentInstance.dismissed).toBe(1);
  });

  it('is held by a pointer OR by focus: one leaving does not let go of the other’s hold', () => {
    action().focus();
    expect(held()).toBe(true);

    // A pointer crossing it while focus is inside changes nothing.
    surface().dispatchEvent(new Event('pointerenter'));
    surface().dispatchEvent(new Event('pointerleave'));
    expect(held()).toBe(true);

    // Nor does focus moving from one of its buttons to the other.
    close().focus();
    expect(held()).toBe(true);

    before().focus();
    expect(held()).toBe(false);
  });

  it('hands focus back where it came from after the action, and the clock stays stopped', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    before().focus();
    action().focus();
    expect(document.activeElement).toBe(action());

    action().click();

    expect(fixture.componentInstance.acted).toBe(1);
    expect(document.activeElement).toBe(before());
    // Focus leaving on the way back is not a hold let go: answered is done.
    vi.advanceTimersByTime(500);
    expect(fixture.componentInstance.dismissed).toBe(0);
  });

  it('hands focus back after the ✕ too, even when it was reached through the action', () => {
    before().focus();
    action().focus();
    close().focus();

    close().click();

    expect(fixture.componentInstance.dismissed).toBe(1);
    expect(document.activeElement).toBe(before());
  });

  it('moves no focus that never came into it, nor back to something gone', () => {
    before().focus();
    action().click();
    expect(document.activeElement).toBe(before());

    // The row the undo is about has been taken away meanwhile.
    action().focus();
    before().remove();
    action().click();
    expect(document.activeElement).toBe(action());
  });

  it('hands focus back when its consumer hides it with focus still inside', () => {
    before().focus();
    action().focus();

    fixture.componentInstance.presented.set(false);
    fixture.detectChanges();

    expect(document.activeElement).toBe(before());
  });

  it('answers Ctrl+Z and ⌘Z anywhere on the page with the action, once', () => {
    const first = undoKey();
    expect(fixture.componentInstance.acted).toBe(1);
    // The browser's own undo does not also run.
    expect(first.defaultPrevented).toBe(true);

    // Answered: the same toast does not act twice.
    undoKey(document.body, { ctrlKey: false, metaKey: true });
    expect(fixture.componentInstance.acted).toBe(1);
  });

  it('reads ⌘Z as it reads Ctrl+Z, and goes by the key’s place where the layout types no Latin letter', () => {
    undoKey(before(), { ctrlKey: false, metaKey: true, key: 'я' });
    expect(fixture.componentInstance.acted).toBe(1);
  });

  it('leaves the key alone in a field, where it is the field’s own undo', () => {
    const inField = undoKey(page.querySelector('#field') as HTMLElement);
    undoKey(page.querySelector('#prose') as HTMLElement);

    expect(fixture.componentInstance.acted).toBe(0);
    expect(inField.defaultPrevented).toBe(false);
  });

  it('leaves it alone when something nearer has answered it, and when it is not undo at all', () => {
    const answer = (event: Event) => event.preventDefault();
    before().addEventListener('keydown', answer);
    undoKey(before());
    before().removeEventListener('keydown', answer);

    undoKey(document.body, { shiftKey: true }); // redo
    undoKey(document.body, { altKey: true }); // AltGr types a letter
    undoKey(document.body, { ctrlKey: false }); // a bare z
    undoKey(document.body, { key: 'y' }); // a QWERTZ board's Ctrl+Y
    undoKey(document.body, { key: 'x', code: 'KeyX' });
    undoKey(document.body, { repeat: true });

    expect(fixture.componentInstance.acted).toBe(0);
  });

  it('listens only while a toast with an action is up, and tells assistive tech the key', () => {
    expect(action().getAttribute('aria-keyshortcuts')).toBe('Control+Z Meta+Z');

    fixture.componentInstance.action.set('');
    fixture.detectChanges();
    const none = undoKey();
    expect(none.defaultPrevented).toBe(false);

    fixture.componentInstance.action.set('Отмени');
    fixture.componentInstance.presented.set(false);
    fixture.detectChanges();
    undoKey();

    expect(fixture.componentInstance.acted).toBe(0);
  });
});

/*
 * THE ACTION'S INK, READ FROM THE STYLESHEET. The accent law (2026-09-29):
 * words are ink. A toast holds one action, and its weight finds it.
 */
/** A toast and a sheet on one page, as the app holds them. */
@Component({
  imports: [UiSheet, UiToast],
  template: `
    <ui-sheet [uiIsPresented]="sheet()" [uiPlacement]="placement()"
      >Body</ui-sheet
    >
    <ui-toast
      [uiPresented]="true"
      uiLabel="Запазено"
      uiDismissLabel="Затвори"
      [uiDuration]="0"
    />
  `,
})
class SheetHost {
  readonly sheet = signal(false);
  readonly placement = signal<UiSheetPlacement>('bottom');
}

describe('UiToast · over a sheet', () => {
  it('stamps data-over-sheet while a sheet is up at the bottom placement, and not for a centred one', async () => {
    await TestBed.configureTestingModule({
      imports: [SheetHost],
    }).compileComponents();
    const host = TestBed.createComponent(SheetHost);
    host.detectChanges();
    const toast: HTMLElement = host.nativeElement.querySelector('ui-toast');
    expect(toast.hasAttribute('data-over-sheet')).toBe(false);

    host.componentInstance.sheet.set(true);
    host.detectChanges();
    expect(toast.hasAttribute('data-over-sheet')).toBe(true);

    host.componentInstance.sheet.set(false);
    host.detectChanges();
    expect(toast.hasAttribute('data-over-sheet')).toBe(false);

    // A centred dialog's bar stands mid-screen: nothing to clear.
    host.componentInstance.placement.set('center');
    host.componentInstance.sheet.set(true);
    host.detectChanges();
    expect(toast.hasAttribute('data-over-sheet')).toBe(false);

    // A sheet that goes away while up takes its word back.
    host.componentInstance.placement.set('bottom');
    host.detectChanges();
    expect(toast.hasAttribute('data-over-sheet')).toBe(true);
    host.destroy();
    expect(TestBed.inject(UiSheetPresentations).bottomSheetUp()).toBe(false);
  });
});

describe('toast.css', () => {
  // Comments out, whitespace to one space, and none just inside a bracket:
  // how the formatter wraps a long `calc()` is not what is under test.
  const css = readFileSync(resolve(__dirname, 'toast.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`toast.css has no «${selector}» rule`);
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  };

  /*
   * The action and the ✕ are the one button (`toast.ts`): plain at the
   * small rung, the ✕ icon-only — the rung, the slop of the 44 floor and
   * the weight are the button's own. The toast sets the action's face and
   * ink on its own part through the button's knobs.
   */
  const button = readFileSync(
    resolve(__dirname, '../../menus-and-actions/buttons/button.css'),
    'utf8',
  )
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');
  const buttonRule = (selector: string): string => {
    const start = button.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`button.css has no «${selector}» rule`);
    return button.slice(
      button.indexOf('{', start) + 1,
      button.indexOf('}', start),
    );
  };
  const template = readFileSync(resolve(__dirname, 'toast.ts'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' ');

  it('prints the one action in the primary ink at weight 600, on the small rung', () => {
    expect(template).toContain(
      'class="ui-toast__surface" uiMaterial="thick" uiButtonStyle="plain" uiControlSize="small"',
    );
    expect(template).toContain(
      'uiButton uiInteractive class="ui-toast__action"',
    );
    const action = rule('.ui-toast__action');
    expect(action).toContain('--ui-button-ink: var(--sys-color-foreground);');
    expect(action).toContain('--ui-button-font: var(--sys-font-callout);');
    // The plain style reads the ink; the weight is the button's own 600.
    expect(buttonRule(".ui-button[data-button-style='plain']")).toContain(
      'color: var(--ui-button-ink, var(--sys-color-secondary-label));',
    );
    expect(buttonRule(".ui-button[data-control-size='small']")).toContain(
      'font-weight: var(--ui-button-font-weight, var(--sys-font-weight-semibold));',
    );
    expect(buttonRule(".ui-button[data-control-size='small']")).toContain(
      'min-block-size: var(--control-size-small);',
    );
  });

  it('keeps the way out quieter than the way back', () => {
    // The ✕ sets no ink: the plain button's own, the secondary label.
    expect(template).toContain(
      'uiButton uiInteractive class="ui-toast__dismiss"',
    );
    expect(rule('.ui-toast__dismiss')).not.toContain('--ui-button-ink');
    expect(rule('.ui-toast__dismiss')).not.toContain('color');
  });

  it('tints no word: the sheet names neither the accent’s label cut nor the accent as an ink', () => {
    expect(css).not.toContain('--sys-color-accent-label');
    expect(css).not.toMatch(/(?<![\w-])color: var\(--sys-color-accent\)/);
  });

  /*
   * THE 44 FLOOR IS A TARGET, NEVER PAINT (2026-12-01): the buttons draw at
   * the small rung and are pressed at the regular one, through a slop that
   * is each button's own pseudo-element.
   */
  it('presses both buttons at 44 through an invisible slop, and the two never meet sideways', () => {
    const slop =
      'calc((var(--control-size-small) - var(--control-size-regular)) / 2)';
    const actionSlop = rule('.ui-toast__action::before');
    expect(actionSlop).toContain('position: absolute;');
    expect(actionSlop).toContain(`inset-block: ${slop};`);
    // Sideways only up to a 44 width — never past it toward the ✕.
    expect(actionSlop).toContain(
      'inline-size: max(100%, var(--control-size-regular));',
    );
    expect(actionSlop).toContain('inset-inline-end: auto;');

    // The ✕ is a small icon-only button: its slop is the button's own,
    // four more on every side, anchored on the button itself; what is
    // drawn is still the small rung.
    expect(
      buttonRule(
        ".ui-button[data-control-size='small'][data-icon-only]:where(button, a)::before",
      ),
    ).toContain(`inset: ${slop};`);
    expect(
      buttonRule(
        ":where(.ui-button[data-control-size='small']):where(button, a)",
      ),
    ).toContain('position: relative;');
    expect(
      buttonRule(".ui-button[data-icon-only][data-control-size='small']"),
    ).toContain('inline-size: var(--control-size-small);');
  });

  it('starts the reference’s target in the gap under the sentence, never over it', () => {
    expect(rule('.ui-toast__reference')).toContain(
      '--ui-reference-target-start: calc(-1 * var(--sys-space-tight));',
    );
  });

  /*
   * PAGE OR SHEET (A.16, 2026-12-16): over the page the toast keeps the
   * page's room; while a sheet is up on a phone, the sheet's docked bar's
   * instead — never the two added — and it settles between them. It keys
   * on its own stamp, never on a sheet's.
   */
  it('keeps the page’s room over the page, and the sheet’s bar’s in its place while a sheet is up on a phone', () => {
    const page = rule('.ui-toast');
    expect(page).toContain(
      'inset-block-end: calc(var(--sys-space-regular) + env(safe-area-inset-bottom, 0px) + var(--ui-toast-clearance, 0px));',
    );
    const compact = '@media (max-width: 760px) {';
    const at = css.indexOf(compact);
    expect(at).toBeGreaterThan(-1);
    expect(
      css
        .slice(at + compact.length)
        .trim()
        .startsWith('.ui-toast[data-over-sheet] {'),
    ).toBe(true);
    const overSheet = rule('.ui-toast[data-over-sheet]');
    expect(overSheet).toContain(
      'inset-block-end: calc(var(--sys-space-regular) + env(safe-area-inset-bottom, 0px) + var(--ui-toast-sheet-clearance, calc(var(--control-size-large) + 2 * var(--sys-space-compact))));',
    );
    // In place of the page's room, never on top of it.
    expect(overSheet).not.toContain('--ui-toast-clearance,');
    expect(page).toContain(
      'transition: inset-block-end var(--sys-motion-duration-regular) var(--sys-motion-ease-standard);',
    );
  });

  it('names no other element’s stamps: the sheets say they are up, and the toast stamps itself', () => {
    expect(css).not.toContain('ui-sheet');
    expect(css).not.toContain('role=');
    expect(css).not.toMatch(/:root|:has\(/);
  });

  it('arrives inside control motion’s 300 ms, not on the marketing tier', () => {
    expect(rule('.ui-toast__surface')).toContain(
      'animation: ui-toast-in var(--sys-motion-duration-deliberate, 300ms)',
    );
    expect(css).not.toContain('--sys-motion-duration-slow');
  });
});
