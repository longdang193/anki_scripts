---
layer: change
artifact_type: plan
template_id: implementation-plan
contract_version: "1"
status: complete
name: anki-card-template-performance-stability
targets:
  - src/mermaidRenderer.js
  - packages/matching/_matching_front.js
  - packages/matching/_matching_back.js
  - tools/patch_mermaid_templates.py
  - tools/patch_vocab_waveform_templates.py
  - tools/patch_vocab_audio_templates.py
  - tools/patch_vocab_shortcuts.py
  - tools/patch_tf_next_mark_templates.py
  - tests/run-all-tests.js
  - tests/test-deployment-config.js
---

# Anki Card Template Performance and Stability

## Goal

Reduce avoidable latency, repeated DOM work, listener accumulation, deployment drift, and recovery failures in `T-F_Obsidian-v2` and live `VOCAB (German) ver 3` templates without removing fields or changing card semantics.

Evidence is restricted to findings present in both completed visible review responses and confirmed repository/live evidence:

- GitHub revision: `main` at `59224d2c8f5a8aaad06032bbd2b20b6582cd1dac`, titled `Fix Mermaid cloze rendering in Anki`.
- Review responses: `C:\tmp\anki_scripts-github-review-2026-11-08\output\run-vK9Vp8\response.md` and `C:\tmp\anki_scripts-github-review-2026-11-08\output\run-j4IOQh\response.md`.
- Live AnkiConnect model `T-F_Obsidian-v2`: four Mermaid-enabled templates, eight affected sides, one eager `_mermaid.min.js` reference before one `_mermaidRenderer_v2.js` reference per affected side; Mermaid bundle is approximately 3.57 MB.
- Live AnkiConnect model `VOCAB (German) ver 3`: 18 templates, no Mermaid references, approximately 2.8–15.0 KB per side, and several inline/module scripts depending on the template.
- Live asset drift is confirmed: T-F live templates use `_cloze_anything_0.4.js`, while some checked-in T-F templates reference `_cloze_anything_0.5.js`; live German `OTHER_1`–`OTHER_5` fronts use `_cloze_anything_0.5.js`.

## Implementation Outcomes

### Conditional Mermaid runtime with recoverable failure handling

Mermaid-enabled templates load the small renderer first. The 3.57 MB Mermaid runtime loads only when the current card contains a Mermaid block, with one bounded retry after a failed runtime element. Valid diagrams, cloze text-level highlighting, dark mode, and no-diagram cards retain current behavior.

### Singleton matching auto-mount lifecycle

Front and back matching controllers own one active auto-mount controller per WebView side, dispose prior listeners/timers before replacement, detect same-card DOM replacement, and preserve one-shot grading-state behavior.

### Safe live-template patching and asset provenance

All template patchers snapshot live templates, validate transformations and field inventories before writing, verify read-back state, and retain a machine-readable rollback snapshot. Local asset references are validated for ordinary scripts, module imports, and stylesheets. Live version differences are recorded rather than silently normalized.

### Behavioral regression and live-manifest coverage

The repository gains executable tests for Mermaid load/retry, matching repeated execution, live-template field preservation, and deployment-reference coverage. A read-only AnkiConnect manifest records live template names, sides, hashes, byte sizes, script/style references, and field references for both target models.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `none`
- Required skills: `skill-performance-optimization`, `skill-test-driven-development`, `skill-code-standards`, `skill-backend-verification`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: inspect source and tests, add or edit plan-scoped files, run local tests and static checks, read live AnkiConnect templates, write local manifest/snapshot files under `C:\tmp\anki_scripts-template-baseline`
- User-approval actions: update AnkiConnect templates, overwrite or delete live media, commit, push, or discard unrelated workspace changes
- Parallel ownership: `none`; Mermaid, matching, and patch-harness changes share deployment and regression-test surfaces
- Sequential fallback: complete Tasks 1–5 in order; stop before any live write if the baseline manifest or field-preservation check is incomplete

## Task Breakdown

### Task 1: Establish the live template and asset baseline

