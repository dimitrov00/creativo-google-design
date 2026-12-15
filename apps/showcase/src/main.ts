import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

/*
 * Two apps share this build. At `/frame` the page is a phone of the
 * «Screens» chapter: the product's own routes over an in-memory shop, in a
 * chunk of its own so the showcase never downloads the app. Anywhere else
 * it is the showcase.
 */
if (window.location.pathname === '/frame') {
  void import('./app/screens/frame/frame.bootstrap').then((frame) =>
    frame.bootstrapFrame(),
  );
} else {
  bootstrapApplication(App, appConfig).catch((err) => console.error(err));
}
