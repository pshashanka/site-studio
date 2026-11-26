# src/shared

Pure TypeScript (no server, DB or React). Import everything from `src/shared`.

## Model
- `Page {id, version, orderRev, sections}`, `Section {id, type, schemaVersion, rev, props}`, `Op` (4 kinds), `Changeset`, `SectionSnapshot` (`types.ts`).
- Snapshots also carry `type`, `schemaVersion` and `rev` (PLAN lists only exists/props/afterSectionId/index) because a removed section can't be re-added without them.
- `sectionRegistry` is the single list of section types: `SectionType` and `SECTION_TYPES` derive from it, and the web `views` map is typed over `SectionType`, so a type without a view does not compile. `sectionRegistry[type]` = `{type, label, schemaVersion, schema, defaults()}` (`sections/*.ts`). `lookupSection(type)` returns `{known:false}` for unknown types so renderers can show a fallback. `validateProps(type, props)`. Render/EditForm live in `src/web`, keyed by type.
- Protected fields are `T | null`; prose may contain `PLACEHOLDER_TOKEN` (`"[?]"`). Every array of objects inside props is an id'd list.
- `seedPage()` is the Maple Street Bakery page (deterministic ids). Gallery images use the offline value `src: 'placeholder'` (no remote URLs; the UI draws neutral tiles).

## Applying changes
- `applyOps(page, ops, {idGen, restore?}) -> {page, before, after}`. Atomic, pure, throws `ValidationError {code, sectionId?, issues[]}` (`issues` are `path: message` lines for model retry). Positions are anchors (`afterSectionId`, null = top). `rev` bumps once per batch for sections whose props changed, `orderRev` only if the order changed, `version` once per batch. Item-id rule: item ids survive only if already in that section.
- `opsSchema` (Zod) validates ops from clients/model. It rejects the restore-only `sectionId`/`rev` on `add_section`.
- `createChangeset({...})` wraps an apply result into a stored `Changeset`.
- `captureBase(page)` / `canApply(page, {sectionRevs, orderRev}, ops) -> {ok:true} | {ok:false, sectionIds, orderStale}` is the section-level rebase rule.

## Undo
- `planUndo(page, changeset, {force?}) -> {ok:true, ops, summary} | {ok:false, conflicts}`.
- `applyUndo(page, changeset, {idGen, force?}) -> {ok:true, ops, summary, page, before, after} | {ok:false, conflicts}`. Record the result with `createChangeset({source:'undo', ...})`; undo-of-undo then works because it is an ordinary changeset.
- Conflict = a touched section's current props/existence differ from `changeset.after` (position compared only for sections the changeset moved). Restore order: props, removals, re-adds ascending by original index (anchor, else clamped index), moves back.
- Undo ops use `add_section.sectionId/rev` and run with `restore: true`, so restored sections keep their exact ids, item ids and a rev past what clients saw.

## Diff
- `describeChangeset({ops, before, after}) -> string[]`, e.g. `Hours · Mon: 07:00–15:00 → Closed`, `Menu · Apple pie: price 4.50 → [price?]`, `Added section: Holiday Pie Pre-orders`.
