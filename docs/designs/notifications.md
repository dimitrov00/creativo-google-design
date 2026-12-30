# Notifications — who is told, on which channel, and where a tap leads

Status: built in `feat(notifications)`. Owner setup before production: the
three push values and the notice email sender (§7).

## 1. The job

A booking concerns three people: the client, the barber whose chair it is,
and whoever made the change. The person who acted already knows. Everyone
else it concerns hears about it once, in the inbox, on their phone (Web Push)
and, for a client's own visit, by email. A tap goes straight to the visit.

- **A client** is told about their visit when somebody else booked it, moved
  it or cancelled it, and once more the day before it.
- **A barber** is told when somebody else puts a visit on their chair, moves
  one, takes one off it or cancels one. A barber who books their own chair
  hears nothing; a receptionist, the owner or another barber booking for them
  is "somebody else".

Nothing is said about a visit that has already started: a correction of
yesterday's record is bookkeeping, not news.

## 2. What happens, and who hears it

One pure decision (`AppointmentNoticeSystem.notices`) reads the appointment's
two sides (before and after a write), the account that acted and the
accounts linked to the barbers on it. `live` is `PENDING` or `CONFIRMED`.

| Change                                       | The barber(s)                               | The client (`ownerUserId`) |
| -------------------------------------------- | ------------------------------------------- | -------------------------- |
| A live visit appears                         | every barber on it: `CHAIR_BOOKED`          | `APPOINTMENT_BOOKED`       |
| A live visit moves (day or start)            | every barber who stays on it: `CHAIR_MOVED` | `APPOINTMENT_CHANGED`      |
| A barber is added to a live visit            | the added barber: `CHAIR_BOOKED`            | `APPOINTMENT_CHANGED`      |
| A barber is taken off a live visit           | the removed barber: `CHAIR_RELEASED`        | (the same `CHANGED`)       |
| A live visit is cancelled                    | every barber on it: `CHAIR_CANCELLED`       | `APPOINTMENT_CANCELLED`    |
| Arrival, completion, no-show, tips, notes, … | nobody                                      | nobody                     |

Then three filters, in this order:

1. **The actor is never told.** The account that acted
   (`Actor.apparentUserId` of the write's audit row: the target for an
   impersonator) is removed from the recipients.
2. **Only what is ahead.** A notice about a visit's new place needs its new
   start ahead of now; one about a place it left (a cancellation, a release)
   needs the old start ahead of now. Instants compare as `UtcEpochMs`
   (Law 7.3: an elapsed-time rule on stamps).
3. **Only accounts.** A barber with no linked account, or a visit with no
   client account (a walk-in), has nobody to tell.

An actor the server cannot name (an operation with no audit row, or a write
that sent no operation id) still lets the barbers be told. The client is not
told, because the client may have been the actor.

The client hears about their own bookings only from the shop's side. A visit
they booked, moved or cancelled themselves gets no notice: the screen in
their hand already said it.

## 3. The reminder

One reminder per visit, for the client, `APPOINTMENT_REMINDER`. It goes out
**an hour before the free-cancellation window closes, and never less than a
day ahead**:

```
lead = max(24 h, agreedCancellationWindowHours) + 1 h
```

With the default 24-hour window, that is 25 hours before the visit, at about
the hour of the visit the day before. Visits sit inside opening hours, so
this time almost never wakes anyone. The client can still move or cancel for
free when it arrives, which frees the chair early enough for the waitlist to
offer it.

- `reminderDueUtcMs` is the appointment start minus the lead. A new
  booking saves its own cancellation window. Moving a booking preserves
  that window and recalculates the reminder against the new start.
- **The sweep** (`sweepReminders`, every 15 minutes) holds a cursor,
  `backfillJobs/appointmentReminders.remindedThroughUtcMs`. Each run reads
  one page of confirmed visits with a reminder due in `(cursor, now]`,
  ordered by the indexed due instant. It creates one notification per visit
  under the deterministic id `hash('reminder' + appointmentId + utcEpochMs)`
  and moves the cursor in one transaction. A full page of 200 visits
  records the last due instant and appointment id. The next page resumes
  strictly after that pair, even if the last visit moved or was deleted.
  A short page clears the id and finishes the entire instant.
- Bookings made after their own reminder was due and visits that have
  already started are skipped.
- A visit moved later gets a new reminder at its new time, under a new id. A
  visit moved earlier past the cursor gets none.
- A cancelled visit drops out of the query.
- Only visits with a client account are reminded. Reminding a walk-in's
  contact email is a separate decision (§9).

## 4. The channels

