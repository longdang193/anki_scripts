---
layer: change
artifact_type: plan
status: active
template_id: implementation-plan
contract_version: "1"
name: cloze-fitb-custom-syntax-wave-surfer
targets:
  - packages/cloze_anything/cloze_anything/fitb_syntax.py
  - packages/cloze_anything/cloze_anything/__init__.py
  - packages/cloze_anything/README.md
  - note_types/Cloze (FITB)/cloze.front.html
  - note_types/Cloze (FITB)/cloze.back.html
  - tools/note-type-config.json
  - tests/test-cloze-fitb-syntax.py
  - tests/test-cloze-fitb-template.js
---

# Cloze FITB Custom Syntax and WaveSurfer Plan

## Goal

Make `Cloze (FITB)` accept `|(c1::answer|)` as mandatory authoring syntax while
keeping Anki native cloze generation as the only card-generation system. Add
WaveSurfer playback using the existing `Audio_wave` and `Timestamps` fields,
with key `9` controlling play/pause.

Custom syntax is an authoring format. The add-on normalizes it to native
`{{c1::answer}}` before save so Anki remains the canonical cloze owner.

## Implementation Outcomes

### Native card generation with custom authoring syntax

`Cloze (FITB)` accepts custom and native cloze markers. Custom markers become
native markers during editor blur/key synchronization, including new notes with
no note ID. Card templates remain native Anki templates and do not load
`_cloze_anything_0.5.js`.

### Reused WaveSurfer audio player

`Audio_wave` renders the existing WaveSurfer player from `speaking_a2`. The
player reads pause marks from `Timestamps`, pauses at configured timestamps,
and maps key `9` to play/pause. `Audio` remains a fallback when `Audio_wave` is
empty, preventing duplicate audio controls.

### Focused regression proof

Pure syntax tests cover normalization and cloze-number extraction. Template
contract tests prove native Anki cloze ownership, WaveSurfer wiring, field
mapping, and shortcut configuration. Existing cloze and deployment tests stay
passing.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `git-tracked`
- Required skills: `skill-code-standards`, `skill-test-driven-development`, `skill-backend-verification`, `skill-verification-before-completion`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: edit listed repository files, query AnkiConnect read operations, run listed local tests, inspect generated template/config state
- User-approval actions: AnkiConnect model writes, media deployment, add-on installation or reload, push, merge, discard, cleanup of preserved dirty paths
- Parallel ownership: `none`
- Sequential fallback: complete tasks in order; do not parallelize add-on, template, config, or test edits

## Coordination State

- Coordination owner: `single lead controller`
- Coordination schema: `2`
- Branch: `anki-script`
- Base commit: `076690d`
- Expected workspace: preserve unrelated dirty paths `packages/score_answer_anki`, `packages/wavesurfer_anki`, `.playwright-mcp`, and `.serena`
- Next action: refresh `Cloze (FITB)` metadata through AnkiConnect and confirm `Audio_wave` field order
- Blockers: `none`

| Task | State | Workspace | Executor | Depends On | Required Proof | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Task 1 | `completed` | current | `codex` | none | AnkiConnect field/template read-back and config parse | `python tools/sync_note_type_from_anki.py cloze_fitb`; 9 fields, exact model confirmed |
| Task 2 | `completed` | current | `codex` | Task 1 | pure syntax assertions and idempotence check | `python tests/test-cloze-fitb-syntax.py` passed |
| Task 3 | `completed` | current | `codex` | Task 2 | Python compile check and add-on contract assertions | `python tests/test-cloze-fitb-addon.py`; compile check passed |
| Task 4 | `completed` | current | `codex` | Task 1 | template contract assertions and rendered Anki preview | `node tests/test-cloze-fitb-template.js` passed |
| Task 5 | `active` | current | `codex` | Tasks 3–4 | focused tests, full applicable checks, and Anki behavior proof | in progress |

## Task Breakdown

