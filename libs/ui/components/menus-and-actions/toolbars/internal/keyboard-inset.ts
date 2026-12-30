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
    // visualViewport.height forces a synchronous layout while a sheet is
    // mounting. The first resize observation runs after layout, before paint.
    // It also covers presenting a second field with the keyboard already up.
    const firstLayout =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            firstLayout?.disconnect();
            publish();
          })
        : null;
    if (firstLayout) firstLayout.observe(host);
    else publish();
    viewport.addEventListener('resize', publish);
    viewport.addEventListener('scroll', publish);
    onCleanup(() => {
      firstLayout?.disconnect();
      viewport.removeEventListener('resize', publish);
      viewport.removeEventListener('scroll', publish);
      host.style.removeProperty('--ui-keyboard-inset');
    });
  });
}
