import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEpisodes, retryDelayMs, classifyFailure, describe, groupMessages, isTransient } from '../skills/quiet-alerts/scripts/episodes.mjs';

const MIN = 60_000;

test('lesson: a short blip never reaches the owner', () => {
  const ep = createEpisodes({ minDurationMs: 30 * MIN, minConsecutive: 3 });
  assert.equal(ep.observe('api', { ok: false, code: 503, now: 0 }), null);
  assert.equal(ep.observe('api', { ok: false, code: 503, now: 5 * MIN }), null);
  assert.equal(ep.observe('api', { ok: true, now: 10 * MIN }), null);
});

test('lesson: one message when a lasting problem starts, one when it ends', () => {
  const ep = createEpisodes({ minDurationMs: 30 * MIN, minConsecutive: 3 });
  const sent = [];
  for (let t = 0; t <= 60; t += 10) {
    const m = ep.observe('api', { ok: false, code: 503, now: t * MIN });
    if (m) sent.push(m.kind);
  }
  const end = ep.observe('api', { ok: true, now: 70 * MIN });
  sent.push(end.kind);
  assert.deepEqual(sent, ['problem', 'resolved']);
});

test('permanent errors alert at once; busy does not', () => {
  const ep = createEpisodes();
  assert.equal(ep.observe('auth', { ok: false, code: 401, now: 0 }).kind, 'problem');
  assert.equal(ep.observe('label', { ok: false, code: 409, now: 0 }), null);
});

test('state survives a restart', () => {
  const ep1 = createEpisodes({ minDurationMs: 0, minConsecutive: 1 });
  ep1.observe('x', { ok: false, code: 503, now: 0 });
  const saved = JSON.parse(JSON.stringify(ep1.state));
  const ep2 = createEpisodes({ minDurationMs: 0, minConsecutive: 1 }, saved);
  assert.equal(ep2.observe('x', { ok: false, code: 503, now: 1 }), null);
});

test('lesson: ban, busy, transient and permanent are told apart', () => {
  assert.equal(classifyFailure({ status: 403, body: 'Your IP has been blocked' }), 'ban');
  assert.equal(classifyFailure({ status: 429, retryAfterSec: 86400 }), 'ban');
  assert.equal(classifyFailure({ status: 429, retryAfterSec: 30 }), 'transient');
  assert.equal(classifyFailure({ status: 409, body: 'shipment busy' }), 'busy');
  assert.equal(classifyFailure({ code: 'ECONNRESET' }), 'transient');
  assert.equal(classifyFailure({ status: 400, body: 'invalid parameter' }), 'permanent');
});

test('retry delay honours Retry-After and caps growth', () => {
  assert.equal(retryDelayMs(1, { retryAfter: '120' }), 120_000);
  assert.equal(retryDelayMs(1, { retryAfter: 'Wed, 21 Oct 2015 07:28:00 GMT', now: Date.parse('Wed, 21 Oct 2015 07:27:00 GMT') }), 60_000);
  assert.equal(retryDelayMs(30, { random: () => 1 }), 15 * MIN);
  const d = retryDelayMs(3, { random: () => 0 });
  assert.equal(d, 4_000);
});

test('lesson: every alert code has a plain sentence; unknown codes still say something useful', () => {
  const dict = { LABEL_REFUSED: 'The carrier refused the label: the parcel is too big for this service.' };
  assert.equal(describe('LABEL_REFUSED', dict), 'The carrier refused the label: the parcel is too big for this service. (LABEL_REFUSED)');
  assert.match(describe('WHAT', dict), /^Unexpected problem/);
});

test('grouping many messages', () => {
  const g = groupMessages([
    { kind: 'problem', code: 'X', key: 'a' }, { kind: 'problem', code: 'X', key: 'b' },
    { kind: 'problem', code: 'X', key: 'c' }, { kind: 'problem', code: 'X', key: 'd' },
    { kind: 'resolved', key: 'e' },
  ]);
  assert.equal(g[0].count, 4);
  assert.deepEqual(g[0].examples, ['a', 'b', 'c']);
  assert.equal(g.length, 2);
});

test('isTransient', () => {
  assert.equal(isTransient(502), true);
  assert.equal(isTransient(404), false);
  assert.equal(isTransient('ETIMEDOUT'), true);
});
