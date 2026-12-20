# Lessons from real incidents

Every rule in these skills comes from something that went wrong in a real, small multi-marketplace business (dropshipping plus some stock, Europe, 2026). Names, IDs and business figures are removed. The mechanisms are real.

Format: **Lesson**, then *what went wrong*, then the check the skills or scripts now perform.

## Margin and pricing (`true-margin`)

1. **Say what the margin % is a percentage of.** *A "10% margin" rule was computed on the selling price while the owner meant purchase cost, so prices were pushed up much more than needed.* → The calculator always prints both margins.
2. **0% commission programmes have a cap.** *Billing and the fee preview both showed 0 until the cap ran out overnight. Most offers then went from profitable to slightly negative.* → Fee rates come from the category rate table. A `null` rate stops the calculator.
3. **Commission is often charged on price + buyer-paid shipping, and the fee can carry VAT.** *Fees computed on the item price only, and gross instead of net, understated the cost.* → `base: "item+shipping"` is the default. Fee `taxRate` is recovered only in VAT mode. Reproduce one real order to the cent.
4. **Catch-all categories can be more expensive.** *"Other…" subcategories carried a much higher rate than their parent category.* → Red flag in the skill.
5. **"Free" featured placement isn't free.** *A free trial would have added a large extra % on every sale and then renewed as a paid service.* → Preview fees with the promotion on before accepting.
6. **A discount badge is usually your own repricer.** *The owner thought the platform was funding a discount. The order's discount fields were empty.* → Read the original price and discount fields before answering.
7. **Compare like with like.** *A repricer compared gross prices with net prices and its floor was too low. An expensive item sat far below the next competitor for a week.* → Audit offers that are far below the next competitor.
8. **A change of tax status must reach every rule.** *After VAT registration, price floors still ignored VAT. The real margin was about 2 points lower than intended.* → A single tax-mode setting read by everything.
9. **The dashboard must reconcile with the books.** *Output VAT wasn't subtracted, labels were counted twice, and freight and other channels' fees were missing.* → Reconcile daily with the ledger.
10. **One label per parcel.** *A buyer combined cheap items from different suppliers. The seller paid one label per parcel and lost money, where separate orders would have made a profit.* → `parcels` and `per: "parcel"` costs.
11. **The feed price isn't your price.** *The feed showed a much lower cost than the account was charged. The item sold at a loss.* → Check the real checkout price for unusual or big items.
12. **Know whether the feed is net or gross.** *Net prices were read as gross and most offers from that supplier were below cost.* → `feed-diff` refuses to run until `priceIncludesTax` is set.
13. **Hold only on price increases.** *A slow guard held dozens of offers, many of them price decreases.* → `priceRiseHold` for increases. Decreases are repriced or reviewed.
14. **Dry-run every bulk price change.** *A cost fix that double-counted shipping zeroed stock on over a thousand offers for a few minutes.* → `maxChanges` cap and plan-first output.
15. **Include programme surcharges.** *Orders that looked profitable weren't, once a free-delivery programme co-payment was counted.* → `fixedByPrice` fees by price band.
16. **Check every fulfilment option before calling an order a loss.** *An order was blocked as a loss using our own label cost. The supplier's delivery would have been profitable.* → `variants`.
17. **Read your own price from the offer, never from embedded catalog data.** *A catalog/JSON-LD price with VAT added on top suggested a margin buffer that didn't exist.*
18. **Foreign-currency payments cost more than the mid-market rate.** *A weekend card payment's mark-up turned a small loss into a large one.*

## Shipping (`parcel-fit`)

19. **Chargeable weight = max(actual, volumetric), and the divisor varies.** *An 18 kg, 106×60×37 cm parcel became 47 kg at divisor 5000. The label was refused and emergency freight cost far more.*
20. **Only offer delivery methods the parcel fits.** *An international option on a shared price list was chosen for an item it could never carry.*
21. **Limits come from the API, not memory.** *A courier assumed to take 120 cm actually took 80×80×80. Hundreds of offers were on a price list it couldn't serve.*
22. **Official rules beat one lucky label.** *One oversized label went through and was taken as policy. The official terms say no.*
23. **Listed maximum ≠ creatable maximum.** *Delivery options listed parcels up to well over 100 kg. Creating a 61 kg parcel was rejected.* → Test a real label at the real weight.
24. **Ask how the supplier packs.** *Items priced as a long pallet actually ship upright on a half pallet at half the cost. The feed box size was also wrong.*
25. **Sanity-check weights.** *"Max load 120 kg" was parsed as the product weight.* → `sanityWarnings`.
26. **Multiples are often in one carton.** *Stacked unit boxes said "doesn't fit". The supplier ships them in one small carton.* → `packing: "stack"` once confirmed.
27. **No placeholder labels.** *An economy service returned a PDF without a barcode. The supplier rejected it.*
28. **Some labels can't be cancelled.** *Stock ran out a minute after the label was created.* → Live stock check right before the label.
29. **Pickups follow the supplier, not the account default.** *A pickup went to another supplier's address.*
30. **"Shipped" at the supplier ≠ moving.** *A parcel sat unscanned for days while the alert was closed.* → Close only on a carrier scan.
31. **Cheapest valid carrier first.** Any convenience premium needs the owner's approval.

