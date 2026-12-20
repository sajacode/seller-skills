import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSync, parseCsv, parseDecimal } from '../skills/supplier-feed/scripts/feed-diff.mjs';

const cfg = { priceIncludesTax: false };
const item = (sku, price, stock, extra = {}) => ({ sku, price, stock, gtin: '', ...extra });
const many = (n) => Array.from({ length: n }, (_, i) => item(`S${i}`, 10, 5));

test('lesson: refuses to run until you say whether feed prices are net or gross', () => {
  const r = planSync([item('A', 10, 5)], [item('A', 10, 5)]);
  assert.match(r.abort, /net or gross/);
});

test('gross feed prices are converted to net before comparing', () => {
  const r = planSync([item('A', 12.3, 5)], [item('A', 12.3, 5)], undefined, { priceIncludesTax: true, taxRate: 0.23 });
  assert.equal(r.actions.length, 0);
});

test('lesson: an empty or truncated feed aborts instead of zeroing the shop', () => {
  assert.match(planSync(many(10), [], undefined, cfg).abort, /empty/);
  assert.match(planSync(many(10), many(7), undefined, cfg).abort, /truncated/);
  assert.equal(planSync(many(10), many(9), undefined, cfg).abort, undefined);
});

test('lesson: hold on price RISE only; a drop is repriced (or reviewed if suspicious)', () => {
  const r = planSync([item('UP', 100, 5), item('DOWN', 100, 5), item('CRASH', 100, 5)],
    [item('UP', 120, 5), item('DOWN', 90, 5), item('CRASH', 40, 5)], undefined, cfg);
  const by = Object.fromEntries(r.actions.map((a) => [a.sku, a.type]));
  assert.equal(by.UP, 'hold');
  assert.equal(by.DOWN, 'reprice');
  assert.equal(by.CRASH, 'review');
});

test('lesson: stock is published with a safety buffer', () => {
  const r = planSync([item('A', 10, 10)], [item('A', 10, 3)], undefined, cfg);
  assert.equal(r.actions[0].publishStock, 1);
});

test('lesson: a product missing from the feed goes to stock 0 at once and is ended after N runs', () => {
  const prev = [item('A', 10, 5), ...many(9)];
  const curr = many(9);
  let state = { missing: {} };
  const kinds = [];
  for (let run = 0; run < 3; run++) {
    const r = planSync(prev, curr, state, cfg);
    state = r.state;
    kinds.push(r.actions.find((a) => a.sku === 'A'));
  }
  assert.equal(kinds[0].type, 'stock');
  assert.equal(kinds[0].publishStock, 0);
  assert.equal(kinds[2].type, 'end');
});

test('reappearing product resets its missing counter', () => {
  const r1 = planSync([item('A', 10, 5), ...many(9)], many(9), undefined, cfg);
  const r2 = planSync(many(9), [item('A', 10, 5), ...many(9)], r1.state, cfg);
  assert.equal(r2.state.missing.A, undefined);
});

test('invalid prices, duplicates and missing GTIN are caught', () => {
  const r = planSync([item('A', 10, 5), item('B', 10, 5)], [item('A', 0, 5), item('B', 10, 5), item('B', 11, 5)], undefined, { ...cfg, requireGtin: true });
  const types = r.actions.map((a) => `${a.sku}:${a.type}`);
  assert.ok(types.includes('A:hold'));
  assert.ok(types.includes('B:review'));
  assert.ok(types.includes('B:skip'));
});

test('lesson: too many changes at once aborts for review', () => {
  const prev = Array.from({ length: 50 }, (_, i) => item(`S${i}`, 10, 5));
  const curr = Array.from({ length: 50 }, (_, i) => item(`S${i}`, 11, 5));
  assert.match(planSync(prev, curr, undefined, { ...cfg, maxChanges: 10 }).abort, /50 offers/);
});

test('CSV with semicolons, quotes, BOM and decimal commas', () => {
  const rows = parseCsv('\uFEFFsku;price;stock;title\nA1;"1 234,50";7;"Mug ""Big"""\r\nB2;9,99;0;x\n');
  assert.deepEqual(rows[0], { sku: 'A1', price: '1 234,50', stock: '7', title: 'Mug "Big"' });
  assert.equal(parseDecimal(rows[0].price), 1234.5);
  assert.equal(parseDecimal('1,234.50'), 1234.5);
  assert.equal(parseDecimal(rows[1].price), 9.99);
});
