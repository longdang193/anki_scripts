---
layer: change
artifact_type: plan
status: proposed
template_id: implementation-plan
name: cloze-anything-ssot-reveal
parent_spec: docs/superpowers/specs/2026-08-31-cloze-anything-ssot-reveal.md
targets:
  - packages/cloze_anything/_cloze_anything_0.5.js
  - packages/cloze_anything/README.md
  - note_types/TF/TF_clozeanything1_01_front.html
  - note_types/TF/TF_clozeanything1_02_back.html
  - note_types/TF/TF_reversed_clozeanything1_01_front.html
  - note_types/TF/TF_reversed_clozeanything1_02_back.html
  - note_types/TF/TF_reversed_clozeanything2_01_front.html
  - note_types/TF/TF_reversed_clozeanything2_02_back.html
  - note_types/speaking/german_speaking_1-front.html
  - tools/deploy-config.json
  - tests/test-cloze-anything-contract.js
  - tests/run-all-tests.js
---

# Cloze Anything SSOT Reveal Plan

## Goal

Replace split cloze reveal behavior with one deployed runtime and one declarative profile contract. Preserve legacy behavior for templates that have not migrated, while enabling source-order occurrence reveal for `Basic_with_cloze`, blur-item reveal for speaking cards, and grouped reveal for True/False cards.

## Key Deliverables

- `_cloze_anything_0.5.js` as the canonical parser, profile registry, controller, renderer, keyboard handler, and answer-transition boundary.
- Migrated repository templates with profile declarations and no card-local reveal state machine.
- `Basic_with_cloze` model template updated through AnkiConnect after answer-bridge proof.
- Deployment mapping and README aligned with the canonical runtime and blur asset name.
- Focused Node contract test plus browser and AnkiConnect acceptance evidence.

## Execution Approach

- Executor: Codex local controller.
- Mode: sequential, source-first, with no parallel writes to shared runtime or templates.
- Canonical owner: `packages/cloze_anything/_cloze_anything_0.5.js`.
- Compatibility rule: old scripts remain deployable until every owned template passes migrated-card verification; no deletion in first rollout.
- External mutation rule: AnkiConnect model-template edits require explicit confirmation at execution time and stop if answer-side bridge proof fails.
- Performance rule: plain profiles perform no network fetch; blur-only exclusion data loads lazily and once per card webview; each input path dispatches one controller action.

## Task Breakdown

### Task 1: Prove host boundary and capture migration baseline

**Purpose:** Resolve the only behavior-changing host dependency before runtime implementation.

**Task Function:** Boundary investigation and validation.

**Template Profile:** Codex local controller; no delegated executor.

**Specification Coverage:** Verified facts, answer transition, compatibility, performance, and open questions.

**Required Skills:** `skill-backend-verification`, `skill-verification-before-completion`.

**Files And Symbols:** `tools/deploy-config.json`; all six `note_types/TF/*.html` templates listed in plan targets; `note_types/speaking/german_speaking_1-front.html`; AnkiConnect `guiCurrentCard`, `modelTemplates`, and `modelStyling` operations.

**Dependencies:** None.

**Authority:** Read local files and query AnkiConnect. Do not mutate Anki models, deploy media, delete files, or change templates in this task.

**Steps:**

1. Record current script imports, button IDs, `#cloze` attributes, and profile-specific template logic for every managed template.
2. Query AnkiConnect for `guiCurrentCard` and `modelTemplates` for `Basic_with_cloze`; confirm card `1787051745450` remains representative or record the replacement card identity.
3. Verify `window.pycmd('ans')` in a disposable card preview; record success, failure, and desktop/mobile differences.
4. Confirm ownership status of `_cloze_anything_0.3.js`; if no source owner is found, mark `note_types/listening/german_listening_1-front.html` legacy and outside first migration.
5. Query AnkiConnect `modelTemplates` with `{ "modelName": "Basic_with_cloze" }`; record returned template key `Basic_clozeanything1` and update the spec's verified facts and open questions with exact evidence before starting Task 2.

**Verification:** Direct AnkiConnect responses; template inventory; answer-side bridge result; no working-tree changes outside task artifacts.

**Exit Criteria:** Answer transition mechanism and first-rollout template set are explicit. Stop before Task 2 if no supported answer-side bridge exists.

### Task 2: Implement canonical shared runtime and contract test

**Purpose:** Create one runtime that owns all reveal state and delegates only unit derivation and rendering strategy to profile data.

**Task Function:** Browser runtime implementation.

**Template Profile:** Codex local controller; ordinary implementation risk.

**Specification Coverage:** Required outcomes, profile contract, state transitions, invariants, edge cases, and performance claims.

**Required Skills:** `skill-code-standards`, `skill-frontend-component-engineering`, `skill-backend-verification`, `skill-test-driven-development`.

