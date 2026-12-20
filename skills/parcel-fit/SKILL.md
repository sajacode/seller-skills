---
name: parcel-fit
description: Use before assigning delivery methods or a shipping price list to an offer, before promising a carrier or delivery time, before buying a dropship item for an order, and whenever a label is refused or a carrier surcharge appears — checks size limits, volumetric (dimensional) weight and the cheapest service that will really accept the parcel.
---

# Parcel Fit

## Overview

A buyer can only choose delivery methods you offered. If one of them cannot take the parcel, you find out after the money is paid: refused label, surcharge, or expensive emergency freight.

**Core principle:** carriers bill and limit by the **chargeable** weight, `max(actual, L×W×H / divisor)`, and the divisor depends on the service and destination.

## The Iron Law

```
NO DELIVERY METHOD ON AN OFFER UNLESS THE PACKED PARCEL FITS IT, VOLUMETRIC WEIGHT INCLUDED
```

## When to Use

- Creating or bulk-editing offers, or assigning a shipping price list
- An order arrives with a delivery method you have not checked against that product
- Before buying from a dropship supplier (after purchase it is too late)
- A label is refused, or billing shows a surcharge you did not expect
- Large, light products: garden toys, furniture, ride-ons, artificial trees, bedding

## Process

### 1. Get the packed box, not the product

- Use the supplier's **box** dimensions and gross weight. If you only have product dimensions, say so and add a margin.
- Ask how they pack large items. Many ship upright (the longest side becomes the height), and several units are often shipped in one carton.
- Run the sanity check. A weight that is really a "max load", or dimensions in mm, are common feed errors (`sanityWarnings` flags both).

### 2. Get limits from the source

Use, in this order: the marketplace or carrier **API** (delivery options with limits), then the current price-list PDF, then the help page. Memory is only a starting point. Store limits as data with `source` and `checkedAt` (see `reference/services.example.json`).

Watch for these:
- An options endpoint may list a higher maximum weight than label creation accepts. Test one real label at the real weight before promising a heavy method.
- One successful label over the official limit is an anomaly, not policy. Follow the official terms.
- Domestic and international versions of "the same" service often use different divisors.

### 3. Run the check

```bash
node <skill-dir>/scripts/parcel.mjs check.json
```

`check.json` has a `parcel` (`dims`, `weightKg`, optional `quantity` and `packing`: `separate` | `stack`) and the `services` to test. The script sorts the sides, so orientation does not matter. It applies the weight limit to chargeable weight unless the service says otherwise, and ranks the fitting services by total price (price × parcels).

### 4. Decide

- Keep only fitting services on the offer's shipping price list.
- Nothing fits: pallet or freight service (get a real quote), pickup only, or do not list the product.
- Multiples: default to one parcel and one label per unit, unless the supplier confirms a shared carton (`packing: "stack"`).

### 5. Record

When a label is refused or surcharged, update the limits table at once, with date and evidence. Put recurring fixes into an automated guard rather than one-off scripts.

## Red Flags

- "It's only 18 kg": at 106×60×37 cm and divisor 5000 it is billed as 47 kg.
- An international option on a price list shared with oversized products
- Feed dimensions that differ from the real box: trust the supplier's confirmed box
- An "economy" label service that returns a placeholder PDF without a barcode
- A label that cannot be cancelled once created: confirm stock **immediately before** creating it

## Supporting files

- `scripts/parcel.mjs`: checker and ranker, zero dependencies
- `reference/services.example.json`: format for your own limits table. The numbers are EXAMPLES, not real limits.
