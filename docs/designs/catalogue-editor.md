# Catalogue editor: the admin Services page

- **Author:** Dimitar Dimitrov (owner), drafted with Claude
- **Date:** 2026-12-17
- **Stage:** built. The production-readiness review of 2026-12-15 listed
  "the catalogue has no way in" as a product gap; this closes it for
  categories and services' own fields.

## Overview

Until now the service catalogue (`serviceCategories`, `services`) could
only be written from the Firebase console or a seed script. The rules keep
both collections `write: false` for clients, and nothing in the app wrote
them.

This adds **«Услуги»** (`/admin/services`), a page where an owner or a
content manager keeps the catalogue: the categories, each service's words
and terms, whether a service is offered or archived, and the order of both.
Every change goes through one callable, `editCatalog`, which decides it on
the server inside a transaction. The rules stay as they were.

Who may use it: `Roles.CATALOG` (admin, sysadmin, content manager), the
same set as the rules' `isCatalogManager()`. The route guard, the menu row
and the callable all ask the same set.

## The acts

`editCatalog` takes one act per call (`CatalogEdit`, `catalog-action.data.ts`):

| Act                  | What it does                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `ADD_CATEGORY`       | A new category, named in every language, placed last.                                                 |
| `RENAME_CATEGORY`    | A category's name.                                                                                    |
| `REMOVE_CATEGORY`    | Deletes an empty category. Refused while any service sits in it, an archived one included.            |
| `ORDER_CATEGORIES`   | The categories' order.                                                                                |
| `ADD_SERVICE`        | A new single service: name, description, category, price, duration, preparation, clean-up, popular.   |
| `CHANGE_SERVICE`     | The same fields of a stored service. Everything else on it (offerings, variants, cover) is untouched. |
| `SET_SERVICE_STATUS` | Archives a service (it leaves the booking page; its visits stay) or puts it back.                     |
| `ORDER_SERVICES`     | One category's services in a new order.                                                               |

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

| Code                                   | Wire status           | When                                                  |
| -------------------------------------- | --------------------- | ----------------------------------------------------- |
| `CATALOG_EDIT_UNAUTHENTICATED`         | `unauthenticated`     | Nobody is signed in.                                  |
| `CATALOG_EDIT_FORBIDDEN`               | `permission-denied`   | The caller is not in `Roles.CATALOG`.                 |
| `CATALOG_EDIT_INVALID_INPUT`           | `invalid-argument`    | A field could not be read (it names the field).       |
| `CATALOG_LOCALIZED_TEXT_FIELD_EMPTY`   | `invalid-argument`    | A name is missing in a language.                      |
| `CATALOG_TEXT_TOO_LONG`                | `invalid-argument`    | A name or description is over its bound.              |
| `CATALOG_SERVICE_INVALID_DURATION`     | `invalid-argument`    | The duration is not positive.                         |
| `CATALOG_SERVICE_MIXED_CURRENCY_TERMS` | `invalid-argument`    | A performed service changes currency.                 |
| `CATALOG_SERVICE_NOT_FOUND`            | `not-found`           | The service is gone.                                  |
| `CATALOG_CATEGORY_NOT_FOUND`           | `not-found`           | The category is gone (the form also checks it first). |
| `CATALOG_CATEGORY_IN_USE`              | `failed-precondition` | A category still holds services.                      |

## Where it lives

- **Domain:** `catalog-edit.system.ts` (the decisions), `edit-catalog.pipeline.ts`
  (one transaction: read every service and category, decide, write),
  `catalog.error.ts`, `catalog-action.data.ts`, `catalog-call.data.ts`.
- **Server:** `editCatalog` in `booking-and-team.endpoints.ts`, decoded by
  `wire/catalog.wire.ts`, App Check standard, read-as closed.
- **Web:** `libs/features/admin/services` (page, service sheet, category
  sheet, store, presenter). It reads every service, archived ones included,
  through `CATALOG_EDITOR_READ_PORTS.observeEveryService`, and categories
  through `CATALOG_PORTS`.
- **Showcase:** `/screens/services`, with saves run through the same
  pipeline over the in-memory shop.

## Not in this change

Each is a follow-up of its own:

- **Cover photos** for a service (the `coverMedia*` fields), which need the
  staged-upload flow the programs page uses.
- **Variants** (`variants[]`) and their per-barber overrides.
- **Bundles and add-ons:** `compositionKind`, `bundleServiceIds`,
  `upsellOnly`, `conflictsWith`. The editor writes single services only and
  leaves these as stored.
- **Shop scoping** (`locationIds`) for a tenant with more than one shop.
- **The booking policy** (`settings/bookingPolicy`).
