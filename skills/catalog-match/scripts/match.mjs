#!/usr/bin/env node
// Does a supplier product really match a marketplace catalog card?
// Default answer is NO: a card is attached only when nothing contradicts it.
// Zero dependencies. Multilingual keyword lists are small on purpose: extend them in
// ../reference/vocabulary.json for your languages.
//
// Usage:
//   node match.mjs pairs.json         -> verdict per pair (OK | REVIEW | REJECT) with reasons
//   node match.mjs pairs.json --json
//
// pairs.json = [ { "id": "...", "product": {...}, "card": {...} }, ... ]
// product/card fields: title, gtin, brand, color, quantity, attributes{...}

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const VOCAB = JSON.parse(readFileSync(join(here, '..', 'reference', 'vocabulary.json'), 'utf8'));

// ---------- GTIN / EAN / UPC ----------

export function normalizeGtin(code) {
  if (code === undefined || code === null) return null;
  const digits = String(code).replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  return digits.padStart(14, '0');
}

export function gtinValid(code) {
  const g = normalizeGtin(code);
  if (!g) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(g[i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(g[13]);
}

// ---------- text helpers ----------

export function fold(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/ß/g, 'ss');
}

const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter((t) => t.length > 1);

// ---------- quantity in pack ----------

export function extractQuantity(title) {
  const t = fold(title);
  for (const pattern of VOCAB.quantityPatterns) {
    const m = t.match(new RegExp(pattern));
    if (m) {
      const n = Number(m[1]);
      if (n > 1 && n < 1000) return n;
    }
  }
  return null;
}

// ---------- measures ----------

const UNIT = {
  mm: ['length', 0.1], cm: ['length', 1], m: ['length', 100], in: ['length', 2.54], '"': ['length', 2.54],
  ml: ['volume', 1], l: ['volume', 1000], ltr: ['volume', 1000], oz: ['volume', 29.5735],
  g: ['mass', 1], kg: ['mass', 1000], lb: ['mass', 453.592],
  w: ['power', 1],
};

/** Returns { length:[cm...], volume:[ml...], mass:[g...], power:[w...] } sorted, from free text. */
export function extractMeasures(text) {
  const t = fold(text).replace(/,(\d)/g, '.$1');
  const out = {};
  // "30x40x50 cm" style
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)(?:\s*x\s*(\d+(?:\.\d+)?))?\s*(mm|cm|m)\b/g)) {
    const [, a, b, c, u] = m;
    const [kind, f] = UNIT[u];
    out[kind] ??= [];
    for (const v of [a, b, c]) if (v) out[kind].push(Number(v) * f);
  }
  const rest = t.replace(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)(?:\s*x\s*(\d+(?:\.\d+)?))?\s*(mm|cm|m)\b/g, ' ');
  for (const m of rest.matchAll(/(\d+(?:\.\d+)?)\s*(mm|cm|m|in|ml|ltr|l|oz|kg|g|lb|w)\b/g)) {
    const [kind, f] = UNIT[m[2]];
    out[kind] ??= [];
    out[kind].push(Number(m[1]) * f);
  }
  for (const k of Object.keys(out)) out[k].sort((x, y) => y - x);
  return out;
}

// ---------- colours ----------

export function extractColors(text) {
  const t = ` ${tokens(text).join(' ')} `;
  const found = new Set();
  for (const [canonical, words] of Object.entries(VOCAB.colors)) {
    if (words.some((w) => t.includes(` ${fold(w)} `))) found.add(canonical);
  }
  return found;
}

function colorsConflict(a, b) {
  if (!a.size || !b.size) return false;
  for (const c of a) {
    if (b.has(c)) return false;
    const fam = VOCAB.colorFamilies[c] ?? [];
    for (const d of b) if (fam.includes(d)) return false;
  }
  return true;
}

// ---------- comparison ----------

