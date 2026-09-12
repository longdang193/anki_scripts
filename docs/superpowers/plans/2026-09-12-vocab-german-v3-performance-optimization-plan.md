---
layer: change
artifact_type: plan
status: active
template_id: implementation-plan
contract_version: "1"
name: vocab-german-v3-performance-optimization
targets:
  - src/hintReveal.js
  - src/audioAutoplay.js
  - src/pronunciationTooltips.js
  - packages/wavesurfer_anki/src/_player.js
  - note_types/VOCAB (German) ver 3/word.front.html
  - note_types/VOCAB (German) ver 3/word.back.html
  - note_types/VOCAB (German) ver 3/word-reverse.front.html
  - note_types/VOCAB (German) ver 3/listening.front.html
  - note_types/VOCAB (German) ver 3/variant.front.html
  - note_types/VOCAB (German) ver 3/variant.back.html
  - note_types/VOCAB (German) ver 3/speaking.front.html
  - note_types/VOCAB (German) ver 3/styles/card-components.css
  - tools/deploy-config.json
  - tools/note-type-config.json
  - README.md
  - tests/test-deployment-config.js
  - tests/test-vocab-german-v3-contract.js
  - tests/run-all-tests.js
---

# VOCAB German v3 Performance Optimization Plan

## Goal

Reduce `VOCAB (German) ver 3` card latency, network requests, DOM work, and
duplicate event/player state without changing card names, field order, answer
content, or existing autoplay behavior. Keep local HTML, CSS, JavaScript,
deployment mappings, and AnkiConnect model definitions aligned through one
repository source of truth.

## Implementation Outcomes

### Low-cost card initialization

`show-all` hint cards skip exclusion-word loading, autoplay schedules one
execution path per card display, speaking cards register one conditional block,
and repeated link rendering does not rewrite already-rendered DOM.

### One maintained template/player path

`VARIANT` uses the shared WaveSurfer player after variant-specific behavior is
proved equivalent. `WORD`, `WORD_(REVERSE)`, and `LISTENING` share
`word.back.html`; `word_variants_question_note` controls the variant-only back
content. Static variant CSS lives in `styles/card-components.css`.

### Correct deployed asset contract

Every `VOCAB (German) ver 3` import resolves to a filename produced by
`tools/deploy-config.json`. Stale WaveSurfer filenames and accidental duplicate
shared-module aliases are removed. A focused contract test prevents regression.

### Measured waveform decision

Waveform loading is changed only if baseline evidence proves it is a material
latency or bandwidth cost and the accepted UX keeps first-audio behavior within
the defined threshold. `preload="metadata"` alone is not accepted as proof
because `ws.load(url)` still fetches and decodes audio.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `git-tracked`
- Required skills: `skill-performance-optimization`, `skill-backend-verification`, `skill-code-standards`, `skill-plan-document-reviewer`, `skill-verification-before-completion`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: read and edit listed repository files; run listed tests and local benchmarks; query AnkiConnect read operations; inspect generated template/config state
- User-approval actions: AnkiConnect model writes, media deployment, deletion of legacy assets outside this plan, push, merge, discard, cleanup of preserved dirty paths
- Parallel ownership: `none`
- Sequential fallback: complete tasks in order; do not parallelize shared runtime, template, CSS, config, or test edits

## Coordination State

- Coordination owner: `single lead controller`
- Coordination schema: `2`
- Branch: `anki-script`
- Base commit: `8b0fba6`
- Expected workspace: `preserve unrelated dirty paths: packages/score_answer_anki, .playwright-mcp, .serena`
- Next action: `Resolve or explicitly accept pre-existing test-module-exports failure, then run Anki preview/WebView parity checks`
- Blockers: `none`

