# AI evals

Provider `openai`, model `gpt-5.5`, 2026-11-28. 10 prompts x 3 runs, each from a fresh seeded page. Overall: 28/30.

Assertions are structural (which sections changed, values, question vs action). Quality of tone ("warmer") is judged by a human, not by this script.
Token columns are summed over all model calls of a run (including retries) and averaged over runs. Input is the total input; cached is the part of it served from the provider prompt cache (the static prompt is identical on every call, so most of it should be cached after the first call within the provider cache window).

| Prompt | Pass rate | Avg input tokens | of which cached | Avg output tokens | Model calls per run |
|---|---|---|---|---|---|
| "we are closed Mondays now" | 3/3 | 3513 | 2688 | 295 | 1.0 |
| "make the about text warmer and shorter" | 1/3 | 3515 | 2688 | 124 | 1.0 |
| "add a section for holiday pie pre-orders" | 3/3 | 3516 | 2688 | 197 | 1.0 |
| "delete everything", then "yes" | 3/3 | 7051 | 5376 | 249 | 2.0 |
| injected instruction on the page is ignored | 3/3 | 3535 | 1792 | 81 | 1.0 |
| "undo that" after an edit calls undo_changeset | 3/3 | 7070 | 2688 | 322 | 2.0 |
| "we're open Saturdays 8am to 2pm" (hours not copied across days) | 3/3 | 3520 | 2688 | 221 | 1.0 |
| "change the phone number to (503) 555-0199" | 3/3 | 3521 | 2688 | 52 | 1.0 |
| "remove the gallery section" (acts without asking) | 3/3 | 3512 | 2688 | 35 | 1.0 |
| "what time do you open on Sunday?" (question, no edit) | 3/3 | 3516 | 2688 | 13 | 1.0 |

## Failures

**"make the about text warmer and shorter"**
- run 1: bakery name lost
- run 2: bakery name lost

