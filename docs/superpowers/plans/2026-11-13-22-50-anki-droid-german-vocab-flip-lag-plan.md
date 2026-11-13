---
layer: change
artifact_type: plan
contract_version: "1"
status: active
template_id: implementation-plan
name: anki-droid-german-vocab-flip-lag
targets:
  - note_types/german_vocab/german_vocab_card_1_01_front.html
  - note_types/german_vocab/german_vocab_card_1_02_back.html
  - packages/wavesurfer_anki/src/_player.js
  - packages/wavesurfer_anki/src/_player.css
  - src/audioAutoplay.js
  - tools/deploy-config.json
  - tests
---

## Goal

Reduce intermittent AnkiDroid front/back flip latency for `VOCAB (German) ver 3` without speculative behavior changes, duplicated runtime ownership, or unverified media deletion. Treat `b77eadefcf50ccd227404b521f985b23ef071531` as the baseline. Keep Mermaid and ClozeAnything out of the hot-path fix unless runtime evidence proves they execute during the affected WORD transition.

## Implementation Outcomes

### Measured flip-latency baseline

Record repeatable AnkiDroid/WebView p50/p95 times for front-to-back and back-to-front flips on the same workload, separating card-content-visible from waveform-ready. Record WaveSurfer initialization, local-blob loading, ready/render, DOM-helper, observer, and lifecycle counters.

### Smallest evidence-backed runtime fix

Change only the measured dominant cost. The candidate order is: suppress `word_wave` in a controlled comparison; if confirmed, defer or demand-load WaveSurfer while retaining native `word_audio`; then remove measured redundant waveform redraw/layout work. Preserve abort, generation, teardown, region, keyboard, and playback behavior.

### Lifecycle and SSOT safety

Retain and invoke front autoplay/hint cleanup, or scope broad back-side DOM work, only when traces prove cross-side retention or avoidable synchronous cost. Converge shared module identity only when the alias is not required by another package. Mermaid, ClozeAnything, and legacy media remain unchanged without direct runtime/consumer evidence.

### Regression and deployment proof

Focused tests cover repeated player init/destroy, old-XHR abort, registry/observer teardown, front/back import contracts, and native-audio preservation. Import/deployment checks prove canonical sources and generated media names stay aligned.

## Review Evidence

- Repository: `longdang193/anki_scripts`; branch: `main`; reviewed commit: `b77eadefcf50ccd227404b521f985b23ef071531`.
- Publication before review: `no publication required`; local `main` and `origin/main` matched and the full SHA was GitHub-reachable.
- `GPT-5.6-Sol`, `High`: completed in chat `6af78200-36e8-83ed-b3d8-dba32c8b1999`; visible response confirmed the exact SHA, context, requested model/effort, and source-grounded findings.
- `GPT-6`, `High`: completed in chat `6af782e0-b9cc-83eb-84a3-df734e127125`; visible response confirmed the exact SHA, context, requested model/effort, and source-grounded findings.
- Dedicated profile: `C:\Users\HOANG PHI LONG DANG\.codex\profiles\github-review\longdang193-anki_scripts`; marker matched `longdang193/anki_scripts` and `longdang193-anki_scripts`.
- Both chats were reopened through loopback TCP-CDP without resubmission. `/json/version`, `/json/list`, authenticated composer `Ask ChatGPT`, authenticated account indicators, review context, commit SHA, requested model, `Reasoning: High`, and final response text were visible for both chats.
- Validated shared findings: both WORD templates call `initPlayer(cfg)` under `{{#word_wave}}`; Android local loading uses XHR `responseType = "blob"` and `ws.loadBlob(blob)`; player setup performs a second resolution adjustment; the back runs broad synchronous DOM scans/mutations; the player observes `document.body` subtree mutations; front autoplay/hint cleanup is not retained by the template; deployment keeps canonical and `_gv_` aliases.
- Validated negative finding: the pinned WORD templates do not import Mermaid or ClozeAnything 0.5. Deployment presence alone does not prove execution during this flip.
- Alias reconciliation: `VOCAB (German) ver 3` `WORD/Front` now uses canonical `_contextHighlighter.js`, `_pronunciationTooltips.js`, and `_audioAutoplay.js`; deployment aliases remain because live `Lazy_Speaking`, `Listening`, and `VOCAB (German) ver 2 LITE` templates still consume `_gv_*` names.
- Excluded: unverified device-specific claims, generic memory-leak rewrites, deletion of `_cloze_anything_0.4.js` or `_cloze_anything_blur_0.1.js`, and unrelated entries `? packages/score_answer_anki`, `?? .serena/`, `?? tests/__pycache__/`, and `?? tools/__pycache__/`.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `git-tracked`
- Required skills: `skill-performance-optimization`, `skill-verification-before-completion`, `skill-code-standards`, `skill-writing-plans`
- Isolation: `current workspace`
- Commit policy: `verified per-task checkpoint commits preauthorized`
- Preauthorized local actions: inspect source/tests, add bounded diagnostics and focused tests, make measured edits within listed targets, run repository checks, and commit/push authorized changes needed to keep `main` synchronized.
- User-approval actions: live Anki media deletion, destructive collection changes, merge, or scope expansion beyond listed targets.
- Parallel ownership: none; WaveSurfer, template lifecycle, and deployment identity share contracts and must change sequentially.
- Sequential fallback: complete measurement and evidence reconciliation before runtime edits; do not combine independent optimizations in one experiment.

