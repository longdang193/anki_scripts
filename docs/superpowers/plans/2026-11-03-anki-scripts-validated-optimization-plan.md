---
layer: change
artifact_type: plan
template_id: implementation-plan
contract_version: "1"
status: completed
name: anki-scripts-validated-optimization
targets:
  - packages/wavesurfer_anki/src/_player.js
  - src/contextHighlighter.js
  - src/pronunciationTooltips.js
  - src/audioAutoplay.js
  - packages/cloze_anything/_cloze_anything_0.4.js
  - tests
---

# Anki Scripts Validated Optimization Plan

## Goal

Implement the validated latency, resource-lifecycle, rendering-stability, and maintenance improvements identified by the completed GPT-5.6-Sol and GPT-6 reviews of `longdang193/anki_scripts` at commit `951a38e5875df259e52a58a7fd99482d813bc3b8`.

The scope is limited to eight validated findings:

- WaveSurfer instance retention, cleanup bypass, and global media mutation.
- ContextHighlighter mutation of a live `TreeWalker`.
- Audio autoplay hook accumulation and DOM-ready timing loss.
- Pronunciation tooltip subtree reparsing.
- Invalid custom cloze regex aborting render.

`src/separators.js` has no validated finding and is explicitly out of implementation scope.

## Implementation Outcomes

### Managed WaveSurfer lifecycle

`packages/wavesurfer_anki/src/_player.js` owns one active player lifecycle at a time, tears down registered listeners before replacement, and only pauses or disposes media owned by the WaveSurfer integration. Repeated card initialization does not retain stale player instances or clear unrelated media sources.

### Mutation-safe DOM transformations

Context highlighting and pronunciation tooltip conversion snapshot or target text nodes before replacing content. They preserve descendant elements and listeners, avoid unnecessary whole-subtree reparsing, and remain idempotent through the existing processing markers.

### Idempotent autoplay and fail-safe cloze rendering

Audio autoplay registers at most one active `onShownHook` callback per configuration and initializes correctly for every DOM-ready state. Cloze Anything falls back to its default keep-character regex when configuration is malformed instead of aborting card rendering.

### Regression and maintenance proof

Focused Node-based regression tests cover lifecycle ownership, DOM mutation safety, hook deduplication, ready-state handling, and malformed regex fallback. The full repository test runner and whitespace validation remain green. No behavior or code change is planned for `src/separators.js`.

## Validated Findings Consolidation

| Finding | Severity | Evidence | Attribution | Independent confirmation |
| --- | --- | --- | --- | --- |
| WaveSurfer `loadNewAudio()` retains the existing instance | High | `packages/wavesurfer_anki/src/_player.js:79-88, 447-493, 761-767` | GPT-5.6-Sol, GPT-6 | Yes; both models identified the lifecycle issue |
| WaveSurfer reinitialization bypasses instance cleanup | High | `packages/wavesurfer_anki/src/_player.js:79-98, 661-691, 778-787, 803-833` | GPT-5.6-Sol, GPT-6 | Yes |
| WaveSurfer globally clears unrelated media | Medium | `packages/wavesurfer_anki/src/_player.js:79-99, 103-112` | GPT-5.6-Sol, GPT-6; isolated browser reproduction | Yes |
| ContextHighlighter mutates the active `TreeWalker` | High | `src/contextHighlighter.js:33-63, 65-88` | GPT-6; Chromium reproduction | No cross-model confirmation |
| Pronunciation autoplay hooks accumulate | Medium | `src/audioAutoplay.js:43-51` | GPT-5.6-Sol, GPT-6; isolated reproduction | Yes |
| Pronunciation tooltip conversion rebuilds the subtree | Medium | `src/pronunciationTooltips.js:12-20` | GPT-5.6-Sol, GPT-6; isolated reproduction | Yes |
| Audio autoplay has a DOM-ready timing gap | Low | `src/audioAutoplay.js:35-41` | GPT-5.6-Sol, GPT-6 | Yes at source level; no Anki-runtime reproduction |
| Invalid custom cloze regex aborts rendering | Low | `packages/cloze_anything/_cloze_anything_0.4.js:37-51, 190-198` | GPT-6; Chromium reproduction | No cross-model confirmation |