**Purpose:**
- Create a reproducible read-only baseline for the two live models before changing any template or deployment behavior.

**Task Function:**
- Build the live-template inventory and field-preservation contract used by all later tasks.

**Template Profile:**
- Controller-selected: `unresolved`
- Selection basis: pending execution; choose the lowest discovered profile that can safely handle AnkiConnect reads, manifest generation, and exact field comparisons.

**Validator Profile (optional):**
- Controller-selected: `none`
- Selection basis: the lead controller validates the manifest against a second AnkiConnect read.

**Specification Coverage:**
- Preserve every existing field in `T-F_Obsidian-v2` and `VOCAB (German) ver 3`.
- Use live AnkiConnect templates as the authority for template-performance and asset conclusions.
- Record the confirmed `_cloze_anything_0.4.js` versus `_cloze_anything_0.5.js` drift without changing it.

**Required Skills:**
- `skill-backend-verification`, `skill-performance-optimization`

**Files And Symbols:**
- Inspect: `tools/setup_note_types.py:invoke`, `tools/patch_mermaid_templates.py:invoke`, `tools/patch_vocab_waveform_templates.py:invoke`
- Create: `tools/export_live_template_manifest.py`
- Create: `tests/test_live_template_manifest.py`
- Verify: live AnkiConnect actions `modelNamesAndIds`, `modelTemplates`, `modelFieldNames`, and media-reference queries for `T-F_Obsidian-v2` and `VOCAB (German) ver 3`

**Dependencies:**
- The pushed revision `59224d2c8f5a8aaad06032bbd2b20b6582cd1dac` is the source baseline.
- Anki must be running with AnkiConnect available at `http://127.0.0.1:8765`.

**Authority:**
- Preauthorized local actions: add the read-only manifest exporter and tests; query AnkiConnect; write baseline files under `C:\tmp\anki_scripts-template-baseline`; do not update models.
- Stop for: missing AnkiConnect, model-name ambiguity, field inventory mismatch, or any requested live write.

**Steps:**
- [x] Step 1: Implement `tools/export_live_template_manifest.py` using the repository’s existing AnkiConnect request pattern; accept exact model names and an output path; record template names, front/back HTML SHA-256 hashes, byte counts, ordinary script `src` references, module imports, stylesheet references, and field references.
- [x] Step 2: Export separate manifests for `T-F_Obsidian-v2` and `VOCAB (German) ver 3` into `C:\tmp\anki_scripts-template-baseline` and record the live media names needed by those references.
- [x] Step 3: Add unit tests using fixture responses for the model-name correction, script-reference extraction, field inventory, stable hashing, and preservation comparison.
- [x] Step 4: Re-read the live models and confirm the manifest is deterministic; preserve the baseline as the rollback input for later tasks.

**Verification:**
- [x] `python tools/export_live_template_manifest.py --model "T-F_Obsidian-v2" --model "VOCAB (German) ver 3" --output C:\tmp\anki_scripts-template-baseline\manifest.json`
- Expected: both exact model names are present; all live template sides are recorded; field sets are non-empty and stable across two reads; no live templates are modified.
- [x] `python -m unittest tests/test_live_template_manifest.py`
- Expected: extraction, hashing, and field-preservation tests pass.

**Exit Criteria:**
- A deterministic live baseline exists, including complete field inventories and asset references, and no external write occurred.

### Task 2: Make Mermaid loading conditional and failure-recoverable

**Purpose:**
- Remove unconditional execution of the approximately 3.57 MB Mermaid runtime for cards without Mermaid while preserving stable rendering for diagram cards.

**Task Function:**
- Refactor the Mermaid runtime boundary and template injection contract without changing diagram syntax, cloze highlighting, dark mode, or security level.

**Template Profile:**
- Controller-selected: `unresolved`
- Selection basis: pending execution; choose the lowest discovered profile that can safely modify asynchronous browser code and its tests.

**Validator Profile (optional):**
- Controller-selected: `unresolved`
- Selection basis: independently validate render/no-render/retry behavior after implementation.

