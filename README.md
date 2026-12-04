# Site Studio

A chat-driven editor for a small business website. You edit by hand or ask an assistant ("we are closed Mondays now"); every change is undoable. Built with React, Express, SQLite and TypeScript. Phone first.

## What you can change

- **Content** — 12 section types: hero, about, menu, gallery, hours, contact, announcement, features, call to action, testimonials, FAQ, and an **A2UI block** for composing your own layout from components (rows, columns, cards, stats, buttons, lists and more).
- **Design** — open **Design** (top right) to change the accent, background, card, tint, text and muted colours, pick heading and body fonts, and tune corner radius, section spacing, page width and density. Colour presets are one tap.
- **Per-section layout** — select a section and tap **Style** to centre it and give it a default, subtle or accent background.
- Everything — including design and layout changes — is undoable, by hand or by asking the assistant.

## Try it in 60 seconds

Requires **Node 22.13 or newer** (uses the built-in `node:sqlite`; Node prints an `ExperimentalWarning: SQLite` line on startup, which is expected).

```sh
cp .env.example .env              # optional: add ANTHROPIC_API_KEY or OPENAI_API_KEY (+ LLM_PROVIDER)
npm ci && npm run build && npm start
```

Open http://localhost:3000. On your phone, use your computer's LAN IP instead, e.g. http://192.168.1.20:3000 (same Wi-Fi).

**Alternative: Docker.** `docker compose up --build` serves the same app on http://localhost:3000. The Node path above is the one verified end to end.

**No API key?** The app runs in **Demo mode**: the assistant replays a few hand-written example requests and no model is called; free text needs an API key. Try these prompts:

- `we are closed Mondays now`
- `make the about text warmer and shorter`
- `add a section for holiday pie pre-orders` (price and date are left as `[?]` for you to fill in)
- `change the croissant price to $4.75` (works for any menu item name on the page)
- `we're closing early on Christmas Eve` (leaves the closing time as `[?]` and asks for it)
- `make it sound more fun`
- `delete everything` (the server asks for confirmation, then `yes`)
- `undo that`

Anything else gets a list of these suggestions.

## Local development

```sh
npm ci
npm run dev         # API on :3000, web app on http://localhost:3000 (Vite HMR on :5173)
npm test            # unit and integration tests (Vitest)
npm run e2e         # two Playwright flows at 390x844, mock mode, fresh database
npm run eval        # AI evals against a real provider (needs a key); writes EVALS.md
npm run eval:guards # offline verifier evals (no key); writes EVALS_GUARDS.md
npm run reset       # wipe the database and reseed Maple Street Bakery
```

`npm run e2e` needs a Chromium that Playwright can run. Install it with `npx playwright install chromium`, or point `PLAYWRIGHT_BROWSERS_PATH` at an existing browser cache.

`npm run dev` serves the app on http://localhost:3000 (the API port) by proxying to Vite, which still runs on :5173 for hot reload. If you run `npm start` without a prior `npm run build`, the server prints what to run instead of a bare 404.

## Configuration

Set in `.env` (see `.env.example`). Without `.env`, the defaults apply.

| Variable | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` | auto | `anthropic`, `openai` or `mock`. Auto picks Anthropic if `ANTHROPIC_API_KEY` is set, else OpenAI if `OPENAI_API_KEY` is set, else `mock` (Demo mode). An explicit provider without its key stops startup with a clear error. |
| `ANTHROPIC_API_KEY` | none | Key for Claude. |
| `OPENAI_API_KEY` | none | Key for OpenAI. |
| `LLM_MODEL` | `claude-sonnet-5-5` (Anthropic); `gpt-5.5` (OpenAI) | Model **name** for the chosen provider — not the provider name. Leave empty to use the default above; set it only to a model your key has access to (e.g. `gpt-4.1`). |
| `PORT` | `3000` | HTTP port for local runs. With Docker the container always listens on 3000; `PORT` in `.env` changes only the host side of the mapping (`${PORT:-3000}:3000`). |
| `LLM_TIMEOUT_MS` | `60000` | Abort limit for one model call. A timeout shows as "the assistant is busy". |
| `LLM_VERIFY` | `0` | `1` enables a second, reviewer model pass that checks a planned edit before it is committed (real providers only; costs one extra call per edit). |
| `DB_PATH` | `./data/site-studio.db` | SQLite file. Docker mounts `./data`. |

A key that is present but invalid is reported as an error in the chat. It never silently falls back to Demo mode.

## Architecture

```
src/shared/   schemas, ops reducer, undo, section rebase, diff      (pure TypeScript)
     ▲