## Coordination State

- Coordination owner: `single lead controller`
- Coordination schema: `2`
- Branch: `main`
- Base commit: `b77eadefcf50ccd227404b521f985b23ef071531`
- Expected workspace: `main` synchronized with `origin/main`, preserving unrelated pre-existing entries listed in Review Evidence.
- Next action: obtain an AnkiDroid/WebView session with repeatable card access, then resume Task 1 without changing runtime code.
- Blockers: this host has Anki desktop and AnkiConnect but no AnkiDroid/WebView session and no `adb`; desktop timing is not valid mobile evidence.

| Task | State | Workspace | Executor | Depends On | Required Proof | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Task 1 | `blocked` | current | `Codex` | none | reproducible baseline and A/B results | blocked: mobile measurement unavailable |
| Task 2 | `pending` | current | `unresolved` | Task 1 | selected measured optimization and focused regression proof | pending |
| Task 3 | `pending` | current | `unresolved` | Task 1 | lifecycle/DOM trace or explicit no-change evidence | pending |
| Task 4 | `pending` | current | `unresolved` | Tasks 2-3 | alias/SSOT and deployment parity proof | pending |
| Task 5 | `pending` | current | `unresolved` | Tasks 2-4 | full fresh verification and synchronized Git state | pending |

### Task 1: Establish the AnkiDroid flip baseline and isolate WaveSurfer

**Purpose:**
- Determine whether lag is dominated by waveform work, native autoplay, synchronous back-side DOM work, layout/paint, or a combination.

**Task Function:**
- Collect repeatable before/after performance evidence on the real WebView workload.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: measurement is environment-specific and requires the existing AnkiDroid device/session.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: lead controller owns benchmark evidence.

**Specification Coverage:**
- Confirm or reject the primary WaveSurfer hypothesis before editing runtime code.

**Required Skills:**
- `skill-performance-optimization`

**Files And Symbols:**
- Inspect: `note_types/german_vocab/german_vocab_card_1_01_front.html:word_wave/initPlayer`, `note_types/german_vocab/german_vocab_card_1_02_back.html:word_wave/initPlayer`, `packages/wavesurfer_anki/src/_player.js:initPlayer/loadWaveformSource/createWaveSurfer/destroyWave`.
- Inspect: `src/audioAutoplay.js:initPronunciationAutoplay`; back helpers `decorateArticles` and `enableNoteLinks`.
- Verify: `tools/note-type-config.json:vocab_german_v3`, `tests/test-german-vocab-word-wave-contract.js`, `tests/test-german-vocab-audio-contract.js`.

**Dependencies:**
- Reviewed commit, representative note, and media set remain unchanged during comparison.

**Authority:**
- Preauthorized local actions: run read-only AnkiDroid/WebView profiling and record output without modifying the collection or deleting media.
- Stop for: unavailable instrumentation, card/media mismatch, or request to delete live assets.

**Steps:**
- [ ] Step 1: Use the same device, AnkiDroid version, note, and media for at least 30 front-to-back-to-front cycles; record p50/p95 time to visible content and waveform ready.
- [ ] Step 2: Record template-script start, `initPlayer` entry, XHR completion and `Blob.size`, WaveSurfer ready, second `setOptions({ minPxPerSec })`, largest requestAnimationFrame gap, `window.__ankiWaveRegistry.size`, observer existence, destroy count, abort count, and `onShownHook.length` when available.
- [ ] Step 3: Repeat with only `word_wave` suppressed while retaining native `word_audio`; repeat with only `initPronunciationAutoplay` suppressed. Keep all other card content unchanged.
- [ ] Step 4: Record the dominant cost and exact acceptance threshold for the next task; do not change code based on a single outlier.

