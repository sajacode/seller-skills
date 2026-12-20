---
name: supplier-order
description: Use before placing or paying any order with a supplier or wholesaler for a customer order (dropshipping or restock), manually or through automation, and when designing a purchase bot or a kill switch. A checklist that prevents duplicate orders, wrong variants, wrong delivery options, stale stock and paying the wrong amount.
---

# Supplier Order

## Overview

A mistake at purchase costs twice: money at the supplier, and an unhappy customer. Most purchase mistakes are visible on the screen before clicking "Pay". Nobody looked at the right field.

**Core principle:** check what the form will **submit**, not what the page **looks like**.

## The Iron Law

```
NO "ORDER / PAY" UNTIL EVERY CHECK BELOW PASSES, AND A HUMAN MAKES THE PAYMENT
```

## Checklist

1. **Not already bought.** Check the supplier's order history **and** your system, including purchases a bot is still preparing. Never buy manually while a bot is working on the same order.
2. **Customer order still valid.** Paid (read the status **fresh from the payment provider**, not a cached status), not cancelled, not refunded, no change-of-address or cancellation request.
3. **Same product.** SKU/GTIN, variant (colour, size), quantity and pack quantity. If a buyer's note asks for a variant, confirm the supplier really has it.
4. **Live stock.** Check right before buying, and again right before creating a label that cannot be cancelled.
5. **Price as calculated.** If the cart price is higher than the cost used for the margin, stop and recalculate (`true-margin`).
6. **Delivery option.** Read the **selected input value** (for example the checked radio button) and the selected pickup point, not the highlighted tile. If the marketplace requires your own label, the supplier's delivery must be "own courier / pickup".
7. **Recipient.** Exactly as in the customer order: name, address or pickup point, phone and email for carrier notifications.
8. **Order notes.** Empty by default. Add only the attributes this supplier requires. Free text can stop a supplier's automated processing.
9. **Total.** Compare the amount on the payment page with the cart. Stop if they differ.
10. **Payment.** A human pays. The assistant prepares a summary: product, quantity, amount, recipient, payment link.

## After the order

- Save the **supplier's own order number** with the customer order at once. Use it in every label email and on return slips, because the supplier's warehouse searches by its own number.
- For manual orders, send the payer the amount and payment link straight away. Manual orders do not trigger automatic payment emails.
- "Shipped" at the supplier can mean "packed, waiting for the courier". Only a carrier scan proves movement.

## Kill switch

"Stop" must stop **everything downstream**: new purchases, labels, supplier emails and courier pickups for orders already bought. Test it.

## Automation etiquette

Use the supplier's official feed, API or integration where one exists. Keep request volume minimal, respect their terms, and never work around their protections. Losing a supplier costs more than manual work.

## Red Flags

- "Free delivery" with a footnote: treat an unconfirmed "0" as an unknown cost
- A restart or deploy during a checkout: leaves a half-filled cart that blocks the next purchase
- A refunded order the system still sees as "to ship": a refunded flag must block purchase, label and emails
- Having made a small mistake, chasing it with a costly correction: record it, fix the process, move on
