# Site Studio architecture

Site Studio is a phone-first editor for a single small-business web page. The owner edits the page by hand or asks an assistant in chat. Every change can be undone. This document explains how the code is organised and how a change moves through it. For the reasons behind the design, see [NOTE.md](../NOTE.md) and [PLAN.md](PLAN.md).

## System overview

```mermaid
flowchart TB
  subgraph web["src/web — React + Vite (browser)"]
    UI["Components<br/>PageView · EditSheet · ChatPanel · HistoryPanel"]
    State["state.tsx<br/>useReducer state machine"]
    Actions["actions.ts<br/>server calls, toasts, flashes"]
    Queue["saveQueue.ts<br/>serial saves, retry + backoff"]
    Merge["merge.ts · drafts.ts<br/>field-level merge, localStorage drafts"]
    UI --> Actions --> State --> UI
    Actions --> Queue
    Actions --> Merge
  end

  subgraph server["src/server — Express (Node 22)"]
    Routes["app.ts<br/>JSON API routes"]
    Service["service.ts<br/>commitOps · undoChangeset"]
    subgraph ai["ai/"]
      Pipeline["pipeline.ts<br/>runChat"]
      Prompt["prompt.ts<br/>system prompt + tools"]
      Guard["factGuard.ts"]
    end
    subgraph llm["llm/"]
      Select["index.ts<br/>selectProvider"]
      Anthropic["anthropic.ts"]
      OpenAI["openai.ts"]
      Mock["mock.ts + fixtures/"]
    end
    Store["db.ts — Store"]
    DB[("SQLite<br/>pages · changesets · chat_messages<br/>pending_confirmations · applied_changeset_ids")]

    Routes --> Service
    Routes --> Pipeline
    Pipeline --> Prompt
    Pipeline --> Guard
    Pipeline --> Service
    Pipeline --> Select
    Select --> Anthropic & OpenAI & Mock
    Service --> Store --> DB
  end

  subgraph shared["src/shared — pure TypeScript, no I/O"]
    Types["types.ts · opSchema.ts<br/>Page, Section, Op, Changeset"]
    Registry["registry.ts + sections/*<br/>one module per section type"]
    Reducer["reducer.ts<br/>applyOps"]
    Undo["undo.ts<br/>planUndo · applyUndo"]
    Rebase["rebase.ts<br/>captureBase · canApply"]
    Diff["diff.ts<br/>describeChangeset"]
    Reducer --> Registry
    Undo --> Reducer
  end

  Queue -- "POST /api/changesets" --> Routes
  Actions -- "POST /api/chat<br/>POST /api/changesets/:id/undo<br/>GET page · chat · history · config" --> Routes
  Anthropic & OpenAI -. HTTPS .-> Providers(["Anthropic / OpenAI APIs"])

  web -. imports .-> shared
  server -. imports .-> shared
```

There are three layers, and each one depends only on the layers below it:

| Layer | Role | Depends on |
|---|---|---|
| `src/shared` | Data model, validation, the reducer, undo, the rebase check, readable diffs. Pure functions with no I/O. | nothing |
| `src/server` | Express JSON API, SQLite storage, the AI pipeline, LLM adapters. The source of truth. | `shared` |
| `src/web` | React phone UI. Renders the page, sends edits, shows chat and history. | `shared`, and the server over HTTP |

## Core concepts

### The page is typed data

A `Page` is `{ id, version, orderRev, sections[] }`. Each `Section` is `{ id, type, schemaVersion, rev, props }` ([types.ts](../src/shared/types.ts)). The page is never stored as HTML.

Three counters are used to detect stale edits:

| Counter | Increments when |
|---|---|
| `page.version` | any batch of changes is applied |
| `page.orderRev` | sections are added, removed or reordered |
| `section.rev` | that section's props change |

### Section registry

Each section type (hero, about, menu, gallery, hours, contact, announcement) is one module in [src/shared/sections/](../src/shared/sections/). A module provides a Zod schema, a label, a `schemaVersion` and default props. [registry.ts](../src/shared/registry.ts) lists every module. The `SectionType` type is derived from that list.

The web layer pairs each type with a `Render` component and an `EditForm` ([src/web/sections/index.ts](../src/web/sections/index.ts)). That map is typed `Record<SectionType, SectionView>`, so a type without a view fails to compile. A section type the current build doesn't recognise, such as one saved by a newer build, is shown as a fallback card instead of crashing the page.

Protected facts (prices, times, phone numbers, emails, addresses) are typed `T | null`. A `null` value renders as `[?]`, meaning "please fill this in".

### Four ops, one reducer

Every change is a batch of ops ([opSchema.ts](../src/shared/opSchema.ts)):

