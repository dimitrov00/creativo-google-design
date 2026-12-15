/*
 * THE PHONE'S TAB BAR, on its own entry
 * (`@creativo/features/shared/shell/tab-bar`): an app root mounts it in a
 * `@defer` block, so it loads in a chunk of its own and never rides the
 * shell barrel into a route's first download.
 */
export * from './lib/tab-bar/tab-bar';