**Files And Symbols:** New `packages/cloze_anything/_cloze_anything_0.5.js`; new `tests/test-cloze-anything-contract.js`; intended symbols `PROFILE_REGISTRY`, `parseClozeOccurrences`, `deriveRevealUnits`, `RevealController`, `renderQuestion`, `requestAnswer`, and `attachHandlers`.

**Dependencies:** Task 1 answer bridge and migration baseline.

**Authority:** Modify only the new runtime and focused contract test. Do not rewrite legacy scripts or migrate templates in this task.

**Steps:**

1. Define one profile registry with `basic`, `speaking`, and `tf` entries. Each entry declares renderer and reveal unit; none declares event handlers or mutable state.
2. Parse both supported cloze syntaxes into source-order occurrence records containing cloze number, text, hint, and occurrence index.
3. Implement one controller state with `profile`, `phase`, and `revealedIndex`; derive units from the selected profile on render.
4. Implement `occurrence`, `blur-item`, and `group` strategies. Keep blur exclusion-word loading lazy and cached; do not fetch it for plain profiles.
5. Use one delegated root handler for hidden-unit clicks, one action-button handler, and one desktop document key handler. All call the same `next()` transition.
6. Render native `button`, `progress`, and live-region state. Keep hidden content readable to the controller and preserve source order for duplicate cloze numbers.
7. Isolate answer transition behind one host adapter. Use the verified Anki bridge in production and local answer state only in the mockup/test fixture.
8. Add Node built-in assertions in `tests/test-cloze-anything-contract.js` for duplicate `c1` ordering, group-unit derivation, fallback profile, idempotent answer state, and no plain-profile blur fetch.
9. Run the focused contract test before template migration.

**Verification:** `node tests/test-cloze-anything-contract.js`; load `_cloze_anything_0.5.js` in the existing browser mockup fixture; inspect handler attachment count and network requests for plain profile.

**Exit Criteria:** One runtime owns state and events; focused assertions pass; duplicate same-number clozes reveal in source order; plain profile performs zero blur-resource fetches.

### Task 3: Migrate managed card templates and Basic_with_cloze

**Purpose:** Move owned card types onto the shared runtime with declarative profile selection.

**Task Function:** Template integration and compatibility migration.

**Template Profile:** Codex local controller; external-system mutation only after Task 1 approval gate.

**Specification Coverage:** Template contract, user flow, mobile behavior, compatibility, and profile-specific unit selection.

**Required Skills:** `skill-full-stack-integration`, `skill-backend-verification`, `skill-verification-before-completion`.

**Files And Symbols:** Six `note_types/TF/*.html` templates in plan targets; `note_types/speaking/german_speaking_1-front.html`; AnkiConnect model `Basic_with_cloze`, template `Basic_clozeanything1`.

**Dependencies:** Tasks 1 and 2.

**Authority:** Modify repository templates after local review. Update AnkiConnect `Basic_clozeanything1` only after user confirms external mutation and Task 1 proves answer transition. Do not modify the legacy listening template.

**Steps:**

1. Replace `_cloze_anything_0.4.js` imports in TF templates with `_cloze_anything_0.5.js` and add the `tf` profile declaration and shared reveal-button target where question-side reveal is enabled.
2. Replace `_cloze_anything_blur_0.1.js` in `german_speaking_1-front.html` with `_cloze_anything_0.5.js`, preserve its existing transcript/audio markup, and add the `speaking` profile declaration.
3. Remove template-local reveal listeners that duplicate controller events; retain unrelated speaker formatting, pronunciation, separators, and audio handlers.
4. Update existing AnkiConnect template `Basic_clozeanything1` through `modelTemplates` using the exact returned key. Load the canonical runtime, declare `basic`, and expose the shared action target without changing field names or audio markup; do not create a note type or duplicate the model.
5. Render representative TF, speaking, and Basic_with_cloze cards. Verify reversed templates use the same profile contract and answer-side templates remain readable.

**Verification:** AnkiConnect `modelTemplates` after update; browser card previews; direct click, touch-equivalent click, desktop `L`, sequential reveal, and answer transition on each migrated profile.

**Exit Criteria:** All owned templates load one canonical runtime, contain no duplicate reveal state machine, and preserve existing non-cloze behavior. Legacy listening remains explicitly documented as unmigrated.

### Task 4: Align deployment and maintained documentation

**Purpose:** Make the canonical runtime and its assets deployable from one source without filename drift.

**Task Function:** Deployment and documentation maintenance.

**Template Profile:** Codex local controller; low-risk configuration/documentation work.

**Specification Coverage:** SSOT ownership, compatibility, deployment consistency, and operational recovery.

**Required Skills:** `skill-code-standards`, `skill-verification-before-completion`.

