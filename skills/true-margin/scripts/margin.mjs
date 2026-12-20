#!/usr/bin/env node
// True per-sale profit calculator for any marketplace or own shop.
// Zero dependencies. All money is in MINOR UNITS (cents, grosze, pence) as integers.
//
// Usage:
//   node margin.mjs sale.json            -> profit breakdown
//   node margin.mjs sale.json --min-price -> lowest price that meets sale.target
//   cat sale.json | node margin.mjs -
//
// See ../reference/input-format.md for the full input schema.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TAX_MODES = new Set(['vat', 'none']);

function assertInt(name, v) {
  if (!Number.isInteger(v)) throw new Error(`${name} must be an integer amount in minor units (got ${v})`);
}

function assertRate(name, v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error(`${name} must be a non-negative number (got ${v})`);
}

/** Net value of an amount the seller PAYS. VAT on a cost is only recoverable in 'vat' mode. */
function costNet(gross, taxRate, mode) {
  if (mode === 'vat' && taxRate) return gross / (1 + taxRate);
  return gross;
}

function feeBase(fee, sale) {
  const base = fee.base ?? 'item+shipping';
  const qty = sale.quantity ?? 1;
  const item = sale.price * qty;
  const ship = sale.shippingCharged ?? 0;
  let amount;
  if (base === 'item') amount = item;
  else if (base === 'item+shipping') amount = item + ship;
  else if (base === 'shipping') amount = ship;
  else throw new Error(`fee "${fee.name}": unknown base "${base}" (use item | item+shipping | shipping)`);
  // Prices are entered as the buyer sees them. In 'vat' mode that is gross.
  // Some marketplaces charge their % on the net amount: set baseIncludesTax: false.
  if (fee.baseIncludesTax === false && sale.tax.mode === 'vat') amount = amount / (1 + sale.tax.rate);
  return amount;
}

function pickTierRate(tiers, amount) {
  for (const t of tiers) {
    if (t.upTo === undefined || t.upTo === null || amount <= t.upTo) return t.rate;
  }
  throw new Error('tiers must end with an open tier (no upTo)');
}

/** Gross amount of one fee, before recovering any VAT on it. */
function feeGross(fee, sale) {
  const qty = sale.quantity ?? 1;
  let amount;
  switch (fee.type) {
    case 'percent': {
      assertRate(`fee "${fee.name}" rate`, fee.rate);
      amount = feeBase(fee, sale) * fee.rate;
      break;
    }
    case 'tiered': {
      if (!Array.isArray(fee.tiers) || !fee.tiers.length) throw new Error(`fee "${fee.name}": tiers required`);
      const base = feeBase(fee, sale);
      if (fee.tierMode === 'marginal') {
        let prev = 0;
        amount = 0;
        for (const t of fee.tiers) {
          const top = t.upTo ?? Infinity;
          if (base > prev) amount += (Math.min(base, top) - prev) * t.rate;
          prev = top;
        }
      } else {
        amount = base * pickTierRate(fee.tiers, base);
      }
      break;
    }
    case 'fixed': {
      assertInt(`fee "${fee.name}" amount`, fee.amount);
      amount = fee.per === 'unit' ? fee.amount * qty : fee.amount;
      break;
    }
    case 'fixedByPrice': {
      // e.g. a flat fee that depends on the item price band
      const base = feeBase(fee, sale);
      const band = fee.bands.find((b) => b.upTo === undefined || b.upTo === null || base <= b.upTo);
      if (!band) throw new Error(`fee "${fee.name}": bands must end with an open band`);
      amount = band.amount;
      break;
    }
    default:
      throw new Error(`fee "${fee.name}": unknown type "${fee.type}" (percent | tiered | fixed | fixedByPrice)`);
  }
  if (fee.min !== undefined) amount = Math.max(amount, fee.min);
  if (fee.max !== undefined) amount = Math.min(amount, fee.max);
  return amount;
}

