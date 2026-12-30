import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { UiModalSheet } from './modal-sheet';

/**
 * Project one grabber into a modal preview. The phone starts at medium
 * and grows on an upward scroll, a drag or activation. The sheet still
 * owns dismissal, the focus trap and the full-height fallback.
 *
 * @uiPartOf ui-modal-sheet
 * @uiPurpose Offers a localized button and drag target for switching between medium and large.
 */
@Component({
  selector: 'ui-sheet-grabber',
  template: `
    <button
      type="button"
      class="modal-sheet__handle"
      [attr.aria-label]="uiLabel()"
      [attr.aria-expanded]="expanded()"
      (click)="toggle($event)"
      (keydown.arrowup)="resize(true, $event)"
      (keydown.arrowdown)="resize(false, $event)"
    ></button>
  `,
  host: { class: 'modal-sheet__grabber' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiSheetGrabber {
  /** Localized accessible name of the button that changes sheet height. */
  readonly uiLabel = input.required<string>();
  protected readonly expanded = signal(false);
  private readonly sheet = inject(UiModalSheet);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroy = inject(DestroyRef);
  private scroll?: HTMLElement;
  private surface?: HTMLElement;
  private flight?: Animation;
  private pointer?: number;
  private start = 0;
  private half = 0;
  private from = 0;
  private startTime = 0;
  private offset = 0;
  private dragged = false;

  constructor() {
    // Listen only inside this sheet. Capture before the header's ordinary
    // dismiss gesture, leaving links, controls and native large scrolling alone.
    afterNextRender(() => {
      const scroll = this.host.closest<HTMLElement>('.modal-sheet__scroll');
      if (!scroll?.parentElement) return;
      this.scroll = scroll;
      this.surface = scroll.parentElement;
      const scope = new AbortController();
      const options = { capture: true, signal: scope.signal };
      scroll.addEventListener('pointerdown', (e) => this.startDrag(e), options);
      scroll.addEventListener('pointermove', (e) => this.move(e), options);
      scroll.addEventListener('pointerup', (e) => this.end(e), options);
      scroll.addEventListener('pointercancel', (e) => this.end(e), options);
      scroll.addEventListener(
        'wheel',
        (e) => {
          if (e.deltaY > 0 && !e.ctrlKey && !this.expanded())
            this.resize(true, e);
        },
        { ...options, passive: false },
      );
      scroll.addEventListener(
        'scroll',
        () => {
          if (scroll.scrollTop > 0 && !this.expanded()) this.resize(true);
        },
        { signal: scope.signal },
      );
      // Touch drags that began on a row must never select it on release.
      scroll.addEventListener(
        'click',
        (e) => {
          if (!this.dragged || !e.detail) return;
          this.dragged = false;
          e.preventDefault();
          e.stopPropagation();
        },
        options,
      );
      this.destroy.onDestroy(() => {
        scope.abort();
        this.flight?.cancel();
      });
    });
    effect(() => {
      if (this.sheet.open() || this.sheet.closing()) return;
      this.pointer = undefined;
      this.dragged = false;
      this.flight?.cancel();
      this.expanded.set(false);
      this.land(false);
    });
  }

  private available(): boolean {
    return (
      this.sheet.open() && !this.sheet.closing() && this.host.offsetWidth > 0
    );
  }

  protected toggle(event: Event): void {
    this.resize(!this.expanded(), event);
  }

  protected resize(large: boolean, event?: Event): void {
    if (!this.available() || !this.scroll || this.pointer !== undefined) return;
    event?.preventDefault();
    if (this.expanded() === large) return;
    this.measure();
    this.settle(large, this.from);
  }

  private measure(): void {
    const scroll = this.scroll;
    const surface = this.surface;
    if (!scroll || !surface) return;
    // The full-size surface is translated during a gesture. A new drag
    // can pick it up mid-flight, at the exact visible edge.
    const large = scroll.hasAttribute('data-large');
    this.half = scroll.clientHeight / (large ? 2 : 1);
    this.from = large ? 0 : this.half;
    if (this.flight) {
      this.from +=
        surface.getBoundingClientRect().bottom -
        (surface.ownerDocument.defaultView?.innerHeight ?? 0);
      this.flight.cancel();
      this.flight = undefined;
    }
  }

  private startDrag(e: PointerEvent): void {
    if (!e.isPrimary || e.button !== 0 || !this.available() || !this.scroll)
      return;
    this.dragged = false;
    const target = e.target as Element;
    const chrome = this.host.parentElement;
    if (chrome?.contains(target)) {
      if (
        !this.host.contains(target) &&
        target.closest('a,button,input,select,textarea')
      )
        return;
      // A mouse can cross the top edge in its very first move. Capture
      // on the handle itself so a stationary press remains a button click.
      target.setPointerCapture(e.pointerId);
      e.stopPropagation();
    } else if (this.expanded() || e.pointerType === 'mouse') return;
    this.pointer = e.pointerId;
    this.start = e.clientY;
    this.startTime = e.timeStamp;
  }

  private move(e: PointerEvent): void {
    const scroll = this.scroll;
    if (this.pointer !== e.pointerId || !scroll || !this.surface) return;
    const dy = e.clientY - this.start;
    if (!this.dragged) {
      if (Math.abs(dy) < 8) return;
      this.measure();
      this.dragged = true;
      scroll.setPointerCapture(e.pointerId);
      scroll.setAttribute('data-large', '');
    }
    this.offset = Math.max(0, this.from + dy);
    this.surface.style.translate = `0 ${this.offset}px`;
    e.preventDefault();
  }

  private end(e: PointerEvent): void {
    if (this.pointer !== e.pointerId) return;
    this.pointer = undefined;
    if (!this.dragged) return;
    if (!this.available()) {
      // Rotation or text scaling can remove the medium stop mid-gesture.
      this.land(this.expanded());
      return;
    }
    const delta = e.clientY - this.start;
    const flick =
      Math.abs(delta) / Math.max(1, e.timeStamp - this.startTime) > 0.5;
    const commit =
      e.type === 'pointerup' && (flick || Math.abs(delta) >= this.half / 3);
    const dismiss = commit && delta > 0 && !this.expanded();
    this.settle(commit ? delta < 0 : this.expanded(), this.offset);
    if (dismiss) this.sheet.dismissed.emit();
  }

  private settle(large: boolean, start: number): void {
    const surface = this.surface;
    const scroll = this.scroll;
    if (!surface || !scroll) return;
    this.expanded.set(large);
    const end = large ? 0 : this.half;
    const view = surface.ownerDocument.defaultView;
    if (!large) scroll.scrollTop = 0;
    if (
      !view ||
      start === end ||
      !surface.animate ||
      view.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      this.land(large);
      return;
    }
    const style = view.getComputedStyle(surface);
    const duration = parseFloat(
      style.getPropertyValue('--sys-motion-spring-smooth-duration'),
    );
    const easing = style
      .getPropertyValue('--sys-motion-spring-smooth-easing')
      .trim();
    if (!duration || !easing) {
      this.land(large);
      return;
    }
    scroll.setAttribute('data-large', '');
    surface.style.removeProperty('translate');
    const flight = surface.animate(
      [{ translate: `0 ${start}px` }, { translate: `0 ${end}px` }],
      { duration, easing, fill: 'both' },
    );
    this.flight = flight;
    flight.finished.then(
      () => {
        if (this.flight !== flight) return;
        this.land(large);
        flight.cancel();
      },
      () => undefined,
    );
  }

  private land(large: boolean): void {
    this.flight = undefined;
    this.scroll?.toggleAttribute('data-large', large);
    this.surface?.style.removeProperty('translate');
  }
}