**Files And Symbols:** `tools/deploy-config.json`; `packages/cloze_anything/README.md`; `tests/test-deployment-config.js`; `tests/test-import-paths.js` if import expectations require update.

**Dependencies:** Task 3 template imports.

**Authority:** Modify local deployment configuration and README only. Do not run media deployment against Anki collection until user explicitly requests rollout.

**Steps:**

1. Add one deploy mapping for `packages/cloze_anything/_cloze_anything_0.5.js` to `_cloze_anything_0.5.js`.
2. Keep legacy mappings during migration and mark their rollback purpose in README; do not make them the active template path.
3. Preserve existing blur exclusion output filename because legacy listening and hint utilities consume `_gv_blur-exclude-words.txt`; the `0.5` runtime performs no exclusion-word fetch.
4. Document profile attributes, unit semantics, fallback behavior, answer-transition boundary, and unmigrated `_0.3.js` listener.
5. Run deployment-config and import-path tests; fix only failures caused by this migration.

**Verification:** `node tests/test-deployment-config.js`; `node tests/test-import-paths.js`; inspect generated mapping set for canonical runtime and exclusion asset.

**Exit Criteria:** Every migrated template import resolves to a configured media filename; README matches runtime behavior; no production media deployment occurs without explicit rollout approval.

### Task 5: Run final functional, accessibility, and performance proof

**Purpose:** Prove cross-profile behavior and confirm the shared path does not add avoidable work.

**Task Function:** Independent verification and acceptance.

**Template Profile:** Codex local controller; validation profile selected independently from implementation work.

**Specification Coverage:** Every required outcome, invariant, edge case, performance claim, and completion criterion.

**Required Skills:** `skill-verification-before-completion`, `skill-backend-verification`, `skill-performance-optimization`.

**Files And Symbols:** `packages/cloze_anything/_cloze_anything_0.5.js`; `packages/cloze_anything/mockup.html`; migrated templates; `tests/test-cloze-anything-contract.js`; `tests/run-all-tests.js`.

**Dependencies:** Tasks 1–4.

**Authority:** Read and execute local tests and browser checks. Do not deploy media, alter Anki collection data, or broaden migration scope during verification.

**Steps:**

1. Add `test-cloze-anything-contract.js` to `tests/run-all-tests.js` and run `node tests/run-all-tests.js`.
2. Use the mockup to test Basic_with_cloze duplicate `c1` occurrences, TF group reveal, speaking blur-item reveal, mobile action reachability, focus visibility, live-region updates, and `L` behavior.
3. Use AnkiConnect `guiCurrentCard` and `modelTemplates` plus card preview state to verify representative migrated cards and question/answer output, including card `1787051745450`.
4. Capture a plain-profile network log proving no blur exclusion fetch; capture a blur-profile log proving one cached fetch at most.
5. Inspect controller event attachment count after repeated renders and confirm one action transition per input.
6. Record failures, deviations, and evidence in the spec; promote spec to `active` only after open questions close.

**Verification:** `node tests/run-all-tests.js`; browser accessibility snapshot and viewport checks; AnkiConnect card/template responses; network request log; direct answer-transition evidence.

**Exit Criteria:** All focused and existing tests pass; all migrated profiles pass interaction and accessibility checks; performance evidence meets zero plain-profile fetch and one-handler-per-path targets; spec and plan accurately record final state.

## Verification

- `node tests/test-cloze-anything-contract.js`
- `node tests/test-deployment-config.js`
- `node tests/test-import-paths.js`
- `node tests/run-all-tests.js`
- Browser mockup and migrated Anki card checks for click, direct unit activation, desktop `L`, mobile layout, progress, live region, focus, fallback, and answer transition.
- AnkiConnect direct boundary proof for `guiCurrentCard`, `modelTemplates`, and final question/answer output.
- Performance evidence: zero blur-resource requests for plain profiles; at most one cached exclusion-word request for blur profiles; one controller action per input; no duplicate handler growth after re-render.

## Completion Criteria

1. One canonical runtime owns cloze parsing, profile resolution, reveal state, input handling, and answer transition.
2. Managed templates select behavior declaratively and contain no duplicate reveal controller.
3. Basic_with_cloze same-number occurrences reveal in source order.
4. Speaking and True/False profiles use the same controller with different unit strategies.
5. Native controls, desktop shortcut, mobile behavior, fallback, and accessibility states pass proof.
6. Deployment config, README, tests, and spec agree on one source of truth.
7. Legacy scripts remain available for rollback, while unmigrated `_0.3.js` ownership is explicitly recorded.
8. No media deployment or external Anki mutation remains unapproved.

Canonical source-of-truth:

- `docs/superpowers/specs/2026-08-31-cloze-anything-ssot-reveal.md`
- `packages/cloze_anything/_cloze_anything_0.5.js`
- `tools/deploy-config.json`