### Task 1: Refresh `Cloze (FITB)` metadata

**Purpose:**
- Capture the newly created `Audio_wave` field from AnkiConnect without inventing field ordinals.

**Task Function:**
- Reconcile repository note-type metadata with the live Anki model.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: direct metadata read and deterministic file synchronization.

**Validator Profile:**
- Controller-selected: `<none>`
- Selection basis: live AnkiConnect read-back performed by lead controller.

**Specification Coverage:**
- `Cloze (FITB)` remains exact model name; `Audio_wave` and `Timestamps` map to live field order.

**Required Skills:**
- `skill-code-standards`

**Files And Symbols:**
- Inspect: `tools/sync_note_type_from_anki.py:sync_note_type`
- Modify: `tools/note-type-config.json`, `note_types/Cloze (FITB)/`
- Verify: AnkiConnect `modelFieldNames`, `modelTemplates`, and `modelStyling` for `Cloze (FITB)`

**Dependencies:**
- Anki and AnkiConnect available at `http://127.0.0.1:8765`.

**Authority:**
- Preauthorized local actions: query AnkiConnect read operations and update `tools/note-type-config.json` plus `note_types/Cloze (FITB)/` through the existing sync script.
- Stop for: live model name differs from `Cloze (FITB)`, `Audio_wave` is absent, or AnkiConnect requests a write.

**Steps:**
- [ ] Step 1: Read live fields, templates, and styling for model `Cloze (FITB)`.
- [ ] Step 2: Run `python tools/sync_note_type_from_anki.py cloze_fitb`.
- [ ] Step 3: Parse JSON and confirm `Audio_wave`, `Timestamps`, and `Text` exist with live ordinals.

**Verification:**
- [ ] `python tools/sync_note_type_from_anki.py cloze_fitb`
- Expected: sync reports the live field count and `Cloze (FITB)` remains the configured model name.

**Exit Criteria:**
- Repository metadata matches live Anki fields and no unrelated files change.

### Task 2: Add pure FITB syntax normalization

**Purpose:**
- Convert mandatory custom authoring syntax to native Anki syntax without adding a card-rendering cloze engine.

**Task Function:**
- Implement and test deterministic custom-marker normalization.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: small parser with explicit edge cases and no external dependency.

**Validator Profile:**
- Controller-selected: `<none>`
- Selection basis: focused assert-based test file.

**Specification Coverage:**
- `|(c1::answer|)` becomes `{{c1::answer}}`; native syntax remains unchanged; repeated normalization is stable.

