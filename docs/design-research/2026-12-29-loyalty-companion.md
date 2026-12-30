# Pip and the Rhythm razor

29 December 2026 · [Implementation tracker](2026-12-27-implementation.md)

## Client experience

Redesigned on 30 December. The owner asked for the whole page again, with a companion like the one in Claude Code and the choice of keeping Pip or not. He stays, redrawn. This replaces the centred portrait, its guide sheet and the motion switch from 29 December.

[Open Loyalty](http://localhost:4201/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light#/account/loyalty). The page answers one question first: what do my points get me.

1. **Balance and Pip.** The exact balance stands on the left. [Pip](../../libs/ui/extensions/loyalty/companion/companion.ts) leans over the panel under it, and the panel carries one line, such as «Още 142 т. до „Оформяне на брада“», with a bar when there is a distance to measure. A tap makes him hop and brings the next line. The panel keeps the height of its tallest line, so nothing below it moves. The line is announced only after a tap.
2. **Tier progress**, held coupons and rewards to exchange, each only when there is something to show.
3. **Rhythm** drawn as its last five periods and the open one, with «Подробности» for the rules and history.
4. **Achievements**, the three medals closest to a level.
5. **How points and coupons work**, two quiet rows. The coupon row says when there are none.

The [cue system](../../libs/domains/src/loyalty/systems/companion-cue.system.ts) decides what Pip says and in which order: a coupon, points or rhythm about to run out, a rhythm that can be restored, a reward within reach, the nearest reward, the nearest medal, what the next visit pays, and the total earned when nothing else applies. The [presenter](../../libs/features/customer-home/src/lib/client-loyalty/companion-cue.presenter.ts) words it. With Pip off, or when his look does not load, the most pressing line stays without him.

The look is grooming and gives nothing away: future looks, their thresholds and a countdown are absent from the screen, its labels and the client response. On the page Pip is the only large orange object.

On Mobbin, [Commons](https://mobbin.com/screens/57dae259-2ba4-4185-9517-773bfb8dbf16?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) puts the balance beside a small illustration over a bar to the next reward. [Me+](https://mobbin.com/screens/0cdeb663-a2b8-421b-8f91-9923ec5776e5?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) stands a small character on the edge of a card. [sweetgreen](https://mobbin.com/screens/1b0896d0-cd31-43ca-89ea-0bb3c0889d1b?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) keeps the explanation in one quiet row.

### Progress bar

The owner found the bar's dark outline odd. [`ui-gauge`](../../libs/ui/components/status/gauges/gauge.css) now draws a flat, lighter track with round outer ends and no outline everywhere it draws a bar, as Apple's [progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) and [Apple Fitness](https://mobbin.com/screens/385c1711-6119-4b91-8ec2-50851648825a?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) do.

**The fill stops straight** (owner, 30 December). Apple's own pictures of the macOS and watchOS progress bars and of the [gauge](https://developer.apple.com/design/human-interface-guidelines/gauges) round that inner end, so this is the owner's choice and not a rule of the guidelines. `ui-progress-view`'s thin bar follows it.

A meter that has begun shows at least as much fill as the bar is thick, and one short of full leaves as much track. The outline returns with the system's Increase Contrast setting. Each bar in the product has its reading written beside it, so the soft track carries no fact alone. Stamp slots and level nodes keep their rings.

## Shop Admin

[Open the shop settings](http://localhost:4201/frame?persona=owner&permissions=default&data=lived-in&lang=bg&theme=light#/admin/loyalty/rhythm) and choose **Пип** near the bottom. The editor uses a large sheet, shared number fields and a single Save action for a changed draft. Closing a changed draft offers to keep editing or discard it. An unsuccessful save keeps the draft. A conflicting save asks the Admin to reload.

- **By points** uses all points ever earned, including points already spent. The first look starts at zero. Each of the four other starting values must be a whole number above the previous one, up to 1,000,000. A change can affect the current look in either direction at the next read.
- **Fixed** shows a selected look to everyone with an eligible loyalty pass.
- **Off** hides the portrait and Home greeting. Both Fixed and Off retain the last saved thresholds.

| Starting points by default | Look      | Home gesture      |
| -------------------------: | --------- | ----------------- |
|                          0 | Sleepy    | Slow nod          |
|                          1 | Bedhead   | Curious tilt      |
|                        100 | Fresh cut | Hop               |
|                        500 | Moustache | Side-to-side turn |
|                      1,000 | Crowned   | Bow               |

The [companion system](../../libs/domains/src/loyalty/systems/companion.system.ts) uses `lifetimeEarned`. The Showcase client has 608 earned and 358 available. To test, set the crown threshold to 608, save and open Loyalty in the **same browser tab**. Showcase keeps its simulated shop journal in the tab. Pip wears the crown. Return to the editor and restore 1,000.

The [settings pipeline](../../libs/domains/src/loyalty/pipelines/manage-companion.pipeline.ts) checks the authenticated staff role and current staff record. Only shop Admins can inspect and publish. Support and read-as sessions cannot manage Pip. A publish writes the current policy and an immutable revision with author and time in one transaction. A client read verifies ownership of the linked account and returns only the current style or a hidden state. A failed decorative read leaves the points balance usable. Pip never writes an account, reward or coupon. Already-open screens pick up changes when they next request the look.

## Motion and controls

Pip is a [live drawing](../../libs/ui/extensions/loyalty/companion/companion.ts) in one colour with white marks. Only his hair changes between looks. He rises once, blinks twice and rests within five seconds. After that he moves only when a person does something: his eyes follow the pointer or the scroll and a tap makes him hop. Nothing loops, so there is no pause control. With reduced motion he stays still and still changes his face on a tap. [The Companion page](http://localhost:4201/controls/companion) shows the looks and the list form used in Admin.

[Open Home](http://localhost:4201/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light#/account) in a fresh tab. The [greeting](../../libs/features/customer-home/src/lib/client-account/home-peek.ts) appears briefly behind the Home tab once per client per browser tab. The tab session remembers a seen flag keyed by customer ID. If storage is unavailable, the current page keeps that flag in memory. The greeting adds no tab, pointer target or focus stop. Interaction, scrolling, an overlay or leaving the page interrupts it. Reduced motion suppresses it. A late greeting is dropped.

## Verification of the redesign · 30 December

- Every unit test, typecheck, template check and lint passed across the workspace, with the layering, catalogue and style checks. Both production builds passed.
- The Loyalty route builds 1.189 MB against its 1.22 MB ceiling. The guide sheet loads when the page is idle or on the first tap.
- Chromium scenarios passed for the page, Home, Pip's policy and Rhythm at 320, 389, 768 and 1280 px, with text at 200%, in both themes and languages and with reduced motion. The axe pass over the Showcase found no violations.
- Not run: the web app's browser suite against the emulators, a screen reader and a physical phone.

## Verification of the 29 December version

These checks and the design replays below describe the version before the redesign.

- 14,266 tests passed across domains, Functions, Firebase Functions, customer Home, loyalty management, UI loyalty, UI foundations, i18n and Showcase. Project type checks, both Angular template checks, architecture layering, stylesheet lint, generated design system references and the 1,089 registered icon usages passed. Lint completed with warnings, including a dynamic lookup on the validated five-value style table in `companion-look.ts`.
- 793 Firebase emulator tests passed, including the [concurrent publication and client read test](../../apps/functions/src/integration/companion.integration.spec.ts). One writer received a version conflict and the client's stored account was unchanged. Local port 8080 was occupied. The first isolated run found Storage rules tests using a fixed port. The successful run used temporary loopback ports for Firestore, Auth and Storage, including both rules test helpers. Those helpers were restored.
- 31 distinct Chromium checks passed in [Home and Loyalty](../../apps/showcase/e2e/client-home.spec.ts), [the greeting](../../apps/showcase/e2e/pip-home.spec.ts), [Admin and client changes](../../apps/showcase/e2e/pip-policy.spec.ts), [keyboard navigation](../../apps/showcase/e2e/rhythm-focus.spec.ts) and the two Pass card accessibility scans. Coverage includes each gesture, touch interruption, focus, reduced motion, pausing across reloads, invalid and saved thresholds, Fixed, Off, restoring By points and keeping or discarding a draft. Verified a 1,000,000-point threshold in an English dark-mode editor and a 1,234,567-point balance at 320 px with 200% text. The development server logged the existing skipped view transitions under reduced motion.
- The first visual review found empty Admin thumbnails and an offscreen Save button with doubled text. The portrait now fills its allocated width in a list row. The sheet uses one dock action. The checks measure all five previews and the Save button’s viewport position.
- Web and Functions builds passed. The first web build put Appointments 649 bytes over budget. Separating request validation from the shared response decoder brought that route to 1,369,568 bytes against a 1,370,000-byte limit. Admin Loyalty is 1,398,858 bytes against 1,400,000. No route limit was changed.
- These local reviews used synthetic data. Physical iOS Safari and VoiceOver remain unverified.

## Design check

All replays use local Showcase personas with default permissions, lived-in Bulgarian data and no signed-in Firebase account. The reports record no real roles. Each replay uses the shared phone and desktop checks in light and dark mode. Paths below are relative to `dist/design-check/`.

1. The first client replay failed at step 5 on both sizes in both themes. The script tried to toggle the switch in the pinned Reduce Motion pass. The guide intentionally omits that control under Reduce Motion. The normal-motion recording showed both toggles, and the [browser test](../../apps/showcase/e2e/client-home.spec.ts) confirmed pause, reload, resume and system preference changes. At 4× CPU slowdown, the 95th percentile frame time warned at 16.8 ms on both sizes. No waivers were applied. Report folder `showcase-frame-persona-client-permissions-default-data-lived-in-lang-bg-acts-account-loyalty-20261229T101825Z`.
2. The [Admin replay](2026-12-29-admin-pip.steps.json) selected a fixed sleeping look and discarded the draft. It caught obscured focus on three phone controls and two desktop controls. At 4× slowdown it measured 74 ms and 78 ms opening the editor, 51 ms switching modes on phone and 67 ms and 65 ms discarding on phone and desktop. Both sizes warned at 16.8 ms and on two existing number-field targets. Desktop flagged the reading order from the main switch to the qualifier. No waivers were applied. Report folder `showcase-frame-persona-owner-permissions-default-data-lived-in-lang-bg-acts-admin-loyalty-rhythm-20261229T102120Z`. The editor now uses the design system’s staged rendering for its form and lists. Discard keeps rows intact through dismissal.
3. **R10 remains open.** The final Admin replay cleared the covered controls on phone and desktop. The [keyboard checks](../../apps/showcase/e2e/rhythm-focus.spec.ts) confirmed Tab and Shift+Tab reveal each of the five affected controls. The mode change cleared the frame limit. At 4× CPU slowdown the editor still exceeded 50 ms during opening (58 ms on phone, 59 ms on desktop) and in the wait after discard (65 ms on phone, 71 ms on desktop). The phone 95th percentile was 16.7 ms with 92 of 279 frames above 16.7 ms. The desktop 95th percentile was 16.8 ms with 76 of 271 above 16.7 ms. The two number-field target warnings and desktop reading-order warning remain. No waivers were applied. Report folder `showcase-frame-persona-owner-permissions-default-data-lived-in-lang-bg-acts-admin-loyalty-rhythm-20261229T102637Z`.

Reviewed the Markdown and JSON reports, phone and desktop screenshots and phone interaction videos. The [corrected client script](2026-12-29-client-loyalty-grid.steps.json) uses the controls common to both motion settings, opening and dismissing the current portrait, Rhythm, points, coupons and the first medal. The [short script](2026-12-29-client-companion.steps.json) covers the portrait alone. The website checks exercised these controls separately, including the switch. The corrected client design replay was not rerun. The third and last run under the repository limit went to the Admin screen, where the second run found focus and timing defects.

### Artwork restoration · 30 December

The rebuilt Showcase asset matches the earlier `pip-XXOZZDUR.svg` byte for byte. All 183 UI loyalty tests and 29 Chromium checks passed, including the five portraits, hidden milestones, the Home gestures, Admin choices, motion controls and reduced motion. Web and Showcase template checks and style lint passed. UI lint retained an unrelated regular expression warning in the coupon card spec.

The [portrait replay](2026-12-29-client-companion.steps.json) passed without failures or waivers in both themes on phone and desktop. At 4× CPU slowdown the 95th percentile warned at 16.8 ms on both sizes. Reviewed the screenshots, phone recording and both report formats under `dist/design-check/showcase-frame-persona-client-permissions-default-data-lived-in-lang-bg-acts-account-loyalty-20261230T092134Z/`. The Admin performance findings above remain open.
