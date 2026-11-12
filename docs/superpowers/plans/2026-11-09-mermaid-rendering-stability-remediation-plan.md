---
artifact_type: plan
template_id: implementation-plan
contract_version: "1"
status: completed
layer: change
---

# Mermaid Rendering Stability Remediation Plan

## Goal

Stabilize Mermaid and ClozeAnything rendering across the Anki templates without removing any existing note fields or silently changing unrelated card behavior. The implementation must make Mermaid cleanup instance-scoped and repeatable, make template patching idempotent, and reconcile the checked-in/deployed ClozeAnything runtime ownership before changing template references.

## Implementation Outcomes

### Scoped Mermaid lifecycle cleanup

`src/mermaidRenderer.js` removes only artifacts owned by the current renderer invocation and never deletes a previously successful diagram when a later diagram fails or when the renderer runs again. Mixed-success and repeated-render cases have focused regression coverage.

### Idempotent template and runtime deployment

`tools/patch_mermaid_templates.py` can be applied repeatedly without duplicating deferred `_mermaidRenderer_v2.js` tags. The six TF templates that reference `_cloze_anything_0.5.js` have one verified canonical source and deployment mapping, or are aligned to an equivalent tracked runtime only after behavioral comparison. Deployment/reference validation proves that checked-in templates, package sources, deploy configuration, and live Anki media agree.

### Reproducible verification and handoff

The focused Mermaid, patcher, and deployment-reference tests pass, the complete repository test suite remains green, `git diff --check` is clean for the implementation changes, and live AnkiConnect/template inspection confirms the deployed templates use the intended renderer/runtime exactly once.

## Evidence Boundary

The implementation scope is limited to findings reported by both authenticated review runs and confirmed against the pinned source revision `b61fff019f65e4fe4cb18910174973e5bc2e1af9`.

- `GPT-5.6-Sol`, `High`: run `run-cH6fAr`, chat `https://chatgpt.com/c/6af1079f-f834-83ed-be70-df17213e545a`.
- `GPT-6`, `High`: run `run-ARKZ57`, chat `https://chatgpt.com/c/6af10837-f458-83eb-a3c7-f25f56e2c05e`.
- Both runs completed in the dedicated `longdang193-anki_scripts` review profile, used fresh tabs, and produced final visible responses grounded in the exact commit SHA. No timeout, incomplete, or ambiguous run remains.
- Excluded from this plan: findings reported only by one model, including blur/reveal interaction loss, permanently stuck initialization, oversized surrogate-token geometry, blur deployment alias mismatch, and responsive/theme recalculation behavior.
- Execution evidence: the live `_cloze_anything_0.5.js` hash matches the tracked source (`591e4ac109d80519d9f4f15a1ecf4e88b458c61db08899e7ea5de31a4761875d`); `_mermaidRenderer_v2.js` read-back matches the patched source (`20b7890be6974947774b6053548b0fc628c9bb173d71c6107143ec86cc6c2f66`); live TF template read-back preserves all 31 fields and reports `updatedTemplates: []` under `--check`.
- Live VOCAB (German) ver 3 verification completed through AnkiConnect: 55 fields and 10 templates were read without modification.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `none`
- Required skills: `skill-systematic-debugging`, `skill-test-driven-development`, `skill-backend-verification`, `skill-verification-before-completion`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: edit only the listed Mermaid/ClozeAnything source, tests, deployment configuration, templates, and related documentation; run declared local tests, configured AnkiConnect reads, deployment/reference checks, and `git diff --check`; preserve unrelated working-tree changes
- User-approval actions: commit, push, merge, publication, external writes, destructive cleanup, or changes outside the listed targets
- Parallel ownership: `none`; renderer, patcher, and runtime ownership must be resolved sequentially
- Sequential fallback: complete Tasks 1 through 4 in order; stop at the first failed focused proof and repair only that task before continuing

## Task Breakdown

### Task 1: Establish canonical ClozeAnything 0.5 ownership

**Purpose:**
- Determine whether the live `_cloze_anything_0.5.js` is the intended runtime and establish one tracked source before template or deployment changes.

**Task Function:**
- Runtime provenance and deployment-contract reconciliation.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: bounded repository/configuration investigation with an existing live AnkiConnect artifact and no delegation benefit.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: package/source comparison plus live deployment manifest proof.

**Specification Coverage:**
- Six checked-in TF templates reference `_cloze_anything_0.5.js`, while `packages/cloze_anything/` tracks only `0.4` and blur `0.1`, and `tools/deploy-config.json` has no `0.5` mapping. The live Anki media file must not remain an unmanaged source of truth.

**Required Skills:**
- `skill-systematic-debugging`
- `skill-backend-verification`