**Required Skills:**
- `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `packages/cloze_anything/cloze_anything/__init__.py:get_cloze_nums`
- Modify: `packages/cloze_anything/cloze_anything/fitb_syntax.py`
- Verify: `tests/test-cloze-fitb-syntax.py`

**Dependencies:**
- Task 1 confirms `Text` as source field and native Anki cloze syntax as storage format.

**Authority:**
- Preauthorized local actions: add pure Python helper and focused assert-based tests under listed paths.
- Stop for: requirement changes from authoring normalization to preserving custom syntax in stored fields.

**Steps:**
- [ ] Step 1: Add `normalize_fitb_cloze(text)` for custom markers, hints, multiple markers, and multiline content.
- [ ] Step 2: Add `extract_cloze_numbers(text)` for custom, native, and existing legacy markers.
- [ ] Step 3: Add tests for conversion, mixed syntax, malformed delimiters, and idempotence.

**Verification:**
- [ ] `python tests/test-cloze-fitb-syntax.py`
- Expected: all assertions pass without importing Anki or Qt modules.

**Exit Criteria:**
- Pure helper has one canonical implementation and runnable regression proof.

### Task 3: Integrate normalization into the Anki add-on

**Purpose:**
- Make custom syntax work with native Anki card generation during normal editing and saving.

**Task Function:**
- Connect pure normalization to the existing editor bridge without changing other note types.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: existing `Editor.onBridgeCmd` wrapper owns field synchronization.

**Validator Profile:**
- Controller-selected: `<none>`
- Selection basis: focused Python contract assertions plus compile check.

**Specification Coverage:**
- Exact scope: model `Cloze (FITB)`, field `Text`; existing numeric-toggle behavior remains unchanged elsewhere.

**Required Skills:**
- `skill-backend-verification`, `skill-code-standards`

**Files And Symbols:**
- Inspect: `packages/cloze_anything/cloze_anything/__init__.py:onCloze`, `onBridgeCmd`, `get_cloze_nums`
- Modify: `packages/cloze_anything/cloze_anything/__init__.py`
- Verify: `tests/test-cloze-fitb-syntax.py`, `packages/cloze_anything/cloze_anything/__init__.py`

**Dependencies:**
- Task 2 helper exists and is independently tested.

**Authority:**
- Preauthorized local actions: modify add-on source and run local Python checks; do not install or reload add-on in Anki.
- Stop for: Anki bridge behavior requires an external API write, destructive migration, or changes to unrelated note types.

**Steps:**
- [ ] Step 1: Fix `get_cloze_nums` custom-marker matching and preserve legacy/native detection.
- [ ] Step 2: Make `onCloze` insert `|(cN::...|)` only for `Cloze (FITB)`; preserve current wrapping for existing models.
- [ ] Step 3: Normalize `Text` on `blur:` and `key:` bridge events before Anki card generation, including new notes with no note ID.
- [ ] Step 4: Refresh editor content on blur using the existing `get_set_fields_command` path.

**Verification:**
- [ ] `python -m py_compile packages/cloze_anything/cloze_anything/__init__.py packages/cloze_anything/cloze_anything/fitb_syntax.py`
- Expected: add-on source compiles; focused tests prove custom input becomes native output and existing syntax remains stable.

**Exit Criteria:**
- Saving a `Cloze (FITB)` note leaves native markers in `Text`; Anki can generate cards without card-template JavaScript parsing.

### Task 4: Wire `Audio_wave` to existing WaveSurfer player

**Purpose:**
- Add progress/waveform playback, timestamp pauses, and key `9` without creating a second audio implementation.

**Task Function:**
- Adapt existing `speaking_a2` player markup to `Cloze (FITB)` fields.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: reuse existing maintained WaveSurfer contract.

**Validator Profile:**
- Controller-selected: `<none>`
- Selection basis: template contract test plus Anki preview.

**Specification Coverage:**
- `Audio_wave` feeds `wave`; `Timestamps` feeds `pauseMarks`; key `9` controls play/pause; `Audio` remains fallback.

**Required Skills:**
- `skill-code-standards`

**Files And Symbols:**
- Inspect: `note_types/speaking_a2/ex_1_front.html`, `packages/wavesurfer_anki/src/_player.js`, `tools/deploy-config.json`
- Modify: `note_types/Cloze (FITB)/cloze.front.html`, `note_types/Cloze (FITB)/cloze.back.html`, `tests/test-cloze-fitb-template.js`
- Verify: `_player.js`, `_player.css`, WaveSurfer dependency mappings, and rendered card preview

**Dependencies:**
- Task 1 confirms live `Audio_wave` and `Timestamps` fields.

**Authority:**
- Preauthorized local actions: edit listed templates/tests and inspect existing WaveSurfer assets and deployment mappings.
- Stop for: WaveSurfer assets are missing from deployment config or template changes require Anki model writes.

**Steps:**
- [ ] Step 1: Copy the maintained player structure from `speaking_a2` and map `Audio_wave`.
- [ ] Step 2: Pass `Timestamps` as `pauseMarks` and `keyboard: { playPause: "9" }`.
- [ ] Step 3: Use conditional blocks so `Audio_wave` renders WaveSurfer and blank `Audio_wave` falls back to `Audio`.
- [ ] Step 4: Keep native cloze filters and omit `_cloze_anything_0.5.js`.
- [ ] Step 5: Add template assertions for imports, fields, fallback, and shortcut.

**Verification:**
- [ ] `node tests/test-cloze-fitb-template.js`
- Expected: both templates retain native Anki cloze rendering and contain correct WaveSurfer wiring.

**Exit Criteria:**
- Front and back cards show one audio implementation, pause at configured timestamps, and toggle playback with key `9`.

### Task 5: Reconcile documentation and complete verification

**Purpose:**
- Record the canonical authoring/storage contract and prove the integrated behavior.

**Task Function:**
- Update maintained documentation and perform final source, test, and Anki checks.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: final reconciliation and acceptance evidence.

**Validator Profile:**
- Controller-selected: `<none>`
- Selection basis: final verification is owned by lead controller.

**Specification Coverage:**
- Documentation states custom authoring syntax, native storage, WaveSurfer fields, timestamp format, and key `9`.

**Required Skills:**
- `skill-verification-before-completion`

**Files And Symbols:**
- Inspect: `README.md`, `packages/cloze_anything/README.md`, `tools/deploy-config.json`
- Modify: `packages/cloze_anything/README.md`
- Verify: all listed tests, Anki preview, and preserved workspace state

**Dependencies:**
- Tasks 1–4 complete.

**Authority:**
- Preauthorized local actions: update documentation and run local verification commands plus AnkiConnect reads.
- Stop for: failed required check, unexpected unrelated diff, Anki model write request, or need to clean preserved dirty paths.

**Steps:**
- [ ] Step 1: Document custom authoring/native storage behavior and exact timestamp format.
- [ ] Step 2: Run focused syntax, template, existing cloze, deployment, and compile checks.
- [ ] Step 3: In Anki, create a note containing custom and native clozes; verify card count and preview.
- [ ] Step 4: Verify WaveSurfer playback, timestamp pauses, key `9`, fallback audio, and front/back flip cleanup.
- [ ] Step 5: Confirm only owned paths changed and unrelated dirty paths remain untouched.

**Verification:**
- [ ] `python tests/test-cloze-fitb-syntax.py`
- [ ] `node tests/test-cloze-fitb-template.js`
- [ ] `node tests/test-cloze-anything-contract.js`
- [ ] `node tests/test-deployment-config.js`
- [ ] `python -m py_compile packages/cloze_anything/cloze_anything/__init__.py packages/cloze_anything/cloze_anything/fitb_syntax.py`
- Expected: all local checks pass; live Anki preview confirms native card generation and WaveSurfer behavior.

**Exit Criteria:**
- Required behavior is proven, documentation matches source behavior, and no unrelated workspace changes are staged or modified.

## Verification

- `python tests/test-cloze-fitb-syntax.py`
- `node tests/test-cloze-fitb-template.js`
- `node tests/test-cloze-anything-contract.js`
- `node tests/test-deployment-config.js`
- `python -m py_compile packages/cloze_anything/cloze_anything/__init__.py packages/cloze_anything/cloze_anything/fitb_syntax.py`
- Anki preview using `Cloze (FITB)` with mixed native/custom clozes, `Audio_wave`, and `Timestamps`.
- `git diff --check` and `git status --short` scoped to owned paths.

## Completion Criteria

The plan is ready for completion verification when:

1. custom syntax is accepted and normalized to native Anki markers before save
2. Anki remains the only card-generation owner
3. WaveSurfer uses `Audio_wave`, `Timestamps`, and key `9`
4. fallback `Audio` does not create duplicate playback controls
5. focused tests and compile checks pass
6. Anki preview confirms card generation and audio behavior
7. documentation and note-type metadata match current implementation
8. unrelated dirty workspace paths remain untouched

The plan may be marked `completed` only after fresh final verification confirms
all criteria and records any deviation or blocker.
