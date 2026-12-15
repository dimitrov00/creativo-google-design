// Test support for the elements that read the environment and the containers
// that provide it — a stand-in container per context, a matrix that renders
// one piece of markup in each, and a reader of what any element stands in —
// as a testing entry point (`@creativo/ui/environment/testing`), so a spec in
// any library of libs/ui names it by alias.
// Specs only: production code never imports a testing entry point.
export * from './testing/context-matrix';
export * from './testing/environment-at';