**Specification Coverage:**
- Load Mermaid only when `pre > code.mermaid` or `language-mermaid` content exists.
- Preserve strict security, dark-mode theme selection, cloze text-level highlighting, and original-source fallback.
- Avoid live rollout until the pilot passes both diagram and no-diagram checks.

**Required Skills:**
- `skill-performance-optimization`, `skill-test-driven-development`, `skill-backend-verification`

**Files And Symbols:**
- Modify: `src/mermaidRenderer.js:loadMermaid`, `src/mermaidRenderer.js:renderMermaidBlocks`, `src/mermaidRenderer.js:cleanupMermaidArtifacts`
- Modify: `tools/patch_mermaid_templates.py:MERMAID_MARKUP`, `tools/patch_mermaid_templates.py:patch_template`, and its verifier
- Inspect: `tools/deploy-config.json:packages.mermaid.scripts`
- Modify: `tests/test-mermaid-renderer-contract.js`
- Create: `tests/test-mermaid-renderer-runtime.js`
- Verify: live `T-F_Obsidian-v2` templates through AnkiConnect before and after the pilot

**Dependencies:**
- Task 1 baseline manifest is complete.
- The existing renderer remains the canonical Mermaid entrypoint; do not create a second renderer.

**Authority:**
- Preauthorized local actions: modify source, patcher, and tests; run browser/DOM fixture tests; generate candidate template HTML locally; compare live templates read-only.
- Stop for: a diagram/no-diagram pilot failure, unrecoverable dynamic-load behavior in Anki, changed field inventory, or any unapproved live template write.

**Steps:**
- [x] Step 1: Keep `_mermaidRenderer_v2.js` in each affected side but remove direct `_mermaid.min.js` insertion from the canonical patcher and change its verifier to require one renderer reference and zero direct runtime references.
- [x] Step 2: Make `loadMermaid()` remove or reset a failed tagged runtime script before one bounded retry; preserve the existing promise de-duplication and `globalThis.mermaid` reuse.
- [x] Step 3: Add runtime tests for no Mermaid block, one valid block, concurrent calls, failed script followed by retry, invalid SVG, cloze restoration, and dark-mode initialization.
- [x] Step 4: Run the local fixture against the generated candidate templates, then apply only the `TF_clozeanything1` front/back pair through an explicitly approved AnkiConnect write using the Task 1 snapshot as rollback source.
- [x] Step 5: Verify one no-diagram card and one diagram/cloze card on both sides; only after success, apply the same candidate to the remaining six Mermaid-enabled sides and read back every affected template.

**Verification:**
- [x] `node tests/test-mermaid-renderer-contract.js`
- Expected: the contract requires conditional runtime loading, one renderer reference, strict security, dark/base theme selection, retry cleanup, and text-level cloze highlighting.
- [x] `node tests/test-mermaid-renderer-runtime.js`
- Expected: no-diagram cards never load Mermaid; diagram cards render once; concurrent calls share one load; failed load can retry once; cloze text remains the only highlighted text.
- [x] `python tools/patch_mermaid_templates.py --check`
- Expected: candidate templates pass without modifying Anki.
- [x] Read back live template HTML through AnkiConnect after each rollout stage.
- Expected: eight affected sides contain the renderer, zero direct runtime tags, all fields and unrelated scripts remain unchanged, and no temporary Mermaid error nodes remain after rendering.

**Exit Criteria:**
- Conditional loading and retry behavior pass local runtime tests and the approved live pilot; the remaining six sides are updated only after pilot evidence is recorded.

### Task 3: Make matching auto-mount controllers singleton and DOM-aware

**Purpose:**
- Prevent repeated matching script execution from accumulating listeners/timers or allowing stale controllers to consume current-card state.

**Task Function:**
- Give each matching side one owned controller with explicit disposal and DOM-root identity tracking.

**Template Profile:**
- Controller-selected: `unresolved`
- Selection basis: pending execution; choose the lowest discovered profile that can safely modify reused-WebView lifecycle code.

