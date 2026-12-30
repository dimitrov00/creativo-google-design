import { bootstrapApplication } from '@angular/platform-browser';
import { browserIdPorts } from '@creativo/infrastructure/browser';
import { SHOWCASE_THEME_KEY } from '../../design-system-preferences.service';
import { FrameSettings } from '../world/frame-settings';
import { actsNamed } from '../world/shop-acts';
import { frameConfig } from './frame.config';
import { ScFrameRoot } from './frame-root';
import { type FrameSaves, openFrameShop, tabSaves } from './frame-shop';

/**
 * The stylesheet of the app itself (`apps/web/src/styles.css`), built beside
 * the showcase's own but never injected (`apps/showcase/project.json`): the
 * frame swaps it in for the showcase's, so a page inside the phone is drawn
 * by exactly the rules the product ships.
 */
const APP_STYLESHEET = 'app-frame.css';

/**
 * The saves a phone opens after: a journey step's acts, kept to itself;
 * else the tab's own saves, which it adds to.
 */
function savesOf(settings: FrameSettings): FrameSaves {
  const ids = browserIdPorts();
  return settings.acts !== null
    ? { before: actsNamed(settings.acts), ids, journal: null }
    : tabSaves(sessionStorage, settings.data, ids);
}

/**
 * Boots the app inside a phone frame: `/frame?persona=…&data=…#/<route>`.
 * The showcase's `main.ts` calls this instead of starting the showcase when
 * the address is a frame's. The shop is opened first — the saves before
 * the phone replayed over it — so the screen's first paint is its shop's.
 */
export async function bootstrapFrame(): Promise<void> {
  // Gallery frames carry an explicit theme. Direct screen links inherit
  // the reader's showcase appearance when no theme was requested.
  const query = new URLSearchParams(window.location.search);
  if (!query.has('theme')) {
    let choice: string | null = null;
    try {
      choice = window.localStorage.getItem(SHOWCASE_THEME_KEY);
    } catch {
      // Storage can be unavailable in private browsing.
    }
    query.set(
      'theme',
      choice ??
        (window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'),
    );
  }
  const settings = FrameSettings.fromQuery(query);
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

  const shop = await openFrameShop(settings, savesOf(settings));
  for (const { act, error } of shop.refused) {
    console.warn('The shop refused a save it replayed:', act, error);
  }
  bootstrapApplication(ScFrameRoot, frameConfig(settings, shop)).catch(
    (error) => console.error(error),
  );
}
