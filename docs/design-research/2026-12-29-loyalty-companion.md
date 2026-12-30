# Pip and the Rhythm razor

29 December 2026 · [Implementation tracker](2026-12-27-implementation.md)

## Client experience

[Open Loyalty](http://localhost:4201/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light#/account/loyalty). Pip sits above the exact available balance, with one identity row for the client and the lifetime total. Tapping Pip shows the current portrait, explains that it has no effect on rewards and offers a motion switch when the device allows animation. Closing the sheet restores focus. Future looks, milestones and a countdown are absent from the client screen, its accessible labels and the client response.

The points symbol uses `loyalty.points`. The adjacent info button opens the points guide. Rhythm uses the registered `loyalty.rhythm.active` razor, Achievements uses `loyalty.badge` and coupons use `promo.coupon`. The grid stacks on narrow screens. The [symbol registry](../../libs/ui/foundations/icons/manifest/icon-vocabulary.ts) owns the razor paths. The Home streak still links to Loyalty. The regular wallet pass keeps its existing layout.

On Mobbin, [foodpanda](https://mobbin.com/screens/b4d05a2d-e0c0-4d40-a330-9f9ed1610972?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) centers the illustration above the points symbol and balance. [Chick-fil-A](https://mobbin.com/screens/58aa43eb-8d26-4bbd-8e92-705103f07d6c?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) gives the available number a row of its own. These references informed the vertical layout. The [Pass card demo](http://localhost:4201/controls/pass-card) lets reviewers cycle the balance through 358, 999, 1,000, 12,345 and 1,234,567. Tap Pip in this developer demo to cycle looks independently.

## Shop Admin

[Open the shop settings](http://localhost:4201/frame?persona=owner&permissions=default&data=lived-in&lang=bg&theme=light#/admin/loyalty/rhythm) and choose **Пип** near the bottom. The editor uses a large sheet, shared number fields and a single Save action for a changed draft. Closing a changed draft offers to keep editing or discard it. An unsuccessful save keeps the draft. A conflicting save asks the Admin to reload.

- **By points** uses all points ever earned, including points already spent. The first look starts at zero. Each of the four other starting values must be a whole number above the previous one, up to 1,000,000. A change can affect the current look in either direction at the next read.
- **Fixed** shows a selected look to everyone with an eligible loyalty pass.
- **Off** hides the portrait and Home greeting. Both Fixed and Off retain the last saved thresholds. The client’s device still controls motion.

| Starting points by default | Look         | Home gesture      |
| -------------------------: | ------------ | ----------------- |
|                          0 | Sleepy       | Slow nod          |
|                          1 | Awake        | Curious tilt      |
|                        100 | Bow tie      | Hop               |
|                        500 | Gold glasses | Side-to-side turn |
|                      1,000 | Crown        | Bow               |

The [companion system](../../libs/domains/src/loyalty/systems/companion.system.ts) uses `lifetimeEarned`. The Showcase client has 608 earned and 358 available. To test, set the crown threshold to 608, save and open Loyalty in the **same browser tab**. Showcase keeps its simulated shop journal in the tab. Tap the portrait to verify the current look, then return to the editor and restore 1,000.

The [settings pipeline](../../libs/domains/src/loyalty/pipelines/manage-companion.pipeline.ts) checks the authenticated staff role and current staff record. Only shop Admins can inspect and publish. Support and read-as sessions cannot manage Pip. A publish writes the current policy and an immutable revision with author and time in one transaction. A client read verifies ownership of the linked account and returns only the current style or a hidden state. A failed decorative read leaves the points balance usable. Pip never writes an account, reward or coupon. Already-open screens pick up changes when they next request the look.

## Motion and controls

On 30 December the shop chose to bring back [Pip’s original artwork](../../libs/ui/extensions/loyalty/pass-card/pip.svg) across the pass, Home and Admin. [Pip](../../libs/ui/extensions/loyalty/pass-card/pass-companion.ts) uses twelve aligned cells for three bodies, five heads, a waving hand, two eyes and highlights. Sleepy has closed eyes, bubbles and a slow breath. The other expressions wave, blink, wink and glance around. Their gaze follows a pointer or a scroll while in view. The appearance settings and hidden milestones stay in place.

[Open Home](http://localhost:4201/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light#/account) in a fresh tab. The [greeting](../../libs/features/customer-home/src/lib/client-account/home-peek.ts) appears briefly behind the Home tab once per client per browser tab. The tab session remembers a seen flag keyed by customer ID. If storage is unavailable, the current page keeps that flag in memory. The greeting adds no tab, pointer target or focus stop. Interaction, scrolling, an overlay or leaving the page interrupts it. Reduced motion and the client’s device preference suppress it. A late greeting is dropped.

## Verification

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