**Validator Profile (optional):**
- Controller-selected: `unresolved`
- Selection basis: independently exercise repeated execution and same-card DOM replacement.

**Specification Coverage:**
- Preserve front/back matching behavior, one-shot `sessionStorage` placement semantics, card IDs, and grading output.
- Stop polling immediately after a successful mount while retaining bounded retries for DOM-transition races.

**Required Skills:**
- `skill-test-driven-development`, `skill-code-standards`

**Files And Symbols:**
- Modify: `packages/matching/_matching_front.js:setupAutoMountPerCard`, `packages/matching/_matching_back.js:setupAutoMountPerCard`
- Inspect and preserve: `packages/matching/_matching_back.js:loadPlacementOnce`, `packages/matching/_matching_shared.js` global initialization guard
- Create: `tests/test-matching-auto-mount-contract.js`
- Verify: `note_types/TF` matching-enabled template references and live T-F transitions through AnkiConnect/Anki review

**Dependencies:**
- Task 1 baseline is complete.
- Task 2 is complete or has not changed matching script ordering.

**Authority:**
- Preauthorized local actions: modify matching scripts and tests; execute synthetic reused-WebView fixtures; read live templates.
- Stop for: altered placement consumption, changed grading state, duplicate mount output, or any live template write without explicit approval.

**Steps:**
- [x] Step 1: Store the active controller under a side-specific `global.Matching` property and dispose its interval and `visibilitychange` listener before a new controller is installed.
- [x] Step 2: Make `tryMount()` return success, stop retries immediately after success, and retain a bounded retry only when required DOM nodes are not yet present.
- [x] Step 3: Track both `data-card` identity and the current root elements so the same card ID with replaced DOM mounts again.
- [x] Step 4: Add tests for double evaluation, visibility resume, same-card DOM replacement, card transition, and one-shot back placement consumption.

**Verification:**
- [x] `node tests/test-matching-auto-mount-contract.js`
- Expected: two evaluations leave one listener/controller, successful mount clears its retry timer, replaced DOM remounts, and back placement is consumed exactly once.
- [x] `node tests/test-tf-obsidian-link-contract.js`
- Expected: existing T-F template contracts remain green.
- [x] Render a matching-enabled T-F front/back pair in Anki and confirm one matching UI and unchanged grading state.

**Exit Criteria:**
- Repeated execution and same-card DOM replacement are covered by executable tests and do not duplicate listeners, timers, UI, or placement consumption.

### Task 4: Add transactional patching and complete asset-reference validation

**Purpose:**
- Make live template updates recoverable and detect the asset/version drift that currently exists between checked-in templates and Anki.

**Task Function:**
- Consolidate common AnkiConnect snapshot, candidate validation, update, read-back, and rollback behavior without changing patch-specific semantics.

**Template Profile:**
- Controller-selected: `unresolved`
- Selection basis: pending execution; choose the lowest discovered profile that can safely modify Python deployment tools and preserve existing patch behavior.

**Validator Profile (optional):**
- Controller-selected: `unresolved`
- Selection basis: independently verify dry-run, rollback, and field-inventory preservation.

**Specification Coverage:**
- Preserve every existing model field and conditional section.
- Validate ordinary `<script src>`, ES module imports, and stylesheet references.
- Preserve live `_cloze_anything_0.4.js`/`0.5.js` choices until their provenance is explicitly resolved.

**Required Skills:**
- `skill-backend-verification`, `skill-code-standards`, `skill-test-driven-development`

**Files And Symbols:**
- Create: `tools/anki_connect_template_patch.py` shared snapshot/transaction helper
- Modify: `tools/patch_mermaid_templates.py`, `tools/patch_vocab_waveform_templates.py`, `tools/patch_vocab_audio_templates.py`, `tools/patch_vocab_shortcuts.py`, `tools/patch_tf_next_mark_templates.py`
- Modify: `tests/test-deployment-config.js`
- Create: `tests/test-template-patch-safety.py`
- Verify: `tools/deploy-config.json`, `packages/cloze_anything`, all `note_types/TF` and `note_types/german_vocab` references

