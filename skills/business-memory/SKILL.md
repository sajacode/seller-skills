---
name: business-memory
description: Use whenever the business owner states a fact, number, decision, correction or preference about the business (suppliers, costs, prices, channels, returns, rules like "never do X"), or says "I already told you this" — saves it to durable project memory so no future session asks again, and reads that memory before acting.
---

# Business Memory

## Overview

The most common frustration of owners working with AI: "I repeat this in every chat." Each session starts empty unless knowledge is written down where the next session will find it.

**Core principle:** save in the same turn you hear it, in one agreed place, one fact per note.

## The Iron Law

```
A FACT, DECISION OR CORRECTION FROM THE OWNER IS SAVED BEFORE THE TURN ENDS. DO NOT ASK "SHOULD I SAVE THIS?"
```

## What to save

- **Facts and numbers:** costs, supplier terms, limits, contract numbers (never passwords or tokens)
- **Decisions** with date and reason: "from 1 March we stop selling X, because Y"
- **Corrections of behaviour:** "never message customers without asking me", "margin means % of purchase cost"
- **Incidents with consequences:** a lost parcel, a dispute, a channel rule change, and what it cost

Do **not** save: credentials, full customer personal data, things already in the code or git history, chat-only trivia.

## Where

Agree on one place with the owner and keep to it. A layout that works:

```
memory/
  MEMORY.md                 # index: one line per note: [title](file.md): hook
  supplier-terms-acme.md    # one topic per file
  decision-pricing-2027.md
```

Each note:

```markdown
---
name: decision-pricing-2027
description: one line used to decide relevance later
type: fact | decision | correction | reference
---
The fact, with absolute dates (15.03.2027, not "tomorrow").
**Why:** the reason the owner gave
**How to apply:** what to do differently because of it
```

Rules that must hold in **every** session ("never pay without approval") also go into the project's `CLAUDE.md`.

## Process

1. **Before acting:** read `MEMORY.md` and open the notes that match the task. A note that names a file, setting or price may be outdated: verify it before relying on it.
2. **When the owner tells you something:** search for an existing note → update it, or create a new one → add or refresh the index line.
3. **Unclear statement:** save your interpretation and tell the owner in one sentence, so they can correct it.
4. **Wrong note:** fix or delete it. Stale memory is worse than none.
5. **Say what you saved,** in one sentence: what and where.

## Red Flags

- Inventing a number or an approval the owner never gave
- Relative dates ("next week") in a note
- Two notes about the same thing with different values
- Memory used as a reason to act without checking the current state (prices and stock change)