The one-model findings are retained because each has direct source evidence and a browser reproduction where behavior was runtime-testable; they are not represented as cross-model confirmations.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `none`
- Required skills: `skill-writing-plans`, `skill-performance-optimization`, `skill-test-driven-development`, `skill-verification-before-completion`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: inspect and edit the listed source/test/documentation files, run repository-local Node tests, run `git diff --check`, and preserve unrelated working-tree changes
- User-approval actions: commit, push, merge, publication, worktree creation, destructive cleanup, or changes outside the listed targets
- Parallel ownership: `none`; the shared DOM and test conventions require sequential edits
- Sequential fallback: execute Tasks 1 through 5 in order; if a focused regression test fails, stop at that task and repair only its scoped behavior before continuing

## Task Breakdown

### Task 1: Make WaveSurfer lifecycle and media ownership idempotent

**Purpose:**
- Remove stale WaveSurfer instances, route replacement through one cleanup path, and stop mutating unrelated document media.

**Task Function:**
- Resource-lifecycle and ownership hardening for the shared player.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: bounded source change with existing tests and no delegation benefit.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: task-local contract tests are sufficient for this bounded change.

**Specification Coverage:**
- Validated findings: stale `loadNewAudio()` player retention, cleanup bypass, and global media clearing.
- Preserve the existing public player controls, timestamp behavior, and shared template contract.

**Required Skills:**
- `skill-performance-optimization`
- `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `packages/wavesurfer_anki/src/_player.js:killAllOtherPlayers`, `initPlayer`, `createWaveSurfer`, `loadNewAudio`, `S.cleanups`, and player registry state.
- Modify: `packages/wavesurfer_anki/src/_player.js` in the player replacement, teardown, and media-stop paths.
- Verify: `tests/test-wavesurfer-player-contract.js`, plus a focused lifecycle regression test added under `tests/` and registered in `tests/run-all-tests.js`.

**Dependencies:**
- Base source is commit `951a38e5875df259e52a58a7fd99482d813bc3b8`.
- Preserve existing unrelated working-tree changes.

**Authority:**
- Preauthorized local actions: edit only the WaveSurfer source and its focused tests, then run the declared Node checks.
- Stop for: any required change to note templates, the vendored WaveSurfer bundle, deployment configuration, or external publication.

**Steps:**
- [x] Step 1: Add a single idempotent teardown owner for the active player that runs registered `S.cleanups`, destroys the WaveSurfer instance once, clears the owned registry entry, and tolerates repeated calls.
- [x] Step 2: Update `loadNewAudio()` and the initialization/replacement path to reuse the active instance when the player can load the new URL; otherwise invoke the centralized teardown before creating the replacement. Keep `killAllOtherPlayers()` limited to other managed player tokens.
- [x] Step 3: Replace the document-wide `audio,video` mutation with an owned-media set or equivalent state maintained by this module. Pausing the current integration must not clear `src` or pause unrelated media elements.
- [x] Step 4: Extend the WaveSurfer contract test with repeated initialization assertions, cleanup-path assertions, and an unrelated-media ownership assertion without adding a runtime dependency.

**Verification:**
- [ ] `node tests/test-wavesurfer-player-contract.js`
- [ ] `node tests/test-wavesurfer-lifecycle-contract.js`
- Expected: all assertions pass; the source contains one replacement teardown path, no document-wide source clearing, and no stale active-player registry after replacement.

**Exit Criteria:**
- Repeated load/reinitialize operations have one active managed player, all module-owned listeners are released on replacement, and unrelated media remains untouched.

### Task 2: Make ContextHighlighter and PronunciationTooltips mutation-safe

**Purpose:**
- Prevent traversal skips and preserve existing DOM descendants/listeners while reducing avoidable subtree serialization and reparsing.

**Task Function:**
- Targeted DOM transformation and text-node lifecycle correction.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: two closely related source modules share the existing text-node utilities and have disjoint exported entrypoints but one DOM correctness invariant.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: focused Node-based DOM harnesses run in the same repository test style.

**Specification Coverage:**
- Validated findings: live `TreeWalker` mutation in ContextHighlighter and whole-subtree `innerHTML` reparsing in PronunciationTooltips.
- Preserve existing selectors, tooltip markup, whole-word matching, processing markers, and script/style exclusions.

**Required Skills:**
- `skill-performance-optimization`
- `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `src/contextHighlighter.js:applyBoldToNode`, `boldMatchingContext`, and `src/domUtils.js:getTextNodes`.
- Inspect: `src/pronunciationTooltips.js:wrapPronunciations` and `renderTooltip`.
- Modify: `src/contextHighlighter.js` and `src/pronunciationTooltips.js`; reuse `getTextNodes` from the existing DOM utility instead of adding a new traversal abstraction.
- Verify: `tests/test-context-highlighter-contract.js` and a new `tests/test-pronunciation-tooltips-contract.js` using the repository's Node-only test style.

