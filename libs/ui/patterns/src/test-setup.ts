import '@angular/compiler';
import '@analogjs/vitest-angular/setup-snapshots';
import { setupTestBed } from '@analogjs/vitest-angular/setup-testbed';

// jsdom 31 adds the WHATWG UA `[popover]:not(:popover-open) { display: none; }`
// rule without implementing `showPopover()`, which prevents focusing open
// popover surfaces in unit tests; reveal `[popover][data-open]` surfaces here.
if (
  typeof document !== 'undefined' &&
  typeof HTMLElement !== 'undefined' &&
  !('showPopover' in HTMLElement.prototype) &&
  !document.querySelector('style[data-jsdom-popover-fallback]')
) {
  const style = document.createElement('style');
  style.setAttribute('data-jsdom-popover-fallback', '');
  style.textContent = '[popover][data-open] { display: flex; }';
  document.head.appendChild(style);
}

setupTestBed();