**Verification:**
- [x] `node tests/test-german-vocab-word-wave-contract.js`
- [x] `node tests/test-german-vocab-audio-contract.js`
- [x] `node tests/test-wavesurfer-lifecycle-contract.js`
- [x] `node tests/test-wavesurfer-reinit-contract.js`
- [x] `node tests/test-wavesurfer-first-render-contract.js`
- [ ] Benchmark log has at least 30 cycles per variant, p50/p95 metrics, workload identity, device/AnkiDroid version, and no collection mutation.
- Evidence: AnkiConnect found 143 `VOCAB (German) ver 3` notes in `German_Vocab::Words` with non-empty `word_wave`; representative live media files were present at 3,744–5,088 bytes. `adb` is unavailable and only Anki desktop is running, so no mobile/WebView timing was collected.
- Expected: next implementation lane is selected from evidence, or runtime change is rejected and only observability/tests proceed.

**Exit Criteria:**
- Reproducible baseline and two controlled A/B variants exist, with dominant cost and acceptance threshold recorded. Current exit is blocked until the mobile/WebView prerequisite is available.

### Task 2: Apply the smallest measured WaveSurfer/audio optimization

**Purpose:**
- Reduce flip-time resource churn while preserving native audio, controls, region editing, teardown, and card output.

**Task Function:**
- Implement one bounded media-path optimization selected by Task 1.

**Template Profile:**
- Controller-selected: `unresolved while task is pending`
- Selection basis: lowest profile that can safely modify shared lifecycle code after the benchmark identifies the path.

**Validator Profile:**
- Controller-selected: `unresolved while task is pending`
- Selection basis: select independently for lifecycle regression coverage.

**Specification Coverage:**
- Fix repeated waveform churn or measured redundant redraw without replacing WaveSurfer.

**Required Skills:**
- `skill-performance-optimization`
- `skill-code-standards`

**Files And Symbols:**
- Inspect/modify: `packages/wavesurfer_anki/src/_player.js:initPlayer`, `loadWaveformSource`, `createWaveSurfer`, ready handler, `destroyWave`.
- Modify only when selected by evidence: the `word_wave` blocks in both German WORD templates.
- Verify: `tests/test-wavesurfer-lifecycle-contract.js`, `tests/test-wavesurfer-reinit-contract.js`, `tests/test-wavesurfer-first-render-contract.js`, `tests/test-german-vocab-word-wave-contract.js`, `tests/test-german-vocab-audio-contract.js`.

**Dependencies:**
- Task 1 identifies a measurable WaveSurfer or autoplay contribution.

**Authority:**
- Preauthorized local actions: implement one measured optimization, preserve cleanup/generation guards, update focused tests, and run listed checks.
- Stop for: no dominant media cost, changed native-audio semantics, or need for a second unrelated optimization.

**Steps:**
- [ ] Step 1: Select exactly one change: defer player creation until after first paint/user interaction, initialize once at final measured resolution, or sequence autoplay and waveform startup when overlap is the measured cause.
- [ ] Step 2: Preserve XHR abort, registry cardinality, observer teardown, owned blob URL release, region behavior, keyboard handlers, and native `word_audio` output.
- [ ] Step 3: Add/update one focused contract test for repeated init/destroy and the preserved template condition; add no dependency or replacement player.
- [ ] Step 4: Repeat the identical benchmark and reject the change if the target does not improve without correctness regressions.

**Verification:**
- [ ] `node tests/test-wavesurfer-lifecycle-contract.js`
- [ ] `node tests/test-wavesurfer-reinit-contract.js`
- [ ] `node tests/test-wavesurfer-first-render-contract.js`
- [ ] `node tests/test-german-vocab-word-wave-contract.js && node tests/test-german-vocab-audio-contract.js`
- Expected: focused checks pass; same-device p95 improves at the recorded threshold; no registry/observer/listener growth appears after repeated transitions.

**Exit Criteria:**
- One measured media-path change is implemented, verified, and accepted with before/after evidence or reverted with rejection recorded.

### Task 3: Harden cross-side lifecycle and scope synchronous back work

**Purpose:**
- Remove only source-proven cross-side retention or broad synchronous DOM work that remains after media measurement.

**Task Function:**
- Reconcile lifecycle cleanup and DOM scope with Anki card replacement behavior.

