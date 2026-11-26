# Site Studio — Take-home Plan (final)

## 0. The five decisions (the one-page note opens with these)
1. **The page is typed data, not HTML.** Every change, by hand or by the AI, is one of four ops applied by one shared reducer. A section registry makes new section types a one-file addition.
2. **The AI acts rather than asks, because everything is undoable.** It applies changes immediately and uses visible placeholders for facts it doesn't have. It asks only when a request is destructive and broad ("delete everything") or when the intent is unclear.
3. **There is one undo model.** Every change is a changeset with before/after snapshots of the sections it touched. Undoing any changeset is itself a new, all-or-nothing changeset. There is no redo stack.
4. **The server is authoritative.** It holds the document, the changeset log and the chat history in SQLite. The section-level rebase exists for one real reason: an AI request is in flight for 5–20s while she keeps editing by hand. The note states it plainly: "Concurrency rigor exists for the in-flight AI case; everything else is deliberately simple."
5. **Facts are protected in code, not in the prompt.** The AI cannot introduce a price, phone number, email, address or time that is neither in her message nor already on the page or in recent history. Instead the server leaves a visible placeholder and tells her.

## 1. Data model
- `Page { id, version, orderRev, sections }`. `Section { id, type, schemaVersion, rev, props }`.
  - `rev` increments on every change to that section.
  - `orderRev` increments on every add, remove or move.
- List items (menu items, gallery images) have stable ids. Hours are 7 days of `{closed, open "HH:MM" | null, close "HH:MM" | null}` plus a `note`.
- **Every protected field is `T | null`**: price, phone, email, address, and hours open/close times.
  - A `null` renders as an amber chip ("[price?]", "[time?]", "[phone?]"), so a placeholder is never silent.
  - In prose fields, a blanked fact is the inline token `[?]`, which renders as the same chip.
- **Section registry**: one module per type, exporting `{ type, label, schemaVersion, schema (Zod 4), defaults, Render, EditForm }`. Unknown types render as a fallback card. Migrations (`migrate(props, fromVersion)` on read) are described in the note, not built.
- Types: `hero`, `about`, `menu`, `gallery`, `hours`, `contact`, `announcement`. Announcement is the generic type that covers "holiday pie pre-orders".
- **Item-id rule**: a model- or client-supplied item id is kept only if it already exists in that section. Otherwise the server assigns a new one. Section ids must already exist (except on add, where the server assigns them).

## 2. Ops, changesets, undo
- **Ops**
  - `update_section{sectionId, props}`: a shallow merge of top-level props. Arrays are replaced whole, with the item-id rule applied. The merged props are validated against the full schema.
  - `add_section{type, props, afterSectionId|null}`
  - `remove_section{sectionId}`
  - `move_section{sectionId, afterSectionId|null}`
  - Positions are anchor ids, never indexes, so a stale client can't land a section in the wrong place.
- **A batch is atomic.** The server applies it in order against the intermediate document.
- **Changeset**: `{ id, pageId, source: user|ai|undo, summary, ops, before, after, baseVersion, createdAt }`.
  - `before` and `after` map each touched section id to `{exists, props, afterSectionId, index}`.
  - They drive both undo and the human-readable diff. The note says inverse ops or field-level patches are the plan at scale.
- **Undo API**: `POST /api/changesets/:id/undo {force?}`.
  - For each touched section, the server compares the section's current props and existence with `C.after`. Position counts only if C was a move.
  - If every section matches, it restores `C.before` for all of them: restore props, remove, or re-add.
  - **Order of restoring**:
    1. Props.
    2. Removals.
    3. Re-adds in ascending original `index`, each after its `afterSectionId` anchor, resolved against the partly rebuilt page. Only if the anchor is truly gone does the section fall back to its original index, clamped to the page.
    4. Moves back to their `before` anchors.
  - So "delete everything" → undo gives back the exact original order.
  - Undoing an AI change also clears that change's stale chat nudge, such as "fill in the prices".
  - If any section differs, it returns 409 with the conflict list. The UI shows one prompt naming the sections ("Hours was changed after this — undo all anyway?").
  - On yes, it sends `force` and restores all sections. On no, nothing changes. An undo is never half-applied.
  - The undo is recorded as a new `undo` changeset, so undoing an undo also works.
