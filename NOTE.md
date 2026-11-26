# Site Studio: one-page note

## Five decisions

1. **The page is typed data, not HTML.** Hand edits and assistant edits are the same four ops, applied by one reducer.
2. **The assistant acts, then shows what it did.** Every change is undoable, so it acts at once, leaves visible placeholders for facts it lacks, and asks only before a broad destructive request like "delete everything".
3. **One undo model.** Each change is a changeset with before and after snapshots. Undoing is itself an all-or-nothing changeset. There is no redo stack.
4. **The server is authoritative.** The page, changesets and chat live in SQLite. Section revisions reject stale saves. The rebase covers one real case: a 5 to 20 second assistant request while the owner keeps editing.
5. **Facts are protected in code, not in the prompt.** The fact guard blanks any price, time, phone, email or address the assistant invents, and says so.

## Assumptions and known limits

- One owner, one page, phone first. Undo covers one whole assistant turn.
- The fact guard misses coincidental matches (a repeated $4.50 price) and copying hours from one day to another.
- A move or delete still retrying when the tab closes can be lost.
- No offline editing.
- Demo-mode fixtures are hand-written. The real-model path is covered only by `npm run eval`, which needs a key.

## What I cut

Auth, multiple pages, image upload, publishing, theming, drag and drop, rich text, streaming, redo, offline editing, field-level conflicts, real-time collaboration, schema migrations (described, not built), reordering menu items, and an LLM judge.

## With another week (ranked)

1. Verify on a real iPhone: keyboard behaviour and the save-on-hide path, both manual-only today.
2. Field-level undo and conflicts, so one edited section does not block a whole undo.
3. Streaming replies, with a preview before applying large rewrites.
4. Drag reordering and in-place text editing.
5. Offline editing with a merge model.

## At thousands of businesses

- Postgres keyed by tenant, with the changeset log compacted into snapshots.
- A versioned section registry with migrations on read, and a CI check that each schema matches the tool schema. Schema drift is the failure to watch.
- Send only the schemas for section types on the page, and cache the static prompt.
- Measure before routing to cheaper models; a page is an estimated 2 to 4k tokens.
- Track undo-after-assistant rate per intent, questions asked per edit, and fact-guard blanks. Run evals in CI.
- Per-tenant rate limits and budgets, provider failover, moderation, and an audit log.

## How I used AI

Claude drafted the plan, and AI reviewers stress-tested it over four rounds. Claude Code agents built the code, each stage verified before the next. I overrode the AI in several places; see [AI_USAGE.md](AI_USAGE.md).

## How I know it works

- 156 Vitest tests: 121 unit and 35 integration. The integration tests script model replies: malformed output, 401, 429, timeouts, conflicts.
- 2 Playwright flows at 390x844 in mock mode: a hand edit persists across a reload, and an assistant change is undone and stays undone.
- Not yet done: real-model evals (`npm run eval`; EVALS.md does not exist yet) and a real-phone pass.
