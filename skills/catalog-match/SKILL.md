---
name: catalog-match
description: Use before attaching supplier products to marketplace catalog cards (product pages / ASINs / EPIDs), during bulk listing from a supplier feed, when a marketplace ends offers for "product mismatch", or when buyers complain the item differs from the photo. Compares GTIN, pack quantity, colour, size and item type, and audits shared GTINs and duplicate cards.
---

# Catalog Match

## Overview

Marketplaces increasingly sell from shared catalog cards. A wrong attachment looks fine in your system, but the buyer sees another colour, size or pack quantity. Results: ended offers, account warnings, returns, and buying replacements at a loss.

**Core principle:** the default answer is **do not attach**. A card is used only when the evidence agrees and nothing contradicts it.

## The Iron Law

```
NO CARD ATTACHMENT ON A NAME MATCH ALONE. GTIN + ITEM TYPE MUST AGREE, AND NO VARIANT FIELD MAY CONFLICT.
```

## When to Use

- Bulk listing from a supplier feed, or any "auto-match to catalog" feature
- A marketplace ends offers or warns about product data
- A buyer says "this is not the colour/size in the photo"
- Before mirroring photos or offers to another channel

## Process

### 1. Account-level audit first

```bash
node <skill-dir>/scripts/match.mjs audit.json   # { "products": [{sku,gtin}], "offers": [{offerId,cardId}] }
```

- **One GTIN on several SKUs**: the supplier reuses codes across colour or size variants. Never auto-match these by GTIN.
- **Two of your offers on one card**: the strongest mismatch signal. In practice one of them is almost always another variant. Review both.

### 2. Compare each pair

```bash
node <skill-dir>/scripts/match.mjs pairs.json   # [{ id, product:{title,gtin,color,quantity,attributes}, card:{...} }]
```

Verdicts:
- **REJECT**: different GTIN, pack quantity, colour, or size beyond ±3%
- **REVIEW**: missing GTIN on either side, brand differs, card has no colour, titles look like different items, invalid check digit
- **OK**: nothing contradicts and the GTIN matches

The script knows colours and pack words in English, Polish, German, French, Spanish and Italian. Extend `reference/vocabulary.json` for your languages. Keep synonyms strict: a loose synonym approves wrong cards.

### 3. Look at the pictures for REVIEW items and a sample of OK items

The text can match while the card's **main photo** shows another variant. Compare the card's main image with the supplier's image for that SKU. When in doubt, create a new card instead.

### 4. Apply in small batches

Plan → owner reviews counts and examples → apply about 50 → check for "offer ended by marketplace" events → next batch. Stop at the first ended offer.

## Red Flags

- A card listing several GTINs: this is often legitimate (one model, several codes). Compare photos and key parameters before you end anything.
- The marketplace forces a card back after you changed it: end the offer, do not fight it.
- Photos inside the description can keep wrong images on the offer. Replace images and description in the same update.
- Card photos copied to your own shop or another channel: mirror only verified images.
- A buyer's note asking for a colour or size: check it against the supplier's real variants before buying.

## Supporting files

- `scripts/match.mjs`: pair comparison and audits, zero dependencies
- `reference/vocabulary.json`: colours, colour families and pack-quantity patterns, multilingual