**Dependencies:**
- Task 1 manifest and rollback snapshot exist.
- Tasks 2–3 have finalized candidate contracts for the Mermaid and matching changes.

**Authority:**
- Preauthorized local actions: refactor patcher helpers, add dry-run and validation tests, run read-only AnkiConnect reads, and write local snapshots.
- Stop for: any field inventory change, candidate structural-precondition failure, failed read-back, or any live update/rollback without explicit approval.

**Steps:**
- [x] Step 1: Extract a shared request helper from the existing AnkiConnect patterns with bounded timeout, actionable errors, and no silent retries after a write begins.
- [x] Step 2: Implement `snapshot -> transform in memory -> validate field/reference/conditional invariants -> explicit apply -> read back -> compare` as the common patch flow; save the original templates before every write.
- [x] Step 3: Add `--check`/dry-run behavior to each patcher and require an explicit apply flag for `updateModelTemplates`.
- [x] Step 4: Extend deployment validation to parse local ordinary script tags, module imports, stylesheet links, and declared deployment mappings; report live-only assets separately from repository-owned assets.
- [x] Step 5: Add rollback from the snapshot when post-write verification fails; test idempotent reapplication and failed candidate rejection without touching Anki.

**Verification:**
- [x] `python -m unittest tests/test-template-patch-safety.py`
- Expected: dry-run performs no write, field/conditional changes abort, successful apply is idempotent, and failed read-back restores the exact snapshot.
- [x] `node tests/test-deployment-config.js`
- Expected: every local script/style/module reference is classified as deployed, note-type-specific, or an explicit live-only exception; missing repository assets fail.
- [x] Run every patcher in `--check` mode against the Task 1 baseline.
- Expected: no model is modified and each candidate reports deterministic changes.

**Exit Criteria:**
- All patchers share recoverable behavior, complete asset-reference validation, and explicit dry-run/apply separation while preserving field inventories.

### Task 5: Expand executable regression coverage and maintain live-template provenance

**Purpose:**
- Turn the jointly validated lifecycle risks into durable tests and prevent future divergence between the four checked-in German templates and the 18 live templates.

**Task Function:**
- Add focused behavioral fixtures and make the repository’s test entrypoint execute all relevant JavaScript and Python checks.

**Template Profile:**
- Controller-selected: `unresolved`
- Selection basis: pending execution; choose the lowest discovered profile that can safely add deterministic tests and test-runner wiring.

**Validator Profile (optional):**
- Controller-selected: `unresolved`
- Selection basis: independently run the complete test matrix and compare it with the live manifest.

**Specification Coverage:**
- Cover Mermaid, matching, patch safety, field preservation, and live-template drift without removing fields or changing card semantics.
- Keep WaveSurfer steady-state cleanup unchanged unless a new test demonstrates a regression in the scoped work.

**Required Skills:**
- `skill-test-driven-development`, `skill-performance-optimization`

**Files And Symbols:**
- Modify: `tests/run-all-tests.js`
- Modify: `tests/test-deployment-config.js`
- Create or modify: `tests/test-mermaid-renderer-runtime.js`, `tests/test-matching-auto-mount-contract.js`, `tests/test-template-patch-safety.py`, `tests/test_live_template_manifest.py`
- Verify: `tests/test-mermaid-renderer-contract.js`, `tests/test-tf-obsidian-link-contract.js`, `tests/test-german-vocab-audio-contract.js`, `tests/test-german-vocab-word-wave-contract.js`, `tests/test-wavesurfer-lifecycle-contract.js`, `tests/test-waveform-audio-ownership-contract.js`

**Dependencies:**
- Tasks 1–4 are complete.
- The live manifest and snapshot are available for final field/reference comparison.

**Authority:**
- Preauthorized local actions: add tests, update test-runner lists, run local validation, and compare read-only live manifests.
- Stop for: a failing behavioral test that cannot be attributed to the scoped changes, a field/reference mismatch, or a request for live writes or publication.

