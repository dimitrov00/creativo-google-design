/*
 * THE CARD'S CATALOGUE, on its own entry
 * (`@creativo/features/staff/client-card/catalog`): the schedule builds it as
 * it opens, long before a card does, so it stays out of this library's
 * barrel, which a host loads with the card itself. Through the barrel the
 * whole card rode into the schedule's first load.
 */
export * from './lib/client-card-catalog';
