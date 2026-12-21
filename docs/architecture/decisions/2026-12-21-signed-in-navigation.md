# Signed in, the tab bar is the navigation (2026-12-21)

> **Status: RULED by the owner on 2026-12-21**, who took every
> recommendation on the navigation board and added one amendment: the
> content editor keeps a client's tabs. It reverses decision 1 of the
> [tab bar](./2026-12-14-tab-bar.md) ruling, "wider screens keep the header
> and the schedule's own bars", and replaces the account menu for anyone
> signed in.

## The problem

Signed-in pages showed the logo bar at the top and the tab bar at the bottom.
The logo bar's menu listed the same places as the tabs, so a person could
reach Начало, Часове or График two ways, and on a wide screen the tabs were
missing altogether. The shop's pages (Програми, Услуги, Екип, Лоялност) had
no fixed home: they sat in a menu behind the face, with the site's own
sections mixed in.

## Decisions

| #   | Question                                  | Ruling                                                                                                                                                                                                                                                                                                     |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a   | A tab for managing the shop?              | No. What a person may manage depends on their rights, not on a role, and a tab would show for some and not others. The shop's pages are a section, «Салонът», on Профил, listing exactly the pages the person's rights open.                                                                               |
| b   | Is the third tab Profile, a menu or more? | Profile. It holds three sections under the person: «Моите» (their own rows, booking among them for whoever works the book, and the inbox), «Салонът» (only when there is something to manage) and «Сайтът» (the public pages). Sign-out is last. It never lists a place that is one of the person's tabs.  |
| c   | Is there still a menu over a page?        | Not for anyone signed in. Public pages keep the logo bar. A visitor gets the ☰ menu, with the account rows locked behind sign-in. A signed-in person gets their face and «Моят акаунт» instead, which leads to their home.                                                                                |
| d   | Where does the tab bar stand?             | On every signed-in page, at every width. The shop's pages light Профил and carry a back to it. The schedule loses its account face and its chart button: «Анализи» is a tab and carries the decisions count. The client's «Часове» and the inbox go back to Профил when they are not the person's own tab. |
| e   | Which tabs does the content editor get?   | A client's: **Начало · Часове · Профил**. The content editor is almost always a client of the shop too and books through the app. Програми and Услуги sit in «Салонът». Their home stays `/admin/programs`, shown under Профил with a back.                                                                |

## How it is built

- The logo bar (`cr-site-header`) appears only on public pages. Every
  signed-in page leads with its own large title (`ui-sheet-headline`), and a
  child page puts its back in `ui-sheet-header uiPage`.
- `cr-site-menu` is the visitor's menu only. `cr-account-menu` and its entry
  point `@creativo/features/shared/shell/account-menu` are deleted.
- The Profile tab (`lib-profile-menu`) draws its rows from `MENU_ROWS` via
  `menuRowsVm`. On Profile, `sections` is `null`, so it shows no anchors into
  the landing page, and a client gets no booking row because Начало holds it.
- `AppTabs` no longer reads the phone width. The bar floats at every width,
  and `--cr-tab-bar-inset` is set wherever it is drawn. A page's bottom bar
  stands on `--cr-bar-floor` (`apps/web/src/styles.css`): the tab bar's top
  edge, or the safe area where there is no bar.
- Every route under Профил carries `data: { tab: AppTab.Profile }`:
  `admin/programs`, `admin/services`, `admin/team/**`,
  `admin/loyalty/rhythm`, `support` and `staff/profile`.
- `apps/web/e2e/no-dead-ends.spec.ts` holds the ways out. A public page
  leads home through the face, a tab page carries the tab bar, and every
  other signed-in page carries a back.

## What this changes

- The 2026-12-14 ruling still stands for which tabs each person has and for
  booking never being a tab. Its decision 1 now applies at every width.
- Its decision 6 moves entirely to the tab: the count is on «Анализи».
- The «Ways out» and «A phone has tabs» rules in the
  [styling conventions](../../styling-conventions.md) are rewritten to match.

## Not decided here

A sidebar for very wide screens (iPad's sidebar-adaptable tab view), and a
tab bar element in `libs/ui`.
