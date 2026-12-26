# Browser storage

Import storage adapters from `@creativo/infrastructure/browser`. Each adapter implements one `@creativo/domains/<owner>/ports` bundle. The booking
wizard provides its draft locally. The app root provides the analytics cache
because sign-out clears it across routes.

| Adapter                             | Bundle                | Store            | What it keeps                                                                                                      |
| ----------------------------------- | --------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `sessionStorageBookingDraftPorts()` | `BookingDraftPorts`   | `sessionStorage` | the `/book` flow's draft, under a versioned key, cleared when the tab closes                                       |
| `localStorageAnalyticsCachePorts()` | `AnalyticsCachePorts` | `localStorage`   | the «Анализи» screen's last reports per account and request, without seat rows; cleared on sign-out and on refusal |

A failure of the store (`QuotaExceededError`, a disabled storage) is a
`RepositoryError` whose `reason` is the browser's own message
(`storageReason`), never a thrown exception.