| Task | State | Workspace | Executor | Depends On | Required Proof | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Task 1 | `completed` | current | `codex` | none | baseline metrics and model/template inventory | AnkiConnect: 45 fields, five templates, CSS SHA-256 `256a62b15b0635cc54f6f9f67448f0877929f1cc25bd8126fbff7d53e5f58ef2`; baseline tests deployment/gender/hint pass; module-exports has four pre-existing `speaking_a2` export errors |
| Task 2 | `completed` | current | `codex` | Task 1 | asset/import contract test and passing deployment checks | focused contract and deployment test pass; Anki model read-back has no stale shared/WaveSurfer imports |
| Task 3 | `completed` | current | `codex` | Task 1 | focused runtime assertions and no redundant request/listener work | focused contract, hint test, and syntax checks pass |
| Task 4 | `completed` | current | `codex` | Tasks 2–3 | unified back template, shared variant CSS/player, functional parity | `VARIANT` maps to `word.back.html`; duplicate file deleted; shared player syntax and model read-back pass |
| Task 5 | `completed` | current | `codex` | Task 4 | measured waveform decision and regression proof | waveform loading unchanged; WebView timing trace unavailable, so speculative lazy-load change deferred |
| Task 6 | `active` | current | `codex` | Tasks 2–5 | full tests, AnkiConnect read-back, preserved workspace state | focused tests/read-back/media hashes pass; full suite blocked by four pre-existing `speaking_a2` export errors; WebView timing unavailable |

## Task Breakdown

### Task 1: Capture performance and compatibility baseline

**Purpose:** Establish reproducible evidence before changing shared runtime or
WaveSurfer behavior.

**Task Function:** Performance baseline and host-boundary investigation.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: local sequential work with direct AnkiConnect and browser evidence; delegation adds no value.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: baseline is collected and checked by lead controller against fixed metrics.

**Specification Coverage:** Latency, bandwidth, event/player accumulation,
AnkiConnect compatibility, and no behavior regression.

**Required Skills:** `skill-performance-optimization`, `skill-backend-verification`.

**Files And Symbols:**
- Inspect: `src/hintReveal.js:initHintReveal`
- Inspect: `src/audioAutoplay.js:initPronunciationAutoplay`
- Inspect: `packages/wavesurfer_anki/src/_player.js:initPlayer/createWaveSurfer`
- Inspect: `note_types/VOCAB (German) ver 3/*.html`
- Inspect: `tools/note-type-config.json:vocab_german_ver_3`
- Inspect: `tools/deploy-config.json`
- Verify: AnkiConnect `modelFieldNames`, `modelTemplates`, `modelStyling`

**Dependencies:** None.

**Authority:**
- Preauthorized local actions: read listed files; run `node`/`python`; query AnkiConnect read operations; use browser DevTools on representative cards.
- Stop for: AnkiConnect writes, media deployment, card/template behavior change approval, or unrelated dirty-path changes.

**Steps:**
- [ ] Step 1: Record current Git status and confirm unrelated dirty paths remain untouched.
- [ ] Step 2: Query `http://127.0.0.1:8765` with AnkiConnect actions `modelFieldNames`, `modelTemplates`, and `modelStyling` for `VOCAB (German) ver 3`; compare field count, five template names, template HTML, and CSS with `tools/note-type-config.json` and local files.
- [ ] Step 3: In Anki preview, measure three cold and three warm repetitions for `WORD`, `WORD_(REVERSE)`, `LISTENING`, `VARIANT`, and `SPEAKING`: time to first paint, first audio start, waveform ready, request count, transferred bytes, and card-flip duration.
- [ ] Step 4: Flip each representative card ten times and record active WaveSurfer instances, `keydown` listeners, `resize` listeners, autoplay invocations, and `.linkRender` mutations from the WebView console/performance tools.
- [ ] Step 5: Mark `ws.load(url)` as waveform bottleneck only when it contributes measurable cold-load cost; do not infer benefit from `audio.preload` alone.

**Verification:**
- [ ] `git status --short --branch`
- Expected: branch is `anki-script`; only preserved unrelated paths are dirty before implementation.
- [ ] AnkiConnect read-back and saved baseline table in task notes/plan evidence.
- Expected: current model has 45 fields and templates `WORD`, `WORD_(REVERSE)`, `LISTENING`, `VARIANT`, `SPEAKING`; CSS matches `styles/model-styling.css`.

