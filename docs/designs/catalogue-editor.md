# Catalogue editor: the admin Services page

- **Author:** Dimitar Dimitrov (owner), drafted with Claude
- **Date:** 2026-12-17
- **Stage:** built. The production-readiness review of 2026-12-15 listed
  "the catalogue has no way in" as a product gap; this closes it for
  categories, services' own fields and their cover photos.

## Overview

Until now the service catalogue (`serviceCategories`, `services`) could
only be written from the Firebase console or a seed script. The rules keep
both collections `write: false` for clients, and nothing in the app wrote
them.

This adds **«Услуги»** (`/admin/services`), a page where an owner or a
content manager keeps the catalogue: the categories, each service's words
and terms, its cover photo, whether a service is offered or archived, and
the order of both.
Every change goes through one callable, `editCatalog`, which decides it on
the server inside a transaction. The rules stay as they were.

Who may use it: `Roles.CATALOG` (admin, sysadmin, content manager), the
same set as the rules' `isCatalogManager()`. The route guard, the menu row
and the callable all ask the same set.

## The acts

`editCatalog` takes one act per call (`CatalogEdit`, `catalog-call.data.ts`):

| Act                    | What it does                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `ADD_CATEGORY`         | A new category, named in every language, placed last.                                                 |
| `RENAME_CATEGORY`      | A category's name.                                                                                    |
| `REMOVE_CATEGORY`      | Deletes an empty category. Refused while any service sits in it, an archived one included.            |
| `ORDER_CATEGORIES`     | The categories' order.                                                                                |
| `ADD_SERVICE`          | A new single service: name, description, category, price, duration, preparation, clean-up, popular.   |
| `CHANGE_SERVICE`       | The same fields of a stored service. Everything else on it (offerings, variants, cover) is untouched. |
| `SET_SERVICE_STATUS`   | Archives a service (it leaves the booking page; its visits stay) or puts it back.                     |
| `ORDER_SERVICES`       | One category's services in a new order.                                                               |
| `SET_SERVICE_COVER`    | Names a picture the caller staged as the service's cover, replacing any it had.                       |
| `REMOVE_SERVICE_COVER` | Clears the cover: the booking page draws the service's placeholder again.                             |

## Decisions

- **The act's id is the new document's id.** An added category or service
  takes the act's `operationId` as its id, so a retried call finds what its
  first run wrote and writes nothing (the `addBarber` precedent).
- **Only what changed is written,** at the root (Law 5). A save of what is
  stored writes nothing and leaves no audit row.
- **One audit row per written document,** in the same commit
  (`AuditContext.Catalog`: the action and the changed field names). A
  written service is stamped with the act (`writeOperationId`) so the
  governed trigger does not log it a second time.
- **Order is a permutation of places.** The documents named take, in the
  order sent, the `sortOrder` values they already hold between them. The
  rest of the catalogue keeps its own, so reordering one category's
  services never moves another's.
- **Bounds:** a name is at most 60 characters in each language and written
  in every language. A description is at most 500 characters, and is
  either left blank in every language or written in every one. The price
  is a non-negative amount, the duration positive, preparation and
  clean-up non-negative (`ServiceTerms.parse`).
- **One currency per service.** A service that barbers already perform
  cannot change currency (`CATALOG_SERVICE_MIXED_CURRENCY_TERMS`), because
  every price on its terms matrix shares it.
- **A new service** is a single service, everywhere (`locationIds: []`
  means every shop) and performed by no one in particular, which the
  booking page reads as "every barber, at the service's own terms". Giving
  it to particular barbers with their own prices stays on the team member's
  page.

### A service's cover

A service has ONE cover, the picture its card shows on the booking page and
the home page, stored in the flat `coverMedia*` root fields (a `MediaRef`).
It is set the way a barber's photo is (`changeBarberPhoto`, `setBarberPhoto`):

1. **The browser** (`changeServiceCover`) sizes the picture
   (`downscaleImage`), checks it is one the shop shows
   (`ServiceCoverSystem.admitObject`: JPEG, PNG or WebP, at most 5 MB) and
   that it could be measured, uploads it to the caller's own staging folder
   (`pending/{uid}/{stagedName}`, which `storage.rules` lets staff write),
   then calls `editCatalog` with `SET_SERVICE_COVER`: the staged name, the
   picture's pixel size and the act's `operationId`.
