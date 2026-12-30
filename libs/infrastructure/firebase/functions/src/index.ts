/** Keep the Functions SDK and wire decoders out of boot. */
export const loadFunctionsAdapters = () => import('./functions.adapters');
