/*
 * THE PHONE'S TABS, on their own entry
 * (`@creativo/features/shared/shell/tabs`): the route table and the app
 * root read a route's tab before any page loads, so this pure half never
 * brings the shell barrel into the first chunk. `AppTabs`, the session's
 * tabs, rides the barrel.
 */
export * from './lib/tabs/app-tab';
