---
layer: change
artifact_type: plan
contract_version: "1"
status: completed
template_id: implementation-plan
name: mermaid-cloze-ssot-optimization
targets:
  - tools/setup_note_types.py
  - tools/patch_mermaid_templates.py
  - tools/anki_connect_template_patch.py
  - packages/cloze_anything/_cloze_anything_0.5.js
  - packages/cloze_anything/cloze_anything/__init__.py
  - src/mermaidRenderer.js
  - note_types/TF
  - tests
  - tools/deploy-media.ps1
---

## Goal

Remove the confirmed Mermaid, ClozeAnything, TF-template, CSS, parser, and deployment single-source-of-truth (SSOT) drift while preserving existing Anki behavior. Reduce duplicated runtime work and unconditional deployment work only where measured evidence shows that the change is safe and useful. Keep Git-owned templates and source assets authoritative; generated/runtime copies must be derived and verified rather than edited independently.

## Implementation Outcomes

### One authoritative template and patch path

`tools/setup_note_types.py` and its configured note-type data remain the canonical template source. `tools/patch_mermaid_templates.py` becomes a source-aware adapter that reuses the existing configuration/preparation path and `tools/anki_connect_template_patch.py:transactional_update` for live writes, or is reduced to a narrowly justified compatibility wrapper. Tests prove that a Mermaid patch cannot silently diverge from the Git template manifest.

### Safe ClozeAnything and TF composition

Configured TF back templates place only the field content intended for ClozeAnything inside `#cloze`; matching controls, audio/player UI, answer markup, and waveform containers live outside that replacement boundary. Repeated reversed backs are consolidated through one canonical template path without changing the rendered contract. Static TF CSS and answer-coloring logic have one maintained owner. Player markup remains standalone because Anki templates have no supported partial/include mechanism, and its contract is covered by tests.

### Shared syntax and ownership contract

Python `get_cloze_nums()`, ClozeAnything 0.5, and Mermaid normalization accept the same documented marker forms and multiline behavior, or explicitly reject unsupported forms consistently. Tests cover raw and processed clozes, matching ownership, audio, answer reveal, Mermaid labels, and destructive DOM replacement. Legacy assets remain untouched unless live-consumer evidence proves they are unused.

### Measured runtime and deployment optimization

Mermaid traversal/initialization and media deployment are evaluated only after a reproducible baseline. Any accepted optimization records workload, environment, target metric, threshold, and regression proof. The measured deployment hash-skip candidate was rejected because its runtime overhead increased; current deployment behavior remains unchanged and does not broaden live Anki writes or hide failures.

## Review Evidence

- Repository: `longdang193/anki_scripts`; branch: `main`; reviewed commit: `e3fdb591a3f8ef90b4199f0d5b14fb0dc3892963`.
- Publication: `no publication required`; local `HEAD` matched `origin/main`, and the full SHA was reachable from GitHub.
- `GPT-5.6-Sol`, `High`: completed in chat `6af6e7bb-8620-83ed-bd37-c3da8f87055f`; visible final response contained the exact reviewed SHA and actionable source-grounded findings.
- `GPT-6`, `High`: completed in chat `6af6e8dd-9754-83ed-be07-7eb236f7ceef`; visible final response was final and actionable, with commit-pinned blob/hash evidence for the reviewed revision.
- Both runs were rechecked through the same authenticated repository-bound profile `C:\Users\HOANG PHI LONG DANG\.codex\profiles\github-review\longdang193-anki_scripts`; loopback `/json/version` and `/json/list`, authenticated composers, review context, model, effort, tab identity, and final response evidence were present.
- Validated findings only: destructive `#cloze` subtree replacement; independent Mermaid template writer; parser syntax/multiline drift; three byte-identical reversed backs; repeated inline/static CSS; repeated TF player and answer-coloring markup; incomplete integrated ownership/deployment/CSS-import tests; benchmark-gated Mermaid traversal and deployment-copy optimizations.
- At review time, deletion of `_cloze_anything_0.4.js`, `_cloze_anything_blur_0.1.js`, and `_mermaidRenderer.js` was excluded pending live-consumer evidence; the first two remain required by live models, while the Mermaid alias was later proven unused and removed during deployment validation.
- Excluded from scope: deleting `__init__ (original)(.py)` without consumer evidence; treating benchmark candidates as confirmed regressions; changing unrelated pre-existing workspace entries.