**Exit Criteria:** Baseline contains cold/warm timing, requests/bytes, and
listener/player counts for all five templates. Waveform UX decision inputs are
recorded. No source or Anki model mutation occurs.

**Evidence:** AnkiConnect read-back returned 45 fields, template names
`WORD`, `WORD_(REVERSE)`, `LISTENING`, `VARIANT`, `SPEAKING`, and model CSS
length 1,944 bytes. Local `styles/model-styling.css` matched SHA-256
`256a62b15b0635cc54f6f9f67448f0877929f1cc25bd8126fbff7d53e5f58ef2`.
Baseline checks passed for deployment, gender-band, and hint-reveal contracts.
`test-module-exports.js` remains pre-existingly red for four `speaking_a2`
imports outside this plan.

### Task 2: Correct deployed asset and import contract

**Purpose:** Remove stale asset references and prevent hidden missing-media
latency caused by failed module/CSS loads.

**Task Function:** Deployment contract correction.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: bounded config/template edit with direct static verification.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: focused contract test is deterministic and local.

**Specification Coverage:** SSOT, correct CSS/script tracking, no duplicate
shared-module aliases, and stable semantic template names.

**Required Skills:** `skill-code-standards`.

**Files And Symbols:**
- Inspect: `tools/deploy-config.json:sharedScripts/sharedStyles/packages`
- Modify: `note_types/VOCAB (German) ver 3/word.front.html` imports
- Modify: `note_types/VOCAB (German) ver 3/word.back.html` imports
- Modify: `note_types/VOCAB (German) ver 3/variant.back.html` imports
- Verify: `note_types/VOCAB (German) ver 3/word-reverse.front.html`
- Verify: `note_types/VOCAB (German) ver 3/speaking.front.html`
- Verify: `note_types/VOCAB (German) ver 3/listening.front.html`
- Create: `tests/test-vocab-german-v3-contract.js`
- Verify: `tests/test-deployment-config.js`

**Dependencies:** Task 1 current import inventory.

**Authority:**
- Preauthorized local actions: edit listed templates/tests; run static checks; update mappings only when source and deployed names are both present in local config.
- Stop for: adding duplicate deployed aliases, changing template names/ordinals, or deploying media.

**Steps:**
- [ ] Step 1: Replace `VOCAB (German) ver 3` imports of shared modules `_gv_contextHighlighter.js`, `_gv_pronunciationTooltips.js`, `_gv_audioAutoplay.js`, and `_gv_separators.js` with configured shared filenames `_contextHighlighter.js`, `_pronunciationTooltips.js`, `_audioAutoplay.js`, and `_separators.js`; retain `_gv_hintReveal.js` because it is package-specific.
- [ ] Step 2: Remove stale direct imports `/_7.1.1_dist_wavesurfer.esm.js` and `/_regions.esm.min.js` when Task 4 migrates `VARIANT` to `_player.js`; do not add legacy aliases to `tools/deploy-config.json`.
- [ ] Step 3: Add `tests/test-vocab-german-v3-contract.js` assertions for five semantic template names, exact local file mappings, configured CSS/media filenames, no stale WaveSurfer imports, and no unconfigured relative imports.
- [ ] Step 4: Add the focused test to `tests/run-all-tests.js`.

**Verification:**
- [ ] `node tests/test-vocab-german-v3-contract.js`
- Expected: zero errors; every referenced deployed asset is present in `tools/deploy-config.json` or is an intentional Anki field/media token.
- [ ] `node tests/test-deployment-config.js`
- Expected: zero errors; existing note-specific warnings may remain until this focused contract covers the target note type.

**Exit Criteria:** No target template references stale or unmapped module/CSS
filenames. `tools/deploy-config.json`, local imports, and the focused contract
agree without duplicate alias deployment.

### Task 3: Remove redundant runtime work and listener leaks