**Files And Symbols:**
- Inspect: `note_types/TF/TF_clozeanything1_01_front.html`, `note_types/TF/TF_clozeanything1_02_back.html`, `note_types/TF/TF_reversed_clozeanything1_01_front.html`, `note_types/TF/TF_reversed_clozeanything1_02_back.html`, `note_types/TF/TF_reversed_clozeanything2_01_front.html`, `note_types/TF/TF_reversed_clozeanything2_02_back.html`; `packages/cloze_anything/_cloze_anything_0.4.js`; live `_cloze_anything_0.5.js`; `tools/deploy-config.json`; deployment/reference validators.
- Modify: only the canonical package source and deployment mapping/templates required by the comparison result; do not remove existing fields.
- Verify: `tests/test_live_template_manifest.py`, deployment/reference checks, and AnkiConnect live media/template inspection.

**Dependencies:**
- Pinned review evidence and source revision `b61fff019f65e4fe4cb18910174973e5bc2e1af9`.
- Preserve unrelated working-tree modifications and disposable `.tmp`/cache artifacts.

**Authority:**
- Preauthorized local actions: inspect live/package/runtime bytes and edit only the canonical ClozeAnything source, six named TF templates, and deploy mapping needed to establish one owner.
- Stop for: behavioral differences that require an unapproved cloze contract change, missing live source bytes, external deployment writes, or any request to remove note fields.

**Steps:**
- [x] Step 1: Capture hashes, sizes, and relevant behavior of the live `0.5` runtime and tracked `0.4` runtime; compare parser, replacement, and error-handling behavior before selecting a source.
- [x] Step 2: Promote the verified runtime into the package/deploy configuration, or align all six template references to a verified tracked runtime; keep one canonical version and preserve existing fields.
- [x] Step 3: Extend deployment/reference validation so an unresolved template runtime cannot pass silently.

**Verification:**
- [ ] Run the repository’s existing live-template/deployment checks for the selected runtime; do not invent a binary test target from cache files.
- Expected: every referenced ClozeAnything runtime has one tracked source and deploy mapping, and live AnkiConnect verification matches the selected version.

**Exit Criteria:**
- The canonical runtime decision is recorded in source/configuration, all six references resolve, and focused deployment/reference proof passes.

### Task 2: Make Mermaid artifact cleanup invocation-scoped

**Purpose:**
- Prevent one render failure or a repeated renderer invocation from deleting diagrams produced by another successful invocation.

**Task Function:**
- DOM ownership and failure-isolation hardening.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: localized JavaScript behavior change with existing runtime/contract tests.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: focused DOM regression tests cover the public renderer contract.

**Specification Coverage:**
- Replace global `[id^="anki-mermaid-"]` deletion at `src/mermaidRenderer.js:198-202` with ownership scoped to the current render root/invocation. Preserve the SVG ID prefix assigned at `src/mermaidRenderer.js:339-340`, while ensuring failure cleanup at `src/mermaidRenderer.js:350-353` cannot remove earlier successful diagrams.

**Required Skills:**
- `skill-systematic-debugging`
- `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `src/mermaidRenderer.js:cleanupMermaidArtifacts`, render loop, SVG ID assignment, and failure cleanup.
- Modify: `src/mermaidRenderer.js` and the focused runtime/contract test fixtures.
- Verify: `tests/test-mermaid-renderer-runtime.js`, `tests/test-mermaid-renderer-contract.js`, and any new focused regression test under `tests/`.

**Dependencies:**
- Task 1 is independent in behavior but must finish first so deployment/runtime evidence is not conflated with renderer behavior.

**Authority:**
- Preauthorized local actions: edit the renderer and its focused tests only, then run the declared Node tests.
- Stop for: changes to Mermaid syntax semantics, note fields, template layout, or unrelated media cleanup behavior.

**Steps:**
- [x] Step 1: Add failing regression coverage for mixed-success diagrams where the first diagram renders and a later diagram fails.
- [x] Step 2: Add failing regression coverage for repeated renderer invocation against an already-rendered diagram.
- [x] Step 3: Implement the smallest ownership-scoped cleanup that makes both tests pass while preserving existing placeholder highlighting and layout behavior.

**Verification:**
- [ ] Run `node tests/test-mermaid-renderer-runtime.js` and `node tests/test-mermaid-renderer-contract.js`.
- Expected: prior successful diagrams remain intact after later failure and repeated invocation; cleanup removes only artifacts owned by the current renderer path.

**Exit Criteria:**
- Mixed-success and repeated-render regressions pass, and no global selector can remove unrelated Mermaid output.

### Task 3: Make Mermaid template patching idempotent

**Purpose:**
- Ensure repeated patch/deployment runs converge to one deferred `_mermaidRenderer_v2.js` tag instead of appending duplicates.

**Task Function:**
- Idempotent source transformation and safety-validator repair.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: small Python transformation with an existing patcher test module.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: direct idempotence assertion and existing exact-count checks.

**Specification Coverage:**
- `tools/patch_mermaid_templates.py:49-58` removes exact non-deferred tags but leaves existing deferred tags, so reapplying the patch can duplicate `_mermaidRenderer_v2.js`; exact-count validation at `tools/patch_mermaid_templates.py:87-92` then fails.

**Required Skills:**
- `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `tools/patch_mermaid_templates.py:patch_template`, tag normalization, and verification logic.
- Modify: `tools/patch_mermaid_templates.py` and `tests/test_mermaid_template_patcher.py`.
- Verify: patcher tests plus direct `patch_template(patch_template(template)) == patch_template(template)` proof.