## Live Deployment Evidence

- On November 13, 2026, `tools/deploy-media.ps1 all` deployed the committed source to `C:\Users\HOANG PHI LONG DANG\AppData\Roaming\Anki2\User 1\collection.media`.
- Read-only AnkiConnect inspection covered every current model: `_cloze_anything_0.4.js` remained referenced by `FITB_basic`/`FITB_cloze`, `_cloze_anything_blur_0.1.js` remained referenced by `Lazy_Speaking`, and `_mermaidRenderer.js` had zero template consumers.
- `_mermaidRenderer.js` was removed with AnkiConnect `deleteMediaFile`; post-delete media inspection returned no match, while `_mermaidRenderer_v2.js` and both ClozeAnything legacy files remained present.
- `tools/deploy-config.json` no longer recreates the unused Mermaid alias; the deployment validator now asserts that the alias is absent.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `none`
- Required skills: `skill-code-standards`, `skill-backend-verification`, `skill-performance-optimization`, `skill-verification-before-completion`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: inspect and edit the listed Git-owned source/templates/tests, run focused and full repository checks, run hash/parity validators, and run configured dry-run/local deployment checks without live Anki writes.
- User-approval actions: live AnkiConnect/template writes, deployment to a real Anki media directory, deletion of legacy assets, publication, push, destructive cleanup, or any scope/base change.
- Parallel ownership: `none`
- Sequential fallback: complete canonical-source and boundary analysis before template restructuring; complete parser and CSS ownership changes before integrated tests; benchmark before accepting runtime/deployment optimization; final verification last.

## Coordination State

- Coordination owner: `single lead controller`
- Coordination schema: `2`
- Branch: `main`
- Base commit: `e3fdb591a3f8ef90b4199f0d5b14fb0dc3892963`
- Expected workspace: `implementation complete; preserve unrelated pre-existing entries (? packages/score_answer_anki, .serena/, tests/__pycache__/, tools/__pycache__/)`
- Next action: `retain the completed no-publication disposition; implementation and verification are complete`
- Blockers: `none`

| Task | State | Workspace | Executor | Depends On | Required Proof | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Task 1 | `completed` | current | `codex` | none | source-aware patch tests and manifest parity | `python -m unittest tests.test_mermaid_template_patcher`; 6 focused tests passed |
| Task 2 | `completed` | current | `codex` | Task 1 | TF/ClozeAnything DOM-boundary fixtures | `node tests/test-tf-cloze-runtime-contract.js`; all configured TF backs passed |
| Task 3 | `completed` | current | `codex` | Task 2 | syntax, CSS, duplicate-template, and integrated ownership tests | marker/parser/deployment/ownership checks passed |
| Task 4 | `completed` | current | `codex` | Task 3 | benchmark and deployment hash/path proof | no optimization accepted: hash-skip benchmark reduced copies `39 -> 0` but increased temp-run time `621 ms -> 3,595 ms` |
| Task 5 | `completed` | current | `codex` | Tasks 1-4 | full suite, diff check, generated/source parity, clean scope report | `35/35` suites passed; deployment config `0` errors; `git diff --check` passed |

## Task Breakdown

### Task 1: Make Mermaid template patching source-aware

**Purpose:**
- Remove the confirmed second live template writer and make all Mermaid template changes derive from the configured Git-owned note-type source.

**Task Function:**
- Reconcile template generation, patching, and live-update ownership.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: bounded Python tooling change with existing helpers and no new dependency.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: focused source/manifest tests are sufficient for the bounded adapter change.

**Specification Coverage:**
- One authoritative template source; no independent Mermaid writer may silently diverge.

**Required Skills:**
- `skill-code-standards`, `skill-backend-verification`

**Files And Symbols:**
- Inspect: `tools/setup_note_types.py:get_note_type_config`, `tools/setup_note_types.py:prepare_templates`, `tools/patch_mermaid_templates.py:patch_model`, `tools/anki_connect_template_patch.py:transactional_update`, configured note-type manifest/config files.
- Modify: `tools/patch_mermaid_templates.py`, only the minimum shared/config code needed to route through the canonical source.
- Verify: `tests/test_mermaid_template_patcher.py`, `tests/test-template-ownership-contract.js`, `tests/test_live_template_manifest.py`.

