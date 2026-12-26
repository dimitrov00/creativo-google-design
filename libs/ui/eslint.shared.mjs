// Per-category package metadata lets the web bundle skip unused exports.
// Node resolves #imports only within the closest package. Bridge the root
// lint configuration here, outside those packages.
export { default } from '#eslint-config';
export * from '#eslint-config';
