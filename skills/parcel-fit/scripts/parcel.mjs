#!/usr/bin/env node
// Will this parcel be accepted by a carrier service, and what weight will it be billed at?
// Zero dependencies. Centimetres and kilograms.
//
// Usage:
//   node parcel.mjs check.json          -> table of services: fits? chargeable kg, reason, price
//   node parcel.mjs check.json --json
//
// check.json = { "parcel": {...}, "services": [...] }  (see ../reference/input-format.md)

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sortDesc = (dims) => [...dims].map(Number).sort((a, b) => b - a);

export function volumetricKg(dims, divisor) {
  if (!divisor) return 0;
  const [a, b, c] = dims;
  return (a * b * c) / divisor;
}

/**
 * Outer box of N identical units packed together.
 * 'stack' stacks along the smallest side (a common way suppliers ship multiples in one carton);
 * 'separate' means one parcel per unit (the default assumption for dropshipping unless the supplier
 * confirms otherwise).
 */
export function combineUnits(unitDims, qty, mode = 'separate') {
  const d = sortDesc(unitDims);
  if (qty <= 1 || mode === 'separate') return { parcels: Math.max(1, qty), dims: d };
  if (mode === 'stack') return { parcels: 1, dims: sortDesc([d[0], d[1], d[2] * qty]) };
  throw new Error(`unknown packing mode "${mode}" (separate | stack)`);
}

/**
 * Check one parcel against one service.
 * service: { name, maxDims?:[l,w,h], maxLongestSide?, maxSumOfSides?, maxLengthPlusGirth?,
 *            maxWeightKg?, divisor?, weightLimitUsesChargeable?:true, price?|priceTable? }
 */
export function checkService(parcel, service) {
  const dims = sortDesc(parcel.dims);
  const reasons = [];
  const actual = Number(parcel.weightKg);
  const vol = volumetricKg(dims, service.divisor);
  const chargeable = Math.max(actual, vol);

  if (service.maxDims) {
    // Orientation does not matter: compare sorted sides with sorted limits.
    const lim = sortDesc(service.maxDims);
    dims.forEach((side, i) => {
      if (side > lim[i]) reasons.push(`side ${side} cm > limit ${lim[i]} cm (sorted ${dims.join('x')} vs ${lim.join('x')})`);
    });
  }
  if (service.maxLongestSide && dims[0] > service.maxLongestSide) {
    reasons.push(`longest side ${dims[0]} cm > ${service.maxLongestSide} cm`);
  }
  if (service.maxSumOfSides) {
    const sum = dims[0] + dims[1] + dims[2];
    if (sum > service.maxSumOfSides) reasons.push(`sum of sides ${sum} cm > ${service.maxSumOfSides} cm`);
  }
  if (service.maxLengthPlusGirth) {
    const lg = dims[0] + 2 * (dims[1] + dims[2]);
    if (lg > service.maxLengthPlusGirth) reasons.push(`length + girth ${lg} cm > ${service.maxLengthPlusGirth} cm`);
  }
  if (service.maxWeightKg) {
    // Many services apply the weight limit to the CHARGEABLE weight, not just the scale weight.
    const w = service.weightLimitUsesChargeable === false ? actual : chargeable;
    const label = service.weightLimitUsesChargeable === false ? 'actual' : 'chargeable';
    if (w > service.maxWeightKg) reasons.push(`${label} weight ${w.toFixed(1)} kg > ${service.maxWeightKg} kg`);
  }

  let price = null;
  if (Number.isInteger(service.price)) price = service.price;
  else if (Array.isArray(service.priceTable)) {
    const row = service.priceTable.find((r) => r.upToKg === undefined || r.upToKg === null || chargeable <= r.upToKg);
    price = row ? row.price : null;
    if (!row) reasons.push(`no price row for ${chargeable.toFixed(1)} kg`);
  }

  return {
    service: service.name,
    fits: reasons.length === 0,
    actualKg: round1(actual),
    volumetricKg: round1(vol),
    chargeableKg: round1(chargeable),
    price,
    reasons,
    source: service.source ?? null,
    checkedAt: service.checkedAt ?? null,
  };
}

