/*
 * THE INBOX STORE, on its own entry
 * (`@creativo/features/client/notifications/inbox`): the site menu and the
 * profile menu read its unread count on every route they stand on, so it
 * stays out of this library's barrel, which the router loads for the
 * notifications page. Through the barrel the whole page (its device
 * section, presenters and store) rode into each of those routes.
 */
export * from './lib/inbox.store';
