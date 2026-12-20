---
name: quiet-alerts
description: Use when designing, building or fixing notifications from shop automation (email, Telegram, Slack, SMS, push), when the owner gets too many alerts or missed an important one, when handling API errors, retries, rate limits or bans, or when adding a monitor or guard job.
---

# Quiet Alerts

## Overview

An owner who gets 50 alerts a week stops reading them and misses the one that matters. An automation that retries blindly during a ban makes the ban longer.

**Core principle:** an alert is **something a human must do now**. Everything else is a log line or part of a daily summary.

## The Iron Law

```
ONE PROBLEM = ONE MESSAGE WHEN IT STARTS + ONE WHEN IT ENDS, IN PLAIN LANGUAGE, WITH THE NEXT STEP
```

## When to Use

- Adding any monitor, guard, cron job or integration that can fail
- "I get too many notifications" or "why didn't anyone tell me?"
- HTTP 429/403, timeouts, a "busy" response, or an IP or token ban from a marketplace or supplier

## Process

### 1. Classify every failure

`scripts/episodes.mjs` → `classifyFailure({ status, code, body, retryAfterSec })`:

| Class | Examples | Handling |
|---|---|---|
| `busy` | 409, "in progress", "locked" | Retry in about 2 min. No alert. Do not use long backoff for these. |
| `transient` | timeouts, 5xx, 429 with a short Retry-After | Back off (`retryDelayMs`, honours Retry-After). Alert only if it lasts. |
| `ban` | 403 with "blocked/captcha", 429 with Retry-After over 1 h | **Stop all calls to that host**, alert once, wait for a human. Retrying can extend a ban. |
| `permanent` | 400 validation, 401/403 auth | Do not retry. Alert now. |

### 2. Track episodes, not events

```js
import { createEpisodes } from './episodes.mjs';
const ep = createEpisodes({ minDurationMs: 30 * 60_000, minConsecutive: 3 }, loadState());
const msg = ep.observe('supplier-api', { ok: false, code: 503, now: Date.now() });
if (msg) notify(render(msg));
saveState(ep.state);   // survives restarts, so no repeat alert after a reboot
```

### 3. Write for a phone screen

```
⚠️ What happened, as one human sentence
Affects: order / offer / service (count)
Since: when it started
Next step: a concrete action, or "nothing, retrying automatically until 14:30"
(TECHNICAL_CODE)
```

Keep a dictionary `code → sentence` (`describe()`) next to the code that raises the errors, and add a test that fails when a code has no sentence. Group many items with the same problem into one message (`groupMessages()`), with a count and 3 examples. Use the owner's language.

### 4. Route by urgency

- **Now** (money, orders, account blocks): urgent channel, any hour.
- **Today**: daily summary.
- **Log**: success messages, retries that recovered.

Do not spawn AI agents or expensive jobs on every event. Trigger them only on real failures or a human request.

## Rate limits: prevent instead of alerting

- One shared request gate per API and per host. Every job goes through it, feed downloads included.
- Per-IP limits count **everything** from your network, including browsers open on that site.
- No unbounded loops against production APIs from one-off scripts.
- Prefer the supplier's official feed or API, and respect their terms. If automation keeps getting blocked, ask the supplier for an integration instead of working around their protections.
- A hold set because of a ban must be lifted when the ban ends. Probe lightly and release by runbook.

## Red Flags

- Tests that can send real notifications: the notifier must refuse outside production
- Bare error codes or stack traces in a message
- "Label created OK" messages in the main channel
- Lock files left after a restart: check them after every stop and start

## Supporting files

- `scripts/episodes.mjs`: `classifyFailure`, `retryDelayMs`, `createEpisodes`, `describe`, `groupMessages`, zero dependencies