function jaccard(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function comparePair(product, card, opts = {}) {
  const tolerance = opts.measureTolerance ?? 0.03;
  const minTitleSimilarity = opts.minTitleSimilarity ?? 0.2;
  const reject = [];
  const review = [];

  // 1. GTIN
  const pg = normalizeGtin(product.gtin);
  const cg = normalizeGtin(card.gtin);
  if (product.gtin && !gtinValid(product.gtin)) review.push(`product GTIN "${product.gtin}" has an invalid check digit`);
  if (pg && cg && pg !== cg) reject.push(`GTIN differs: product ${product.gtin} vs card ${card.gtin}`);
  if (!pg || !cg) review.push('GTIN missing on one side: a name match alone is not proof');

  // 2. Quantity in pack
  const pq = product.quantity ?? extractQuantity(product.title) ?? 1;
  const cq = card.quantity ?? extractQuantity(card.title) ?? 1;
  if (pq !== cq) reject.push(`pack quantity differs: product ${pq} vs card ${cq}`);

  // 3. Colour
  const pc = product.color ? extractColors(product.color) : extractColors(product.title);
  const cc = card.color ? extractColors(card.color) : extractColors(card.title);
  if (colorsConflict(pc, cc)) reject.push(`colour differs: product ${[...pc].join('/')} vs card ${[...cc].join('/')}`);
  if (pc.size && !cc.size) review.push(`card has no colour, product is ${[...pc].join('/')}: check the card photo`);

  // 4. Measures (only compare kinds present on both sides)
  const pm = extractMeasures(`${product.title} ${Object.values(product.attributes ?? {}).join(' ')}`);
  const cm = extractMeasures(`${card.title} ${Object.values(card.attributes ?? {}).join(' ')}`);
  for (const kind of Object.keys(pm)) {
    if (!cm[kind]) continue;
    const a = pm[kind][0];
    const b = cm[kind][0];
    if (Math.abs(a - b) / Math.max(a, b) > tolerance) {
      reject.push(`${kind} differs: product ${round(a)} vs card ${round(b)} (largest value, normalised units)`);
    }
  }

  // 5. Brand
  if (product.brand && card.brand && fold(product.brand).replace(/\W/g, '') !== fold(card.brand).replace(/\W/g, '')) {
    review.push(`brand differs: "${product.brand}" vs "${card.brand}"`);
  }

  // 6. Title similarity (catches "mug" vs "jug" with a shared GTIN typo)
  const sim = jaccard(tokens(product.title), tokens(card.title));
  if (sim < minTitleSimilarity) review.push(`titles look different (similarity ${sim.toFixed(2)}): confirm it is the same kind of item`);

  const verdict = reject.length ? 'REJECT' : review.length ? 'REVIEW' : 'OK';
  return { verdict, reasons: [...reject, ...review], titleSimilarity: Number(sim.toFixed(2)) };
}

const round = (x) => Math.round(x * 10) / 10;

// ---------- account-level audits ----------

/**
 * One GTIN used by several of a supplier's SKUs usually means colour/size variants share a code.
 * Auto-matching those by GTIN puts several offers on one card and the marketplace ends them.
 * products: [{ sku, gtin }]
 */
export function findSharedGtins(products) {
  const by = new Map();
  for (const p of products) {
    const g = normalizeGtin(p.gtin);
    if (!g) continue;
    if (!by.has(g)) by.set(g, []);
    by.get(g).push(p.sku);
  }
  return [...by.entries()].filter(([, skus]) => new Set(skus).size > 1).map(([gtin, skus]) => ({ gtin, skus: [...new Set(skus)] }));
}

/**
 * Two of YOUR offers on the same catalog card is the strongest mismatch signal there is:
 * in practice one of them is almost always a different colour or pattern.
 * offers: [{ offerId, cardId, sku? }]
 */
export function findDuplicateCards(offers) {
  const by = new Map();
  for (const o of offers) {
    if (!o.cardId) continue;
    if (!by.has(o.cardId)) by.set(o.cardId, []);
    by.get(o.cardId).push(o.offerId);
  }
  return [...by.entries()].filter(([, ids]) => ids.length > 1).map(([cardId, offerIds]) => ({ cardId, offerIds }));
}

function main(argv) {
  const file = argv[2];
  if (!file) {
    console.error('usage: node match.mjs <pairs.json|-> [--json]');
    process.exit(2);
  }
  const input = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  if (!Array.isArray(input)) {
    // Audit mode: { "products": [{sku,gtin}], "offers": [{offerId,cardId}] }
    const shared = input.products ? findSharedGtins(input.products) : [];
    const dup = input.offers ? findDuplicateCards(input.offers) : [];
    if (argv.includes('--json')) { console.log(JSON.stringify({ sharedGtins: shared, duplicateCards: dup }, null, 2)); return; }
    console.log(`GTINs shared by several SKUs: ${shared.length}`);
    for (const s of shared) console.log(`  ${s.gtin}: ${s.skus.join(', ')}  -> do not auto-match by GTIN`);
    console.log(`Cards holding more than one of your offers: ${dup.length}`);
    for (const d of dup) console.log(`  card ${d.cardId}: offers ${d.offerIds.join(', ')}  -> review: one is probably another variant`);
    return;
  }
  const pairs = input;
  const results = pairs.map((p, i) => ({ id: p.id ?? String(i + 1), ...comparePair(p.product, p.card) }));
  if (argv.includes('--json')) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }
  const count = { OK: 0, REVIEW: 0, REJECT: 0 };
  for (const r of results) count[r.verdict]++;
  console.log(`OK ${count.OK}  |  REVIEW ${count.REVIEW}  |  REJECT ${count.REJECT}\n`);
  for (const r of results.filter((x) => x.verdict !== 'OK')) {
    console.log(`${r.verdict.padEnd(6)} ${r.id}: ${r.reasons.join('; ')}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv);
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }
}
