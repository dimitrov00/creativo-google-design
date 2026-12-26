# Motion, feedback and symbols

Use this reference when movement, asynchronous feedback, gestures or icon effects
change. Read the relevant motion section of
[styling conventions](../../../../docs/styling-conventions.md) for the actual
token policy and approved exceptions. Existing implementation debt is not a new
exception.

## Define what the transition communicates

For consequential motion, identify its purpose, trigger, start/end states,
interruption/reversal behavior, reduced-motion alternative and evidence. Motion
should explain a state change, relationship or response; it should not make a
frequent task wait for a flourish.

Provide press feedback immediately. Use the control's own busy state for a
pending action, preserve geometry and guard repeat activation. Keep success and
failure understandable without motion or color alone. A gesture needs an
equivalent discoverable control and must coexist with ordinary scrolling.

Reuse the [spring implementation](../../../../libs/ui/support/tokens/spring.ts)
and [reduced-motion CSS](../../../../libs/ui/support/tokens/reduced-motion.css). The house
policy distinguishes movement/resizing from in-place color/opacity changes and
names its exceptions. A sampled CSS spring easing does not preserve gesture
velocity. The existing
[swipe actions](../../../../libs/ui/components/menus-and-actions/swipe-actions/swipe-actions.ts)
show when cancelable imperative animation is justified.

Prefer existing CSS transitions for ordinary state changes. Use the established
imperative approach when gesture progress or interruption requires it. Read
motion token values at animation start, not in every frame. Prefer
transform/opacity when appropriate, then inspect rendering; a transform is not
proof of inexpensive compositing.

Exercise rapid toggles, cancellation, reversed direction, removal/navigation
during animation and reduced-motion behavior. Confirm the final state and focus,
not just the first forward animation. Global reduced-motion CSS does not cover
every script-driven animation automatically.

## Preserve the semantic icon system

Use [the icon component](../../../../libs/ui/foundations/icons/icon/icon.ts) and its
semantic registry names. Check optical alignment and proportions beside actual
text at the intended size. Decorative icons should not repeat an adjacent label;
icon-only actions need an accessible name. Selection variants should be authored
and meaningful, not simulated through arbitrary weight or color changes.

| Requested effect                  | Smallest suitable mechanism                                                |
| --------------------------------- | -------------------------------------------------------------------------- |
| Disclosure/state rotation         | Existing state-driven icon behavior                                        |
| Pending work                      | Existing progress/busy controls first                                      |
| Finite pulse, bounce or wiggle    | Shared whole-symbol recipe for a named event, only when useful             |
| Symbol replacement                | Preserve control identity/name; static replacement or restrained crossfade |
| Geometric morph                   | Compatible authored shapes and a concrete interaction need                 |
| Per-part or variable-color effect | Named artwork parts, origins and explicit supported capabilities           |
| Unsupported capability            | Static symbol or documented whole-symbol fallback                          |

The [manifest](../../../../libs/ui/foundations/icons/manifest/icon-manifest.ts)
contains inert paths, not semantic layer/pivot metadata. Do not infer layers
from path order or promise every effect for every symbol. If a real need requires
parts, keep capability data with the artwork, timing/preference handling in a
shared recipe and event/cleanup behavior in the component. Do not introduce
executable SVG or expand remote-manifest trust to enable animation.

## Transfer the reasoning, not native machinery

Apple's [motion guidance](https://developer.apple.com/design/human-interface-guidelines/motion)
supports purposeful, brief and cancelable feedback; its
[SwiftUI animation session](https://developer.apple.com/videos/play/wwdc2023/10157/)
illustrates interruptible state/event-driven motion. Apply those requirements to
the existing browser implementation rather than import a new animation engine.

[SF Symbols guidance](https://developer.apple.com/design/human-interface-guidelines/sf-symbols)
connects optical consistency and authored layers to meaningful effects. It is
inspiration for capability-aware artwork, not permission to redistribute Apple
symbols or a requirement to build a complete layered-symbol subsystem.