**Template Profile:**
- Controller-selected: `unresolved while task is pending`
- Selection basis: select from Task 1 counters and trace, not function name.

**Validator Profile:**
- Controller-selected: `unresolved while task is pending`
- Selection basis: independently validate listener counts, DOM output, and transitions.

**Specification Coverage:**
- Prevent stale autoplay/hint callbacks and avoid stale-DOM visits only when measured.

**Required Skills:**
- `skill-performance-optimization`
- `skill-code-standards`

**Files And Symbols:**
- Inspect/modify: front template `initPronunciationAutoplay`/`initHintReveal`; `src/audioAutoplay.js:initPronunciationAutoplay` and cleanup registries.
- Inspect/modify only when measured: back `decorateArticles`/`enableNoteLinks` and selectors around `.gv-card`/current side root.
- Verify: `tests/test-audio-autoplay-contract.js`, `tests/test-hint-reveal-keyboard-contract.js`, `tests/test-german-vocab-note-links-contract.js`, `tests/test-shared-lifecycle-contract.js`.

**Dependencies:**
- Task 1 identifies stale callback growth, broad observer callback volume, or measurable back-side DOM time; Task 2 preserves the lifecycle contract.

**Authority:**
- Preauthorized local actions: retain cleanup handles or narrow selectors only within German Vocabulary lifecycle, then run focused checks.
- Stop for: no measured lifecycle/DOM cost, uncertain current-root selection, or need to change unrelated note types.

**Steps:**
- [ ] Step 1: Retain front autoplay/hint cleanup handles and invoke them at the documented transition boundary only if callbacks survive card replacement.
- [ ] Step 2: If broad scans are material, scope `querySelectorAll` and `.linkRender` processing to the current card root while preserving idempotence markers, article decoration, dictionary listeners, and note-link output.
- [ ] Step 3: Measure repeated transitions for listener counts, unwanted replay, DOM output, and helper duration; do not optimize CSS shadows/blur or observer scope without a scripting/layout/paint trace.

**Verification:**
- [ ] `node tests/test-audio-autoplay-contract.js && node tests/test-hint-reveal-keyboard-contract.js`
- [ ] `node tests/test-german-vocab-note-links-contract.js && node tests/test-shared-lifecycle-contract.js`
- Expected: no stale callback growth or unwanted replay; back output is unchanged; only measured synchronous work decreases.

**Exit Criteria:**
- Lifecycle/DOM changes are accepted with trace evidence and focused tests, or deferred with the measured cost recorded below the threshold.

### Task 4: Reconcile alias ownership and deployment SSOT after runtime stabilization

**Purpose:**
- Reduce long-term maintenance and module-identity drift without treating aliases as the primary lag fix.

**Task Function:**
- Consolidate only proven redundant aliases while preserving package boundaries and live consumers.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: deterministic manifest/import/consumer audit.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: deployment and import checks are deterministic.

**Specification Coverage:**
- Keep one Git-owned source for shared scripts/styles and avoid duplicate ES-module identities where one lifecycle registry is required.

**Required Skills:**
- `skill-code-standards`
- `skill-verification-before-completion`

**Files And Symbols:**
- Inspect/modify: `tools/deploy-config.json`, both German WORD templates.
- Inspect: German `styles/model.css`, `styles/card-base.css`, `styles/card-components.css`, and `src/styles/card-base-shared.css`.
- Inspect only: `src/mermaidRenderer.js`, `packages/cloze_anything/_cloze_anything_0.5.js`, and all template consumer mappings.
- Verify: `tests/test-import-paths.js`, `tests/test-deployment-config.js`, `tests/test-module-exports.js`, `tests/test-template-ownership-contract.js`, `tests/test-mermaid-renderer-contract.js`, `tests/test-cloze-anything-marker-alias.js`.

**Dependencies:**
- Tasks 2-3 complete or explicitly deferred; live consumer evidence exists before removing any media alias.

**Authority:**
- Preauthorized local actions: update canonical deployment/import manifests and duplicate styling only when consumer evidence proves equivalence; preserve live-required ClozeAnything assets.
- Stop for: unresolved consumer, generated/runtime mismatch, or request to delete collection assets without explicit approval.

**Steps:**
- [x] Step 1: Build import-to-deployment mapping and record every canonical/`_gv_` consumer before changing names.
- [x] Step 2: Converge the `VOCAB (German) ver 3` WORD front to canonical shared filenames; retain manifest aliases required by other live models and add a regression assertion.
- [ ] Step 3: Consolidate duplicated CSS only when output and measured style/layout cost justify it; keep `styles/model.css` as configured note-type styling owner and package CSS as package-specific input.
- [ ] Step 4: Leave Mermaid/ClozeAnything runtime and live-required media untouched unless direct consumer evidence proves participation in the affected WORD flip.

