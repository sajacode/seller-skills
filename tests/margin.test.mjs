import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSale, minPrice, compareVariants } from '../skills/true-margin/scripts/margin.mjs';

const VAT = { mode: 'vat', rate: 0.23 };

test('VAT mode: revenue is net, recoverable VAT on costs is removed', () => {
  const r = computeSale({
    price: 12300, tax: VAT,
    purchase: { net: 5000, taxRate: 0.23 },
    costs: [{ name: 'label', amount: 1230, taxRate: 0.23 }],
  });
  assert.equal(r.revenue, 10000);
  assert.equal(r.lines.find((l) => l.name === 'purchase').amount, 5000);
  assert.equal(r.lines.find((l) => l.name === 'label').amount, 1000);
  assert.equal(r.profit, 4000);
});

test('exempt / no-VAT mode: VAT paid on costs is a real cost', () => {
  const r = computeSale({
    price: 12300, tax: { mode: 'none' },
    purchase: { net: 5000, taxRate: 0.23 },
  });
  assert.equal(r.revenue, 12300);
  assert.equal(r.profit, 12300 - 6150);
});

test('lesson: commission is charged on item + buyer-paid shipping by default', () => {
  const base = { price: 10000, shippingCharged: 2000, tax: { mode: 'none' }, purchase: { gross: 5000 } };
  const withShip = computeSale({ ...base, fees: [{ name: 'commission', type: 'percent', rate: 0.1 }] });
  const itemOnly = computeSale({ ...base, fees: [{ name: 'commission', type: 'percent', rate: 0.1, base: 'item' }] });
  assert.equal(withShip.lines.find((l) => l.name === 'commission').amount, 1200);
  assert.equal(itemOnly.lines.find((l) => l.name === 'commission').amount, 1000);
});

test('lesson: margin on purchase and margin on sales are different numbers', () => {
  const r = computeSale({ price: 11000, tax: { mode: 'none' }, purchase: { gross: 10000 } });
  assert.equal(r.profit, 1000);
  assert.equal(r.marginOnPurchase, 0.1);
  assert.ok(Math.abs(r.marginOnSales - 1000 / 11000) < 1e-9);
});

test('lesson: a fee with no rate filled in refuses to compute (no silent 0% commission)', () => {
  assert.throws(
    () => computeSale({ price: 1000, purchase: { gross: 500 }, fees: [{ name: 'commission', type: 'percent', rate: null }] }),
    /CURRENT rate/,
  );
});

test('lesson: several parcels mean several labels', () => {
  const sale = { price: 2000, quantity: 3, tax: { mode: 'none' }, purchase: { gross: 1000 }, costs: [{ name: 'label', amount: 900, per: 'parcel' }] };
  assert.equal(computeSale({ ...sale, parcels: 1 }).profit, 6000 - 3000 - 900);
  assert.equal(computeSale({ ...sale, parcels: 3 }).profit, 6000 - 3000 - 2700);
});

test('tiered (bracket) and marginal commission', () => {
  const tiers = [{ upTo: 10000, rate: 0.1 }, { rate: 0.05 }];
  const bracket = computeSale({ price: 20000, tax: { mode: 'none' }, purchase: { gross: 0 }, fees: [{ name: 'c', type: 'tiered', tiers }] });
  const marginal = computeSale({ price: 20000, tax: { mode: 'none' }, purchase: { gross: 0 }, fees: [{ name: 'c', type: 'tiered', tierMode: 'marginal', tiers }] });
  assert.equal(bracket.lines[1].amount, 1000);
  assert.equal(marginal.lines[1].amount, 1500);
});

test('fee min and max are applied', () => {
  const r = computeSale({ price: 100, tax: { mode: 'none' }, purchase: { gross: 0 }, fees: [{ name: 'c', type: 'percent', rate: 0.1, min: 50 }] });
  assert.equal(r.lines[1].amount, 50);
});

test('lesson: price-band surcharges (e.g. a free-delivery programme co-payment) are counted', () => {
  const fee = { name: 'delivery programme', type: 'fixedByPrice', bands: [{ upTo: 3000, amount: 0 }, { upTo: 8000, amount: 199 }, { amount: 499 }] };
  const at = (price) => computeSale({ price, tax: { mode: 'none' }, purchase: { gross: 0 }, fees: [fee] }).lines[1].amount;
  assert.equal(at(2999), 0);
  assert.equal(at(5000), 199);
  assert.equal(at(9000), 499);
});

test('minPrice finds the lowest price that meets a margin-on-purchase target, and it verifies', () => {
  const sale = {
    price: 0, shippingCharged: 0, tax: VAT,
    purchase: { net: 10000, taxRate: 0.23 },
    fees: [{ name: 'commission', type: 'percent', rate: 0.12, taxRate: 0.23 }],
    costs: [{ name: 'label', amount: 1500, taxRate: 0.23 }],
  };
  const { price, result } = minPrice(sale, { marginOnPurchase: 0.1 });
  assert.ok(result.marginOnPurchase >= 0.1);
  const below = computeSale({ ...sale, price: price - 1 });
  assert.ok(below.marginOnPurchase < 0.1);
});

test('minPrice returns null when fees eat everything', () => {
  const r = minPrice({ price: 0, tax: { mode: 'none' }, purchase: { gross: 1000 }, fees: [{ name: 'x', type: 'percent', rate: 1.2 }] }, { profit: 1 }, { maxPrice: 100000 });
  assert.equal(r, null);
});

test('lesson: compare fulfilment variants before calling an order a loss', () => {
  const base = { price: 5000, tax: { mode: 'none' }, purchase: { gross: 3500 } };
  const ranked = compareVariants(base, [
    { name: 'own label', costs: [{ name: 'label', amount: 1700 }] },
    { name: 'supplier delivery', costs: [{ name: 'supplier shipping', amount: 900 }] },
  ]);
  assert.equal(ranked[0].name, 'supplier delivery');
  assert.ok(ranked[0].result.profit > 0);
  assert.ok(ranked[1].result.profit < 0);
});