**Dependencies:**
- Reviewed commit and current template manifest are the source of truth; preserve existing patch safety and transaction error handling.

**Authority:**
- Preauthorized local actions: edit the source-aware patch path and focused tests, then run those tests and inspect generated diffs.
- Stop for: a required live AnkiConnect write, a manifest schema change, or a mismatch that cannot be resolved from current source/config evidence.

**Steps:**
- [x] Step 1: Map the configured Mermaid-capable note types and identify which template fragments are canonical versus generated.
- [x] Step 2: Replace independent template construction with reuse of `get_note_type_config`/`prepare_templates`; preserve `patch_model` validation and `transactional_update` semantics.
- [x] Step 3: Add parity assertions proving the patcher output is derived from the configured Git templates and cannot omit required CSS/script references.

**Verification:**
- [x] `python -m unittest tests.test_mermaid_template_patcher tests.test_live_template_manifest`
- Expected: patching is source-aware, safety checks still pass, and configured templates have one owner.

**Exit Criteria:**
- The patcher has no second authoritative template body, focused tests pass, and no external write was performed.

### Task 2: Separate the ClozeAnything replacement boundary from TF UI

**Purpose:**
- Prevent `packages/cloze_anything/_cloze_anything_0.5.js` from deleting matching, audio, answer, or waveform UI when it replaces `#cloze` content.

**Task Function:**
- Reshape configured TF back-template composition while preserving rendered behavior.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: bounded HTML/template migration with existing shared scripts and CSS.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: integrated DOM fixtures and existing contract tests provide the needed validation.

**Specification Coverage:**
- `#cloze` contains only content owned by ClozeAnything; adjacent UI remains outside the destructive `innerHTML` boundary.
- Reversed backs are deduplicated without changing the shared rendering contract.

**Required Skills:**
- `skill-code-standards`, `skill-backend-verification`

**Files And Symbols:**
- Inspect: `packages/cloze_anything/_cloze_anything_0.5.js` replacement/render paths; all configured `note_types/TF/*_02_back.html`; `note_types/TF/styles/model.css`; `_matching_shared.js`, `_matching_back.js`, and wavesurfer/player references.
- Modify: configured TF back templates and canonical TF CSS only; consolidate the three byte-identical reversed back templates through the existing supported template mechanism.
- Verify: `tests/test-cloze-anything-block-content.js`, `tests/test-tf-cloze-runtime-contract.js`, matching/audio/player contract tests.

**Dependencies:**
- Task 1 establishes which template source is canonical. Do not edit generated/runtime copies independently.

**Authority:**
- Preauthorized local actions: edit Git-owned TF templates/CSS and add focused DOM fixtures; run local tests without connecting to Anki.
- Stop for: any change that would alter field semantics, remove audio/matching controls, require live card data, or justify deleting a legacy asset without consumer evidence.

**Steps:**
- [x] Step 1: Enumerate every configured back template and record its `#cloze`, matching, audio, answer, and waveform ownership.
- [x] Step 2: Move non-ClozeAnything UI outside `#cloze`, then centralize repeated markup through existing shared includes/scripts rather than adding a new per-template variant.
- [x] Step 3: Consolidate the three identical reversed backs only after checking model names, field indices, and template-loader expectations.
- [x] Step 4: Add a fixture proving a render/reveal operation leaves matching/audio/answer/waveform nodes mounted and usable.

**Verification:**
- [x] `node tests/test-cloze-anything-block-content.js`
- [x] `node tests/test-tf-cloze-runtime-contract.js`
- Expected: ClozeAnything updates only its owned subtree; TF controls survive; all configured back variants retain their current field/render contract.

**Exit Criteria:**
- The destructive DOM boundary is explicit and tested, duplicate backs have one maintained source, and no live Anki write was performed.

### Task 3: Align syntax, CSS, and integrated ownership validation

**Purpose:**
- Eliminate confirmed parser and style ownership drift, and close the integrated test gaps around Mermaid/ClozeAnything/matching.

**Task Function:**
- Establish one syntax and styling contract across Python, JavaScript, templates, and tests.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: focused parser/CSS/test changes with authoritative source behavior available locally.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: repository tests and static ownership checks cover the bounded contract.

**Specification Coverage:**
- Python and browser parsers agree on marker forms and multiline behavior.
- Static TF CSS, player markup, and boolean answer-coloring rules have one maintained owner.
- CSS imports and source/deployed ownership are validated recursively.