2. **The server** (`editCatalog`) first asks, in a transaction, whether the
   caller may and the service exists, so nothing is copied for a refusal.
   It then checks the staged object again and copies it to
   `media/services/{serviceId}/{operationId}`. The object is named after
   the act, so a retried call copies onto the same path. When that path
   already holds the picture (a retry, or the showcase's second phone), the
   staged upload is not needed. A transaction then names it on the
   service: only the cover fields that differ, one audit row
   (`CATALOG_SERVICE_CHANGED`, the fields named), stamped with the act.
3. **After the commit** the staged upload and the cover it replaced (when
   that was one of the service's own, under its folder) are deleted. A
   commit refused after the copy deletes the copy. A deletion that fails
   is logged (`catalog.cover_cleanup_failed`) and never the call's answer.

A replay of an act whose cover the service already holds answers at once.
`REMOVE_SERVICE_COVER` clears the seven fields and deletes the service's
own object. A cover is stored centred (focal point 0.5, 0.5) with no
blurhash.

In the sheet, a stored service shows its cover square, as the booking card
draws it. With none, the one action is the picker («Добави снимка»). With
one, a menu offers «Избери снимка» and «Премахни снимката» (the profile
photo's grammar). Each act is saved at once, and the sheet stays open. The
page resolves every listed service's cover, archived ones included,
through its own `mediaUrlCache`.

### Whose price the page shows

A client books a barber's **offering**: that barber's own price and time
for the service, stored on the service (`offerings[]`). The service's own
terms are what clients see only while no barber has an offering for it,
and what a barber starts from when given it.

So the page lists each service with the terms clients see, worded by the
booking page's own function (`formatServiceMeta` over
`CatalogPricingSystem.cardPrice` and `durationRange`, e.g.
«30 – 45 мин · от 28,00 €»). The sheet's terms section is titled «Начална
цена и време» and its footer says whose price it is. Changing it does not
reprice barbers who already have their own.

## Refusals

Each is worded as `errors.<code>` in both languages:

| Code                                   | Wire status           | When                                                                              |
| -------------------------------------- | --------------------- | --------------------------------------------------------------------------------- |
| `CATALOG_EDIT_UNAUTHENTICATED`         | `unauthenticated`     | Nobody is signed in.                                                              |
| `CATALOG_EDIT_FORBIDDEN`               | `permission-denied`   | The caller is not in `Roles.CATALOG`.                                             |
| `CATALOG_EDIT_INVALID_INPUT`           | `invalid-argument`    | A field could not be read (it names the field).                                   |
| `CATALOG_LOCALIZED_TEXT_FIELD_EMPTY`   | `invalid-argument`    | A name is missing in a language.                                                  |
| `CATALOG_TEXT_TOO_LONG`                | `invalid-argument`    | A name or description is over its bound.                                          |
| `CATALOG_SERVICE_INVALID_DURATION`     | `invalid-argument`    | The duration is not positive.                                                     |
| `CATALOG_SERVICE_MIXED_CURRENCY_TERMS` | `invalid-argument`    | A performed service changes currency.                                             |
| `CATALOG_SERVICE_NOT_FOUND`            | `not-found`           | The service is gone.                                                              |
| `CATALOG_CATEGORY_NOT_FOUND`           | `not-found`           | The category is gone (the form also checks it first).                             |
| `CATALOG_CATEGORY_IN_USE`              | `failed-precondition` | A category still holds services.                                                  |
| `CATALOG_SERVICE_COVER_MISSING`        | `failed-precondition` | The staged picture is not there (never uploaded, or already used).                |
| `CATALOG_SERVICE_COVER_INVALID`        | `invalid-argument`    | The picture is not a JPEG, PNG or WebP of at most 5 MB, or could not be measured. |

## Where it lives

- **Domain:** `catalog-edit.system.ts` (the decisions), `edit-catalog.pipeline.ts`
  (one transaction: read every service and category, decide, write; a cover
  is copied in Storage first and cleaned up after),
  `service-cover.system.ts` (a cover's checks, path and fields),
  `change-service-cover.pipeline.ts` (the browser's half of a cover),
  `catalog.error.ts`, `catalog-action.data.ts`, `catalog-call.data.ts`.
- **Server:** `editCatalog` in `booking-and-team.endpoints.ts`, decoded by
  `wire/catalog.wire.ts`, App Check standard, read-as closed. It runs on
  the photo ports (`root.photo`), which add Storage's stat, copy and delete.
- **Web:** `libs/features/admin/services` (page, service sheet, category
  sheet, store, presenter). It reads every service, archived ones included,
  through `CATALOG_EDITOR_READ_PORTS.observeEveryService`, and categories
  through `CATALOG_PORTS`.
- **Showcase:** `/screens/services`, with saves run through the same
  pipeline over the in-memory shop. Its Storage is the tab's own
  (`shop-bucket.ts`: data URLs in `sessionStorage`), so a cover set on the
  admin phone is drawn on the booking and home phones.

## Not in this change

Each is a follow-up of its own:

- **A cover's focal point and blurhash.** A cover is stored centred with
  no blurhash; choosing where the card crops it is its own change.
- **Variants** (`variants[]`) and their per-barber overrides.
- **Bundles and add-ons:** `compositionKind`, `bundleServiceIds`,
  `upsellOnly`, `conflictsWith`. The editor writes single services only and
  leaves these as stored.
- **Shop scoping** (`locationIds`) for a tenant with more than one shop.
- **The booking policy** (`settings/bookingPolicy`).
