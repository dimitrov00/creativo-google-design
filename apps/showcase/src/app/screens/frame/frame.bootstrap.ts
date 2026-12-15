import { bootstrapApplication } from '@angular/platform-browser';
import { FrameSettings } from '../world/frame-settings';
import { frameConfig } from './frame.config';
import { ScFrameRoot } from './frame-root';

/**
 * The stylesheet of the app itself (`apps/web/src/styles.css`), built beside
 * the showcase's own but never injected (`apps/showcase/project.json`): the
 * frame swaps it in for the showcase's, so a page inside the phone is drawn
 * by exactly the rules the product ships.
 */
const APP_STYLESHEET = 'app-frame.css';

/**
 * Boots the app inside a phone frame: `/frame?persona=…&data=…#/<route>`.
 * The showcase's `main.ts` calls this instead of starting the showcase when
 * the address is a frame's.
 */
export function bootstrapFrame(): void {
  const settings = FrameSettings.fromQuery(
    new URLSearchParams(window.location.search),
  );
  const root = document.documentElement;
  root.setAttribute('data-theme', settings.theme);
  root.lang = settings.language;
  root.dataset['scFrame'] = '';

  // The router writes `#/route` relative to the document's base. The
  // showcase's `<base href="/">` would turn that into `/#/route` and drop
  // `/frame?…`, so a reload would open the showcase, not this screen.
  document
    .querySelector('base')
    ?.setAttribute('href', window.location.pathname + window.location.search);

  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    link.remove();
  }
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = APP_STYLESHEET;
  document.head.append(sheet);
  document.body.replaceChildren(document.createElement('sc-frame-root'));

  bootstrapApplication(ScFrameRoot, frameConfig(settings)).catch((error) =>
    console.error(error),
  );
}