export function normalizeSale(input) {
  const sale = structuredClone(input);
  sale.quantity ??= 1;
  sale.shippingCharged ??= 0;
  sale.tax ??= { mode: 'none' };
  if (!TAX_MODES.has(sale.tax.mode)) throw new Error(`tax.mode must be "vat" or "none"`);
  if (sale.tax.mode === 'vat') assertRate('tax.rate', sale.tax.rate);
  assertInt('price', sale.price);
  assertInt('shippingCharged', sale.shippingCharged);
  if (!sale.purchase) throw new Error('purchase is required (what you pay the supplier per unit)');
  sale.fees ??= [];
  sale.costs ??= [];
  for (const f of sale.fees) {
    const emptyBand = Array.isArray(f.bands) && f.bands.some((b) => b.amount === null || b.amount === undefined);
    const emptyTier = Array.isArray(f.tiers) && f.tiers.some((t) => t.rate === null || t.rate === undefined);
    if (f.rate === null || f.amount === null || emptyBand || emptyTier) {
      throw new Error(`fee "${f.name}" has no value yet. Look up the CURRENT rate for your category and fill it in.`);
    }
  }
  return sale;
}

/**
 * Compute profit for one order line.
 * Returns amounts in minor units, rounded only at the end.
 */
export function computeSale(input) {
  const sale = normalizeSale(input);
  const { mode } = sale.tax;
  const qty = sale.quantity;
  const lines = [];

  const grossRevenue = sale.price * qty + sale.shippingCharged;
  const revenue = mode === 'vat' ? grossRevenue / (1 + sale.tax.rate) : grossRevenue;

  // Purchase: give either { net, taxRate } or { gross, taxRate }.
  const p = sale.purchase;
  let purchaseGross;
  if (p.gross !== undefined) purchaseGross = p.gross;
  else if (p.net !== undefined) purchaseGross = p.net * (1 + (p.taxRate ?? 0));
  else throw new Error('purchase needs "net" or "gross"');
  const purchase = costNet(purchaseGross * qty, p.taxRate ?? 0, mode);
  lines.push({ name: 'purchase', amount: purchase });

  for (const fee of sale.fees) {
    const gross = feeGross(fee, sale);
    lines.push({ name: fee.name, amount: costNet(gross, fee.taxRate ?? 0, mode), kind: 'fee' });
  }

  // A multi-item order from a dropship supplier often ships as several parcels,
  // and each parcel needs its own label. Costs with per:'parcel' are multiplied by this.
  const parcels = sale.parcels ?? 1;
  if (!Number.isInteger(parcels) || parcels < 1) throw new Error('parcels must be a positive integer');
  for (const c of sale.costs) {
    if (c.amount === null) throw new Error(`cost "${c.name}" has no value yet. Fill it from your price list or invoice.`);
    assertInt(`cost "${c.name}" amount`, c.amount);
    const gross = c.per === 'unit' ? c.amount * qty : c.per === 'parcel' ? c.amount * parcels : c.amount;
    lines.push({ name: c.name, amount: costNet(gross, c.taxRate ?? 0, mode), kind: 'cost' });
  }

  if (sale.returns) {
    // Expected cost of returns spread over every sale: rate x cost of one return.
    assertRate('returns.rate', sale.returns.rate);
    assertInt('returns.costPerReturn', sale.returns.costPerReturn);
    lines.push({ name: 'returns reserve', amount: sale.returns.rate * sale.returns.costPerReturn, kind: 'reserve' });
  }

  const totalCosts = lines.reduce((s, l) => s + l.amount, 0);
  const profit = revenue - totalCosts;
  const r = Math.round;
  return {
    taxMode: mode,
    revenue: r(revenue),
    lines: lines.map((l) => ({ ...l, amount: r(l.amount) })),
    totalCosts: r(totalCosts),
    profit: r(profit),
    // Two different "margins" that owners often mix up. Always say which one you mean.
    marginOnPurchase: purchase > 0 ? profit / purchase : null,
    marginOnSales: revenue > 0 ? profit / revenue : null,
  };
}