src/server/   Express JSON API, SQLite store, AI pipeline,
     ▲        fact guard, LLM adapters (Anthropic, OpenAI, mock)
     │
src/web/      React + Vite phone UI, talks to /api
```

- The page is typed data (one module per section type), not HTML.
- Hand edits and AI edits are both changesets of ops, applied by the same reducer.
- The server is authoritative (page, changesets and chat in SQLite). Saves carry section revisions; stale ones are rejected with 409.
- A batch that would remove more than half the sections is held by the server, which asks the owner and applies it only on the next turn after she replies (never because the model asked something).
- The AI turn is a small typed **state graph** ([graph.ts](src/server/ai/graph.ts)) — nodes for the model call, routing, feedback and commit, with bounded loops — in the spirit of LangGraph but dependency-free.
- Each turn pins the base revision, runs Zod validation, a rebase check, the fact guard, and a **consistency verification** (hours-vs-prose) before committing the batch as a whole. With `LLM_VERIFY=1` a reviewer model pass is added.
- Undo is a new all-or-nothing changeset. Undoing an older change is refused, with a prompt, if the touched sections changed since.

Design details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (with diagrams) and [docs/PLAN.md](docs/PLAN.md).

## Known limitations

- **Fact guard:** in structured fields (price, phone, email, address, hours) an invented value becomes null. In prose it blanks prices, clock times, phone numbers, emails and month-name dates ("Dec 20"; numeric "12/20" is not matched, so "1/2 cup" is safe). Street addresses in prose are not detected. Coincidental matches pass (a $4.50 pie price when a croissant already costs $4.50), and copying Saturday's hours onto Monday unasked is not caught.
- **No auth or rate limiting on `/api/*`.** Fine for a single-owner demo; do not expose it beyond your LAN.
- **Lost saves:** a move or delete still retrying when the tab closes can be lost. Sheets are saved with a `keepalive` request when the tab hides. No automated test covers this; check it by hand.
- **Phone behaviour:** the iOS keyboard handling was not verified on a real iPhone in this build.
- **No offline editing.**
- **Real providers:** the Anthropic and OpenAI adapters have no automated tests beyond request-shape unit tests (tool schema, prompt split, cache breakpoint). Only `npm run eval` calls them, and it needs a key. The mock fixtures are hand-written in the provider's response shape, not recorded from a model.

## Manual phone checklist

Run on a real phone over the LAN before trusting a build:

- [ ] Layout fits a 360px-wide screen with no horizontal scrolling; tap targets are at least 44px.
- [ ] Tap a section, then Edit: the sheet opens and stays above the on-screen keyboard while typing.
- [ ] Type into a sheet, switch apps, come back: the unsaved text is offered back ("Restored your unsaved changes").
- [ ] Send "we are closed Mondays now": the chat collapses, the Hours section scrolls into view and flashes, and the change bar appears.
- [ ] Tap Undo on the change bar: Monday reopens, and a reload keeps it.
- [ ] Open the sheet, change the same section from another tab, then press Done: the conflict prompt names what changed.
- [ ] History (clock icon) lists both "You" and "Assistant" changes, each with Undo.

## More

- [NOTE.md](NOTE.md): decisions, assumptions, what I cut, and what comes next.
- [AI_USAGE.md](AI_USAGE.md): how AI tools were used, and where I overrode them.
- [docs/PLAN.md](docs/PLAN.md): the implementation plan.
