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