- `update_section`: shallow-merges new props into a section. Arrays are replaced whole.
- `add_section`: inserts a section after `afterSectionId`, or at the top when it is `null`.
- `remove_section`
- `move_section`: moves a section to after `afterSectionId`.

`applyOps(page, ops)` in [reducer.ts](../src/shared/reducer.ts) applies a batch in order and validates each section's props against its schema. If anything fails, it throws `ValidationError` and the page is unchanged. It returns the new page together with **before** and **after** snapshots of every section it touched.

Hand edits, AI edits and undos all go through this one function.

### Changesets and undo

A `Changeset` is the stored record of one applied batch: `{ source: 'user' | 'ai' | 'undo', ops, before, after, summary, baseVersion, undoes? }`.

Undo ([undo.ts](../src/shared/undo.ts)) reads a changeset's `before` snapshots, builds ops that restore them, and applies those ops with `applyOps` in restore mode. Restore mode keeps the original section ids and item ids. The result is saved as a new changeset with `source: 'undo'`. There's no separate undo stack and no redo. Undoing an undo is just another undo.

An undo is refused with a conflict if any section it would touch has changed since the target changeset. The owner can then confirm, and the undo runs again with `force`.

### Stale-edit detection

The check in [rebase.ts](../src/shared/rebase.ts) works at the section level:

- `captureBase(page)` records each section's `rev` and the page's `orderRev` when an edit starts.
- `canApply(page, base, ops)` accepts the ops only if every section they touch still has the recorded `rev`. Add and move ops also require `orderRev` to be unchanged.

Edits to sections a batch doesn't touch never conflict with it.

## Server

### Startup

[index.ts](../src/server/index.ts) runs these steps in order:

1. Choose the LLM provider from the environment.
2. Open SQLite and seed the demo page if the database is empty.
3. Mount the API.
4. Serve `dist/web`. If there's no build, proxy to the Vite dev server instead.

### API

| Route | Purpose |
|---|---|
| `GET /api/page`, `/api/chat`, `/api/history`, `/api/config` | Initial load and refreshes |
| `POST /api/changesets` | Hand edit |
| `POST /api/changesets/:id/undo` | Undo, with optional `force` |
| `POST /api/chat` | Chat turn, which may produce an AI edit or an undo |

A hand edit ([app.ts](../src/server/app.ts)) is handled like this:

1. Validate the request body with Zod.
2. **Idempotency:** if this `changesetId` has already been applied, return the stored result again. Client retries are therefore safe.
3. Run `canApply`. If the edit is stale, respond **409** with the current page and the names of the conflicting sections.
4. Call `commitOps` ([service.ts](../src/server/service.ts)), which applies the ops, builds the changeset and stores it in one commit.

### AI pipeline

```mermaid
sequenceDiagram
  autonumber
  participant W as Web (ChatPanel)
  participant P as pipeline.ts
  participant S as Store (SQLite)
  participant M as LLM provider
  participant G as factGuard.ts

  W->>P: POST /api/chat {message}
  P->>S: read page, recent changesets, transcript, pending confirmation
  P->>P: captureBase(page) — pin section revs
  P->>M: system (static + volatile), history, tools
  M-->>P: tool call edit_page {ops, summary}
  P->>P: Zod + dry-run applyOps on the snapshot
  alt invalid ops
    P->>M: tool result with errors (one retry)
  end
  P->>S: read current page
  P->>P: canApply(current, base, ops)
  alt owner edited a touched section meanwhile
    P-->>W: "You edited Hours while I was working — try again?"
  else removes more than half the sections, not yet confirmed
    P->>S: store pending confirmation
    P-->>W: "That would remove N of M sections. Are you sure?"
  else ok
    P->>G: guardOps(ops, message, page, recent)
    G-->>P: ops with invented facts set to null / [?]
    P->>S: commitOps → changeset (source: ai)
    P-->>W: page, diff, changeset id, blanked-fact nudge
  end
```

`runChat` in [pipeline.ts](../src/server/ai/pipeline.ts) makes at most four model calls per turn.

**Prompt** ([prompt.ts](../src/server/ai/prompt.ts)). The system prompt has two parts:

- A **static** part: role, rules and every section schema. It's the same on every request, so providers can cache it. The Anthropic adapter puts a cache breakpoint on it; OpenAI caches the shared prefix automatically.
- A **volatile** part: the current page JSON and the five most recent changeset ids.

**Tools.** The model has two tools:

- `edit_page`. Its op JSON Schema is generated from the shared Zod `opSchema`, so the tool definition can't drift from the validator.
- `undo_changeset`. It accepts only ids from the recent changesets. `force` is accepted only if the previous assistant message reported a conflict for that same id.

**Gates on an edit, in order:**

