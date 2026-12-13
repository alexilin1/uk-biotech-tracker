# Motion audit (before the redesign)

What commit e452f17 "Motion and feedback: the 12 principles of animation and
the laws of UX" added, plus the motion that was already in the site, and what
happens to each part in the "lab notebook" redesign.

| What | Where | Principle | Verdict |
|---|---|---|---|
| Easing tokens `--ease`, `--ease-in-out`, `--ease-spring`; durations `--fast` 150, `--medium` 220, `--slow` 300 ms | `styles.css` `:root` | 6, 9 | **Replace**: proper sets, `--ease-out` (entering), `--ease-in` (leaving), `--ease-in-out` (moving), `--ease-settle` (small overshoot), and `--dur-1..4` = 100/150/200/250 ms. The old names stay as aliases so existing rules keep working. |
| Star squash/stretch (`star-squash`) and ring burst (`star-burst`) on starring | `motion.js` `celebrateStar`, `styles.css` | 1, 8 | **Improve**: squash on *press* (scale 0.96) for stars, toggles, chips and primary buttons; the burst becomes the one restrained "tick + ring" used for every confirmation. |
| Flying star along an arc to "My list", count bump | `motion.js` `flyToList` | 7 | **Keep, generalise**: `flyTo()` with a small signal-orange dot, also used when saving a placement; the count ticks up (number rolls) instead of only scaling. |
| Count bump `is-bumped` | `styles.css` | 5 | Keep (now the tick-up). |
| `spotlight()`: a guide section or the sent panel glows once | `motion.js`, `app.js`, `app-outreach.js` | 3 | **Replace**: no glow in the new look. A hairline signal-orange rule draws in at the left of the target, then fades. |
| `shake()` on invalid fields and field errors from the API | `motion.js`, `forms.js`, `account.js` | 10 | **Keep, extend** to the founder claim, quiz validation, outcome report and email-builder checks, always with a message. |
| `setBusy()`: spinner on buttons waiting on the server | `motion.js`, 7 modules | 12, 17 | **Keep, improve**: a determinate progress bar where progress is known (CSV export, .ics, sync), the spinner only when it isn't. |
| Hit areas via `::after` (star, save, theme, row website icon, row figures, chips) | `styles.css` | 14 | **Keep, extend** to every icon button (close, menu, sort, ⌘K) and whole table rows. |
| 44px controls on coarse pointers | `styles.css` | 13 | Keep; plus the sticky bottom action bar on company and placement pages. |
| Rows stagger in on chip/menu changes, not while typing | `app.js` `staggerRows` | 20 | **Replace**: per the brief, the table never animates per filter, only a quick opacity crossfade. The gel figure animates between states with FLIP instead. |
| Anticipation on `target=_blank` buttons (icon pulls back, then shoots) | `styles.css` | 2 | **Improve**: specific to "Open in Gmail"/"Outlook" and "Mark as sent" (send icon), and ⌘K/menus scale up from 0.98. |
| Pressed button sinks (inset shadow) | `styles.css` | 11 | **Replace**: no shadows; depth now comes from the perspective tilt on specimen labels and the monogram (desktop pointer only). |
| Forgiving search (`forgiving.js`): case, accents, "&"/"and", word order; builder tidies "Name <addr>", mailto:, bare links | `forgiving.js`, `filters.js`, `programmes-model.js`, `app-outreach.js` | 18 | **Keep, extend**: typos (one edit), aliases ("cambs", "kings", "ucl spinout", "gene therapy" → the field), dates ("15 jan"), money ("1.5m"), show cleaned value back. |
| "/" focuses search, Escape clears | `motion.js` | 19 | **Keep**, plus ⌘K/Ctrl K palette. |
| Glowing gradient sheen on primary buttons | `styles.css` | — | **Remove** (AI look). |
| Navy hero with animated particle clusters (`cells.js`), marquee of "Just funded" cards, pulsing dot | `index.html`, `cells.js`, `styles.css` | — | **Remove**: replaced by the gel electrophoresis figure. |
| Progress rings with a 600 ms fill (`ring-fill`) on the company page | `styles.css` | 9 | **Replace**: plain figures with a hairline scale; the bar fill ≤250 ms. |
| Page entrance `view-in` (fade + 6px lift, 220 ms) | `styles.css`, `app.js` | 9 | Keep, retimed to 200 ms ease-out. |
| View Transition morph of monogram and name between list and company page | `app.js` | 4 | Keep (it is pose-to-pose). |
| Hero count-up (600 ms) | `app.js` | — | **Remove** with the hero figures; the gel figure is the one longer, one-time motion. |
| Reduced motion: global `animation/transition: none` | `styles.css` | all | **Improve**: movement becomes an instant change or a short fade, and feedback (ticks, messages) stays. |
