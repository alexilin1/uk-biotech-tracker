# Motion review, baseline (Emil: find-animation-opportunities + remove-animations)

Read-only review of the lab notebook build, 15 Dec 2026. Verdicts follow Emil Kowalski's rules (`.claude/skills/emil-design-eng`). Line numbers refer to the baseline commit.

**Verdict:** over-animated on the most frequent paths (navigation, starring, filtering); under-animated on a few occasional ones (sheet backdrop and exit, disclosures, toast replacement). Highest leverage: cut list ↔ company to the shared-element morph only (no root fade, no `dimOthers`, no `view-in`), then remove ⌘K motion, then remove the star squash and the arc dot.

**Hazard:** `tests/e2e-motion.mjs:111-118` and `:162` assert `.is-starring` and `.flying-dot`; update them together with those removals (selectors, not behaviour).

## Tokens

| Token | Baseline | Change | Rule |
|---|---|---|---|
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | `cubic-bezier(0.23, 1, 0.32, 1)` | Strong ease-out |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | `cubic-bezier(0.77, 0, 0.175, 1)` | On-screen movement |
| `--ease-in` | `cubic-bezier(0.7, 0, 0.84, 0)` | delete; exits use `--ease-out` | Never ease-in for UI |
| `--ease-settle` / `--ease-spring` | overshoot `cubic-bezier(0.34, 1.4, 0.64, 1)` | delete; uses become `--ease-out` | No bounce in UI |
| Reduced motion | every duration 0.01 ms | keep opacity/colour fades (150 ms), drop transform movement | Fewer and gentler, not zero |

## Existing animations

| # | What | Verdict |
|---|---|---|
| 1 | ⌘K palette `menu-in` with overshoot | Remove (keyboard, 100+/day) |
| 2 | `view-in` page entrance on every route and tracker tab | Remove |
| 3 | List ↔ company View Transition (root crossfade + morph) | Root `animation: none`; keep `company-mark`/`company-name` morph 200 ms ease-out |
| 4 | `dimOthers` on row press | Remove (and the row `opacity` transition) |
| 5 | Whole-list crossfade after filter | Remove |
| 6 | Gel lane FLIP | Keep, 200 ms new ease-in-out (consider not reordering on lane click: critique F8) |
| 7 | Press scale on gel lanes | Remove (fights the FLIP) |
| 8 | Gel band fade on filter | Keep, 150 ms ease-out |
| 9 | Hero gel run + text stagger | Gel once per browser, 600 ms ease-out, 30 ms stagger; remove the text stagger |
| 10 | Filter tags FLIP | 150 ms |
| 11 | More filters panel | Opacity only, 150 ms |
| 12 | More menu | `scale(0.97)` + opacity, 150 ms, origin at trigger; instant close |
| 13 | Mobile nav sheet | Opacity only, 150 ms |
| 14 | More chevron rotate | Keep |
| 15 | Why tooltip `pop-in` | Opacity + `scale(0.97)`, 150 ms, origin matches side; instant when another closed < 300 ms ago |
| 16 | Press scale 0.96 on controls | `scale(0.97)`, `transform 160ms ease-out`; fix the star icon stacking to 0.92 |
| 17 | Back-to-top | Keep entrance; drop the box-shadow transition; press 0.97 |
| 18 | Star squash | Remove |
| 19 | `flyTo` arc dot | Remove; call `countUp` directly |
| 20 | `countUp` with overshoot | 200 ms ease-out, no overshoot |
| 21 | Toasts (exit ease-in, icon overshoot) | Exit on the same edge with ease-out 150 ms; remove the icon overshoot |
| 22 | Tick + ring | Keep tick 200 ms; remove ring |
| 23 | Shake on invalid input | Keep (±4 px optional) |
| 24 | Spotlight | Keep for hash landings; remove after Mark as sent |
| 25 | Fake export progress bar | Remove |
| 26 | Delayed spinner/skeleton | Keep |
| 27 | Offer `celebrate` burst + holder scale | Keep rays as rare delight; remove holder scale; gate per company with `firstTime` |
| 28 | Offer flask arrive + flicker | Arrive from `translateY(6px) scale(0.95)` 300 ms; remove flicker; `--duration-slow` is undefined |
| 29 | 3D specimen tilt | Remove |
| 30 | Send-icon anticipation (ease-in, not hover-gated) | Remove |
| 31 | "Why" rows reveal on scroll | Remove |
| 32 | Quiz step slide | Keep (200–250 ms) |
| 33 | Account sheet | Keep; see opportunity 2 |
| 34 | Hover nudges, details marker, colour hovers | Keep; gate translate nudges to `(hover: hover) and (pointer: fine)` |
| 35 | Word-meter `width` transition | Remove (layout on every keystroke) |

## Opportunities (ranked)

1. Toast replacement: reuse the box, swap text, opacity .4→1 150 ms, reset timer.
2. Sheet: interruptible transitions with `@starting-style`, `allow-discrete`, backdrop fade 200 ms in / 150 ms out.
3. `<details>`: `interpolate-size: allow-keywords` + `::details-content` block-size/opacity 200 ms.
4. Quiz → results: first 6 items, 250 ms, 40 ms stagger, once.
5. Copy on follow-ups and LinkedIn notes: reuse `tick()`.
6. `:active` scale on `.filter-tag`, `.choice-chip span`, `.toast-action`.
7. My list removal: fade 150 ms then FLIP 200 ms (lowest conviction).

Rejected: ⌘K result motion, table row motion on sort or filter, rolling counts, empty states, sliding tab indicators, hold-to-confirm, exits on menus.

## Frequency tiers

- **100+/day, keyboard:** zero motion (⌘K, `/`, Escape, typing, word meter).
- **Tens/day:** at most 100–150 ms opacity/colour or a 0.97 press (open company, routes, tabs, stars, saves, gel lanes, chips, sort, tooltips, mobile nav).
- **Occasional:** menus 150, sheets 200/150, toasts 200/150, details 200, shake 280, quiz 200–250.
- **Rare (delight):** first-visit hero, first email, first reply, founder "open to interns", first offer per company, quiz results.
