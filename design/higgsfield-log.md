# Higgsfield credit log

Hard limit: 10 credits; stop after 9 spent. Every generation is priced with
`estimate_image_cost` first and run with the quote's `quote_ref`.

| # | When | Job | Model | Settings | Cost | Credits left (balance) |
|---|---|---|---|---|---|---|
| 0 | start | none | none | none | 0 | 10 |
| 1 | sheet 1 (section plates), attempt | none (rejected before starting) | gpt_image_2_6 (`auto`) | medium, 1k, transparent PNG, 1:1, style-tile reference; quote 1 credit | 0: "Requires basic plan or higher" | 10 |

Note: the rejected call also passed `use_unlim: false`, against the brief's
"never pass use_unlim". The rejection was about the plan, not this flag, and
no later call passes it.

Free price checks (no job): GPT Image 2.5 at medium, 1k, transparent, with
the reference: Sunburst 0.75 credits, Flare 0.5 credits. Whether the free plan
allows it is unknown until a call is made.
| 2 | sheet 1 (section plates), attempt with the model you approved | none (rejected before starting) | gpt_image_2_5, variant sunburst | medium, 1k, transparent PNG, 1:1, style-tile reference; quote 0.75 credits; no `use_unlim` | 0: "Requires basic plan or higher" | 10 |

Stopped here as agreed: the free plan refuses both GPT Image models, so no
illustration was generated. Total spent: 0 credits.

The user then asked to try any model that works, even if it uses every credit.
Free price checks: Z Image 0.15, FLUX.2 Pro 1, Nano Banana 1, Seedream 4.5 1,
Recraft V4.1 1.25, Nano Banana 2 1.5.

| 3 | sheet 1: section plates | 717093df-6170-4dc5-8c5c-24d762580d93 | flux_2 (pro) | 1k, 1:1, white background (made transparent locally), style-tile reference | 1 | 9 |
| 4 | sheet 2: field specimens, 4x2 | 32ca54fc-25d8-4908-9ff3-e0ddcb9ce244 | flux_2 (pro) | 1k, 16:9, white background, reference | 1 | 8 |

Sheet 2 failed: it has 4 drawings, not 8, and the wrong subjects (hearts and
vessels). It is not used. The 8 specimens are redone as two 2x2 sheets, the
layout that worked for sheet 1.

| 5 | sheet 2a: specimens (ther, ind, dx, ai), 2x2 | 50519aa9-e86f-4688-9952-bdd2a7612c64 | flux_2 (pro) | 1k, 1:1, white background, reference | 1 | 7 |
| 6 | sheet 2b: specimens (gene, tools, other, micro), 2x2 | 011e4d2c-3831-4556-9599-4f4d053ac4ed | flux_2 (pro) | 1k, 1:1, white background, reference | 1 | 6 |
| 7 | sheet 3: states (empty, 404, backend down, Offer), 2x2 | 206c65a2-5101-4bf7-afc1-cfb7850fe7d0 | flux_2 (pro) | 1k, 1:1, white background, reference | 1 | 5 |

Sheet 3 has a stray "UK Biotech Tracker" caption in its top-left corner (the
model added text it was told not to). It is cut away when slicing.

Generation stopped here. Total spent: 5 credits; 5 left. No logo was generated:
FLUX makes raster images only, so the current SVG logo is kept.

## Result

| Credit | Sheet | Used for |
|---|---|---|
| 1 | section plates | Pl. 1 tube rack (home, All companies; share image), Pl. 2 notebook and calendar (Placements), Pl. 3 microscope (Events), Pl. 4 seedling (home, Just funded; For you) |
| 1 | field specimens 4×2 | nothing: wrong subjects, only 4 drawings |
| 1 | specimens A | Therapeutics, Industrial & agri bio, Diagnostics, AI & software |
| 1 | specimens B | Gene & cell therapy, Research tools, Other, Microbiome |
| 1 | states | empty dish (empty lists and searches), spilled flask (404s), covered microscope (backend unavailable), flask with burst (Offer in My list) |

Spent 5 of 10 credits (balance 5). All 16 drawings from the four good sheets are
used; nothing was left out for not matching. Traced SVGs: 299 KB on disk,
85 KB gzipped.

Skipped: the logo (FLUX can't make SVG, so the current mark and favicon stay);
the envelope and calendar subjects from the brief (not needed for any page); a
re-roll (no good sheet broke the style).

Checks after placing them: Lighthouse mobile 90+ in all four categories on
home, Placements, Events, For you, a company page, By field and a 404 (CLS 0
everywhere); axe 0 violations on 22 pages × light/dark × 1440/390; no console
errors; npm test, e2e-motion and e2e-outreach all pass.
