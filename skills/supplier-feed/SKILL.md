---
name: supplier-feed
description: Use when connecting a supplier or wholesaler feed (XML, CSV, API) to a shop or marketplace, building or debugging price and stock sync, or when sync "did something strange" — oversold items, offers at stale stock, prices below cost, mass changes. Produces a safe sync plan instead of applying changes blindly.
---

# Supplier Feed

## Overview

A feed is a delayed, sometimes wrong, sometimes truncated picture of someone else's warehouse. Syncing it straight into live offers turns every feed glitch into overselling, selling below cost, or a shop full of zeros.

**Core principle:** the sync **plans**, a guard **checks the plan**, and only then is it applied.

## The Iron Law

```
NO SYNC WITHOUT: KNOWN NET/GROSS BASIS, A STOCK BUFFER, A TRUNCATION GUARD, AND A CAP ON CHANGES PER RUN
```

## When to Use

- Connecting a new supplier feed
- Writing or reviewing a price or stock sync job
- After an oversell, a below-cost sale, or a sudden mass price change
- A product vanished from the feed, or appears in the feed but not in the supplier's shop

## Process

### 1. First look at a new feed

- Download **once** and work on the local copy. Many feeds allow only a few downloads per hours, and the limit can be shared with the supplier's other partners.
- Find out the encoding, decimal separator, **net or gross prices**, currency, units of dimensions and weight, and whether the price includes the supplier's shipping.
- Print statistics: count, % with GTIN, % with images, % with box dimensions, stock distribution, price min/median/max. Show them to the owner before importing.
- Write a mapping table: feed field → your field → transformation → example.

### 2. Plan each sync

```bash
node <skill-dir>/scripts/feed-diff.mjs previous.csv current.csv --state state.json --config supplier.json
```

`supplier.json` must set `priceIncludesTax` (the script refuses to run without it). Defaults, all overridable:

| Rule | Default | Why |
|---|---|---|
| `stockBuffer` | 2 | Feeds lag behind the warehouse, and the last units are shared with other resellers |
| `maxFeedShrink` | 20% | A truncated feed must not end half the shop |
| `priceRiseHold` | +15% | Pause and reprice rather than sell at a loss |
| `priceDropReview` | −40% | Big drops are usually feed errors: never lower prices automatically on them |
| `missingRunsBeforeEnd` | 3 | Missing → stock 0 at once, end the offer only after N runs |
| `maxChanges` | 300 | More than this in one run → stop and look |

Output types: `new` (run catalog-match before listing), `reprice`, `stock`, `hold`, `review`, `skip`, `end`.

### 3. Apply, then verify

Apply the plan through the channel's API with a shared rate limiter. Report successes and failures. **Zero successes is a failure**, even when nothing threw an error. Re-read a sample of offers afterwards.

## Red Flags

- Feed price ≠ the price your account is charged (account prices, surcharges): check the real checkout price for big or unusual items.
- A feed showing stock for items the supplier's live shop shows as sold out: for that supplier, check live availability before buying.
- A hold that blocks the **end** action: products missing from the feed must never stay active with old stock.
- Holding on price **decreases**: hold only on increases, and let automation release held offers once they are repriced.
- Feed downloads that bypass your rate limiter, or a backoff longer than your staleness cut-off.
- Own-shop stock set once at publish and never synced again.
- "Not found in site search" taken as proof a product is gone: check the feed or a direct product ID first.

## Supporting files

- `scripts/feed-diff.mjs`: CSV/JSON parser, net/gross normaliser and sync planner, zero dependencies
- See `docs/LESSONS.md` in the repository for the real incidents behind each rule