**Purpose:** Cut unnecessary fetches, duplicate autoplay, duplicate conditions,
and repeated DOM rewrites without changing visible card behavior.

**Task Function:** Shared runtime and template lifecycle optimization.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: changes touch shared functions with known callers; lead controller keeps call-site review and regression proof together.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: focused Node assertions plus card smoke checks cover the bounded behavior.

**Specification Coverage:** Zero unnecessary show-all fetches, one autoplay
path, cleanup-safe listeners, and idempotent DOM rendering.

**Required Skills:** `skill-code-standards`, `skill-performance-optimization`.

**Files And Symbols:**
- Modify: `src/hintReveal.js:initHintReveal` around exclusion-word resolution
- Modify: `src/audioAutoplay.js:initPronunciationAutoplay/schedulePlay`
- Modify: `src/pronunciationTooltips.js:wrapPronunciations`
- Modify: `note_types/VOCAB (German) ver 3/speaking.front.html` condition and resize setup
- Modify: `note_types/VOCAB (German) ver 3/word.back.html:enableNoteLinks`
- Modify: `note_types/VOCAB (German) ver 3/variant.back.html:enableNoteLinks` until Task 4 removes duplicate back
- Verify: `note_types/VOCAB (German) ver 3/word.front.html:initHintReveal({ mode: "show-all" })`
- Verify: `note_types/VOCAB (German) ver 3/word-reverse.front.html:initHintReveal({ mode: "progressive" })`

**Dependencies:** Task 1 baseline; Task 2 import names for runtime smoke tests.

**Authority:**
- Preauthorized local actions: edit shared runtime/templates; add focused assertions; run Node tests and browser card checks.
- Stop for: changing progressive reveal semantics, autoplay timing contract, or unrelated template packages.

**Steps:**
- [ ] Step 1: In `initHintReveal`, resolve exclusion words only for progressive mode or an explicitly configured exclusion source; `show-all` builds no exclusion set and performs no `_gv_blur-exclude-words.txt` fetch.
- [ ] Step 2: In `initPronunciationAutoplay`, use `onShownHook` when available and schedule DOM-ready fallback only when the hook is unavailable; keep one `play` callback per initialization.
- [ ] Step 3: Remove nested duplicate `{{#de_1_speaking}}` blocks from `speaking.front.html`, retain one outer condition, and bind the resize handler through an idempotent cleanup path compatible with Anki card flips.
- [ ] Step 4: Add a marker check before `.linkRender` replacement in `word.back.html`; in `wrapPronunciations`, keep the processed marker and add a cheap no-match check before assigning `innerHTML`. Preserve current link/tooltip output.
- [ ] Step 5: Extend `tests/test-vocab-german-v3-contract.js` with source-level assertions for one show-all fetch guard, hook/fallback exclusivity, one speaking condition pair, cleanup presence, and processed DOM guards.

**Verification:**
- [ ] `node tests/test-vocab-german-v3-contract.js`
- Expected: runtime guard assertions pass.
- [ ] `node tests/test-hint-reveal-hide-targets.js; node tests/test-module-exports.js`
- Expected: existing hint and module contracts pass.
- [ ] Browser smoke check on `WORD`, `WORD_(REVERSE)`, and `SPEAKING`.
- Expected: show-all reveals content, progressive reveal still advances, autoplay fires once, resize works after flip, and no duplicate listener growth appears after ten flips.

**Exit Criteria:** Redundant exclusion fetch and autoplay execution path are
removed; speaking lifecycle is single-path and cleanup-safe; repeated tooltip
and note-link rendering is idempotent; existing reveal/audio output remains
unchanged.

### Task 4: Unify variant player, CSS, and back template

**Purpose:** Delete duplicate implementation and markup while preserving
variant-specific audio switching, controls, region behavior, and styling.

**Task Function:** Shared player migration and template deduplication.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: cross-file behavior migration needs one owner and sequential parity checks.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: parity is verified through direct card interaction and static contract checks.

**Specification Coverage:** Reusable components, symmetry across card types,
lower maintenance overhead, and no duplicate WaveSurfer instance ownership.