const round1 = (x) => Math.round(x * 10) / 10;

/**
 * Data sanity before any decision. Feeds often carry a "max load 120 kg" or the product size
 * instead of the packed box. Returns a list of warnings (empty = looks plausible).
 */
export function sanityWarnings(parcel) {
  const w = [];
  const dims = sortDesc(parcel.dims);
  if (dims.length !== 3 || dims.some((d) => !(d > 0))) w.push('dimensions must be three positive numbers in cm');
  const kg = Number(parcel.weightKg);
  if (!(kg > 0)) w.push('weight must be a positive number in kg');
  if (w.length) return w;
  const m3 = (dims[0] * dims[1] * dims[2]) / 1e6;
  const density = kg / m3; // kg per cubic metre
  if (density > 2500) w.push(`density ${Math.round(density)} kg/m3 is implausible for a parcel: is the weight a load capacity, or are the dimensions in metres/mm?`);
  if (density < 5 && kg > 1) w.push(`density ${Math.round(density)} kg/m3 is very low: are these the dimensions of the assembled product rather than the box?`);
  if (dims[0] > 300) w.push(`longest side ${dims[0]} cm: check the unit (mm vs cm)`);
  return w;
}

/** All services, cheapest fitting first; non-fitting ones after, with reasons. */
export function rankServices(parcel, services) {
  const parcels = parcel.quantity && parcel.quantity > 1
    ? combineUnits(parcel.dims, parcel.quantity, parcel.packing ?? 'separate')
    : { parcels: 1, dims: sortDesc(parcel.dims) };
  const unitWeight = Number(parcel.weightKg);
  const perParcelWeight = parcels.parcels === 1 && (parcel.quantity ?? 1) > 1
    ? unitWeight * parcel.quantity
    : unitWeight;
  const p = { dims: parcels.dims, weightKg: perParcelWeight };
  const warnings = sanityWarnings(p);
  const rows = services.map((s) => {
    const r = checkService(p, s);
    r.parcels = parcels.parcels;
    r.totalPrice = r.price === null ? null : r.price * parcels.parcels;
    return r;
  });
  rows.sort((a, b) => {
    if (a.fits !== b.fits) return a.fits ? -1 : 1;
    if (a.totalPrice === null) return 1;
    if (b.totalPrice === null) return -1;
    return a.totalPrice - b.totalPrice;
  });
  return { parcel: { ...p, parcels: parcels.parcels }, warnings, rows };
}

function main(argv) {
  const file = argv[2];
  if (!file) {
    console.error('usage: node parcel.mjs <check.json|-> [--json]');
    process.exit(2);
  }
  const input = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  const res = rankServices(input.parcel, input.services);
  if (argv.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  const { parcel } = res;
  console.log(`Parcel ${parcel.dims.join('x')} cm, ${parcel.weightKg} kg${parcel.parcels > 1 ? ` x ${parcel.parcels} parcels` : ''}`);
  for (const w of res.warnings) console.log(`WARNING: ${w}`);
  const stale = res.rows.filter((r) => !r.checkedAt);
  if (stale.length) console.log(`NOTE: ${stale.length} service(s) have no "checkedAt": limits may be outdated, confirm them from the carrier/marketplace API.`);
  for (const r of res.rows) {
    const price = r.totalPrice === null ? '-' : (r.totalPrice / 100).toFixed(2);
    console.log(`${r.fits ? 'OK  ' : 'NO  '} ${r.service.padEnd(28)} chargeable ${String(r.chargeableKg).padStart(6)} kg  price ${price}${r.reasons.length ? '  <- ' + r.reasons.join('; ') : ''}`);
  }
  const best = res.rows.find((r) => r.fits);
  console.log(best ? `\nCheapest that fits: ${best.service}` : '\nNo service fits. Do not list this product with these services.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv);
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}
