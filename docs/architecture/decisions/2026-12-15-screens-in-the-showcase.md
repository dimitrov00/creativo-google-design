# Every screen of the app, live, in the showcase (2026-12-15)

> **Status: RULED by the owner on 2026-12-15.** The owner asked for every page
> of the app to be on show in the showcase, held there the way an element is,
> in an iPhone frame, as each kind of person sees it, and with its data full,
> empty or otherwise. The same day the owner asked for saves that stick and
> for journeys (decisions 9–11), so the showcase can judge flows, not only
> opening states.

## The problem

The showcase held every `libs/ui` element to a page, and a check failed when
one had none. Nothing did the same for the product's own pages. To see a
screen meant running the web app against the emulators, signed in as the
right person, with the right data in the right state. So nobody could look at
the whole app on a phone in one place, or check how a screen reads to a
barber and to an owner, or when the shop is new.

## Decisions

| #   | Question                                | Ruling                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A picture of each screen, or the app?   | The app. A phone holds the app itself: its own route table, guards, pages, tab bar and words. Taps move between screens as on a phone, and a guard that refuses a person sends them where it would in the app.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | Where does the route table live?        | In `libs/features/app/routes` (`@creativo/features/app/routes`, `scope:app`), with the guards and the Forbidden page. `apps/web` and the showcase import the same table. The tab bar moved into the shell (`@creativo/features/shared/shell/tab-bar`).                                                                                                                                                                                                                                                                                                                                                                                              |
| 3   | What does the app read in the showcase? | A shop held in memory: every port token bound to the `@core/testing` doubles the specs use, over the fixtures moved to today (the real date in Sofia), with the clock stopped at 09:00; the specs read the fixtures' own day, Monday 28 September 2026. The lived-in shop is the fixtures' month over half a year of past, today's and tomorrow's book and the bookings the past leaves further ahead (`screens/world/shop-history.ts`), so a week, month or year reads against the one before it and the day ahead is mostly booked; the chairs the journeys book stay free, and the figures read that same shop. Its saves are kept (decision 9). |
| 4   | What can be changed about a screen?     | Who is looking (Visitor, New sign-up, Client, Barber, Front desk, Content editor, Owner, Support), what the staff may do (default, everything, nothing), the data (lived-in, empty, loading, error), the language and the theme. Each choice reloads the phone, so every combination boots clean.                                                                                                                                                                                                                                                                                                                                                   |
| 5   | How is a screen held to the showcase?   | `apps/showcase/src/app/screens/screens.spec.ts`, in `showcase:test`. A page route with no screen fails by its path; a screen naming no route fails; each screen boots for every person it lists and lands on its own address, and draws each data state it lists. So a guard that refuses a listed person fails it too.                                                                                                                                                                                                                                                                                                                             |
| 6   | May the showcase import a feature?      | Yes: `scope:showcase` may depend on `scope:app` (it was `showcase, shared`). Only the «Screens» chapter does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 7   | May the showcase import test support?   | In `apps/showcase/src/app/screens/**` only (its `eslint.config.mjs`). The showcase is never deployed: `firebase.json` hosts the web app alone. The showcase's own pages never load the doubles; they open the phone at `/frame`, a second app the showcase boots in its place.                                                                                                                                                                                                                                                                                                                                                                      |
| 8   | Which phone?                            | An iPhone 16 Pro, 402 × 874 points, with its status bar and home indicator drawn around the app. Other devices come later.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 9   | Who answers a save?                     | The server's own pipelines (`@core/pipelines`), run over the shop as documents (`memoryTxPorts` over a `MemoryStore`, as `scheduling.simulation.spec.ts` runs them), with the gates the callable edge puts in front of them. The busy days are rebuilt after each save, as the trigger would. A refusal is the server's.                                                                                                                                                                                                                                                                                                                            |
| 10  | How long is a save kept?                | For the browser tab: every save is an act in the tab's `sessionStorage`, per data state (lived-in, empty). A phone opens by replaying the tab's acts and hears the other phones' saves as they land. «Start over» forgets them all; closing the tab does too.                                                                                                                                                                                                                                                                                                                                                                                       |
| 11  | How is a flow shown?                    | As a journey (`screens/journeys.ts`): steps, each a screen as one person, opened after named acts (`screens/world/shop-acts.ts`) carried in the frame's address (`&acts=…`). A journey's phones keep their saves to themselves, so a journey always reads the same.                                                                                                                                                                                                                                                                                                                                                                                 |

## How it is built

- `apps/showcase/src/main.ts` boots the frame app on `/frame?persona=…&permissions=…&data=…&lang=…&theme=…#/route`
  and the showcase otherwise. The frame routes by hash, so a screen opens at
  its own address and a reload keeps it; the page's `<base href>` is set to
  the frame's own address so the router keeps the settings across
  navigations.
- `screens/world/` holds the people and the two shops (lived-in and empty);
  `screens/frame/frame-ports.ts` binds the ports, and turns every read into
  one that never answers (loading) or fails (error).
- `screens/screens.ts` is the registry: one row per page route, with the
  address it opens, who it is for (the first is the default) and the data
  states that apply. The showcase's routes, the «Screens» catalogue chapter
  and the sidebar are built from it.
- `/screens` shows every screen as a phone, loaded as it scrolls into view and
  two at a time. `/screens/<slug>` shows one, with its settings, who it is for
  and «Open on its own», which opens the frame alone (to try it in Safari or
  on a phone on the same network).
- `screens/world/shop-server.ts` holds `SHOP_SERVER`, one entry per callable
  of `@core/ports`: a handler that runs the callable's pipeline, or the reason
  the showcase does not perform it (signing in, uploads, exports, erasure and
  the like answer `PIPELINE_UNKNOWN`). The table is total, so a new callable
  does not compile until it is decided here.
- `screens/frame/frame-shop.ts` opens a phone's shop: the starting shop as a
  store, the acts before it replayed, the read ports' tables refilled after
  every act, and each read stream read again when the shop changed.
- `screens/world/shop-journal.ts` keeps the tab's acts; the screens pages
  show how many and offer «Start over».
- `/journeys` shows every journey as a row of phones; `/journeys/<slug>` one,
  larger. Its bar offers only the language and theme: the steps fix the rest.
- The showcase's accessibility scan reads one screen page and one journey
  page and leaves the phones out: the app inside is
  `apps/web/e2e/accessibility.spec.ts`'s to scan.

## Consequences

- A new page in the app needs its row in `screens.ts` before it can merge, as
  a new element needs its page.
- A change to any feature makes the showcase affected, so `showcase:test`
  and the showcase's scans run on more pull requests.
- A new callable needs its entry in `SHOP_SERVER`; a pipeline whose command
  changes breaks the showcase's handler at compile time, and a journey whose
  act it now refuses fails `screens.spec.ts` by the act's name.
- The showcase build carries the app's lazy chunks; the web app's bundle is
  unchanged (the table only moved).

## Follow-ups

- More states per screen: booking steps, open sheets, the visit editor.
- Other devices: a small iPhone, an iPad, a desktop.
