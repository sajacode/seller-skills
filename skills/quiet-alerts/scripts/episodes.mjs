// Alerting without spam: transient-error filtering, retry delays and "episodes".
// One problem = one message when it starts (after it has lasted long enough) and one when it ends.
// Zero dependencies. Import it into your own monitor:
//
//   import { isTransient, retryDelayMs, createEpisodes } from './episodes.mjs';
//   const ep = createEpisodes({ minDurationMs: 30 * 60_000, minConsecutive: 3 }, savedState);
//   const msg = ep.observe('shipping-api', { ok: false, code: 503, now: Date.now() });
//   if (msg) send(msg);          // null most of the time: that is the point
//   save(ep.state);

const TRANSIENT_HTTP = new Set([408, 425, 429, 500, 502, 503, 504]);
const TRANSIENT_CODES = new Set(['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENOTFOUND', 'EPIPE', 'UND_ERR_SOCKET']);

/** Errors worth retrying quietly before anyone is told. */
export function isTransient(codeOrStatus) {
  if (typeof codeOrStatus === 'number') return TRANSIENT_HTTP.has(codeOrStatus);
  return TRANSIENT_CODES.has(String(codeOrStatus));
}

const BAN_TEXT = /\b(banned|blocked|captcha|access denied|too many requests from your ip|forbidden by policy)\b/i;
const BUSY_TEXT = /\b(busy|in progress|locked|try again (?:shortly|in a moment))\b/i;

/**
 * Decide how to react to a failure. The categories need very different handling:
 *  - 'ban'       stop ALL calls to that host, alert once, wait for a human. Retrying can extend a ban.
 *  - 'busy'      the other side is still working: retry soon (about 2 min), no alert.
 *  - 'transient' network/5xx/429: back off, alert only if it lasts.
 *  - 'permanent' bad request, auth, validation: do not retry, alert now.
 */
export function classifyFailure({ status, code, body = '', retryAfterSec } = {}) {
  const text = String(body ?? '');
  if (BAN_TEXT.test(text) && (status === 403 || status === 429 || status === undefined)) return 'ban';
  if (status === 429 && retryAfterSec !== undefined && retryAfterSec > 3600) return 'ban';
  if (status === 409 || status === 423 || BUSY_TEXT.test(text)) return 'busy';
  if (isTransient(status ?? code)) return 'transient';
  return 'permanent';
}

/**
 * Turn an internal code into a sentence the owner can act on.
 * Keep the dictionary next to the code that raises errors, and test that every code has a sentence.
 */
export function describe(code, dictionary, detail = '') {
  const sentence = dictionary[code];
  if (!sentence) return `Unexpected problem, needs a look (${code})${detail ? `: ${detail}` : ''}`;
  return `${sentence}${detail ? ` ${detail}` : ''} (${code})`;
}

/**
 * Delay before the next attempt. Respects Retry-After (seconds or HTTP date) and caps growth.
 * Exponential backoff with jitter; attempt starts at 1.
 */
export function retryDelayMs(attempt, { retryAfter, baseMs = 2_000, capMs = 15 * 60_000, now = Date.now(), random = Math.random } = {}) {
  if (retryAfter !== undefined && retryAfter !== null && retryAfter !== '') {
    const secs = Number(retryAfter);
    if (Number.isFinite(secs)) return Math.min(capMs, Math.max(0, secs * 1000));
    const at = Date.parse(retryAfter);
    if (Number.isFinite(at)) return Math.min(capMs, Math.max(0, at - now));
  }
  const exp = Math.min(capMs, baseMs * 2 ** (attempt - 1));
  return Math.round(exp / 2 + random() * (exp / 2));
}

/**
 * Episode tracker.
 * observe(key, { ok, code, detail, now }) returns a message object to send, or null.
 * A message is produced:
 *   - when a failure has lasted >= minDurationMs AND happened >= minConsecutive times in a row
 *     (non-transient failures skip the waiting and alert on the first occurrence if urgent=true);
 *   - once, when an alerted episode recovers.
 */
export function createEpisodes({ minDurationMs = 30 * 60_000, minConsecutive = 3 } = {}, state = {}) {
  const st = state;
  return {
    get state() { return st; },
    observe(key, { ok, code = null, detail = '', now = Date.now(), urgent = false, category }) {
      const e = st[key];
      if (ok) {
        if (!e) return null;
        delete st[key];
        if (!e.alerted) return null; // never told anyone, so nothing to "resolve"
        return { kind: 'resolved', key, since: e.since, durationMs: now - e.since, count: e.count };
      }
      if (!e) {
        st[key] = { since: now, count: 1, code, detail, alerted: false };
      } else {
        e.count++;
        e.code = code;
        e.detail = detail;
      }
      const cur = st[key];
      if (cur.alerted) return null; // already told: stay quiet until it is fixed
      const longEnough = now - cur.since >= minDurationMs && cur.count >= minConsecutive;
      const cat = category ?? (code === null ? 'transient'
        : classifyFailure(typeof code === 'number' ? { status: code, body: detail } : { code, body: detail }));
      const immediate = urgent || cat === 'ban' || cat === 'permanent';
      if (longEnough || immediate) {
        cur.alerted = true;
        return { kind: 'problem', key, since: cur.since, count: cur.count, code: cur.code, detail: cur.detail };
      }
      return null;
    },
  };
}

/** Group many messages of the same kind into one line with a few examples. */
export function groupMessages(messages, { examples = 3 } = {}) {
  const groups = new Map();
  for (const m of messages) {
    const k = `${m.kind}:${m.code ?? ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  return [...groups.values()].map((list) => ({
    kind: list[0].kind,
    code: list[0].code ?? null,
    count: list.length,
    examples: list.slice(0, examples).map((m) => m.key),
  }));
}
