# Every screen of the app, live, in the showcase (2026-12-15)

> **Status: RULED by the owner on 2026-12-15.** The owner asked for every page
> of the app to be on show in the showcase, held there the way an element is,
> in an iPhone frame, as each kind of person sees it, and with its data full,
> empty or otherwise.

## The problem

The showcase held every `libs/ui` element to a page, and a check failed when
one had none. Nothing did the same for the product's own pages. To see a
screen meant running the web app against the emulators, signed in as the
right person, with the right data in the right state. So nobody could look at
the whole app on a phone in one place, or check how a screen reads to a
barber and to an owner, or when the shop is new.

## Decisions

| #   | Question                                | Ruling                                                                                                                                                                                                                                                                                                                  |
| --- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A picture of each screen, or the app?   | The app. A phone holds the app itself: its own route table, guards, pages, tab bar and words. Taps move between screens as on a phone, and a guard that refuses a person sends them where it would in the app.                                                                                                          |
| 2   | Where does the route table live?        | In `libs/features/app/routes` (`@creativo/features/app/routes`, `scope:app`), with the guards and the Forbidden page. `apps/web` and the showcase import the same table. The tab bar moved into the shell (`@creativo/features/shared/shell/tab-bar`).                                                                  |
| 3   | What does the app read in the showcase? | A shop held in memory: every port token bound to the `@core/testing` doubles the specs use, over the fixtures, with the clock stopped at Monday 28 September 2026, 09:00 in Sofia. What the server would save is answered but not kept (writes that change the shop are a follow-up).                                   |
| 4   | What can be changed about a screen?     | Who is looking (Visitor, New sign-up, Client, Barber, Front desk, Content editor, Owner, Support), what the staff may do (default, everything, nothing), the data (lived-in, empty, loading, error), the language and the theme. Each choice reloads the phone, so every combination boots clean.                       |
| 5   | How is a screen held to the showcase?   | `apps/showcase/src/app/screens/screens.spec.ts`, in `showcase:test`. A page route with no screen fails by its path; a screen naming no route fails; each screen boots for every person it lists and lands on its own address, and draws each data state it lists. So a guard that refuses a listed person fails it too. |
| 6   | May the showcase import a feature?      | Yes: `scope:showcase` may depend on `scope:app` (it was `showcase, shared`). Only the «Screens» chapter does.                                                                                                                                                                                                           |
| 7   | May the showcase import test support?   | In `apps/showcase/src/app/screens/**` only (its `eslint.config.mjs`). The showcase is never deployed: `firebase.json` hosts the web app alone. The showcase's own pages never load the doubles; they open the phone at `/frame`, a second app the showcase boots in its place.                                          |
| 8   | Which phone?                            | An iPhone 16 Pro, 402 × 874 points, with its status bar and home indicator drawn around the app. Other devices come later.                                                                                                                                                                                              |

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
- The showcase's accessibility scan reads one screen page and leaves the phone
  out: the app inside is `apps/web/e2e/accessibility.spec.ts`'s to scan.

## Consequences

- A new page in the app needs its row in `screens.ts` before it can merge, as
  a new element needs its page.
- A change to any feature makes the showcase affected, so `showcase:test`
  and the showcase's scans run on more pull requests.
- The showcase build carries the app's lazy chunks; the web app's bundle is
  unchanged (the table only moved).

## Follow-ups

- Writes that change the shop (a booking, a cancel, an edit kept across
  screens).
- More states per screen: booking steps, open sheets, the visit editor.
- Other devices: a small iPhone, an iPad, a desktop.
