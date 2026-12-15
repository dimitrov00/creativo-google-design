/*
 * THE APP'S ROUTE TABLE, shared by its two hosts: `apps/web`, which serves
 * it, and `apps/showcase`, whose «Screens» chapter runs it over an
 * in-memory shop. It lazily imports every feature, so no feature may
 * import it (that would be a cycle); only the apps do.
 */
export { appRoutes } from './lib/app.routes';
