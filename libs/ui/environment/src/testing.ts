// Test support for the elements that read the environment — a stand-in
// container per context and a matrix that renders one piece of markup in
// each — as a testing entry point (`@creativo/ui/environment/testing`), so an
// element's `*.context.spec.ts` in any library of libs/ui names it by alias.
// Specs only: production code never imports a testing entry point.
export * from './testing/context-matrix';