1. **Validate.** Check the ops with Zod and dry-run them against the page the model saw. On failure, the errors go back to the model for one retry.
2. **Rebase.** Use `canApply` against the base revisions pinned before the model call. If the owner edited a touched section in the meantime, the turn ends with a conflict message.
3. **Mass-delete hold.** A batch that removes more than half the sections is applied only if the server asked about those sections on the previous turn and the owner has since replied. The model can't approve its own request.
4. **Fact guard** ([factGuard.ts](../src/server/ai/factGuard.ts)). A price, phone number, email, address, time or date is kept only if it appears in the owner's message, already on the page, or in a recent changeset's `before`. Otherwise it's set to `null` in a structured field, or replaced with `[?]` in prose, and the reply tells the owner what to fill in. Hand edits are never guarded.

### LLM adapters

[llm/types.ts](../src/server/llm/types.ts) defines a provider-neutral `LLMProvider.complete()`. There are three implementations:

| Provider | Used when |
|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` is set, or `LLM_PROVIDER=anthropic` |
| `openai` | `OPENAI_API_KEY` is set, or `LLM_PROVIDER=openai` |
| `mock` | No key is set (Demo mode). Replays hand-written fixtures from [llm/fixtures/](../src/server/llm/fixtures/). Tests also use it to script malformed output, 401, 429 and timeouts. |

SDK errors are normalised to `auth`, `rate_limit`, `timeout` or `other`, and the pipeline turns each one into a readable chat reply. A key that's set but invalid shows as an error in chat. It never falls back silently to Demo mode.

### Storage

SQLite via Node's built-in `node:sqlite` ([db.ts](../src/server/db.ts)):

| Table | Contents |
|---|---|
| `pages` | The current page as JSON, plus its version |
| `changesets` | Full append-only change log |
| `chat_messages` | User and assistant turns, including blanked facts and suggestions |
| `pending_confirmations` | A mass-delete held for the owner's reply (at most one per page) |
| `applied_changeset_ids` | Client changeset ids already applied, for idempotent retries |

## Web client

- **Boot** ([App.tsx](../src/web/App.tsx)) fetches config, page, chat and history in parallel, then mounts the `StudioProvider`.
- **State** ([state.tsx](../src/web/state.tsx)) is a `useReducer` state machine driven by typed events.
- **Actions** ([actions.ts](../src/web/actions.ts)) hold everything that talks to the server. Components call actions, and actions dispatch events.
- **Save queue** ([saveQueue.ts](../src/web/saveQueue.ts)) sends hand edits one at a time, each built from the page the previous save returned. Network errors and 5xx responses are retried with backoff, up to five attempts, reusing the same `changesetId`. After that the save shows as "unsaved" with a Retry button. The server's page always replaces the client's copy.
- **Field-level merge** ([merge.ts](../src/web/merge.ts)) handles a change that arrives while an edit sheet is open: only the fields the owner changed are sent, merged key by key into the current section. The owner's Tuesday edit and the assistant's Monday edit both survive.
- **Drafts** ([drafts.ts](../src/web/drafts.ts)) keep unsaved sheet text in localStorage and offer it back after a reload.

## End-to-end example: "we're closed Mondays now"

1. ChatPanel sends `POST /api/chat`.
2. The pipeline pins the base revisions and calls the model with the current page.
3. The model calls `edit_page` with an `update_section` op on the Hours section, setting `mon.closed` to `true`.
4. The batch passes validation and the rebase check. It removes nothing, and the fact guard finds no invented values.
5. `applyOps` runs, and a changeset with `source: 'ai'` is stored.
6. The response carries the new page and the diff `Hours · Mon: 07:00–15:00 → Closed`.
7. The client swaps in the page, scrolls to and flashes the Hours section, and shows a change bar with **Undo**.
8. Tapping Undo sends `POST /api/changesets/:id/undo`, which applies a new `undo` changeset through the same reducer.

## Extending

- **New section type:** add a module in `src/shared/sections/`, register it in `registry.ts`, and add a `Render` and `EditForm` in `src/web/sections/index.ts`. The compiler enforces the last step, and the system prompt picks up the new schema automatically.
- **New LLM provider:** implement `LLMProvider` in `src/server/llm/` and add a case to `selectProvider`.

## Testing

| Suite | Location | Covers |
|---|---|---|
| Unit (Vitest) | [tests/unit/](../tests/unit/) | Reducer, undo, rebase, diff, sections, fact guard, prompt, provider selection, web helpers |
| Integration (Vitest) | [tests/integration/](../tests/integration/) | The API and chat against in-memory SQLite and scripted mock replies |
| End to end (Playwright) | [tests/e2e/](../tests/e2e/) | Two flows at 390x844 in mock mode |
| Evals | [scripts/eval.ts](../scripts/eval.ts) | Real-model runs, with results recorded in [EVALS.md](../EVALS.md) |