**Dependencies:**
- Task 1 is not required; this task can start from the published base commit.
- Existing `src/domUtils.js` remains the canonical source for text-node collection and processing markers.

**Authority:**
- Preauthorized local actions: edit the two DOM modules and their focused tests; reuse existing utilities and do not add a DOM dependency.
- Stop for: changes to shared HTML templates, tooltip CSS contracts, or any new runtime dependency.

**Steps:**
- [x] Step 1: Change ContextHighlighter to snapshot eligible text nodes before replacing any node, then apply the existing bold-fragment construction to that stable list. Reset the global regex state for every node and preserve script/style exclusion.
- [x] Step 2: Change PronunciationTooltips to walk text nodes, split only matched text ranges, and insert tooltip elements through a `DocumentFragment` or `Range`. Do not serialize/reparse the root with `innerHTML`; do not write to the DOM when no match exists.
- [x] Step 3: Keep `markProcessed()` after successful processing and ensure repeated calls remain no-ops for both modules.
- [x] Step 4: Add regression cases for multiple ContextHighlighter matches in one element, nested descendants with existing listeners/identity, pronunciation text mixed with nested markup, no-match roots, and repeated invocation.

**Verification:**
- [ ] `node tests/test-context-highlighter-contract.js`
- [ ] `node tests/test-pronunciation-tooltips-contract.js`
- Expected: every match is transformed once; nested nodes remain attached; no-match roots retain their original subtree; repeated calls do not duplicate markup.

**Exit Criteria:**
- Both modules mutate only intended text ranges and no longer depend on an active traversal cursor or whole-subtree HTML reparsing.

### Task 3: Deduplicate and correctly schedule pronunciation autoplay

**Purpose:**
- Ensure autoplay is initialized for every DOM-ready state and never accumulates duplicate `onShownHook` callbacks or pending playback work.

**Task Function:**
- Card lifecycle registration, scheduling, and cleanup hardening.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: small isolated module change with an existing registry pattern in the same file.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: focused source/VM contract test covers the observable registration contract.

**Specification Coverage:**
- Validated findings: autoplay hook accumulation and the `interactive` DOM-ready timing gap.
- Preserve keyboard replay behavior, its existing per-key cleanup registry, and Anki `onShownHook` compatibility.

