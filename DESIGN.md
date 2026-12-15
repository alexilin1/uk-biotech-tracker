---
name: UK Biotech Tracker
description: Early-stage UK biotech startups for students and investors, kept like a lab notebook.
colors:
  paper: "#f4f1ea"
  paper-surface: "#fbf9f4"
  paper-subtle: "#eae5d9"
  rule: "#d8d1c2"
  rule-strong: "#8f8778"
  ink: "#17150f"
  ink-2: "#47433a"
  ink-3: "#666054"
  signal: "#ff4f00"
  signal-ink: "#b33800"
  graphite: "#1b1b19"
  graphite-surface: "#232321"
  graphite-subtle: "#2d2d2a"
  graphite-rule: "#3a3a36"
  chalk: "#eeebe4"
  signal-night: "#ff6a26"
  signal-ink-night: "#ff8a55"
  stain-ther: "#5e4b91"
  stain-gene: "#ae3d63"
  stain-ai: "#2b66a0"
  stain-dx: "#80620a"
  stain-micro: "#4c7434"
  stain-ind: "#23756c"
  stain-tools: "#71563f"
  stain-other: "#666158"
typography:
  hero:
    fontFamily: "IBM Plex Sans, Plex Sans Fallback, system-ui, sans-serif"
    fontSize: "clamp(36px, 4.6vw, 60px)"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "IBM Plex Sans, Plex Sans Fallback, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "IBM Plex Sans, Plex Sans Fallback, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "IBM Plex Sans, Plex Sans Fallback, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "IBM Plex Sans, Plex Sans Fallback, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label-mono:
    fontFamily: "IBM Plex Mono, Plex Mono Fallback, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.03em"
  figure-mono:
    fontFamily: "IBM Plex Mono, Plex Mono Fallback, ui-monospace, monospace"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.1
rounded:
  control: "2px"
  sheet: "8px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
  "8": "64px"
components:
  button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.small}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-hover:
    backgroundColor: "{colors.paper-subtle}"
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "44px"
  chip-filter:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "32px"
  chip-filter-pressed:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  monogram:
    textColor: "#ffffff"
    typography: "{typography.small}"
    rounded: "{rounded.control}"
    size: "36px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 8px 8px 12px"
  sheet:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "32px 24px 24px"
---

# Design System: UK Biotech Tracker

## Overview

**Creative North Star: "The Lab Notebook"**

The tracker is kept the way a careful researcher keeps a notebook: warm paper, near-black ink, ruled lines, numbered sections, figures with captions, and mono labels that read like the tape on a sample tube. Data is the content, so the page stays quiet around it. One colour, a lab-safety orange, marks the thing to act on (the primary action and the internship %). Everything else is ink at three strengths, plus a small stain colour per field.

At night the paper turns to graphite and the ink to chalk. The look is precise and plain on purpose: it makes the honesty of the data (sources, ranges, "estimate") feel natural rather than defensive. The one large image on the site is a figure built from the data itself, the gel: one lane per field, one band per startup.

The system rejects gradients, glows, glass, generic rounded cards and stock imagery. Depth comes from hairlines, not shadows.

**Key Characteristics:**
- Warm paper and graphite, ink in three strengths, one signal orange.
- Hairline rules instead of cards; 2px corners on everything but floating sheets.
- IBM Plex Sans for reading, IBM Plex Mono for numbers, IDs and labels.
- Numbered sections, captioned figures, specimen labels.
- The gel figure, drawn from the data, as the signature image.
- Ink illustrations (`assets/illustrations/`, currentColor SVGs) for empty and guide states.

## Colors

A paper-and-ink palette with a single signal and eight muted field stains, each defined as a `light-dark()` pair in `styles.css :root`.