Every notice is written once, as the inbox document
`users/{uid}/notifications/{id}`. The two deliveries ride its creation:
`deliverNotice` fires on `onDocumentCreated`, so one writer serves all three
channels. Joining the waitlist alerts eligible linked barbers. A matched
client gets a five-minute hold from issuance. The server verifies the
deadline during booking, even if the notification arrived late.

| Topic                                                                 | Inbox | Push | Email         |
| --------------------------------------------------------------------- | ----- | ---- | ------------- |
| `APPOINTMENT_REMINDER` / `_BOOKED` / `_CHANGED` / `_CANCELLED`        | ✓     | ✓    | ✓ (Bulgarian) |
| `CHAIR_BOOKED` / `_MOVED` / `_CANCELLED` / `_RELEASED`                | ✓     | ✓    | —             |
| `WAITLIST_JOINED`, `WAITLIST_MATCH`, `REWARD_GRANTED`, `ANNOUNCEMENT` | ✓     | ✓    | —             |

- **Inbox:** the existing page, `/account/notifications`, for clients and
  staff alike.
- **Web Push**, the standard protocol: a VAPID-signed (RFC 8292),
  `aes128gcm`-encrypted (RFC 8291) POST to the subscription's endpoint,
  implemented on `node:crypto` and tested against RFC 8291's own example.
  This needs no new dependency, and no Firebase Cloud Messaging (FCM) would
  need a second service worker beside Angular's).
  - Angular's service worker (`ngsw-worker.js`) shows the notification and
    handles the tap: the payload's `onActionClick.default` is
    `navigateLastFocusedOrOpen` to the notice's link. An open app is
    focused and navigated; a closed one opens there.
  - A notification's `tag` is its id, so a redelivery replaces rather than
    repeats it.
  - For a timed waitlist offer the sender subtracts delivery delay from the
    five-minute hold and rounds down to whole seconds. A device is skipped
    when no whole second remains. The claim still runs against the live
    hold. A stale lock-screen notification cannot extend the window.
  - A subscription the push service has forgotten (404 or 410) is deleted.
- **Email**, for a client's own visit only, from **a separate Postmark
  server and token** (`NOTICE_POSTMARK_TOKEN`, `NOTICE_EMAIL_FROM`). The
  owner rule keeps the sign-in code's sender for codes alone. Without them,
  email is off and the run logs that. A failed subscription read still
  permits appointment email delivery. The failure is reported after that
  attempt so operators can investigate it without repeating a send.
- Delivery does not retry (`retry: false`). A push that went out must not go
  out twice, and the inbox keeps the notice whatever happens to delivery.

**No personal data leaves the shop.** A notice carries facts: the visit, its
day and time, the barber's id, how it was placed. It never carries a name. A
phone's lock screen and a counter tablet's notification shade read «Нов час ·
вт, 17 дек · 14:00» and never a client's name. The design research rejected
OS notifications for "who's next" on a shared counter device for exactly
that leak (`docs/design-research/staff-schedule-uiux-design.md` §4.2). A
client's erasure leaves nothing of them in a barber's inbox.

## 5. The device

`/account/notifications` gains a section above the list, **This device**,
holding one switch, «Известия на това устройство». The page and the switch
serve clients and staff alike. A subscription is a device's, so a barber
with a phone and a counter tablet decides for each.

| What the device can do                                              | What the section shows                                                                    |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| An iPhone or iPad in Safari, not installed to the Home Screen       | The switch off and disabled, and a footer: add Creativo to the Home Screen to get notices |
| The browser has blocked notifications                               | The switch off and disabled, and a footer saying where to allow them                      |
| Can subscribe                                                       | The switch. Turning it on asks the browser for permission, then saves the subscription    |
| No service worker or Push API, or push is off (no public VAPID key) | No section at all: there is nothing this device could turn on                             |

The switch stands in every case it can be shown, so a device that cannot
subscribe yet still says why, in the same place it would be turned on. Push
is off while `environment.push.vapidPublicKey` is `''` (the owner's
configuration, §7), as App Check is off while its site key is.