**Required Skills:**
- `skill-performance-optimization`
- `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `src/audioAutoplay.js:initAudioReplay`, `schedulePlay`, `initPronunciationAutoplay`, and `replayKeyboardRegistry`.
- Modify: `src/audioAutoplay.js`; reuse `whenDOMReady` from the existing shared DOM utility or implement the same explicit `loading` versus loaded-state decision without duplicating a second ready-state policy.
- Verify: a new `tests/test-audio-autoplay-contract.js`, registered in `tests/run-all-tests.js`.

**Dependencies:**
- Task 2 is not required.
- Keep the public exports `initAudioReplay` and `initPronunciationAutoplay` stable.

**Authority:**
- Preauthorized local actions: edit `src/audioAutoplay.js` and its focused Node test only.
- Stop for: changes to note-type templates, global Anki hook ownership outside this module, or a new scheduling dependency.

**Steps:**
- [x] Step 1: Replace the `interactive`-unsafe `schedulePlay` branch with the existing shared DOM-ready semantics: defer only while `document.readyState === "loading"`, otherwise schedule the frame immediately.
- [x] Step 2: Add a selector-keyed autoplay registry that removes the prior callback before registering a new one, retains the exact callback reference, and returns a cleanup function that removes the hook and cancels any pending frame.
- [x] Step 3: Preserve keyboard replay behavior and avoid changing its existing key-based cleanup semantics.
- [x] Step 4: Test loading, interactive, and complete ready states; repeated initialization; hook removal; and one-shot scheduling with a minimal VM harness.

**Verification:**
- [ ] `node tests/test-audio-autoplay-contract.js`
- Expected: one active autoplay callback exists per selector, `interactive` initialization schedules playback, and cleanup removes both hook and pending frame without affecting keyboard replay.

**Exit Criteria:**
- Autoplay registration is bounded and idempotent, and no ready-state window can silently skip initialization.

### Task 4: Make custom cloze regex configuration fail safe

**Purpose:**
- Prevent malformed user-supplied regex configuration from aborting the entire Cloze Anything render.

**Task Function:**
- Configuration validation and graceful rendering fallback.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: one localized parser guard with an existing render regression harness.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: existing VM render test can exercise the failure path without a new dependency.

**Specification Coverage:**
- Validated finding: unguarded `new RegExp()` in Cloze Anything configuration.
- Preserve valid custom regex behavior, default keep-character behavior, block-content wrapping, and front/back rendering.

**Required Skills:**
- `skill-test-driven-development`
- `skill-code-standards`

**Files And Symbols:**
- Inspect: `packages/cloze_anything/_cloze_anything_0.4.js` configuration construction at lines `37-51` and `render` at lines `163-198`.
- Modify: `packages/cloze_anything/_cloze_anything_0.4.js` around custom `data-cloze-keep-regex` parsing.
- Verify: `tests/test-cloze-anything-block-content.js`, extended with valid and malformed custom-regex cases.

**Dependencies:**
- No prior task required.
- The default `keepRegex` is the canonical fallback and must remain the only fallback definition.

**Authority:**
- Preauthorized local actions: edit the Cloze Anything script and its existing focused test.
- Stop for: changes to the manifest, package metadata, or unrelated cloze syntax behavior.

**Steps:**
- [x] Step 1: Parse `data-cloze-keep-regex` inside a narrow `try/catch`; on `SyntaxError`, use `defaults.keepRegex` and emit at most one concise non-fatal diagnostic without logging the raw configuration value.
- [x] Step 2: Build `spaceAndKeepCombinedRegex` from the validated regex so malformed input cannot escape configuration initialization.
- [x] Step 3: Add a test that supplies an invalid regex and asserts rendering completes using default keep-character behavior; retain the existing block-content and inline-content assertions.

**Verification:**
- [ ] `node tests/test-cloze-anything-block-content.js`
- Expected: valid rendering tests pass and malformed regex input does not throw or prevent `.show` from being applied.

**Exit Criteria:**
- Invalid custom regex input degrades to the default behavior and leaves card rendering usable.

### Task 5: Integrate regression coverage and perform final verification

**Purpose:**
- Reconcile all focused tests, document the maintained test entrypoints, and verify the combined implementation without touching unrelated changes.

**Task Function:**
- Cross-module regression validation and maintenance handoff.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: final integration proof is owned by the lead controller.

**Validator Profile (optional):**
- Controller-selected: `<none>`
- Selection basis: final verification skill owns the completion claim after fresh evidence.

**Specification Coverage:**
- Prove all four implementation outcomes and confirm the explicit `Separators` non-goal.
- Keep source, tests, deployment mappings, and maintained test documentation aligned.

**Required Skills:**
- `skill-verification-before-completion`
- `skill-performance-optimization`

**Files And Symbols:**
- Inspect: `tests/run-all-tests.js`, `tests/README.md`, `tools/deploy-config.json`, and final changed-file state.
- Modify: `tests/run-all-tests.js` to include the three new focused suites; modify `tests/README.md` to list their purpose and commands.
- Verify: all files changed by Tasks 1-4, deployment mappings, and `src/separators.js` remains unchanged.

**Dependencies:**
- Tasks 1 through 4 complete with their focused tests passing.
- Existing unrelated changes in `.cursor/`, `docs/`, `logs/`, and `packages/score_answer_anki` remain untouched.

**Authority:**
- Preauthorized local actions: update only test registration/documentation and run final local checks.
- Stop for: failed required proof, unexpected changed files, missing deployment mapping, or any request to commit/push/publicize.

**Steps:**
- [x] Step 1: Add `test-wavesurfer-lifecycle-contract.js`, `test-pronunciation-tooltips-contract.js`, and `test-audio-autoplay-contract.js` to `tests/run-all-tests.js` in dependency order after their source-specific existing contracts.
- [x] Step 2: Update `tests/README.md` with the three focused test names and the exact individual commands; do not document unimplemented benchmarks or numerical performance claims.
- [x] Step 3: Run the complete test suite, inspect deployment/import contracts, review the final diff for scope, and confirm `src/separators.js` has no diff.
- [x] Step 4: Record exploratory performance evidence using the same representative card fixture before and after implementation where a local browser harness is available; report elapsed DOM transformation time and retained managed-node/listener counts without inventing a numeric pass threshold. The repository maintainer owns any future performance budget.

**Verification:**
- [ ] `node tests/run-all-tests.js`
- [ ] `node tests/test-import-paths.js`
- [ ] `node tests/test-deployment-config.js`
- [ ] `node tests/test-module-exports.js`
- [ ] `git diff --check`
- [ ] `git status --short`
- Expected: all tests pass, deployment/import contracts pass, whitespace validation passes, only approved source/test/doc files are changed, and unrelated worktree changes are preserved.

**Exit Criteria:**
- The full regression suite passes, the final changed-file list matches this plan, no `Separators` change is introduced, and the implementation is ready for a separate verification/completion decision.

## Verification

Final verification after implementation must run from the repository root:

- `node tests/run-all-tests.js`
- `node tests/test-import-paths.js`
- `node tests/test-deployment-config.js`
- `node tests/test-module-exports.js`
- `git diff --check`
- `git status --short`

Performance evidence is exploratory because the repository currently has no committed browser benchmark or numeric SLO. Use the same card fixture, browser/runtime, and repeated operation count before and after the changes; record correctness, elapsed transformation time, and managed resource retention. Do not claim a numeric improvement without paired measurements.

Performance evidence disposition for this execution: no checked-in browser benchmark or local Anki/browser fixture was available, so no numeric latency or resource-utilization claim is made. Source-level allocation/ownership checks and the fresh regression suite are the accepted proof for this execution.

## Completion Criteria

The plan is ready for completion verification when:

1. all eight validated findings have either been implemented or explicitly accepted as an approved deferral;
2. WaveSurfer lifecycle and media ownership tests pass;
3. ContextHighlighter, PronunciationTooltips, AudioAutoplay, and Cloze Anything regression tests pass;
4. the full repository test runner, import/deployment/module contracts, and `git diff --check` pass;
5. `src/separators.js` remains unchanged;
6. unrelated working-tree changes remain preserved and are not included in the implementation scope;
7. final performance evidence uses an identical before/after workload and clearly separates measured results from unverified expectations;
8. `skill-verification-before-completion` performs fresh final verification before any plan status transition to `completed`.
