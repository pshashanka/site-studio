# How AI tools were used

## Planning

The plan in [docs/PLAN.md](docs/PLAN.md) was drafted with Claude. It was then stress-tested through four review rounds by AI reviewer agents (product, domain, QA and code). My confidence that the plan would work rose from about 55 to 60 percent to about 90 percent over those rounds.

The reviews forced these changes from my first instincts:

1. **One undo model instead of an undo stack plus revert.** Every change is a changeset with before and after snapshots, and undoing one is itself a new changeset. There is no redo stack.
2. **Anchor ids instead of indexes** for section positions, so a stale client cannot land a section in the wrong place.
3. **The fact guard moved from the prompt into code.** A first version in the prompt was not enough. The guard's normalization was added after it rejected the brief's own example prompts.
4. **Chat memory and an `undo_changeset` tool**, so "undo that" calls the real undo rather than rebuilding old values from the model's memory.
5. **A thin end-to-end slice first**: the "closed Mondays" flow on a phone, before widening to the other section types and features.
6. **The OpenAI adapter kept**, because the brief says "OpenAI or Claude". It sits behind the same provider interface.

## Implementation

Implementation was delegated to Claude Code agents, coordinated by Claude Opus. Haiku handled the scaffold, docs and end-to-end tests. Sonnet handled the core model, the server and AI pipeline, and the web app. Each stage was verified before the next began: typecheck, tests, and headless-browser checks.

## Gaps in what the AI produced

- **Mock fixtures were hand-written, not recorded.** No API key was available during the build, so the fixtures in `src/server/llm/fixtures/` are written in the Anthropic response shape. They are replayed through the same parser, validation, fact guard and undo rules that a real reply goes through. The plan asked for recorded responses; re-record them once a key is available.

## My review and overrides (Shashanka)

<!-- TODO(Shashanka): add what you changed after reviewing the code yourself. -->
