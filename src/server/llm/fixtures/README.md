# Mock-mode fixtures

These files are **hand-written**, not recorded. No API key was available while building, so
nothing here was captured from a real model. PLAN.md intended recorded responses; the
fixtures are written to be in the provider's shape (here: the Anthropic Messages response
format: `content` blocks of `text` / `tool_use`, plus `usage`) and replayed through the same
pipeline, parser, Zod validation, fact guard and undo rules as a real reply. Re-record them
from a real run once a key is available.

Each file is one `Fixture` (see `../mock.ts`):

- `match`: keywords that must all appear in the latest user message (case-insensitive).
- `afterAssistant`: optional regex the previous assistant message must match (used for "yes").
- `response`: provider-shaped response. `afterTool` is used when the last message is a tool result
  (retry feedback after malformed ops, or an undo conflict).
- `{{latestChangesetId}}` is replaced at replay time by the newest changeset id in the system prompt.
- `{{allSectionIds}}` as the `sectionId` of an op is expanded at replay time to one op per section
  currently on the page (used by "delete everything" and its "yes").
- `error`: simulate a 401 / 429 / timeout instead of a response.
- `hidden`: test-only (names starting `9x-test-`); not shown in the "Demo mode - try:" list.

The "holiday pie" fixture leaves the price and date as "[?]" itself (it does not invent facts); the
fact guard is covered separately by integration tests with a scripted model that does invent them.
The "closed Mondays" fixture edits both the hours and the About text that says "open 7 days a week".
"Closing early on Christmas Eve" notes it on Hours with a "[?]" time and asks for the time.
The price-change request ("change the croissant price to $4.75") is built in `../mock.ts` from the page,
so it works for any menu item name on the page. No match returns "Demo mode - try: ..." listing the
visible prompts.
