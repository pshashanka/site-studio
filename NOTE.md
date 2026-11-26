# Site Studio: one-page note

## Five decisions

1. **The page is typed data, not HTML.** Hand edits and assistant edits are the same four ops, applied by one reducer.
2. **The assistant acts, then shows what it did.** Every change is undoable, so it acts at once, leaves visible placeholders for facts it lacks, and asks only before a broad destructive request like "delete everything". The server enforces it: it holds the batch and applies it only after her next reply.
3. **One undo model.** Each change is a changeset with before and after snapshots. Undoing is itself an all-or-nothing changeset; there is no redo stack.
4. **The server is authoritative.** The page, changesets and chat live in SQLite. Section revisions reject stale saves. The rebase covers one real case: the owner editing during a slow assistant request.
5. **Facts are protected in code, not in the prompt.** The fact guard nulls invented values in structured price, phone, email, address and hours fields. In prose it blanks prices, clock times, phone numbers, emails and month-name dates to `[?]`, and says so.

## Assumptions and known limits

- One owner, one page, phone first. Undo covers one whole assistant turn.
- The fact guard misses coincidental matches (a repeated $4.50), street addresses in prose, and hours copied between days.
- No auth or rate limiting on `/api/*`: fine for a single-owner demo; keep it on your LAN.
- Deviation: the plan wanted a thin vertical slice first; agents built by layer, so the history is layered.
- A save still retrying when the tab closes can be lost.
- Demo fixtures are hand-written; real models are exercised only by `npm run eval`.

## What I cut

Auth, multiple pages, image upload, publishing, theming, drag and drop, rich text, streaming, redo, offline editing, field-level conflicts, real-time collaboration, migrations, and an LLM judge.

## With another week (ranked)

1. Verify on a real iPhone: keyboard behaviour and save-on-hide, both manual-only today.
2. Field-level undo and conflicts, so one edited section does not block a whole undo.
3. Streaming replies, with a preview before large rewrites.
4. Drag reordering, in-place text editing, offline editing.

## At thousands of businesses

- Postgres keyed by tenant, with the changeset log compacted into snapshots.
- A versioned section registry with migrations on read, and a CI check that each schema matches the tool schema.
- Send only the schemas for section types on the page, and cache the static prompt.
- Track undo-after-assistant rate, questions asked per edit, and fact-guard blanks. Run evals in CI.
- Auth, per-tenant rate limits and budgets, provider failover, moderation, an audit log.

## How I used AI

Claude drafted the plan; AI reviewers stress-tested it over four rounds. Claude Code agents built the code, each stage verified before the next. See [AI_USAGE.md](AI_USAGE.md) for where I overrode the AI.

## How I know it works

- 193 Vitest tests: 147 unit (including client merge, save queue, drafts) and 46 integration with scripted model replies: malformed output, 401, 429, timeouts, conflicts, mass delete.
- 2 Playwright flows at 390x844 in mock mode: a hand edit persists across a reload, and an assistant change is undone and stays undone.
- Not yet done: real-model evals (`npm run eval`) and a real-phone pass.
