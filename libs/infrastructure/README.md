# Web infrastructure

Start with the responsibility. All public imports use `@creativo/infrastructure/` followed by the entry below. There is no root barrel. Feature code normally needs a token, a formatter or a browser capability. The app binds implementations in [its configuration](../../apps/web/src/app/app.config.ts) and [provider lists](../../apps/web/src/app/providers).

| Entry                      | Responsibility                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `browser`                  | Clock, identifiers, timers, push, sharing, image preparation and local or session storage |
| `ports`                    | Angular injection tokens grouped by the domain that owns the port type                    |
| `ports/providers`          | Lazy binding, flags and shared catalog memo wiring                                        |
| `diagnostics`              | Client error reporting, the Angular error handler and release metadata                    |
| `diagnostics/csp-baseline` | Content Security Policy constants that the Node verifier can load without Angular         |
| `data-access`              | Retry behavior and shared loyalty catalog reads                                           |
| `firebase/app`             | Initialize Firebase, configure App Check and declare emulator addresses                   |
| `firebase/auth`            | Auth provider, session, OTP and impersonation                                             |
| `firebase/auth/emulator`   | Sign-in hook used by browser tests against the local Auth emulator                        |
| `firebase/functions`       | Functions provider, transport and answer decoding                                         |
| `firebase/firestore`       | Firestore token and loader for document adapters grouped by domain                        |
| `firebase/storage`         | Loader for file adapters and their provider                                               |
| `callables`                | Typed operations built on the gateway, independent of the Firebase SDK                    |
| `callables/loyalty`        | Streak publishing, loaded with its scheduling dependency on demand                        |
| `i18n`                     | Pure locale selection, relative time and plural formatting                                |
| `i18n/angular`             | Translation loading, providers, active language and translated failures                   |
| `i18n/testing`             | English and Bulgarian catalogs for specs only                                             |

## Import by use

```ts
import {
  CLOCK_PORTS,
  APPOINTMENT_PHOTO_PORTS,
} from '@creativo/infrastructure/ports';
import { relativeTime } from '@creativo/infrastructure/i18n';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { ShopZoneService } from '@creativo/features/shop-time';
import { bookingStatusWords } from '@creativo/features/wording';
```

`@creativo/domains/<owner>/ports` defines the function types. Shop-local time and shared display words live with features. Visit-list words are private to the visit browser. Use the pure i18n entry and pure wording helpers from presenters. Angular services stay in the component or store.

## Loading and ownership

Auth and Functions are needed at startup. [The data scope](../../apps/web/src/app/providers/firebase-data.scope.ts) loads Firestore, Storage, loyalty publishing and photo coordination in parallel when first used. Importing the data loaders does not fetch the data SDKs. The booking wizard binds its session draft locally so only the booking route loads the decoder.

For a visit photo, Firestore reads and writes the document. Storage uploads and removes the object. The [web binding](../../apps/web/src/app/providers/appointment-photos.binding.ts) exposes the coordinated operation to features. The [customer pipeline](../domains/src/customers/pipelines/delete-visit-photo.pipeline.ts) removes the document first and deletes an object only when that photo owns it. A shared gallery image survives deletion of a visit reference.

Check boundaries with `pnpm nx run verify-tools:layering` and `pnpm nx test verify-tools`. Use `pnpm run verify:bundle` for startup and route sizes, and `pnpm run test:emulator` for data access and rules.
