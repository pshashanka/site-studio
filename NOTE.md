# Site Studio: one-page note

## Five decisions

1. **The page is typed data, not HTML.** Hand and assistant edits are the same four ops, applied by one reducer. A new section type is one shared module plus one web view; the type checker fails if either is missing.
2. **The assistant acts, then shows what it did.** Every change is undoable, so it acts at once, leaves `[?]` placeholders for facts it lacks, and asks only before a broad destructive request. The server holds the batch until her next reply.
3. **One undo model.** Each change is a changeset with before and after snapshots. Undo is itself a changeset; there is no redo.
4. **The server is authoritative.** Page, changesets and chat live in SQLite. Section revisions reject stale saves; the rebase covers the owner editing during a slow assistant request.
5. **Facts are protected in code, not in the prompt.** The fact guard nulls invented structured facts and blanks invented prices, times, phones, emails and dates in prose to `[?]`, saying so.

## Assumptions and known limits

- One owner, one page, phone first. Undo covers a whole assistant turn.
- Trade-off: hand edits go tap, toolbar, sheet, not in-place typing. That buys phone-sized tap targets and structured fields (price, hours) at the cost of an extra tap.
- Proportionality: the build went well beyond a 4 to 6 hour hand-built scope because AI agents did the typing. Judge the decisions and cuts.
- The fact guard misses coincidental matches (a repeated $4.50), prose street addresses, and copied hours.
- No auth or rate limiting: keep it on your LAN.
- Deviation: agents built by layer, not the planned thin slice, so the history is layered.
- Demo fixtures are hand-written. Real models run only in `npm run eval`, which records input, cached and output tokens per edit in [EVALS.md](EVALS.md); cost per edit comes from there. Run once against OpenAI `gpt-5.5`: 28/30 passed.

## What I cut

Auth, multiple pages, image upload, publishing, theming, drag and drop, rich text, streaming, redo, offline editing, field-level conflicts, collaboration, migrations, an LLM judge.

## With another week (ranked)

1. A real iPhone pass: keyboard behaviour and save-on-hide are manual-only today.
2. Field-level undo and conflicts.
3. Streaming replies, with a preview for large rewrites.
4. Drag reordering, in-place editing, offline editing.

## At thousands of businesses

- Postgres keyed by tenant; compact the changeset log into snapshots.
- A versioned section registry with migrations on read.
- Send only the schemas for section types on the page (the static prompt is already cached).
- Track undo-after-assistant rate, questions per edit, fact-guard blanks; run evals in CI.
- Auth, per-tenant rate limits and budgets, provider failover, moderation, audit log.

## How I used AI

Claude drafted the plan; AI reviewers stress-tested it over four rounds; Claude Code agents built it, verified stage by stage. See [AI_USAGE.md](AI_USAGE.md).

## How I know it works

- 253 Vitest tests: unit and integration, with scripted model replies for malformed output, 401, 429, timeouts, conflicts, mass delete, fact-guard blanking, the graph executor, the reviewer pass and the consistency check.
- 2 Playwright flows at 390x844 in mock mode: a hand edit survives a reload; an assistant change is undone and stays undone.
- 7/7 offline guard evals ([EVALS_GUARDS.md](EVALS_GUARDS.md)) cover the fact guard and the consistency verification, no key needed.
- 28/30 real-model evals on OpenAI `gpt-5.5` ([EVALS.md](EVALS.md)); the two misses are the warmer/shorter rewrite dropping the bakery name. The real-model eval set now also covers theme, per-section style and the new section types.
- Not yet done: a real-phone pass.
