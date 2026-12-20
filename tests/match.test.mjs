import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gtinValid, normalizeGtin, extractQuantity, extractMeasures, extractColors, comparePair,
  findSharedGtins, findDuplicateCards,
} from '../skills/catalog-match/scripts/match.mjs';

test('GTIN check digit and normalisation', () => {
  assert.equal(gtinValid('4006381333931'), true);
  assert.equal(gtinValid('4006381333932'), false);
  assert.equal(gtinValid('036000291452'), true); // UPC-A
  assert.equal(normalizeGtin('036000291452'), '00036000291452');
  assert.equal(normalizeGtin('123'), null);
});

test('pack quantity in several languages', () => {
  assert.equal(extractQuantity('Glass tumbler set of 6'), 6);
  assert.equal(extractQuantity('Szklanki 6 szt.'), 6);
  assert.equal(extractQuantity('Gläser 4 Stück'), 4);
  assert.equal(extractQuantity('Lot de 3 bols'), 3);
  assert.equal(extractQuantity('6-pack sponges'), 6);
  assert.equal(extractQuantity('Mug 350 ml'), null);
});

test('measures are normalised across units', () => {
  const m = extractMeasures('Frame 30x40 cm, 0,5 l, 1.2 kg');
  assert.deepEqual(m.length, [40, 30]);
  assert.deepEqual(m.volume, [500]);
  assert.deepEqual(m.mass, [1200]);
});

test('colours across languages, accents folded', () => {
  assert.deepEqual([...extractColors('Deska do krojenia fioletowa')], ['purple']);
  assert.deepEqual([...extractColors('Schneidebrett blau')], ['blue']);
  assert.deepEqual([...extractColors('Żółty kubek')], ['yellow']);
});

const card = { title: 'Cutting board 40x30 cm purple', gtin: '4006381333931' };

test('lesson: same GTIN, product is blue but card shows purple -> REJECT', () => {
  const r = comparePair({ title: 'Cutting board 40x30 cm blue', gtin: '4006381333931' }, card);
  assert.equal(r.verdict, 'REJECT');
  assert.match(r.reasons.join(' '), /colour differs/);
});

test('lesson: pack of 1 vs set of 6 -> REJECT', () => {
  const r = comparePair({ title: 'Glass tumbler 250 ml', gtin: '4006381333931' }, { title: 'Glass tumbler 250 ml set of 6', gtin: '4006381333931' });
  assert.equal(r.verdict, 'REJECT');
});

test('different size -> REJECT; within tolerance -> OK', () => {
  assert.equal(comparePair({ title: 'Cutting board 50x30 cm purple', gtin: '4006381333931' }, card).verdict, 'REJECT');
  assert.equal(comparePair({ title: 'Cutting board 40x30 cm purple', gtin: '4006381333931' }, card).verdict, 'OK');
});

test('related shades are not a conflict', () => {
  const r = comparePair({ title: 'Blanket navy 150x200 cm', gtin: '4006381333931' }, { title: 'Blanket blue 150x200 cm', gtin: '4006381333931' });
  assert.equal(r.verdict, 'OK');
});

test('missing GTIN is never an automatic OK', () => {
  const r = comparePair({ title: 'Cutting board 40x30 cm purple' }, card);
  assert.equal(r.verdict, 'REVIEW');
});

test('different GTIN -> REJECT', () => {
  const r = comparePair({ title: 'Cutting board 40x30 cm purple', gtin: '036000291452' }, card);
  assert.equal(r.verdict, 'REJECT');
});

test('lesson: one GTIN shared by colour variants is detected', () => {
  const shared = findSharedGtins([
    { sku: 'C-RED', gtin: '4006381333931' },
    { sku: 'C-BLUE', gtin: '4006381333931' },
    { sku: 'X', gtin: '036000291452' },
  ]);
  assert.deepEqual(shared, [{ gtin: '04006381333931', skus: ['C-RED', 'C-BLUE'] }]);
});

test('lesson: two of your offers on one card are flagged', () => {
  const d = findDuplicateCards([{ offerId: 1, cardId: 'a' }, { offerId: 2, cardId: 'a' }, { offerId: 3, cardId: 'b' }]);
  assert.deepEqual(d, [{ cardId: 'a', offerIds: [1, 2] }]);
});
