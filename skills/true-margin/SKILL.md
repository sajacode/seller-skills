---
name: true-margin
description: Use when a seller asks how much they really keep from a sale, what price to list at, whether a product, channel, promotion or fulfilment option is profitable, or when building or auditing a repricing rule — on any marketplace (Amazon, eBay, Allegro, Kaufland, Etsy, bol.com…) or own shop, with or without VAT.
---

# True Margin

## Overview

Sellers lose money in the gap between "price minus purchase cost" and what actually stays in the account. This skill closes that gap with a calculator that refuses to guess.

**Core principle:** every number has a source, and nothing unknown is silently treated as zero.

## The Iron Law

```
NO PRICE, MARGIN OR "IT'S PROFITABLE" CLAIM WITHOUT RUNNING THE CALCULATOR ON CURRENT FEES
```

Commission rates, programme surcharges and carrier prices change several times a year. A margin computed on last quarter's fees is a guess.

## When to Use

- "How much do I make on this?", "What price should I list at?", "Is this worth selling?"
- Building or reviewing a repricing rule, a price floor, or a "cheapest minus X" rule
- A marketplace offers a promotion, featured placement or a "free" programme
- Tax status changes (becoming VAT-registered, crossing a threshold)
- An order looks like a loss: compare fulfilment variants first

## Process

### 1. Collect inputs — ask, never assume

Read `reference/input-format.md` for the schema. You need:

| Input | Where it comes from |
|---|---|
| Price and buyer-paid shipping | the listing / order |
| Purchase cost, net or gross, and its VAT rate | supplier invoice or the account-specific price — **not** the public feed price if they differ |
| Fees: type, rate, **base**, VAT on the fee | the marketplace's CURRENT fee table for that exact category |
| Labels / shipping you pay | carrier price list or marketplace label price, per parcel |
| Programme surcharges | free-delivery clubs, payment fees, monthly co-payments by price band |
| Tax mode | `vat` (registered: output VAT on revenue, input VAT recoverable) or `none` (exempt, or US-style where tax is collected by the platform) |

Start from a profile in `profiles/` — every rate there is `null` on purpose. Fill it from the current fee page and write the source and date in `_source`/`_checked`.

### 2. Confirm which margin the owner means

"10% margin" can mean profit / purchase cost **or** profit / selling price. The difference changes the required price by several percent. Ask once, write it down, and always print both (the calculator does).

### 3. Run the calculator

```bash
node <skill-dir>/scripts/margin.mjs sale.json              # breakdown
node <skill-dir>/scripts/margin.mjs sale.json --min-price  # lowest price meeting "target"
node <skill-dir>/scripts/margin.mjs variants.json          # compare fulfilment options
```

`--min-price` searches instead of using a formula, so tiered fees, minimum fees and price bands are handled correctly.

### 4. Verify against one real order

Before trusting a fee model, take one real settled order and reproduce its fee breakdown **to the cent**. If it does not match, the model is wrong (commonly: commission base excludes shipping, or fee VAT handled wrongly).

### 5. Report

A short table (line → amount → source), then one sentence: "You keep X (Y% of purchase, Z% of sales)". List every assumption you made.

## Red Flags — stop and recheck

- A commission line of 0 because "billing shows 0": welcome programmes have caps, and billing shows the discounted amount, not your future rate.
- Offer in a catch-all category ("Other…", "Accessories"): these often carry a higher rate than the parent category.
- "Free" featured placement or promotion: preview the fee with the promotion on before accepting.
- Discount badge on the offer: usually your own repricer lowered the price; check the order's original price and discount fields.
- Comparing your gross price with competitors' net prices (or the other way round).
- Several cheap items in one basket from different suppliers: one label **per parcel** (`parcels`, `per: "parcel"`).
- Foreign-currency costs: use the real card/bank rate including weekend mark-up, not the mid-market rate.
- Tax mode changed: every floor, rule and dashboard must read the same tax setting.

## Common Rationalizations

| Excuse | Reality |
|---|---|
| "Commission is roughly 10%, close enough" | Category, base (with/without shipping) and VAT on fees move the result by several points. |
| "The feed price is the cost" | Account prices, minimum-order surcharges and supplier shipping often differ. One wrong cost sells hundreds of units at a loss. |
| "It's a loss, cancel it" | Check `variants`: supplier delivery vs own label can flip the result. |
| "VAT registration means +23% prices" | Only the VAT on your margin is new cost if input VAT is recoverable. Calculate it. |

## Supporting files

- `reference/input-format.md`: full input schema and examples
- `profiles/*.json`: fee-model templates per marketplace (rates deliberately empty)
- `scripts/margin.mjs`: calculator, zero dependencies, Node 20+

This is arithmetic, not tax or investment advice. Tax questions go to the owner's accountant.
