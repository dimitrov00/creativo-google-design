# A new service before it is published — a lifecycle on the service (2026-12-18)

> **Status: BUILT.** Follows #239 («Drafts and scheduled changes»,
> `docs/designs/catalogue-editor.md`), whose one stated limit was «A
> service not saved yet can't be drafted». Binds the owner rulings of
> 2026-12-17: drafts come with a start date, and every language's words are
> required before a save, a draft or a schedule.

## The question

A content manager wants to create a service without publishing it at once,
in one of two ways:

- **as a draft**: only the staff see it; it can be edited, then published,
  scheduled or thrown away;
- **with a launch day**: it is stored now and becomes bookable from that
  shop day; until then clients never see it.

#239 keys both its mechanisms on a service that already exists: the draft is
`serviceDrafts/{serviceId}` beside a published body, and a scheduled change is
the `scheduled*` slice on the service document. Neither has a place for a
service with no published body.

## The two models weighed

|                                               | A. A lifecycle tag on `services/{id}`                                                               | B. A draft record with no service                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Where a draft lives                           | `services/{id}`, `serviceStatus: 'DRAFT'`                                                           | `serviceDrafts/{id}`, with no `services/{id}`                                                            |
| Where a launch lives                          | `services/{id}`, `serviceStatus: 'UPCOMING'` + `launchLocalDate`                                    | Nowhere natural: a launch date on the draft record, and the fold must _create_ the service on the day    |
| Cover, variants and gallery before publishing | Yes: every act that needs a stored service works on it                                              | No: each of those acts needs `services/{id}`; the sheet stays a «new service» form until it is published |
| What keeps clients out                        | The public query already filters `serviceStatus == 'ACTIVE'`; the read rule hides the two tags      | The draft collection is staff-only already                                                               |
| Server booking                                | `PartyAdmissionSystem.bookableServices` already keeps `ACTIVE` only                                 | The service is absent until published                                                                    |
| Precedent                                     | A `DRAFT` barber (team onboarding D2–D3): same collection, staff-only read, public query on the tag | #239's draft of a change                                                                                 |

**Chosen: A.** The barber record set the precedent: a record being set up is
the record itself, in a staff-only state, and the public reads filter the
tag they already filter. Every reader of services the client sees — `/book`,
the home page's shelf, a barber's «Услуги и цени», the client's account —
reads `serviceStatus == 'ACTIVE'` today, so an unpublished service is kept
out by construction, not by a filter each of them has to remember. And a
manager can give a draft its photo and variants before anyone sees it, which
model B cannot.

## The shape

`serviceStatus` stays the service's one state machine; it gains two values,
and its state's own field moves into a lifecycle slice
(`ServiceLifecycle`, `service-lifecycle.data.ts`), as `BarberLifecycle` does:

| `serviceStatus` | Variant field     | Who reads it       | Bookable |
| --------------- | ----------------- | ------------------ | -------- |
| `DRAFT`         | —                 | catalogue staff    | no       |
| `UPCOMING`      | `launchLocalDate` | catalogue staff    | no       |
| `ACTIVE`        | —                 | everyone           | yes      |
| `ARCHIVED`      | —                 | everyone (history) | no       |

- `launchLocalDate` is a `LocalDate`, the first shop day the service is
  listed. It exists only on `UPCOMING`; every transition out of `UPCOMING`
  deletes it (`WriteOp.transition`), so the document is always exactly one
  variant (Law 6).
- Two separate tags (a `serviceListing` beside `serviceStatus`) were
  rejected: they would admit an archived draft, a state with no meaning.
- **A published service never goes back.** `DRAFT` and `UPCOMING` come only
  before the first publication: once a service is `ACTIVE`, clients may
  have booked it, and its changes are #239's draft and scheduled change.
  Equally, a draft is thrown away (its document deleted), never archived.

## The launch day

The launch must be after today on every shop's wall clock, the rule a
scheduled change already follows (`ServiceScheduleSystem.startsAfterToday`,
`CATALOG_SCHEDULE_NOT_AFTER_TODAY`): launching today is publishing now.

The nightly fold (`foldServiceChangesDaily`, 00:05 in the cron zone) also
launches every `UPCOMING` service whose day has come on **every** shop's
clock (`ServiceLaunchSystem.isDue`, the same rule as `isDue` for a change): it
writes `serviceStatus: 'ACTIVE'`, deletes `launchLocalDate`, stamps the run
and leaves one `CATALOG_SERVICE_CHANGED` row credited to the job.

Unlike a scheduled change, a launch is not projected at read time: the
listing waits for the fold. That is deliberate. A projected launch would
make every client read an `UPCOMING` service and hide it in the browser,
which puts an unannounced service, its name and its price, in every
client's hands a day early. The stored tag is what the read rule judges, so
it is the privacy boundary, one of the three reasons «Truth is a pattern
plus its departures» admits for a stored value. The cost is a few minutes
after midnight, and, with shops in more than one zone, the shops ahead wait
for the last one: a launch is never early anywhere.

## Access

```
match /services/{serviceId} {
  allow read: if resource.data.serviceStatus in ['ACTIVE', 'ARCHIVED']
    || isCatalogManager();
  allow write: if false;
}
```

Fail-closed: a tag nobody modelled is hidden too. The public query names
`serviceStatus == 'ACTIVE'`, which the engine proves against the rule; the
catalogue editor's unfiltered list is the catalogue staff's alone, the roles
that already read `serviceDrafts`. A barber and the front desk read only the
published catalogue, as clients do.

## What a new act may do

| Act                                                  | On `DRAFT`                      | On `UPCOMING`                   | On `ACTIVE` / `ARCHIVED`            |
| ---------------------------------------------------- | ------------------------------- | ------------------------------- | ----------------------------------- |
| `ADD_SERVICE` (born `ACTIVE`, `DRAFT` or `UPCOMING`) | —                               | —                               | —                                   |
| `CHANGE_SERVICE`                                     | saves the draft                 | saves, keeps the day            | as before                           |
| `LAUNCH_SERVICE` (now, or a day)                     | publishes or schedules          | publishes or moves the day      | `CATALOG_SERVICE_ALREADY_PUBLISHED` |
| `CANCEL_SERVICE_LAUNCH`                              | nothing (a replay)              | back to `DRAFT`                 | `CATALOG_SERVICE_ALREADY_PUBLISHED` |
| `DISCARD_SERVICE`                                    | deleted, cover with it          | deleted, cover with it          | `CATALOG_SERVICE_ALREADY_PUBLISHED` |
| `SET_SERVICE_STATUS` (archive/restore)               | `CATALOG_SERVICE_NOT_PUBLISHED` | `CATALOG_SERVICE_NOT_PUBLISHED` | as before                           |
| `SAVE_SERVICE_DRAFT`, `SCHEDULE_SERVICE_CHANGE`      | `CATALOG_SERVICE_NOT_PUBLISHED` | `CATALOG_SERVICE_NOT_PUBLISHED` | as before                           |
| Gallery: add a photo                                 | `CATALOG_SERVICE_NOT_PUBLISHED` | `CATALOG_SERVICE_NOT_PUBLISHED` | as before                           |

The gallery waits for publication because a gallery photo is a public copy
with its own consent machinery; a cover and variants live on the service
document and need nothing more.