**Verification:**
- [ ] `node tests/test-import-paths.js && node tests/test-deployment-config.js && node tests/test-module-exports.js`
- [ ] `node tests/test-template-ownership-contract.js && node tests/test-mermaid-renderer-contract.js && node tests/test-cloze-anything-marker-alias.js`
- Expected: imports resolve to one intended deployed identity per shared lifecycle, no live-required asset is removed, and ownership remains explicit.

**Exit Criteria:**
- Alias/CSS changes reduce maintenance surface without import failures, package collisions, or unverified deletion.

### Task 5: Run final verification and reconcile Git state

**Purpose:**
- Prove implementation, source/deployment parity, performance result, and repository scope before handoff.

**Task Function:**
- Complete fresh regression and acceptance evidence.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: deterministic verification and Git synchronization.

**Validator Profile:**
- Controller-selected: `none`
- Selection basis: final evidence is gathered by the lead controller.

**Specification Coverage:**
- Accepted changes are source-owned, measured, tested, and synchronized; unverified findings and unrelated entries remain excluded.

**Required Skills:**
- `skill-verification-before-completion`

**Files And Symbols:**
- Inspect: task-owned files, `tests/run-all-tests.js`, `tools/deploy-config.json`, and `git status`/diff.
- Verify: source/import/deployment parity, focused tests, full tests, benchmark output, and branch synchronization.

**Dependencies:**
- Tasks 1-4 complete with task-local proof or explicit deferral evidence.

**Authority:**
- Preauthorized local actions: run tests, `git diff --check`, inspect diffs, and commit/push only authorized plan/implementation changes needed to keep `main` synchronized.
- Stop for: failed check, live destructive action, unrelated workspace modification, or unsupported claim.

**Steps:**
- [ ] Step 1: Run focused checks from fresh processes, then `node tests/run-all-tests.js` and `python -m unittest discover -s tests -p "test_*.py"`.
- [ ] Step 2: Run `git diff --check`; verify only plan/implementation-owned files are staged and preserve `? packages/score_answer_anki`, `?? .serena/`, `?? tests/__pycache__/`, and `?? tools/__pycache__/`.
- [ ] Step 3: Record before/after benchmark values, accepted threshold, correctness checks, and deferred Mermaid/ClozeAnything/legacy-asset findings.
- [ ] Step 4: Commit and push only authorized changes, then verify `git rev-parse HEAD`, `git rev-parse origin/main`, and GitHub reachability of the full SHA.

**Verification:**
- [ ] `node tests/run-all-tests.js`
- [ ] `python -m unittest discover -s tests -p "test_*.py"`
- [ ] `git diff --check`
- [ ] `git rev-parse HEAD; git rev-parse origin/main`
- Expected: required tests pass, benchmark evidence is comparable, unrelated changes remain untouched, and local `main` equals remote `main`.

**Exit Criteria:**
- Fresh verification proves accepted outcomes, deferrals are explicit, and synchronized `main` contains no unverified runtime claim.

## Verification

- `node tests/run-all-tests.js`
- `python -m unittest discover -s tests -p "test_*.py"`
- `git diff --check`
- Focused WaveSurfer/audio/template/import/deployment checks listed in Tasks 2-5.
- Same-device AnkiDroid benchmark with at least 30 cycles per variant, p50/p95 metrics, and recorded threshold.
- Full SHA reachability from GitHub after any authorized commit/push.

## Completion Criteria

The plan is ready for completion verification when:

1. Baseline and controlled A/B measurements identify the dominant flip cost or explicitly reject the runtime hypothesis.
2. At most one measured WaveSurfer/audio optimization is accepted per experiment, with native audio and teardown preserved.
3. Lifecycle/DOM changes have trace evidence and focused checks, or are explicitly deferred.
4. Shared aliases, CSS ownership, and deployment mappings remain SSOT-consistent; Mermaid/ClozeAnything are unchanged without direct consumer evidence.
5. Focused/full tests, Python tests, diff checks, benchmark comparison, and source/deployment parity pass.
6. Only authorized files are committed/pushed; unrelated entries remain intact; local `main` equals `origin/main`.

The plan remains `proposed` until implementation and fresh verification are completed by `skill-verification-before-completion`.