**Required Skills:**
- `skill-code-standards`, `skill-backend-verification`

**Files And Symbols:**
- Inspect: `packages/cloze_anything/cloze_anything/__init__.py:get_cloze_nums`, `packages/cloze_anything/_cloze_anything_0.5.js`, Mermaid parser/normalization in `src/mermaidRenderer.js`, `note_types/TF/styles/model.css`, repeated inline `<style>` blocks in TF backs.
- Modify: canonical parser/normalization code, shared CSS, and focused tests; do not edit generated copies directly.
- Verify: `tests/test-cloze-anything-marker-alias.js`, `tests/test-mermaid-renderer-contract.js`, `tests/test-template-ownership-contract.js`, `tests/test_live_template_manifest.py`, CSS import/path validation.

**Dependencies:**
- Task 2 fixes the DOM ownership boundary; syntax tests must exercise the resulting templates, not isolated parser functions only.

**Authority:**
- Preauthorized local actions: edit canonical parser/CSS/test sources and run focused static/runtime checks.
- Stop for: ambiguous legacy syntax semantics, a required public compatibility break, or a CSS/import resolution failure that needs product decisions.

**Steps:**
- [x] Step 1: Build a shared syntax vector covering supported markers, aliases, escaped content, multiline content, malformed input, and current-cloze ownership.
- [x] Step 2: Make Python, ClozeAnything, and Mermaid consume equivalent rules or document and test an intentional difference.
- [x] Step 3: Move repeated TF inline CSS and player/answer-coloring rules into the canonical shared CSS/markup owner.
- [x] Step 4: Add an integrated fixture that mounts matching, audio, answer, and Mermaid content together and verifies ownership after question/answer transitions.
- [x] Step 5: Validate every recursive CSS import and every source-to-generated asset mapping.

**Verification:**
- [x] `node tests/test-template-ownership-contract.js`
- [x] `python -m unittest discover -s tests -p "test_*.py"`
- [x] `node tests/test-cloze-anything-marker-alias.js`
- [x] `node tests/test-mermaid-renderer-contract.js`
- Expected: syntax vectors agree, shared CSS imports resolve, duplicate ownership is reported or eliminated, and the integrated fixture passes.

**Exit Criteria:**
- Confirmed parser/style/test ownership drift is removed or explicitly encoded as a tested compatibility rule; no unverified finding is promoted to a defect.

### Task 4: Measure and apply only safe runtime/deployment optimizations

**Purpose:**
- Reduce latency, resource use, and operational overhead without speculative complexity.

**Task Function:**
- Benchmark Mermaid initialization/traversal and deployment copying, then apply the smallest safe optimization.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: performance work is benchmark-gated and confined to existing code paths.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: the benchmark and regression suite are the validation contract.

**Specification Coverage:**
- Repeated Mermaid SVG traversal/initialization is optimized only if measured as material; no accepted renderer optimization remained after benchmarking.
- `tools/deploy-media.ps1` was benchmarked for unchanged-copy skipping, but the candidate was rejected because validation overhead outweighed the avoided copies.

**Required Skills:**
- `skill-performance-optimization`, `skill-code-standards`

**Files And Symbols:**
- Inspect: `src/mermaidRenderer.js`, `tools/deploy-media.ps1`, `tools/deploy-config.json`, existing renderer/deployment tests.
- Modify: only the measured hot path and deployment helper; preserve error handling and configured path boundaries.
- Verify: focused Mermaid runtime tests, deployment config tests, source/deployed SHA-256 and copy behavior.

**Dependencies:**
- Tasks 1-3 pass. A baseline must exist before accepting an optimization.

**Authority:**
- Preauthorized local actions: run local benchmarks, inspect configured paths, and perform dry-run/hash-only deployment checks.
- Stop for: a need to write to live Anki media, a path outside configured roots, no measurable benefit, or any regression in geometry/ownership tests.

**Steps:**
- [x] Step 1: Record baseline Mermaid initialization/traversal time and representative DOM/SVG workload; record deployment scan/copy counts and elapsed time.
- [x] Step 2: Evaluate traversal/initialization deduplication against the measured threshold; record `no optimization accepted` when representative benefit is not established.
- [x] Step 3: Benchmark unchanged-copy skipping with the existing deployment script; retain current behavior when hash/path checks cost more than the copies they avoid.
- [x] Step 4: Re-run the same workload and compare latency, copy count, memory/resource indicators where available, and output hashes.

