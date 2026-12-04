# Guard evals (offline)

Deterministic verifications only — no model, no API key. 2026-12-04. Overall: 7/7.

The fact guard blanks invented prices, times, phones, emails, addresses and dates; the consistency check flags prose left stale by an hours change. These are the cheap, always-on verifications that run in front of (and behind) the model.

| Check | Result |
|---|---|
| fact guard: invented price and date are blanked | pass |
| fact guard: a fact already on the page is kept | pass |
| fact guard: a bare time in the message is allowed | pass |
| fact guard: non-fact numbers pass through | pass |
| consistency: closing a day flags stale "7 days a week" prose | pass |
| consistency: fixed prose raises no issue | pass |
| consistency: no change raises no issue | pass |
