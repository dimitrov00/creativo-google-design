# Browser

`@creativo/infrastructure/browser` — the browser's clock, timers, ID generation, push notifications, image resizing, storage and sharing, for the web app only (`scope:shared`, `type:infrastructure`).

[Browser storage](src/storage/README.md) covers the booking draft, the analytics cache and their lifetimes.

## The file hand-off

`shareOrDownloadFile(name, blob)` is the app's one way to give a person a
file (staff analytics v2, «Export (PR 7)»):

- the device's share sheet when `navigator.share` exists and
  `navigator.canShare({ files })` admits the file — `SHARED`, or
  `CANCELLED` when the person closes the sheet (`AbortError`);
- an `<a download>` everywhere else, and after any other refusal of the
  sheet (a lost user activation, a type the platform will not share) —
  `DOWNLOADED`.

Call it from the click handler before any `await`, so the share sheet still
has the tap's user activation. It has no port and no token: a browser
download has no domain meaning. Its callers today: the «Анализи» CSV export,
the client card's «Изтегли данните» JSON and a visit's `.ics`.
