# Matching Logic SRP Refactor and Reusable Architecture

## Goal

Refactor the matching logic (TF note type and `packages/matching`) to enforce the **Single Responsibility Principle (SRP)**, so that:

- Parsing/normalization of `items` and question text is centralized and reusable.
- Matching evaluation (correct/wrong/missed) is independent of UI and note type.
- State persistence (e.g., `localStorage` keyed by card) is encapsulated.
- UI layers (front/back, TF or other note types) become thin adapters over the shared core.
- The architecture is documented in `README.md` so future note types can plug in matching behavior with minimal duplication.

## Status

**Last Updated**: 2026-02-20

### Completed Steps
- ⏳ Step 1: Inventory existing matching responsibilities and pain points.

### Pending Steps
- ⏳ Step 2: Define SRP-aligned modules and public API surface.
- ⏳ Step 3: Extract and implement `MatchingCore` (parse + normalize + evaluate).
- ⏳ Step 4: Extract and implement `MatchingStorage` (front/back persistence).
- ⏳ Step 5: Extract and implement `MatchingUI` adapters for TF (front/back).
- ⏳ Step 6: Update `README.md` with matching architecture and usage patterns.
- ⏳ Step 7: Regression tests and rollout to additional note types (if any).

## Preconditions

- TF note type matching is functional end-to-end:
  - Front: items parsed, drag/drop UI works, placement state saved per card.
  - Back: correctness computed from saved placement and `items`, chip-based result UI displays.
- Matching package artifacts exist and are understood at a high level:
  - `packages/matching/front.html` (embedded app)
  - `packages/matching/decoded/decoded-payload.pretty.js` (reference but not necessarily reused directly)
  - `packages/matching/integrations/standard_q_items.js` (legacy integration path).

## Step 1: Inventory current responsibilities (TF + matching package)

1. Catalogue all code that participates in matching today:
   - `note_types/TF/TF_clozeanything1_01_front.html` (TF front: parsing, normalization, UI, persistence).
   - `note_types/TF/TF_clozeanything1_02_back.html` (TF back: parsing, correctness, UI).
   - `packages/matching/front.html` and `packages/matching/decoded/front.decoded.html` (reference UI + app structure).
   - `packages/matching/decoded/decoded-payload.pretty.js` (reference payload and internal logic).
   - `packages/matching/integrations/standard_q_items.js` (integration with older note types).
2. For each location, list which responsibilities it currently owns:
   - parsing of `items` (field string → structured groups),
   - question normalization (`Q`),
   - evaluation of correctness,
   - UI rendering (chips, categories, legend),
   - persistence (saving/loading placement),
   - integration with Cloze Anything or other libraries.
3. Capture duplication and coupling issues (e.g., `parseItemsField` duplicated front/back, localStorage access inline, UI logic mixed with evaluation).

**Success criteria**:
- A short internal note or table listing current responsibilities per file.
- Clear identification of which responsibilities should be moved into shared modules.

## Step 2: Define SRP-aligned modules and API

Design the new architecture in terms of modules and their contracts. Proposed modules:

1. **`MatchingCore`** (pure logic, no DOM):
   - Input types:
     - `MatchingItemGroup = { category: string, items: string[] }`.
     - `MatchingSolution = MatchingItemGroup[]`.
     - `MatchingPlacement = { [id: string]: string | null }` with `id = "<Category>::<Item>"`.
   - Functions:
     - `parseItemsField(rawHtml: string): MatchingSolution` (shared between note types).
     - `buildSolutionMap(groups: MatchingSolution): { solution: Record<string, string>, idToLabel: Record<string,string>, categories: string[] }`.
     - `evaluatePlacement(solutionMap, placement): { correctCount, total, perCategory, wrong, missed }`.
   - No direct access to DOM or `localStorage`.

2. **`MatchingStorage`** (persistence abstraction):
   - Knows how to build a storage key from DOM and/or note/card identifiers:
     - e.g. `makeStorageKey({ cardId, noteId, version }): string`.
   - Functions:
     - `loadPlacement(key: string): MatchingPlacement`.
     - `savePlacement(key: string, placement: MatchingPlacement): void`.
   - Implementation can use `localStorage`, `sessionStorage`, or be overridable for tests.

3. **`MatchingUI` adapters** (DOM-specific):
   - **Front TF UI**:
     - Renders draggable chips and category dropzones.
     - Converts DOM events into `MatchingPlacement` mutations and delegates persistence to `MatchingStorage`.
     - Never re-implements parsing or evaluation – calls `MatchingCore` if needed for in-front feedback.
   - **Back TF UI**:
     - Reads `items` from DOM, uses `MatchingCore.parseItemsField` + `buildSolutionMap`.
     - Reads placement using `MatchingStorage.loadPlacement`.
     - Uses `MatchingCore.evaluatePlacement`.
     - Renders chips and legend based on evaluation result.

4. **Integration shims** (optional):
   - For legacy integrations like `packages/matching/integrations/standard_q_items.js`, create small wrappers that adapt their data shapes to `MatchingCore` interfaces.