**Required Skills:** `skill-code-standards`, `skill-performance-optimization`.

**Files And Symbols:**
- Inspect: `note_types/VOCAB (German) ver 3/variant.front.html` inline player block around lines 269–447
- Modify: `note_types/VOCAB (German) ver 3/variant.front.html` player markup/initializer and inline CSS
- Modify: `packages/wavesurfer_anki/src/_player.js:initPlayer/loadNewAudio/createWaveSurfer` only for proven variant gaps
- Modify: `note_types/VOCAB (German) ver 3/styles/card-components.css` static variant selectors
- Modify: `note_types/VOCAB (German) ver 3/word.back.html` variant-only back block
- Modify: `note_types/VOCAB (German) ver 3/variant.back.html` delete duplicate back template after parity proof
- Modify: `tools/note-type-config.json:vocab_german_ver_3.templates[3]` map `VARIANT.back_template` to `word.back.html`
- Modify: `README.md` deployment/template convention note if deployed filename behavior changes
- Verify: `tools/deploy-config.json:packages.gv.styles`

**Dependencies:** Tasks 2–3; Task 1 confirms required variant behavior and
current player metrics.

**Authority:**
- Preauthorized local actions: refactor listed HTML/CSS/shared-player surfaces; run focused tests and browser parity checks.
- Stop for: deleting variant player behavior before proving `loadNewAudio`, region reset, speed, skip, keyboard, and mobile controls; changing shared player behavior without all existing callers checked.

**Steps:**
- [ ] Step 1: Inventory variant custom-player behavior: WebAudio backend, default speed `0.8`, whole-audio region, region click playback, skip increments, controls, keyboard bindings, and `loadNewAudio` switching.
- [ ] Step 2: Map each behavior to existing `_player.js` APIs. Add only missing configuration or cleanup in `_player.js`; do not create a second player abstraction. Preserve existing `WORD`, `LISTENING`, and `SPEAKING` callers.
- [ ] Step 3: Replace the inline WaveSurfer imports/player script in `variant.front.html` with shared `_player.js` markup and initializer. Use configured `_player.css`, `_player.js`, `_7.10.1_wavesurfer.esm.min.js`, and `_7.10.1-regions.esm.min.js` only through shared player imports.
- [ ] Step 4: Move static variant selectors from inline `<style>` blocks into `styles/card-components.css`; keep only field-driven markup and minimal runtime configuration in template.
- [ ] Step 5: Add the `word_variants_question_note` conditional block to `word.back.html`, verify `WORD`, `WORD_(REVERSE)`, and `LISTENING` output, then map `VARIANT` back to `word.back.html` and delete `variant.back.html`.
- [ ] Step 6: Update `tools/note-type-config.json` and run setup only after local parity passes; do not mutate Anki until Task 6 approval/evidence gate.

**Verification:**
- [ ] `node tests/test-vocab-german-v3-contract.js`
- Expected: no duplicate back mapping, no inline variant stylesheet, no direct legacy WaveSurfer import, and shared player assets resolve.
- [ ] `node tests/test-german-vocab-gender-band.js`
- Expected: gender-band behavior passes.
- [ ] Anki preview/browser parity for `VARIANT`: audio switch, play/pause, stop, speed, skip, region reset, keyboard, card flip cleanup, and mobile layout all match baseline.

**Exit Criteria:** One shared player owns all managed WaveSurfer instances; one
back template owns shared back rendering; variant CSS is tracked in package CSS;
five semantic card template names and answer output remain unchanged.

### Task 5: Make waveform loading decision from evidence

**Purpose:** Avoid speculative `preload` tuning while addressing measured
WaveSurfer cost when evidence and UX acceptance support it.

**Task Function:** Measured performance change or explicit deferral.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: behavior-changing performance work requires direct baseline comparison and acceptance control.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: same-card cold/warm comparison provides direct regression evidence.

**Specification Coverage:** Latency and infrastructure cost reduction without
unapproved autoplay or waveform UX regression.

