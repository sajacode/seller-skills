# Input format: `margin.mjs`

All money is an **integer in minor units** (cents, grosze, pence). 19.99 → `1999`. Rates are decimals: 12% → `0.12`.

```jsonc
{
  "currency": "EUR",
  "price": 2999,              // item price the buyer pays, per unit, as displayed (gross in VAT mode)
  "quantity": 1,
  "shippingCharged": 499,     // what the buyer pays for delivery (0 for "free delivery")
  "parcels": 1,               // how many parcels this order ships in (dropship multiples often = quantity)
  "tax": { "mode": "vat", "rate": 0.19 },   // or { "mode": "none" }

  "purchase": { "net": 1200, "taxRate": 0.19 },   // or { "gross": 1428, "taxRate": 0.19 }

  "fees": [
    { "name": "commission", "type": "percent", "rate": 0.15, "base": "item+shipping", "taxRate": 0.19 },
    { "name": "per-order fee", "type": "fixed", "amount": 30, "per": "order" },
    { "name": "tiered commission", "type": "tiered", "tiers": [{ "upTo": 20000, "rate": 0.15 }, { "rate": 0.08 }], "tierMode": "marginal" },
    { "name": "delivery programme", "type": "fixedByPrice", "bands": [{ "upTo": 3000, "amount": 0 }, { "amount": 199 }] }
  ],

  "costs": [
    { "name": "shipping label", "amount": 590, "per": "parcel", "taxRate": 0.19 },
    { "name": "packaging", "amount": 40, "per": "unit" }
  ],

  "returns": { "rate": 0.05, "costPerReturn": 800 },   // optional reserve

  "target": { "marginOnPurchase": 0.10 }   // for --min-price: or { "profit": 300 } or { "marginOnSales": 0.08 }
}
```

## Fee fields

| Field | Meaning |
|---|---|
| `type` | `percent`, `tiered`, `fixed`, `fixedByPrice` |
| `rate` | decimal. **`null` makes the calculator stop**: fill it from the current fee table |
| `base` | `item`, `item+shipping` (default), `shipping` |
| `baseIncludesTax` | default `true` (fee charged on the gross price). Set `false` if the platform charges on net |
| `tierMode` | `bracket` (default: the whole amount at the tier's rate) or `marginal` (each slice at its rate) |
| `min` / `max` | minimum / maximum fee per order |
| `per` | for `fixed`: `order` (default) or `unit` |
| `taxRate` | VAT the platform adds to its fee. In `vat` mode it is recovered, in `none` mode it is a cost |

## Cost fields

`per`: `order` (default), `unit`, or `parcel` (multiplied by `parcels`). `taxRate` works as for fees.

## Comparing fulfilment variants

Add `"variants"`: each entry is merged over the base sale.

```json
{
  "price": 5000, "tax": { "mode": "none" }, "purchase": { "gross": 3500 },
  "variants": [
    { "name": "own label",         "costs": [{ "name": "label", "amount": 1700 }] },
    { "name": "supplier delivery", "costs": [{ "name": "supplier shipping", "amount": 900 }] }
  ]
}
```

## Tax modes

- `vat`: you are VAT-registered. Revenue = gross / (1 + rate). VAT on costs with `taxRate` is recovered.
- `none`: not registered (exempt), or prices exclude a sales tax the platform collects and remits. Revenue = amount received. VAT paid on costs is a cost.

If your situation is different (margin schemes, OSS, reverse charge), model it explicitly and say so. Do not force it into one of these modes.