**Success criteria**:
- A written module design with interfaces/functions named and responsibilities described.
- Clear boundaries: no DOM in `MatchingCore`, no business logic in note templates beyond calling these modules.

## Step 3: Extract and implement `MatchingCore`

1. Create a shared JS module under `src/`:
   - Suggested file: `src/matchingCore.js`.
   - Implement:
     - `parseItemsField` (migrated from TF front/back, generalized).
     - `buildSolutionMap`.
     - `evaluatePlacement`.
   - Export named functions.
2. Update TF templates to import from the shared module:
   - Front and back should import `parseItemsField` and `evaluatePlacement` instead of inline copies.
   - Ensure imports are Anki-safe (ES modules from media root, consistent file naming and deployment).
3. Add minimal unit-like checks (could be a small browser-only HTML harness) to verify:
   - sample `items` string produces expected `groups` and solution map.
   - sample placement produces expected `correctCount`, `wrong`, `missed`.

**Success criteria**:
- No duplication of `parseItemsField` between TF front/back.
- `MatchingCore` module is the single source of truth for evaluation logic.
- Manual tests with 2–3 representative `items` examples match expected results.

## Step 4: Extract and implement `MatchingStorage`

1. Create `src/matchingStorage.js` with:
   - `makeStorageKey({ cardId, noteId, version }): string`.
   - `loadPlacement(key): MatchingPlacement`.
   - `savePlacement(key, placement): void`.
2. Update TF front:
   - Replace inline `storageKey()` and `localStorage.setItem`/`getItem` with calls into `MatchingStorage`.
   - Ensure state is saved on:
     - chip place/unplace,
     - reset,
     - optional initial state derivation.
3. Update TF back:
   - Replace inline storage access with `MatchingStorage`.
4. Decide versioning strategy:
   - Include version in key to avoid stale data after format changes (`tf_match:v2:<cardId>` etc.).

**Success criteria**:
- All `localStorage` reads/writes for matching go through `src/matchingStorage.js`.
- TF matching continues to work across front/back using the new storage abstraction.
- Key format is documented in code comments.

## Step 5: Implement `MatchingUI` adapters for TF

1. **Front adapter** (`TF_clozeanything1_01_front.html`):
   - Refactor current TF matching UI to:
     - Use `MatchingCore.parseItemsField` instead of local copy.
     - Use `MatchingStorage` for persistence.
     - Keep DOM manipulation localized in a `renderFrontMatchingUI(groups)` function.
   - Ensure that all SRP boundaries are respected:
     - No evaluation business logic baked into the UI beyond what is necessary for UX.
2. **Back adapter** (`TF_clozeanything1_02_back.html`):
   - Replace inline parsing/evaluation with calls to `MatchingCore`.
   - Keep back UI code focused on rendering:
     - categories,
     - chips with classes `ok`/`wrong`/`missed`,
     - summary and legend.
3. Optionally introduce `src/matchingBackUI.js` if other note types will share the same back-side layout.

**Success criteria**:
- TF templates become thin adapters that:
  - wire DOM to `MatchingCore` + `MatchingStorage`,
  - define only layout and styles.
- Front/back code duplication is minimized.

## Step 6: Update README.md with matching architecture

1. Add a new section under `packages/` in `README.md`:
   - `packages/matching/` now describes:
     - `matchingCore.js` (pure logic),
     - `matchingStorage.js` (persistence),
     - any UI helper modules.
2. Document how a new note type can use matching:
   - Required fields (`Q`, `items`, etc.).
   - How to parse `items` using `MatchingCore.parseItemsField`.
   - How to save/load placement using `MatchingStorage`.
   - Example snippet for front and back templates.
3. Clarify how this relates to existing `packages/matching/front.html` and legacy integrations.

**Success criteria**:
- README clearly explains the matching architecture and how to hook it up.
- Future note types can follow a short checklist to adopt matching.

## Step 7: Regression tests and rollout

1. Regression test TF note type:
   - Multiple `items` formats (simple, complex, HTML-rich).
   - Anki Desktop and AnkiDroid (as feasible).
   - Verify:
     - placements survive front→back transition,
     - correctness calculation matches expectations,
     - UI layout is stable.
2. If other note types use matching:
   - Introduce small integration shims that use `MatchingCore` + `MatchingStorage` without duplicating logic.
3. Update any existing implementation plans that touched matching to note that a reusable architecture now exists.

**Success criteria**:
- No regressions in TF matching behavior.
- At least one other note type (if any) can opt into the shared matching architecture with minimal changes.

## Success Criteria (Overall)

- Matching logic respects SRP: parsing, evaluation, persistence, and UI are separated into clear modules.
- New note types can adopt matching by:
  - using `MatchingCore` + `MatchingStorage` from `src/`,
  - adding minimal front/back UI glue.
- `README.md` documents the architecture and serves as a guide for future integrations.
- TF templates are simplified and easier to maintain, with duplicated logic removed.