**Verification:**
- [x] Baseline and post-change benchmark command/output recorded in the plan execution evidence.
- [x] `node tests/test-mermaid-renderer-runtime.js`
- [x] `node tests/test-deployment-config.js`
- Expected: target metric improves without output drift; if not, no speculative optimization remains.

**Exit Criteria:**
- Each accepted optimization has baseline, threshold, post-change measurement, and regression proof; live deployment remains approval-gated.

### Task 5: Run final repository verification and reconcile generated surfaces

**Purpose:**
- Prove the completed change set, source/generated parity, and explicit scope boundaries for implementation handoff.

**Task Function:**
- Complete final regression, parity, and acceptance evidence.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: deterministic repository checks and existing validators.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: final repository evidence is gathered by the lead controller.

**Specification Coverage:**
- All confirmed SSOT findings are addressed or explicitly deferred with evidence; excluded legacy assets and unrelated workspace changes remain untouched.

**Required Skills:**
- `skill-verification-before-completion`, `skill-backend-verification`

**Files And Symbols:**
- Inspect: all task-owned files, `tests/run-all-tests.js`, deployment/config manifests, `git status` and diff.
- Modify: generated/runtime copies only through the repository’s configured generation/deployment path after source changes are verified.
- Verify: full test suite, diff/parity checks, source/generated hashes, and final scope report.

**Dependencies:**
- Tasks 1-4 complete with task-local proof.

**Authority:**
- Preauthorized local actions: run the full local suite, `git diff --check`, source/generated parity checks, and inspect final status/diff.
- Stop for: live Anki validation, publication, deletion, unrelated pre-existing changes, or any failed required check.

**Steps:**
- [x] Step 1: Run the focused checks again from a fresh process, then run `node tests/run-all-tests.js` and the supported Python test command.
- [x] Step 2: Validate CSS imports, template manifests, generated/runtime hashes, and configured deployment paths.
- [x] Step 3: Run `git diff --check`; verify only plan and implementation-owned changes are present while preserving pre-existing unrelated entries.
- [x] Step 4: Record unavailable live AnkiConnect/WebView proof, if still unavailable; do not imply it was run.
- [x] Step 5: Complete the plan with implementation and verification evidence; no commit, push, or publication was required.

**Verification:**
- [x] `node tests/run-all-tests.js`
- [x] `python -m unittest discover -s tests -p "test_*.py"`
- [x] `git diff --check`
- Expected: required checks pass, source/generated ownership is reconciled, no unverified finding is listed as confirmed, and unrelated workspace changes are preserved.

**Exit Criteria:**
- Fresh local proof exists for every required outcome, deferred/blocked items are explicit, and implementation handoff requires no invented paths, ownership, or acceptance criteria.

## Verification

- `node tests/run-all-tests.js`
- `python -m unittest discover -s tests -p "test_*.py"`
- `git diff --check`
- Repository-specific template, ClozeAnything, Mermaid, CSS-import, and deployment parity checks listed in Tasks 1-5.
- Fresh source/generated SHA-256 and configured-path evidence; live AnkiConnect/WebView proof is explicitly recorded as unavailable unless separately approved and run.

## Completion Criteria

The plan is complete when:

1. Mermaid template patching derives from the Git-owned configured source and preserves transaction/safety behavior.
2. TF back templates keep matching, audio, answer, and waveform UI outside the ClozeAnything replacement boundary.
3. Duplicate reversed backs, inline/static CSS, player markup, and answer-coloring ownership are consolidated or explicitly justified by a tested compatibility constraint.
4. Python, ClozeAnything, and Mermaid syntax vectors agree or intentional differences are documented and tested.
5. Integrated ownership, recursive CSS import, template manifest, and source/generated parity checks pass.
6. Any accepted Mermaid/deployment optimization has baseline, target metric, threshold, and regression evidence; otherwise the candidate is recorded as not accepted.
7. Full tests and diff checks pass, unrelated pre-existing workspace changes are preserved, and no live external write or publication is implied without approval.

The plan is `completed`; implementation and fresh verification evidence are recorded above. Live AnkiConnect/WebView validation, deployment, legacy-asset deletion, commit, push, and publication remain outside the authorized scope.