The subscription is stored under
`users/{uid}/pushDevices/{hash(endpoint)}` (`PushDevice`), holding
`pushEndpoint`, `pushP256dh`, `pushAuth`, `pushLocale` (`bg` or `en`, the
app's language when it subscribed) and `subscribedAtUtcMs`. Only its owner may read, write
or delete it. Rules check each field, and no one else can list it. A
subscription is deleted when the user turns the switch off, signs out on that
device, or is erased, and also when the push service answers 404 or 410. A
session that ends without a sign-out leaves its record until the push
service answers 410 for it. The export withholds `pushEndpoint` and
`pushAuth`: both are bearer capabilities for the device, not facts about
the person.

## 6. Where a tap leads

One table, `NoticeLink.of(payload)` (a component), serves the inbox row
(web) and the push notification (server):

| Topic             | Link                                                                      |
| ----------------- | ------------------------------------------------------------------------- |
| `APPOINTMENT_*`   | `/account/appointments?visit=<appointmentId>`: the visit's sheet opens    |
| `CHAIR_*`         | `/staff/schedule?day=<localDate>&barber=<barberId>&visit=<appointmentId>` |
| `WAITLIST_JOINED` | `/staff/schedule?day=<localDate>&barber=<barberId>`                       |
| `WAITLIST_MATCH`  | `/book?waitlist=<requestId>&day=<localDate>`                              |
| `REWARD_GRANTED`  | `/account`                                                                |
| `ANNOUNCEMENT`    | none                                                                      |

### The schedule spotlight

A link with `?visit=` lands on the visit's day, scoped to the chair the
notice was about, and **spotlights** it:

- The spotlit visit (its block in a grid view, its card in the agenda) wears
  the focus ring: the accent, 2 px, offset 2 px, with a soft halo. It rises
  above its neighbours. **Every other visit, gap and block recedes**: in a
  grid to the paint the editor gives the blocks it isn't editing, in the
  agenda by fading the cards back. The chrome, the hours and the now-line
  stay as they are.
- The schedule scrolls so the visit sits a third of the way down. In a grid
  this is the frame, sideways too where chairs are columns; in the agenda it
  is the window, below the pinned chrome. It takes keyboard focus, so Enter
  opens it and a screen reader reads it.
- **The spotlight dismisses on the next tap anywhere, or on Escape.** A
  scroll is not a tap, so the reader can look around the spotlit visit. The
  tap is not swallowed: tapping another visit dismisses the spotlight and
  opens that visit. The spotlight emphasises; it never traps. Tapping the
  spotlit visit opens its sheet. Changing day, view or chair also ends it.
- The status filter never hides the spotlit visit. A cancelled visit the
  filter would hide is drawn while it is spotlit and disappears again when
  the spotlight ends (`ScheduleFilterSystem.shown(rows, hidden, keepId)`).
- `?visit=` is read once. The store consumes it and the URL drops it, so a
  reload does not spotlight again.
- Under reduced motion the ring appears without the lift, and the others dim
  without a fade.

## 7. Owner setup (configuration, never code)

The steps live in `docs/production-deploy.md` («Notices: push and e-mail»).
In short:

1. **Generate a VAPID key pair once** (P-256, base64url). The public key is
   87 characters, the private one 43.
2. **Web:** put the public key in the environment file
   (`push.vapidPublicKey`). While it is `''`, push is off and the device
   section is hidden.
3. **Functions:** four secrets bound to `deliverNotice`.
   - `PUSH_VAPID_PRIVATE_KEY`: the private key. The public key is derived
     from it, so it cannot drift from the web's.
   - `APP_ORIGIN`: the app's `https://` origin. It roots every link in an
     e-mail and is the VAPID subject push services contact.
   - `NOTICE_POSTMARK_TOKEN` and `NOTICE_EMAIL_FROM`: a Postmark server for
     notices (not the sign-in one) and its sender.
4. Any of them set to `off` (or left empty) turns its channel off: push
   without the private key, e-mail without the token, the sender or the
   origin. The in-app inbox never depends on them.

## 8. Decisions

- **The actor comes from the audit row** (`auditOperationId ==
appointment.writeOperationId`), which is written in the same commit as the
  appointment. Copying a `writtenByUserId` onto the appointment would add a
  user id to every visit that erasure would have to chase.
- **A trigger, not the callables.** A booking can change through eight
  callables, and each would have to remember to plan its notices; the
  trigger sees every change of every one. It is idempotent: a notice's id is
  `hash(eventId + recipient + topic)`, so a redelivery meets its own
  documents (`ALREADY_EXISTS`) and stops.
- **No personal data in a notice** (§4).
- **Push words are written on the server**
  (`apps/functions/src/adapters/notice-message.words.ts`) in the language the
  device subscribed in, beside the inbox's i18n. A spec pins both languages.
- **Barbers only, among staff.** Telling the owner or the desk about every
  online booking would drown the one notice a barber needs; a preference for
  it is §9.

## 9. Not in this change

- Per-topic preferences (mute a kind of notice, quiet hours). The device
  switch is the only control.
- A reminder by email or SMS to a walk-in's contact.
- A second reminder on the day of the visit.
- Telling the client that staff confirmed a `PENDING` request: with
  auto-confirm on, which is the default, there is no such step.
- Marking a notice read when its push is tapped. The inbox marks everything
  read when it opens.
- Bounce and complaint webhooks for the notice sender.