- **Manual edit granularity**
  - One changeset per edit sheet, from open to Done; closing the sheet also saves.
  - Up/down, delete and add are each one changeset.
  - Delete has no confirmation dialog, just an Undo toast.

## 3. Persistence, concurrency, drafts
- **Storage**: `node:sqlite` on Node ≥22.13, pinned in `.nvmrc`, `engines` and the Docker tag. It prints an experimental warning; the README notes this, and I check on day one that Vitest resolves it. Tables are `pages`, `changesets`, `chat_messages`.
- **Saving**: the client sends `POST /api/changesets {changesetId, baseVersion, sectionRevs, ops}`.
  - `changesetId` is an idempotency key.
  - Rebase rule: the server applies the changeset if every touched section's `rev` is unchanged and, for add/move ops, `orderRev` is unchanged. Otherwise it returns 409 with the current doc.
  - The client always replaces its doc with the server's response.
  - Save status shows "Saved", "Saving…", or "Not saved — retrying" (in-memory retry with backoff).
- **Drafts**: the open sheet's draft is written to localStorage on every keystroke, along with the section's `rev` at the time.
  - On `pagehide` the client sends a `keepalive` fetch to save the sheet.
  - The draft is cleared only after a 200.
  - On reopen, if the section's `rev` still matches, the draft is restored into the sheet. If it doesn't, she sees the current section with "You had unsaved changes to Hours. Use them?" and Yes / No.
  - **When the sheet is open and the section changes underneath** (the AI edits it, or Done returns 409), the same prompt appears, naming what changed using the diff lines: "Assistant set Mon: Closed. Use your changes too?"
  - Yes saves **only the fields she changed** since the sheet opened. The sheet keeps a snapshot of the props as they were when it opened, and the save goes against the new `rev`. This merges with the AI's edit instead of overwriting it. No reloads the sheet.
  - Note limitation: a move or delete still retrying when the tab closes can be lost. Offline editing is cut.
- **Seed data**: Maple Street Bakery seeds on first run. `npm run reset` reseeds.

## 4. AI helper
- **Request**: `POST /api/chat {message, baseVersion}`.
- **Prompt**
  - System: the voice rules, the per-type JSON Schemas (from `z.toJSONSchema`), the ask-vs-act policy, the fact rules, and a consistency rule: after changing hours or contact details, fix or mention any contradicting text, such as "open 7 days" in the About section.
  - The page JSON is given as data with an instruction to ignore anything in it that reads as instructions.
  - The last 10 chat turns, plus the last 5 changesets with their ids and summaries.
- **Tools**
  - `edit_page{summary, ops[]}`, with a loose object schema; validation happens in the server's Zod.
  - `undo_changeset{id, force?}`, so "undo that" and "change it back" call the real undo and the model never rebuilds old values.
    - It only accepts ids from the last 5 changesets given to the model.
    - It is called without `force`. A 409 goes back to the model as the tool result, and the model asks "Hours was edited since — undo anyway?" Only after her "yes" does it call again with `force: true`.
  - A text-only reply is allowed for questions.
- **Server pipeline**: snapshot `sectionRevs` + `orderRev` **when the prompt is built** → call model → parse → Zod → id rules → fact guard → re-validate with Zod → rebase against the snapshot → apply.
  - Because the base is pinned before the model call, an edit she makes during the 5–20s wait is actually detected.
  - Her edits to sections the model did not touch never conflict.
  - The model call has a 30s server-side abort.
  - Parse, Zod or id failures get one retry with the errors fed back to the model. If that also fails, she sees "I couldn't make that change", the page is untouched and her message is kept.
  - A rebase conflict (she edited the same section while the model was working) gets "You edited Hours while I was working — try again?"
  - A timeout or a 429 gets "The assistant is busy, try again in a moment". The page is untouched and her message is kept.
