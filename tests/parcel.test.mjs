import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkService, rankServices, volumetricKg, sanityWarnings, combineUnits } from '../skills/parcel-fit/scripts/parcel.mjs';

test('volumetric weight', () => {
  assert.equal(volumetricKg([100, 50, 60], 6000), 50);
  assert.equal(volumetricKg([100, 50, 60], null), 0);
});

test('lesson: an 18 kg parcel becomes 47 kg at divisor 5000 and is refused', () => {
  const parcel = { dims: [106, 60, 37], weightKg: 18 };
  const noDivisor = checkService(parcel, { name: 'by scale weight', maxDims: [150, 100, 100], maxWeightKg: 31.5 });
  const abroad = checkService(parcel, { name: 'abroad', maxDims: [150, 100, 100], maxWeightKg: 31.5, divisor: 5000 });
  assert.equal(noDivisor.fits, true);
  assert.equal(abroad.fits, false);
  assert.equal(abroad.chargeableKg, 47.1);
  assert.match(abroad.reasons[0], /chargeable weight/);
});

test('orientation does not matter: sides are compared sorted', () => {
  const r = checkService({ dims: [38, 64, 41], weightKg: 5 }, { name: 'locker', maxDims: [64, 41, 38], maxWeightKg: 25 });
  assert.equal(r.fits, true);
});

test('lesson: an 80 cm cube limit rejects a 97 cm side even if the sum of sides would pass', () => {
  const r = checkService({ dims: [97, 30, 30], weightKg: 10 }, { name: 'courier', maxDims: [80, 80, 80], maxWeightKg: 30 });
  assert.equal(r.fits, false);
});

test('sum of sides and length + girth limits', () => {
  const svc = { name: 's', maxSumOfSides: 220, maxLengthPlusGirth: 300 };
  assert.equal(checkService({ dims: [120, 60, 50], weightKg: 1 }, svc).fits, false);
  assert.equal(checkService({ dims: [100, 50, 40], weightKg: 1 }, svc).fits, true);
});

test('weight limit on actual weight only when the service says so', () => {
  const parcel = { dims: [100, 100, 100], weightKg: 5 };
  assert.equal(checkService(parcel, { name: 'a', maxWeightKg: 30, divisor: 6000 }).fits, false);
  assert.equal(checkService(parcel, { name: 'b', maxWeightKg: 30, divisor: 6000, weightLimitUsesChargeable: false }).fits, true);
});

test('cheapest fitting service first; price table by chargeable kg', () => {
  const { rows } = rankServices({ dims: [40, 30, 20], weightKg: 3 }, [
    { name: 'courier', maxDims: [120, 60, 60], maxWeightKg: 31.5, divisor: 6000, priceTable: [{ upToKg: 5, price: 1500 }, { price: 2500 }] },
    { name: 'locker', maxDims: [64, 41, 38], maxWeightKg: 25, price: 1200 },
    { name: 'tiny', maxDims: [20, 20, 20], maxWeightKg: 2, price: 500 },
  ]);
  assert.deepEqual(rows.map((r) => r.service), ['locker', 'courier', 'tiny']);
  assert.equal(rows[1].price, 1500);
  assert.equal(rows[2].fits, false);
});

test('lesson: dropshipping multiples default to one parcel (and one label) per unit', () => {
  const r = rankServices({ dims: [40, 30, 20], weightKg: 3, quantity: 3 }, [{ name: 'locker', maxDims: [64, 41, 38], maxWeightKg: 25, price: 1200 }]);
  assert.equal(r.parcel.parcels, 3);
  assert.equal(r.rows[0].totalPrice, 3600);
});

test('lesson: when the supplier confirms one carton, units are stacked', () => {
  assert.deepEqual(combineUnits([50, 25, 10], 4, 'stack'), { parcels: 1, dims: [50, 40, 25] });
  const r = rankServices({ dims: [50, 25, 10], weightKg: 1.25, quantity: 4, packing: 'stack' }, [{ name: 'locker', maxDims: [64, 41, 38], maxWeightKg: 25, price: 1200 }]);
  assert.equal(r.parcel.parcels, 1);
  assert.equal(r.parcel.weightKg, 5);
  assert.equal(r.rows[0].fits, true);
});

test('lesson: a "max load 120 kg" read as weight is flagged as implausible', () => {
  assert.equal(sanityWarnings({ dims: [60, 40, 10], weightKg: 11.6 }).length, 0);
  assert.match(sanityWarnings({ dims: [60, 40, 10], weightKg: 120 })[0], /implausible/);
  assert.match(sanityWarnings({ dims: [1200, 600, 400], weightKg: 10 }).join(' '), /unit/);
});
