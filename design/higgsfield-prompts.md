# Higgsfield prompts

**What actually ran (see `higgsfield-log.md`):** the free plan refuses GPT
Image 2.6 and 2.5, so every sheet was made with FLUX.2 Pro (`flux_2`, variant
`pro`, 1k, count 1, 1 credit each). FLUX has no transparent background, so in
the style block "Fully transparent background" became "plain pure white
background", and the white is removed locally. The 4×2 specimen sheet failed
(4 wrong drawings), so the eight specimens were redone as two 2×2 sheets with
the same wording split in half. The logo (section 4) was not generated.

The original plan: all generations use GPT Image 2.6 (`model: auto`), quality `medium`, resolution
`1k`, count 1, PNG with `background: transparent`. The style tile
(`design/style-tile-light.jpg`) is passed as an `image_references` input on every
PNG, except the logo: SVG output doesn't accept references.

Every prompt starts with the same style block, so the set reads as one hand.

## Style block (shared)

> Scientific engraving / technical pen illustration, like a plate from an old
> lab manual or natural-history book: fine black ink line work, cross-hatching
> for shading, no gradients, no 3D render look, no glow, no photo-realism, no
> text, no letters, no numbers, no labels. One spot colour only, signal orange
> #FF4F00, used sparingly as a small accent. Fully transparent background, no
> paper texture, no frame, no border. Use the reference image only for the
> mood and the black-and-orange palette: do not copy anything from it or draw
> any user interface.

## 1. Section plates (2×2)

> [style block] A 2×2 grid of four separate illustrations, the same size,
> evenly spaced, with wide empty gaps between them and nothing crossing the
> gaps, each object centred in its cell: top left, a glass pipette held above a
> small rack of test tubes, one tube with orange liquid; top right, an open lab
> notebook with a fountain pen and a small wall calendar, one date circled in
> orange; bottom left, a brass laboratory microscope in side view, a small
> orange slide on its stage; bottom right, a seedling growing in a petri dish of
> agar, seen through a round magnifying glass, the seedling's first leaf
> orange.

## 2. Field specimens (4×2)

> [style block] A 4×2 grid of eight small specimen drawings, all the same size
> and drawn with the same line weight, evenly spaced with wide empty gaps
> between them and nothing crossing the gaps, each centred in its cell. Top
> row, left to right: a capsule pill next to a small ball-and-stick molecule; a
> wheat stalk beside a small steel fermenter vessel; a lateral-flow test strip
> lying flat; a microscope slide with a cell under a fine square grid. Bottom
> row, left to right: a DNA double helix, short and upright; a single-channel
> pipette; an Erlenmeyer flask; a petri dish with round bacteria colonies.
> Each drawing has one small orange accent at most.

## 3. States (2×2)

> [style block] A 2×2 grid of four separate illustrations, the same size,
> evenly spaced, with wide empty gaps between them and nothing crossing the
> gaps, each centred in its cell: top left, an empty petri dish with its lid
> beside it, nothing inside; top right, a knocked-over conical flask lying on
> its side with a small puddle; bottom left, a laboratory microscope with a
> cloth dust cover draped over it; bottom right, an upright conical flask with
> a small burst of short orange lines above its mouth, like a celebration.

## 4. Logo mark (SVG, no reference)

> A minimal logo mark in flat vector style: a simple square outline in solid
> black ink, like one gel lane, containing three short horizontal black bands
> and one orange (#FF4F00) band. Thick, clean strokes so it reads at 16 pixels.
> No text, no letters, no gradients, no shadows, no 3D, transparent
> background, centred, square canvas.

## Check against the style rules

- Every prompt: ink line work, cross-hatching, no gradients, no 3D, no glow,
  no photo-realism, no text: yes (the logo is flat vector by design, so
  cross-hatching is left out).
- One spot colour, signal orange #FF4F00, sparingly: yes, one small accent
  per drawing.
- Transparent background: in the request (`background: transparent`) and in
  the prompt.
- Subjects are lab objects and biology only; no people, logos or products:
  yes.
- Grids ask for equal cells, wide gaps and nothing crossing them, so the
  sheets can be cut by finding empty rows and columns.
- The brief's "envelope with a pipette" (outreach) and "calendar with a
  flask" (events) are not in the four sheets above. They aren't needed for
  the pages in the placement plan, and leaving them out saves credits.
