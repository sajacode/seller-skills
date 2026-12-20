# Seller Skills for Claude Code

[![test](https://github.com/sajacode/seller-skills/actions/workflows/test.yml/badge.svg)](https://github.com/sajacode/seller-skills/actions/workflows/test.yml) ![license](https://img.shields.io/badge/license-MIT-blue) ![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

**Skills that make Claude work like an experienced e-commerce operator: it checks the real margin, the parcel size, the catalog card and the supplier feed *before* money is lost.**

Built from the incidents of a real multi-marketplace business: 74 documented lessons, turned into processes Claude follows and tested scripts it runs. Works for any marketplace (Amazon, eBay, Allegro, Kaufland, Etsy, bol.com…) or your own shop, dropshipping or own stock, with or without VAT.

> 🇵🇱 [Opis po polsku](README.pl.md)

## What's inside

| Skill | Claude uses it when… | Tool |
|---|---|---|
| [`true-margin`](skills/true-margin/SKILL.md) | you ask what you really keep, what to list at, or whether a promotion pays off | margin calculator: tiered/fixed/band fees, VAT or no VAT, min-price solver, fulfilment variants |
| [`parcel-fit`](skills/parcel-fit/SKILL.md) | you assign delivery methods, or a label is refused | volumetric weight, size limits, cheapest fitting service, data sanity checks |
| [`catalog-match`](skills/catalog-match/SKILL.md) | you attach products to catalog cards or bulk-list from a feed | GTIN check digits, colour/size/pack-quantity conflicts in 6 languages, shared-GTIN and duplicate-card audits |
| [`supplier-feed`](skills/supplier-feed/SKILL.md) | you connect or debug a supplier XML/CSV feed | safe sync planner: net/gross, stock buffer, truncation guard, hold on price rise, change cap |
| [`quiet-alerts`](skills/quiet-alerts/SKILL.md) | you build monitors, or alerts are too noisy | failure classifier (busy/transient/ban/permanent), Retry-After backoff, alert episodes |
| [`supplier-order`](skills/supplier-order/SKILL.md) | you're about to place or pay a supplier order | 10-point pre-payment checklist and kill-switch rules |
| [`customer-replies`](skills/customer-replies/SKILL.md) | a buyer writes about a return, damage, delay or complaint | EU/UK/US consumer-rule starting points, reply structure |
| [`business-memory`](skills/business-memory/SKILL.md) | you tell Claude a fact or decision about your business | one-fact-per-note memory so you never repeat yourself |

Every skill follows the same structure: **when to use → the iron law → process → red flags → supporting files**. Every rule traces back to an incident in [docs/LESSONS.md](docs/LESSONS.md).

## Install

In Claude Code:

```
/plugin marketplace add sajacode/seller-skills
/plugin install seller-skills@seller-skills
```

Or copy individual folders from `skills/` into `~/.claude/skills/` (all projects) or `.claude/skills/` (one project). Each skill is self-contained: its scripts are inside its folder.

Requirements: Node.js 20+ for the scripts. No npm dependencies.

## Try it

```bash
node skills/true-margin/scripts/margin.mjs examples/sale.json
node skills/true-margin/scripts/margin.mjs examples/sale.json --min-price
node skills/parcel-fit/scripts/parcel.mjs skills/parcel-fit/reference/services.example.json
node skills/catalog-match/scripts/match.mjs examples/pairs.json
node skills/supplier-feed/scripts/feed-diff.mjs examples/feed-yesterday.csv examples/feed-today.csv --config examples/supplier.json
```

Or just ask Claude: *"I sell this lamp for €49 with €4.99 shipping on Amazon.de and buy it for €21 net. What do I keep, and what's my minimum price for 15% on cost?"*

## Design principles

- **No fake data.** Fee rates and carrier limits change constantly, so templates ship with `null`, and the scripts refuse to compute until you fill in current values with a source and date.
- **Plan, then apply.** Scripts never change your shop. They print what should change and why.
- **The owner decides.** The skills never let Claude pay, message customers or bulk-edit offers without explicit approval.
- **Tested.** `npm test` runs 50+ tests. Many are named after the incident they prevent.

## Contributing

New lessons are the most valuable contribution. Open an issue with: what went wrong (anonymised), the rule that would have prevented it, and how to check it. New skills: `skills/<name>/SKILL.md` with a `description` that says **when** to use it, scripts inside the skill folder, tests in `tests/`, and no business or customer data.

## License

MIT. See [LICENSE](LICENSE). This is not legal, tax or financial advice.
