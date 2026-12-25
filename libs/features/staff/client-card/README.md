# staff-client-card

The staff client card: the visit sheet's client page and the pages it pushes
(«Лоялност», «Постижения», a scope, a medal, «Посещения»). Design record:
`docs/design-research/client-card-redesign.md` §5.2.

A host with a client and no visit (the client list) opens the same pages in a
sheet of their own: `ClientCardSheet`, given `clientCardSubjectOf(record)` and
`clientCardWithoutVisit(viewer, catalog)`.

## Running unit tests

Run `nx test staff-client-card` to execute the unit tests.