### Primary
- **Signal Orange** (#ff4f00, night #ff6a26): fill for primary buttons and the internship % (with ink text, 5.5:1). Used sparingly: one per view where possible.
- **Signal Ink** (#b33800, night #ff8a55): the signal as text or a thin mark on paper, and for urgent deadlines (AA on paper).

### Neutral
- **Paper** (#f4f1ea) / **Graphite** (#1b1b19): the page.
- **Paper Surface** (#fbf9f4) / (#232321): inputs, sheets, raised areas.
- **Paper Subtle** (#eae5d9) / (#2d2d2a): hover fills and quiet bands.
- **Rule** (#d8d1c2) / (#3a3a36) and **Rule Strong** (#8f8778) / (#6e6a62): hairlines and control borders.
- **Ink** (#17150f) / **Chalk** (#eeebe4), **Ink 2** (#47433a), **Ink 3** (#666054, 5.5:1 on paper): text in three strengths. Links and focus are ink, not a brand colour.

### Field stains
Therapeutics (#5e4b91), Gene & cell (#ae3d63), AI & data (#2b66a0), Diagnostics (#80620a), Microbes (#4c7434), Industrial (#23756c), Tools (#71563f), Other (#666158), each with a lighter night value. They hold white initials at AA in monograms and are AA as text on paper. They also colour tracker statuses.

### Named Rules
**The One Signal Rule.** Orange means "act here" or "the internship %". Never use it for decoration, headings or field data.
**The Small Stain Rule.** Field stains appear as swatches, monograms, gel bands and small text, never as large fills or backgrounds.

## Typography

**Body Font:** IBM Plex Sans (variable 100–700, self-hosted, OFL) with a metric-matched Arial fallback so nothing reflows when it loads.
**Label/Mono Font:** IBM Plex Mono 400/500 for figures, IDs, counts, dates and labels. All numbers use tabular figures.

### Hierarchy
- **Hero** (600, clamp(36px, 4.6vw, 60px), 1.04, -0.035em, balanced): the home headline only.
- **Headline** (600, 32px, 1.2, -0.025em): page titles.
- **Title** (600, 18px, 1.2): section titles, carrying a mono section number at 0.6em.
- **Body** (400, 15px, 1.55): reading text; pitch text at 18px.
- **Small** (13px): controls, table cells, captions.
- **Label mono** (11px, uppercase, +0.03em): specimen labels and kickers.
- **Figure mono** (500, 24px): big stats on company pages.

## Layout

A single centred container (1200px) under a sticky 56px header with an ink bottom rule. The spacing scale runs 4, 8, 12, 16, 24, 32, 48, 64px. Controls are 44px tall (32px for filter chips). The home hero is a two-column grid (headline and search beside the gel). The rest of the site is single-column documents and full-width tables. Breakpoints cluster at 559, 640, 899 and 959px. On phones, a fixed bottom action bar holds the page's main actions within thumb reach.

## Elevation & Depth

Flat by default: depth comes from hairlines and tonal steps (page, surface, subtle). One shadow exists, for things that float above the page.

**Shadow Vocabulary**
- **Sheet** (`0 12px 32px -12px #17150f40`, night `#000a`): dialogs, menus, the command palette and toasts.

**The Hairline Rule.** Separate with a 1px rule before reaching for a fill; reach for a fill before a shadow.

## Shapes

Two radii only: 2px for controls, tags, monograms and table cells, and 8px reserved in tokens for floating sheets (sheets currently also use 2px). Toast ticks and status dots are the only circles. Borders are 1px in Rule or Ink.

## Components

**Buttons.** Ink-outlined rectangles, 44px, 2px corners, 13px semibold. Hover fills Paper Subtle. Primary is a Signal Orange fill with ink text. Pressed scales to 0.96. Disabled drops to 0.55 opacity.

**Toggles and filter chips.** Hairline outlined (Rule Strong), 32–44px. Pressed or selected becomes an ink fill with paper text, so the selection reads in black and white.

**Inputs.** Paper Surface fill, Rule Strong border that darkens on hover, 44px, 13px text, custom chevron on selects.

**Navigation.** Sticky paper header with the gel-band wordmark (one band in signal), section links, a "More" menu, a search trigger showing the Ctrl K hint, and the My list count. On phones a full menu (`nav.js`).

**Monogram.** A flat stain square with mono white initials: 36px in lists, 72px on company pages.

**Specimen label.** An 11px uppercase mono ID line under each company name, like a tube label.

**Section numbers and figure captions.** Sections carry a mono number; figures carry a caption led by a bold mono "Fig." label.

**Toasts.** Ink pills of paper text at the bottom centre, with a tick that draws in.

**Sheets.** Native `<dialog>` on Paper Surface with a hairline and the sheet shadow.

**The gel (signature).** A plate of lanes (one per field) with a ladder, wells and bands (one per startup, placed by stage and round size). Lanes filter the list.

## Do's and Don'ts

### Do:
- **Do** keep one Signal Orange element per view as the main action or the internship %.
- **Do** set every number in IBM Plex Mono with tabular figures.
- **Do** separate content with 1px rules (#d8d1c2) rather than cards or shadows.
- **Do** keep every text pair at WCAG AA in both light and dark.
- **Do** caption figures and number sections.

### Don't:
- **Don't** use gradients, glows, glassmorphism or gradient text.
- **Don't** use corners above 2px on in-page controls.
- **Don't** fill large areas with field stains or with signal orange.
- **Don't** add a second accent colour.
- **Don't** use stock photography; images are drawn from data or are ink illustrations.