## Catalog (`catalog-match`)

32. **One GTIN on several variants puts many offers on one card.** *Hundreds of bulk offers were attached, and the marketplace ended them.* → `findSharedGtins`.
33. **A matching name isn't enough. Check the card photo.** *The right name with the wrong colour in the photo led to complaints and losses.*
34. **Two of your offers on one card is the strongest signal.** → `findDuplicateCards`.
35. **Several GTINs on one card can be legitimate.** Compare photos and size before ending anything.
36. **Description images stay on the offer.** Replace images and description in one update.
37. **If the marketplace forces a card back, end the offer.**
38. **Never let card photos replace supplier photos, and mirror only verified images.** *Two buyers ordered "purple" from a card photo, but the product only exists in blue.*
39. **Bulk list in batches of about 50 with review.** *A long unattended run created many wrong-card offers before anyone noticed.*

## Supplier feeds (`supplier-feed`)

40. **Missing from feed → end the offer, never keep stale stock.** *Two products left the feed but stayed active with thousands of units, because a safety hold blocked the end action.*
41. **Some feeds don't reflect the live shop.** *The feed showed plenty of stock for an item already sold out, and the customer had already paid.*
42. **Stock is shared with other resellers.** *The last unit sold elsewhere 16 minutes before our sale.* → Frequent polling plus `stockBuffer`.
43. **Feed download limits can be shared.** *The limit was hit after the second pull. A backoff longer than the staleness cut-off then held hundreds of offers.*
44. **Own-shop stock must be synced continuously.** *Stock was set once at publish, and dozens of products showed "in stock" with 0 at the supplier.*
45. **"Not found in search" ≠ gone.** *Offers were ended and an order nearly cancelled for a product that was in the feed.*
46. **Every request goes through one rate gate, feed downloads included.**

## Purchasing (`supplier-order`)

47. **Check the submitted value, not the highlighted tile.** *A visually selected "own pickup, 0" option wasn't the checked input, so the paid courier was charged and the profit went negative.*
48. **The channel decides the supplier delivery option.** *Orders that needed our label were placed with the supplier's paid courier, so shipping was paid twice.*
49. **Payment status: read it fresh.** *"Unpaid, don't pay" was based on an hour-old status. It had been paid.*
50. **"Stop" means stop everything downstream.** *Purchases stopped, but a label email for an earlier order still went out.*
51. **Empty order notes, except required attributes.** *A free-text note stopped a supplier's automated processing.*
52. **Use the supplier's order number in emails and on returns.** *The supplier couldn't match a label. That cost a day.*
53. **Never restart mid-checkout.** *A half-filled cart blocked every later purchase.*
54. **Read the small print.** *"Free delivery" had a note saying "costs calculated individually".*

## Reliability and alerts (`quiet-alerts`)

55. **Rate limits are shared by everything you run.** *A one-off script looped an endpoint, hit the limit and blocked the token for hours, which stopped order forwarding.*
56. **One request gate per API.** *Independent pollers each triggered 429s and froze channels for up to an hour.*
57. **Retrying during a ban extends it.** → `classifyFailure` returns `ban`: stop, alert once, a human decides.
58. **Per-IP limits count browsers too.** *Requests from a browser open on the same site pushed the total over the limit.* → Prefer feeds and official APIs. Respect supplier terms.
59. **A ban hold must not outlive the ban.** → Probe lightly and release by runbook.
60. **Tests must never use production notifiers.** *Simulated failures sent real alerts to the owner.*
61. **Lock files outlive restarts.** *A stale lock stopped stock sync for an hour.*
62. **"Busy" needs a short retry, not a long backoff.** *A label waited 15 minutes, twice, for a 2-minute condition.*
63. **Bulk scripts report successes.** *Thousands of requests were sent and all were rejected, and nothing reported it.* → Zero successes = failure.
64. **Never reload a tab a human may be using.** *Unsaved secrets were lost.*
65. **Plain-language alerts, code last.** → `describe()`.
66. **Delay transient alerts, alert once per incident, errors only in the main channel.** → `createEpisodes`.

## Customers and tax (`customer-replies`, `true-margin`)

67. **Check variant requests in buyer notes against real stock.** *A "purple or pink" note was approved. Only blue existed.*
68. **Refunds can fail on low balance.** *A platform cancelled a refund after a waiting period.*
69. **A refunded order must be locked against purchase and shipping.**
70. **Promise a substitute only once it has a tracking number.** *The same last unit was nearly promised to two buyers.*
71. **VAT registration taxes the margin, not the price.** *The owner feared a 23% price rise. With recoverable input VAT the needed increase was a few percent.*
72. **Tax treatment can follow the payment date.** Test both sides of a switch-over date.
73. **Multi-item orders may show tracking on the first line only,** which blocks "delivered"-based invoicing for the others.
74. **Automation prepares declarations. A human verifies and files.**
