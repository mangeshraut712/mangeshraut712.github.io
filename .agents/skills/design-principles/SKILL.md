---
name: design-principles
description: Resolve portfolio UI trade-offs when changing layout, content hierarchy, navigation, controls, motion or accessibility. Use for implementation decisions and design references that could affect existing features.
---

# Portfolio design principles

Start with the visitor's action and the requested change. For a bug fix, preserve the surrounding design. For an explicit redesign, identify which parts the user wants changed and which actions must still work.

## Decide from local evidence

- Inspect the current route, shared component and closest working example. Check [the visual contract](../../../docs/DESIGN.md) and [foundation styles](../../../src/assets/css/foundation.css) before adding overrides. The current visual guide supersedes older decorative examples in the PRD. If the implementation and guide disagree, preserve unaffected behavior and flag the specific discrepancy.
- Treat external sites as references for a particular quality, such as legibility. Keep the portfolio’s own media, voice, typography and controls unless the user directs a change. Prefer an existing component or token to a parallel set of styles.
- Preserve the path to the outcome. Before moving a control, trace where it leads, how keyboard and touch users reach it, how it closes and where focus returns. Preserve deep links, Back behavior, saved preferences and fallback content.
- Prefer a small fix in the code that owns the behavior. For example, if View projects scrolls correctly but Tab jumps back to About, inspect fragment handling and focus before changing section geometry.

## Check the decision

Exercise the affected action with the relevant input methods. Check narrow and wide layouts and the affected theme or motion settings. Keep the mobile utility row and desktop column consistent with the visual guide. Check that floating controls do not cover actions.

For a behavior-only fix, compare the same route and state before and after. Explain any visible difference. For an intentional visual change, verify the requested improvement and the neighboring controls. Report the decision, evidence and any unresolved trade-off. For an audit-only request, keep source untouched and use the local `improve-ui` workflow when available.