**Dependencies:**
- Task 2’s renderer tag contract must remain unchanged: one deferred runtime tag is the desired output.

**Authority:**
- Preauthorized local actions: edit the patcher and its focused tests only, then run the declared Python checks.
- Stop for: changes to unrelated template patchers, tag ordering requirements not represented in current tests, or external AnkiConnect writes.

**Steps:**
- [x] Step 1: Add a failing idempotence test covering templates with no tag, a direct tag, a deferred tag, and duplicate/mixed tags.
- [x] Step 2: Normalize all supported Mermaid renderer tags to one canonical deferred tag before insertion.
- [x] Step 3: Retain exact-count/safety checks and update them only if the canonicalization contract requires it.

**Verification:**
- [ ] Run `python -m pytest tests/test_mermaid_template_patcher.py` and the direct idempotence assertion.
- Expected: applying the patcher twice produces byte-for-byte identical output with exactly one canonical renderer tag.

**Exit Criteria:**
- The patcher converges in one pass and its safety checks reject duplicate output.

### Task 4: Reconcile live templates and complete regression verification

**Purpose:**
- Prove the implementation against both source fixtures and current AnkiConnect templates without using stale exported HTML as runtime truth.

**Task Function:**
- End-to-end deployment and release-readiness verification.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: verification-only task with direct AnkiConnect evidence and existing full-suite commands.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: final verification skill owns the fresh evidence gate.

**Specification Coverage:**
- Preserve all existing fields in both affected card types, use one renderer tag/runtime mapping, and verify front/back template stability from live AnkiConnect state rather than stale HTML snapshots.

**Required Skills:**
- `skill-backend-verification`
- `skill-verification-before-completion`

**Files And Symbols:**
- Inspect: live AnkiConnect model templates for T-F_Obsidian-v2/VOCAB (German) v3 and the six TF ClozeAnything templates; generated/live media files; all changed source and tests.
- Modify: only if verification exposes a confirmed task-local mismatch from Tasks 1–3.
- Verify: `tests/run-all-tests.js`, live template manifest/reference checks, AnkiConnect reads, and `git diff --check`.

**Dependencies:**
- Tasks 1–3 complete with focused proof.

**Authority:**
- Preauthorized local actions: run the full local suite, read live AnkiConnect model/template/media state, and update only task-owned verification fixtures or documentation if required by the proven contract.
- Stop for: any live mismatch that requires external deployment, deletion of fields, unrelated template changes, or a new behavioral finding outside the validated scope.

**Steps:**
- [x] Step 1: Run focused tests and the full `node tests/run-all-tests.js` suite.
- [x] Step 2: Run live AnkiConnect/template and deployment-reference checks; compare current template tags and field lists against source without relying on stale HTML.
- [x] Step 3: Run `git diff --check`, inspect the final diff for unrelated changes, and record any deviations or deferred findings.

**Verification:**
- [ ] `node tests/run-all-tests.js`
- [ ] `git diff --check`
- [ ] Live AnkiConnect template/media verification for the affected models and six TF references.
- Expected: all tests pass, no whitespace errors exist, live templates contain the intended single tags and preserve every existing field, and the final diff is limited to the approved remediation scope.

**Exit Criteria:**
- Fresh source, focused regression, full-suite, and live boundary evidence all pass; no unverified review finding is promoted into the implementation.

## Verification

- `node tests/test-mermaid-renderer-runtime.js`
- `node tests/test-mermaid-renderer-contract.js`
- `python -m pytest tests/test_mermaid_template_patcher.py`
- `node tests/run-all-tests.js`
- `git diff --check`
- Live AnkiConnect model/template/media and deployment-reference checks using current runtime state.

## Completion Criteria

The plan is ready for completion verification when:

1. the canonical `_cloze_anything_0.5.js` ownership decision is implemented and validated
2. Mermaid cleanup is invocation-scoped and mixed-success/repeated-render regressions pass
3. the Mermaid template patcher is idempotent and exact-count checks pass
4. live AnkiConnect templates and media match the tracked source/deployment contract
5. all existing fields remain present in the affected card types
6. focused tests, full suite, live boundary checks, and `git diff --check` pass
7. unrelated working-tree changes remain untouched and any deviations are recorded

The plan is `completed` only after fresh focused, full-suite, deployment, and live AnkiConnect verification; it is not a substitute for any later Git commit or push authorization.