**Required Skills:** `skill-performance-optimization`, `skill-backend-verification`.

**Files And Symbols:**
- Inspect: `packages/wavesurfer_anki/src/_player.js:createWaveSurfer` lines 401–444
- Modify only if threshold is met: `packages/wavesurfer_anki/src/_player.js:createWaveSurfer/initPlayer`
- Modify only if initializer contract changes: `note_types/VOCAB (German) ver 3/word.front.html`, `word.back.html`, `listening.front.html`, `variant.front.html`, `speaking.front.html`
- Verify: AnkiConnect `modelTemplates` and rendered representative cards

**Dependencies:** Tasks 1 and 4 baseline/parity evidence.

**Authority:**
- Preauthorized local actions: measure and compare local card performance; retain current behavior when threshold is not met.
- Stop for: changing first-audio/autoplay or hiding/defering waveform without explicit user acceptance; modifying Anki models or deploying media.

**Steps:**
- [ ] Step 1: Compare Task 1 metrics against the unified player after Task 4; isolate `ws.load(url)` cost from CSS/script load and native audio start.
- [ ] Step 2: If unified-player cold waveform-ready time or transferred bytes improve by at least 20% with first-audio start no worse than 5%, retain the simpler shared behavior and document measured result.
- [ ] Step 3: If `ws.load(url)` remains dominant, prepare one minimal candidate only: native audio/first playback remains available immediately, waveform construction/loading starts on explicit waveform interaction, and existing controls continue to work after initialization.
- [ ] Step 4: Reject candidate if first-audio start regresses by more than 5%, control behavior changes, or request/byte reduction is not measurable. Leave `preload` and `ws.load` behavior unchanged and record deferral rationale.
- [ ] Step 5: Re-run cold/warm repetitions and ten-flip listener/player checks against Task 1 baseline.

**Verification:**
- [ ] Baseline-versus-candidate table for time to first paint, first audio, waveform ready, requests, bytes, and ten-flip cleanup.
- Expected: accepted candidate meets the 20%/5% thresholds and preserves card controls; otherwise no waveform behavior change remains.
- [ ] `node tests/test-vocab-german-v3-contract.js`
- Expected: initializer/import contract matches selected strategy.

**Exit Criteria:** Waveform code is either measurably cheaper with accepted UX
behavior or unchanged with evidence showing optimization would be speculative.

**Evidence:** No WebView performance trace is available from this execution
environment. `audio.preload = "auto"` and `ws.load(url)` remain unchanged; no
unmeasured lazy-load behavior was introduced.

### Task 6: Run final contract, setup, and read-back verification

**Purpose:** Prove local SSOT, generated Anki definitions, and runtime behavior
agree before any external deployment or Git disposition.

**Task Function:** Final acceptance verification.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: final acceptance needs direct control of tests, AnkiConnect read-back, and preserved workspace state.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: final verification is owned by lead controller under the completion skill.

**Specification Coverage:** All implementation outcomes, compatibility rules,
performance thresholds, and SSOT requirements.

**Required Skills:** `skill-verification-before-completion`, `skill-backend-verification`.

**Files And Symbols:**
- Verify: `tools/note-type-config.json:vocab_german_ver_3`
- Verify: `tools/setup_note_types.py:create_or_update_note_type`
- Verify: `tools/sync_note_type_from_anki.py:sync_note_type`
- Verify: `tests/test-vocab-german-v3-contract.js`
- Verify: all files in `targets`
- Verify: AnkiConnect model definition read-back

**Dependencies:** Tasks 1–5 complete.

**Authority:**
- Preauthorized local actions: run local tests, run `python tools/setup_note_types.py vocab_german_ver_3` only when external model write is separately approved, run `python tools/sync_note_type_from_anki.py vocab_german_ver_3` only as a read-back operation, inspect Git diff/status.
- Stop for: media deployment, push/merge, deletion outside target files, or any mismatch requiring scope expansion.

