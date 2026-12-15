# app-routes

The app's route table (`appRoutes`), its guards, the Forbidden page and the
page an address no route answers opens (`**`, the not-found page), shared by
the two hosts that run it:

- `apps/web` serves it as the product;
- `apps/showcase` runs it inside its «Screens» chapter, an iPhone frame over
  an in-memory shop, so every routed page can be seen as each person sees it.

It lazily imports every feature, so no feature may import it: only the apps
do. A new route here owes a screen in `apps/showcase/src/app/screens/screens.ts`
(`screens.spec.ts` fails by the route's name until it has one).

Run `pnpm nx test app-routes` for the route and guard specs.
