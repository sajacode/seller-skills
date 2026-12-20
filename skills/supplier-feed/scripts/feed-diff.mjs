#!/usr/bin/env node
// Compare two snapshots of a supplier feed and decide what is SAFE to sync.
// Never pushes anything itself: it prints a plan of actions for a human or another tool.
// Zero dependencies. Reads JSON arrays or CSV (first row = header).
//
// Usage:
//   node feed-diff.mjs previous.(json|csv) current.(json|csv) [--state state.json] [--config cfg.json] [--json]
//
// Required columns: sku, price (purchase price, decimal), stock (integer). Optional: gtin, title.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DEFAULTS = {
  stockBuffer: 2,            // publish supplier stock minus this (feeds lag behind the warehouse)
  maxFeedShrink: 0.2,        // abort if the feed has >20% fewer products than last time
  priceRiseHold: 0.15,       // hold the offer if purchase price rose more than 15%
  priceDropReview: 0.4,      // a >40% drop is more often a feed error than a real sale
  missingRunsBeforeEnd: 3,   // only end an offer after it is missing in N consecutive snapshots
  requireGtin: false,        // set true for marketplaces that match on GTIN
  maxChanges: 300,           // abort if more offers would change at once: check before applying
  // What the feed's price means. Suppliers differ, and mixing net and gross makes offers sell below cost.
  priceIncludesTax: null,    // true | false. Required: null makes the plan refuse to run.
  taxRate: 0,                // used to convert gross feed prices to net when priceIncludesTax is true
};

// ---------- CSV ----------

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  const delim = detectDelimiter(text);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  const keys = head.map((h) => h.trim().replace(/^\uFEFF/, '').toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

function detectDelimiter(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const counts = [',', ';', '\t'].map((d) => [d, first.split(d).length]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][0];
}

/** "1 234,56" / "1,234.56" / "12.5" -> number */
export function parseDecimal(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/\s|\u00a0/g, '');
  if (s === '') return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return Number(s);
}

export function loadSnapshot(path) {
  const text = readFileSync(path, 'utf8');
  const items = path.toLowerCase().endsWith('.json') ? JSON.parse(text) : parseCsv(text);
  return items.map((it) => ({
    sku: String(it.sku ?? '').trim(),
    price: parseDecimal(it.price),
    stock: Number.parseInt(it.stock, 10),
    gtin: it.gtin ? String(it.gtin).trim() : '',
    title: it.title ?? '',
  }));
}

// ---------- the plan ----------

/**
 * prev, curr: arrays of {sku, price, stock, gtin?}
 * state: { missing: { [sku]: runs } } carried between runs
 * returns { abort?, actions: [...], state, summary }
 */