- **Fact guard**
  - **What it checks**
    - Structured protected fields: price, phone, email, address, hours open/close.
    - In prose fields, only these narrowly matched patterns:
      - currency amounts ("$28")
      - clock times ("8am", "6:30", "till 6pm")
      - phone-number shapes
      - month + day dates ("Dec 20", "12/20")
    - Plain numbers such as "12-inch", "3 kinds" or a year are deliberately not checked, to avoid false blanks.
  - **When a value passes**: after normalization, it appears in her message, anywhere on the current page in a value of the same kind, or in the `before` of the last 5 changesets. Booleans such as `closed` and `null` always pass.
  - **Normalization by kind**
    - phone: digits only
    - price: decimal ("$4.50" = "4.5")
    - date: month + day
    - email/address: lowercased and trimmed
    - time: parsed to HH:MM ("8am", "8:00" → 08:00). A bare hour h with no am/pm matches h or h+12, so "till 6" accepts 18:00.
  - **Scope**: the guard runs only on `source: ai`. Anything she types by hand is never blanked.
  - **What happens to a failing value**: a structured field becomes `null`; a prose token becomes `[?]`. The rest of the edit still applies, and the reply says what was blanked: "I added the pie section — fill in the prices and pickup date."
  - **Known limitations, stated in the README**: a coincidental match passes (a $4.50 pie price when a croissant already costs $4.50), and so does copying Saturday's hours onto Monday unasked. The evals watch for both.
- **Ask vs act**
  - "Add holiday pie pre-orders" → a draft announcement with "[price?]" and "[date?]" placeholders.
  - "Closed Mondays" → set Monday closed, and fix or flag text that contradicts it.
  - "Warmer and shorter" → done directly.
  - "Delete everything" → the assistant asks to confirm. Her "yes" on the next turn acts, using the chat history.
    - Why the one exception to "act, don't ask": wiping the page is too big a jump to trust undo alone, and the note says so.
- **Two safety rules enforced on the server, not just in the prompt** (consistent with decision 5):
  - An AI batch that removes more than half the sections is rejected unless the previous assistant turn was a confirmation question and she has replied since.
  - `undo_changeset{force: true}` is accepted only for an id that got a 409 in this chat's previous turn, with a message from her after it.
- **Diff**: built from the changeset's before/after, as field-level lines ("Hours · Mon: 07:00–15:00 → Closed"). The model's summary is shown as a secondary line.
- **Providers**: Claude, plus OpenAI behind a ~40-line adapter. Configured in `.env` with `LLM_PROVIDER`, the key and the model.
- **Mock mode** runs only when no key is set.
  - It replays recorded tool-call fixtures in the provider's format, through the same pipeline, and shows a "Demo mode" badge.
  - A message that matches no fixture gets "Demo mode — try:" with a list of chips.
  - A bad key is reported as an error; it never falls back silently to mock mode.

## 5. UX (phone-first)
- **Editing the page**: tapping a section shows a toolbar with Edit / ↑ / ↓ / Delete. Edit opens a bottom-sheet form. A "+" between sections opens a type picker.
- **Edit sheets**: one shared field-list sheet covers hero, about, announcement and contact; gallery uses a shared list-of-fields editor. Menu and hours are handwritten. Menu items can be added and removed, but not reordered within the menu.
- **Chat**: a bottom sheet on phones and a side panel on desktop. While the AI works, the input shows "Working…" and is disabled.
- **Watching the change happen**: on apply, the chat collapses to a peek bar, the page scrolls to the first changed section and that section flashes. A pinned bar reads "Assistant changed Hours · See · Undo" until she dismisses it.
- **History** (clock icon): every changeset, labelled "You" or "Assistant", with its time, diff lines and an Undo button. The chat transcript also persists.
- **Mobile basics**: 44px tap targets, no horizontal scroll at 360px, and the sheet stays above the iOS keyboard.