/**
 * Same sale, different ways to fulfil it (own label vs supplier's delivery, another supplier...).
 * Each variant is a partial override merged onto the base sale. Best profit first.
 * Do not call an order a loss before checking every variant.
 */
export function compareVariants(base, variants) {
  return variants
    .map((v) => {
      const { name, ...override } = v;
      return { name, result: computeSale({ ...base, ...override }) };
    })
    .sort((a, b) => b.result.profit - a.result.profit);
}

function meetsTarget(result, target) {
  if (target.profit !== undefined) return result.profit >= target.profit;
  if (target.marginOnPurchase !== undefined) return result.marginOnPurchase !== null && result.marginOnPurchase >= target.marginOnPurchase;
  if (target.marginOnSales !== undefined) return result.marginOnSales !== null && result.marginOnSales >= target.marginOnSales;
  throw new Error('target needs one of: profit | marginOnPurchase | marginOnSales');
}

/**
 * Lowest integer price (minor units) that meets the target.
 * Uses a search, not a closed formula, so tiered/min/max fees are handled correctly.
 */
export function minPrice(input, target = input.target, { maxPrice = 10_000_000_00 } = {}) {
  if (!target) throw new Error('target is required for minPrice');
  const at = (price) => computeSale({ ...input, price });
  if (!meetsTarget(at(maxPrice), target)) return null; // unreachable (fees >= 100%?)
  let lo = 0;
  let hi = maxPrice;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (meetsTarget(at(mid), target)) hi = mid;
    else lo = mid + 1;
  }
  // Tiered fees can make profit non-monotonic around a tier edge: confirm by scanning up a little.
  let price = lo;
  while (!meetsTarget(at(price), target) && price < maxPrice) price++;
  return { price, result: at(price) };
}

function fmt(minor) {
  const sign = minor < 0 ? '-' : '';
  const a = Math.abs(minor);
  return `${sign}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

function pct(x) {
  return x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`;
}

export function formatResult(res, currency = '') {
  const c = currency ? ` ${currency}` : '';
  const out = [];
  out.push(`Revenue (${res.taxMode === 'vat' ? 'net of VAT' : 'as received'}): ${fmt(res.revenue)}${c}`);
  for (const l of res.lines) out.push(`  - ${l.name}: ${fmt(l.amount)}${c}`);
  out.push(`Total costs: ${fmt(res.totalCosts)}${c}`);
  out.push(`PROFIT: ${fmt(res.profit)}${c}  |  margin on purchase ${pct(res.marginOnPurchase)}  |  margin on sales ${pct(res.marginOnSales)}`);
  return out.join('\n');
}

function main(argv) {
  const file = argv[2];
  if (!file) {
    console.error('usage: node margin.mjs <sale.json|-> [--min-price] [--json]');
    process.exit(2);
  }
  const raw = readFileSync(file === '-' ? 0 : file, 'utf8');
  const input = JSON.parse(raw);
  const asJson = argv.includes('--json');
  if (Array.isArray(input.variants)) {
    const { variants, ...base } = input;
    const ranked = compareVariants(base, variants);
    if (asJson) console.log(JSON.stringify(ranked, null, 2));
    else for (const v of ranked) console.log(`== ${v.name}\n${formatResult(v.result, input.currency)}\n`);
    return;
  }
  if (argv.includes('--min-price')) {
    const r = minPrice(input);
    if (!r) {
      console.log('Target cannot be reached at any price (check fee rates).');
      process.exit(1);
    }
    if (asJson) console.log(JSON.stringify(r, null, 2));
    else console.log(`Minimum price: ${fmt(r.price)} ${input.currency ?? ''}\n${formatResult(r.result, input.currency)}`);
    return;
  }
  const res = computeSale(input);
  console.log(asJson ? JSON.stringify(res, null, 2) : formatResult(res, input.currency));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv);
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}
