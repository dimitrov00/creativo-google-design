import { afterRenderEffect } from '@angular/core';

/** Follow the visible bottom edge only while a floating toolbar contains a field. */
export function trackKeyboardInset(
  host: HTMLElement,
  enabled: () => boolean,
): void {
  afterRenderEffect((onCleanup) => {
    if (!enabled()) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const publish = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      host.style.setProperty(
        '--ui-keyboard-inset',
        Math.max(0, Math.round(covered)) + 'px',
      );
    };
    publish();
    viewport.addEventListener('resize', publish);
    viewport.addEventListener('scroll', publish);
    onCleanup(() => {
      viewport.removeEventListener('resize', publish);
      viewport.removeEventListener('scroll', publish);
      host.style.removeProperty('--ui-keyboard-inset');
    });
  });
}