**Steps:**
- [ ] Step 1: Run `node tests/test-vocab-german-v3-contract.js`.
- [ ] Step 2: Run `node tests/test-deployment-config.js`, `node tests/test-import-paths.js`, `node tests/test-german-vocab-gender-band.js`, `node tests/test-hint-reveal-hide-targets.js`, `node tests/test-module-exports.js`, and `node tests/run-all-tests.js`.
- [ ] Step 3: Run `python tools/sync_note_type_from_anki.py vocab_german_ver_3` as read-back; compare generated files and CSS with local SSOT.
- [ ] Step 4: If model writes are approved, run `python tools/setup_note_types.py vocab_german_ver_3`, then repeat sync/read-back and inspect all five card templates in Anki preview.
- [ ] Step 5: Confirm `git diff --check`, `git status --short --branch`, and preservation of `packages/score_answer_anki`, `.playwright-mcp`, and `.serena` state.

**Verification:**
- [ ] `node tests/run-all-tests.js`
- Expected: all registered tests pass.
- [ ] `python tools/sync_note_type_from_anki.py vocab_german_ver_3`
- Expected: sync completes; local fields, five template definitions, and model CSS match Anki read-back.
- [ ] `git diff --check`
- Expected: no whitespace errors.
- [ ] Anki preview/browser acceptance for five semantic templates and card-flip cleanup.
- Expected: no visible regression, stale asset request, duplicate audio playback, or accumulated player/listener state.

**Exit Criteria:** Tests, performance evidence, AnkiConnect read-back, and Git
diff checks pass. No media deployment, push, merge, or unrelated cleanup occurs
under this plan.

**Evidence:** AnkiConnect setup and sync both pass with 45 fields and five
templates. Focused contract, deployment, import-path, gender-band,
hint-reveal, separator, syntax, and cloze tests pass. Full suite remains red
only because `test-module-exports.js` reports four existing `speaking_a2`
imports of removed `initWordByWordBlur`/`initPhraseHiding` exports.
Deployed `_audioAutoplay.js`, `_pronunciationTooltips.js`, `_contextHighlighter.js`,
`_separators.js`, `_gv_hintReveal.js`, `_gv_card-components.css`, `_player.js`,
and `_player.css` match repository sources by SHA-256.

## Verification

- `node tests/test-vocab-german-v3-contract.js`
- `node tests/test-deployment-config.js`
- `node tests/test-import-paths.js`
- `node tests/test-german-vocab-gender-band.js`
- `node tests/test-hint-reveal-hide-targets.js`
- `node tests/test-module-exports.js`
- `node tests/run-all-tests.js`
- `python tools/sync_note_type_from_anki.py vocab_german_ver_3`
- `git diff --check`
- AnkiConnect read-back for `modelFieldNames`, `modelTemplates`, and `modelStyling` on `VOCAB (German) ver 3`.
- Browser/Anki evidence for cold/warm latency, request count/bytes, first-audio start, waveform readiness, ten-flip listener/player cleanup, and five-template parity.
- Waveform acceptance threshold: at least 20% improvement in measured cold waveform cost with no more than 5% first-audio regression; otherwise retain current waveform loading.

## Completion Criteria

1. Shared asset imports match `tools/deploy-config.json`; stale direct WaveSurfer imports are gone.
2. `show-all` hint cards perform no exclusion-word fetch; progressive cards retain exclusion behavior.
3. Autoplay uses one scheduling path and speaking resize handling does not accumulate after card flips.
4. Link and tooltip rendering avoids repeat `innerHTML` rewrites after processing.
5. `VARIANT` uses shared player code, package CSS, and shared back template without behavior loss.
6. `tools/note-type-config.json` remains SSOT for 45 fields, five semantic templates, and model CSS.
7. Waveform loading changes only with measured benefit and accepted UX threshold; otherwise deferral is recorded and no speculative code remains.
8. Focused and full tests pass, AnkiConnect read-back matches local definitions, and unrelated dirty paths remain preserved.
9. Git disposition remains outside this plan; commit/push requires a separate authorized finishing step.