export function planSync(prev, curr, state = { missing: {} }, cfg = {}) {
  const c = { ...DEFAULTS, ...cfg };
  const actions = [];
  const nextState = { missing: { ...(state.missing ?? {}) } };

  if (c.priceIncludesTax !== true && c.priceIncludesTax !== false) {
    return { abort: 'config.priceIncludesTax is not set: confirm with the supplier whether feed prices are net or gross', actions, state, summary: {} };
  }
  const toNet = (p) => (c.priceIncludesTax ? p / (1 + c.taxRate) : p);
  prev = prev.map((it) => ({ ...it, price: toNet(it.price) }));
  curr = curr.map((it) => ({ ...it, price: toNet(it.price) }));

  // Guard 1: empty or truncated feed. Syncing it would zero out the whole shop.
  if (!curr.length) return { abort: 'current feed is empty: not syncing anything', actions, state, summary: {} };
  if (prev.length && curr.length < prev.length * (1 - c.maxFeedShrink)) {
    return {
      abort: `current feed has ${curr.length} products vs ${prev.length} before (more than ${c.maxFeedShrink * 100}% fewer): looks truncated, not syncing`,
      actions, state, summary: {},
    };
  }

  // Guard 2: duplicates make every later decision ambiguous.
  const seen = new Map();
  for (const it of curr) {
    if (!it.sku) { actions.push({ type: 'skip', sku: '', reason: 'row without SKU' }); continue; }
    if (seen.has(it.sku)) actions.push({ type: 'review', sku: it.sku, reason: 'duplicate SKU in feed: using the first row' });
    else seen.set(it.sku, it);
  }

  const before = new Map(prev.map((it) => [it.sku, it]));

  for (const [sku, it] of seen) {
    delete nextState.missing[sku];
    if (!Number.isFinite(it.price) || it.price <= 0) {
      actions.push({ type: 'hold', sku, reason: `invalid price "${it.price}"` });
      continue;
    }
    if (!Number.isInteger(it.stock) || it.stock < 0) {
      actions.push({ type: 'hold', sku, reason: `invalid stock "${it.stock}"` });
      continue;
    }
    if (c.requireGtin && !it.gtin) {
      actions.push({ type: 'skip', sku, reason: 'no GTIN: cannot be matched to a catalog card safely' });
      continue;
    }
    const publishStock = Math.max(0, it.stock - c.stockBuffer);
    const old = before.get(sku);
    if (!old) {
      actions.push({ type: 'new', sku, price: it.price, publishStock, reason: 'new in feed: run catalog-match before listing' });
      continue;
    }
    const change = old.price > 0 ? (it.price - old.price) / old.price : 0;
    if (change > c.priceRiseHold) {
      actions.push({ type: 'hold', sku, oldPrice: old.price, price: it.price, publishStock: 0,
        reason: `purchase price +${(change * 100).toFixed(0)}%: pause the offer and recompute the selling price` });
      continue;
    }
    if (change < -c.priceDropReview) {
      actions.push({ type: 'review', sku, oldPrice: old.price, price: it.price,
        reason: `purchase price ${(change * 100).toFixed(0)}%: likely a feed error, do not lower the selling price automatically` });
      continue;
    }
    if (change !== 0) actions.push({ type: 'reprice', sku, oldPrice: old.price, price: it.price, reason: `purchase price ${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%` });
    const oldPublish = Math.max(0, old.stock - c.stockBuffer);
    if (publishStock !== oldPublish) actions.push({ type: 'stock', sku, publishStock, reason: `supplier stock ${old.stock} -> ${it.stock}` });
  }

  for (const [sku] of before) {
    if (seen.has(sku)) continue;
    const runs = (nextState.missing[sku] ?? 0) + 1;
    nextState.missing[sku] = runs;
    if (runs >= c.missingRunsBeforeEnd) actions.push({ type: 'end', sku, reason: `missing from feed ${runs} times in a row` });
    else actions.push({ type: 'stock', sku, publishStock: 0, reason: `missing from feed (${runs}/${c.missingRunsBeforeEnd}): stock 0, keep the offer` });
  }

  const summary = {};
  for (const a of actions) summary[a.type] = (summary[a.type] ?? 0) + 1;
  const changing = actions.filter((a) => a.type !== 'skip' && a.type !== 'review').length;
  if (changing > c.maxChanges) {
    return {
      abort: `${changing} offers would change at once (limit ${c.maxChanges}): review the plan with --json before applying`,
      actions, state, summary,
    };
  }
  return { actions, state: nextState, summary };
}

function main(argv) {
  const [prevPath, currPath] = [argv[2], argv[3]];
  if (!prevPath || !currPath) {
    console.error('usage: node feed-diff.mjs <previous> <current> [--state state.json] [--config cfg.json] [--json]');
    process.exit(2);
  }
  const flag = (name) => { const i = argv.indexOf(name); return i > 0 ? argv[i + 1] : undefined; };
  const statePath = flag('--state');
  const cfgPath = flag('--config');
  const state = statePath && existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { missing: {} };
  const cfg = cfgPath ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {};
  const res = planSync(loadSnapshot(prevPath), loadSnapshot(currPath), state, cfg);
  if (res.abort) {
    console.error(`ABORT: ${res.abort}`);
    process.exit(3);
  }
  if (statePath) writeFileSync(statePath, JSON.stringify(res.state, null, 2));
  if (argv.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.log(Object.entries(res.summary).map(([k, v]) => `${k}: ${v}`).join('  |  ') || 'no changes');
  for (const a of res.actions.filter((x) => x.type !== 'stock' || x.reason.startsWith('missing'))) {
    console.log(`${a.type.toUpperCase().padEnd(8)} ${a.sku}  ${a.reason}`);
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