**Steps:**
- [x] Step 1: Add the Mermaid and matching behavioral fixtures to the JavaScript runner.
- [x] Step 2: Add Python unittest discovery for patch safety and manifest tests without duplicating JavaScript checks.
- [x] Step 3: Add a final manifest comparison command that reports live template hash/reference drift and field-set drift separately.
- [x] Step 4: Run the complete local matrix and preserve the final manifest, test output, and rollback snapshot as implementation evidence.

**Verification:**
- [x] `node tests/run-all-tests.js`
- Expected: all listed JavaScript suites pass, including Mermaid and matching behavioral coverage.
- [x] `python -m unittest discover -s tests -p "test_*.py"`
- Expected: all Python patch, manifest, and safety tests pass.
- [x] `node --check src/mermaidRenderer.js; node --check packages/matching/_matching_front.js; node --check packages/matching/_matching_back.js`
- Expected: no syntax errors.
- [x] `python -m py_compile tools/anki_connect_template_patch.py tools/export_live_template_manifest.py tools/patch_mermaid_templates.py tools/patch_vocab_waveform_templates.py tools/patch_vocab_audio_templates.py tools/patch_vocab_shortcuts.py tools/patch_tf_next_mark_templates.py`
- Expected: all maintained Python tools compile successfully.

**Exit Criteria:**
- The full local test matrix covers the new lifecycle and deployment contracts, and the final live manifest confirms no field-set drift.

## Verification

## Execution Evidence

- Live manifests: `C:\tmp\anki_scripts-template-baseline\manifest.json`, `manifest-second.json`, and `manifest-final.json`; the first two matched byte-for-byte, and final comparison reported `fieldDriftFree: true` for both models.
- Mermaid rollout snapshot: `C:\tmp\anki_scripts-template-baseline\T-F_Obsidian-v2-before-mermaid-remaining.json`; the approved pilot and remaining six sides were read back through AnkiConnect.
- Live Anki AX-tree verification showed a rendered Mermaid SVG with cloze text isolated as a separate text node on card `1794151507609`; no-diagram, retry, dark-mode, and text-level highlighting cases pass the browser runtime fixture.
- Regression matrix: `node tests/run-all-tests.js` passed 25 suites; `python -m unittest discover -s tests -p "test_*.py"` passed 20 tests.
- All patchers pass explicit `--check` mode; live writes require `--apply`, snapshot before write, exact model-field inventory read-back, candidate read-back, and rollback on failure.

- `git diff --check`
- `node tests/run-all-tests.js`
- `python -m unittest discover -s tests -p "test_*.py"`
- `node --check src/mermaidRenderer.js`
- `node --check packages/matching/_matching_front.js`
- `node --check packages/matching/_matching_back.js`
- `python -m py_compile tools/anki_connect_template_patch.py tools/export_live_template_manifest.py tools/patch_mermaid_templates.py tools/patch_vocab_waveform_templates.py tools/patch_vocab_audio_templates.py tools/patch_vocab_shortcuts.py tools/patch_tf_next_mark_templates.py`
- Read-only AnkiConnect manifest comparison for `T-F_Obsidian-v2` and `VOCAB (German) ver 3`.
- Approved live pilot/read-back evidence for Mermaid template changes, including no-diagram, diagram, cloze, dark-mode, and render-failure cases.

## Completion Criteria

The plan is ready for completion verification when:

1. Conditional Mermaid loading and failed-runtime recovery pass behavioral tests and the approved live pilot.
2. Matching front/back repeated execution has one active controller per side, no stale listener/timer accumulation, and unchanged placement/grading semantics.
3. Every template patcher supports dry-run, pre-write field/reference validation, read-back verification, and snapshot rollback.
4. Live asset/version drift is documented by a deterministic manifest and no repository change silently replaces a live asset.
5. JavaScript and Python test entrypoints execute the new behavioral and safety coverage.
6. Final read-only AnkiConnect comparison proves that all existing fields remain present in both card types.
7. No unrelated workspace changes are staged, committed, or discarded.

The plan is complete; implementation and verification have finished.