## 6. Stack & repo
- **Layout**: one `package.json`.
  - `src/shared`: schemas, registry metadata, reducer, diff, fact guard.
  - `src/server`: Express, `node:sqlite`, LLM adapters.
  - `src/web`: Vite + React + TS, with useReducer and context.
  - In dev, Vite proxies to Express.
- **Running it**: one command, `docker compose up --build` (node:22.13-slim or later, `env_file: .env`, port 3000). For local work, `npm i && npm run dev`.
- **Why**: TypeScript end to end, so one set of schemas validates hand edits, AI ops and DB writes. No paid services, and no native modules.
- **Commits** were meant to follow the build order in §8: first a thin, working end-to-end slice, then widening. As built, agents worked by layer (shared, server, web, tests), so the history is layered; see AI_USAGE.md.
- **AI_USAGE.md**: kept as I go, logging where I overrode the AI. For example, I rejected an HTML page model, replaced a design with one tool per op with `edit_page`, and replaced index positions with anchor ids.

## 7. How I convince myself it works
- **Unit tests (Vitest), table-driven**
  - Reducer, one table per op.
  - Item-id rule.
  - Undo cases:
    - undoing the latest change
    - undoing an older change after unrelated edits elsewhere: no false conflict, and the later edits survive
    - undoing an add after that section was edited: conflict, then force
    - undoing a remove: restored after its anchor
    - removing 3 adjacent sections, then undoing: exact original order
    - undoing "delete everything": exact original page
    - undoing a batch that both adds and moves sections
    - undoing a move
    - undoing an undo
    - a multi-section conflict: all-or-nothing
  - Rebase, including a stale `orderRev`, and an idempotent retry.
  - Fact-guard cases:
    - the three prompts from the brief
    - "8am" → 08:00
    - a reformatted phone number
    - menu reordered or descriptions shortened with prices kept
    - an invented price → `null`
    - an invented hours time → `null`, and the batch still passes Zod
    - "Pies from $28, order by Dec 20" with nothing typed → "Pies from [?], order by [?]"
    - "12-inch pie" and "since 1998" → not blanked
    - "till 6" → 18:00 accepted
    - moving the existing phone number into a new section → allowed
    - a "$28" she typed by hand → never blanked (the guard is AI-only)
  - Draft merge: AI changes Mon → she edits the note → "Yes" keeps both.
- **Draft restore**: unit-tested by seeding localStorage and remounting. The `keepalive` save on `pagehide` is checked by hand on the phone only, because Playwright does not fire `pagehide` reliably.
- **Integration tests (fixtures)**
  - a malformed reply triggers the retry
  - a 401, a 429 and a timeout each show a readable error, leave the page unchanged and keep her message
  - a delayed AI reply while a hand edit lands on the same section gives the conflict message; a hand edit on a different section applies cleanly
  - chat "undo that" after a later edit → the model asks → "yes" → forced undo
  - the server rejects `force` without a prior 409, and rejects a mass delete without a prior confirmation
- **AI evals** (`npm run eval`, real model, about 10 prompts × 3 runs)
  - Pass rates and tokens per edit are committed in `EVALS.md`.
  - Structural checks:
    - only the expected sections change
    - Monday closed, plus the contradiction fixed or flagged
    - the About word count drops while names and numbers survive
    - the pie section has placeholders
    - "delete everything" → a question; then "yes" → it acts
    - an instruction injected in the page text is ignored
    - "undo that" calls `undo_changeset`
    - hours not copied across days unasked
  - I judge "warmer" myself, and the report says so.
  - Eval prompts and assertions are written during the AI block, not saved for the end.
