/**
 * The slice of `Window` that {@link reloadWhenRestoredFromPageCache} reads —
 * narrow, so a spec hands it a plain object.
 */
export type PageCacheView = {
  addEventListener(
    type: 'pageshow',
    listener: (event: { readonly persisted: boolean }) => void,
  ): void;
  readonly location: { reload(): void };
};

/**
 * Reloads a page the browser brings back from its back/forward cache.
 *
 * The Firestore SDK treats `pagehide` as the end of the page: it marks its
 * client dead for the other tabs and stops its own queue, and nothing in it
 * listens for the page coming back. A restored page therefore shows what it
 * showed when it left and never hears from the database again — no live
 * update, no answer to a new query, no settled write. The data scope creates
 * its Firestore instance once per document, so a fresh document is the one
 * way to a working instance.
 *
 * `pageshow` carries `persisted: true` only for such a restore — never for a
 * first load or a reload, so this cannot loop.
 */
export function reloadWhenRestoredFromPageCache(view: PageCacheView): void {
  view.addEventListener('pageshow', (event) => {
    if (event.persisted) view.location.reload();
  });
}