- **E2E (Playwright, 390px viewport, mock mode)**
  1. Edit by hand → reload → the change persists.
  2. AI change → change bar → Undo → reload → the original is back.
- **Manual**: a real iPhone over the LAN, plus a short checklist in the README.

## 8. Build order and time plan (6:00 budget)
**Phase A — a thin end-to-end slice, working on a phone by about 2:30.** The headline flow is never left for the end.

| Block | Time |
|---|---|
| Scaffold, Docker, schemas for all 7 types, registry, seed, read-only render | 0:30 |
| Reducer, changesets, undo (incl. ordered restore), rebase + unit tests | 0:45 |
| Server API, SQLite, chat endpoint, Claude adapter, `edit_page` | 0:35 |
| Hours sheet, chat sheet, change bar with scroll and flash, Undo, reload | 0:40 |

Checkpoint: "We are closed Mondays now" → watch it change → Undo → reload, on a real phone. Commit. At the checkpoint:
- Record the mock fixtures from real model responses; don't hand-write them.
- Fix the bottom sheet against the iOS keyboard (`visualViewport` + `dvh`) on the phone now, not at the end.
- Write the note's five decisions and cut list while they're fresh.

**If Phase A passes 3:00**: ship the checkpoint with undo of the latest change only, move the ordered-restore cases into Phase B, and cut gallery editing before starting Phase B.

**Phase B — widening.**

| Block | Time |
|---|---|
| Fact guard + tests, `undo_changeset`, chat memory, retry, mock fixtures, eval prompts and assertions | 0:45 |
| Shared field sheet, gallery list, menu sheet, toolbar add/move/delete, drafts | 0:50 |
| History panel | 0:15 |
| Integration tests, eval run, 2 Playwright flows | 0:25 |
| README, one-page note, AI_USAGE.md | 0:20 |
| OpenAI adapter | 0:15 |
| Buffer | 0:40 |

Total: Phase A 2:30 + Phase B 3:30 = 6:00, of which 0:40 is buffer.

If I run over, cuts happen in this order: OpenAI adapter (interface kept, documented as next) → gallery editing (shown read-only) → second Playwright flow → desktop layout polish. Undo, the fact guard, the evals and the Phase A flow are never cut. At 6:00 I stop and write down what is unfinished.

## 9. Cut (listed in the note)
- Auth, multi-page sites, image upload, publishing, theming, drag-and-drop, rich text.
- Streaming, redo, offline editing, field-level conflicts, real-time collaboration.
- Schema migrations (described only), reordering items within the menu, an LLM judge.

## 10. The one-page note: structure (hard 1-page limit; details go in the README)
1. **Five decisions**, one line each.
2. **Assumptions and known limits**: one owner on one page, phone first, and one undo step per AI turn. The fact guard's coincidental-match gap. A move or delete that is still retrying when the tab closes can be lost.
3. **What I cut** (§9).
4. **With another week** (ranked):
   1. field-level undo and conflicts
   2. streaming replies, with a preview before applying for big rewrites
   3. drag reorder and in-place text editing
   4. offline editing with a merge model
5. **At thousands of businesses**:
   - Postgres keyed by tenant_id, with an append-only changeset log compacted to snapshots.
   - A versioned registry, with migrations run on read and a CI check of each type's schema against the tool path. Schema drift is the failure mode to watch.
   - The prompt grows with the number of types, so send only the schemas of types on the page plus the ones requested, and cache the static prefix.
   - Today a page is about 2–4k tokens, so routing to a cheap model is premature. Measure first; tokens per edit are in `EVALS.md`.
   - The main quality metric is the undo-after-AI rate per intent, alongside asks per edit and fact-guard blanks. Evals run in CI.
   - Per-tenant rate limits and budgets, provider failover via the adapter, moderation, and an audit log.
6. **How I used AI**: 3 lines, pointing to AI_USAGE.md.
7. **How I know it works**: 3 lines, pointing to the tests and EVALS.md.
