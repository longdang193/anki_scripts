---
layer: change
artifact_type: plan
template_id: implementation-plan
contract_version: "1"
status: completed
name: anki-runtime-overhead-small-fixes
targets:
  - packages/wavesurfer_anki/src/_player.js
  - src/mermaidRenderer.js
  - packages/cloze_anything/_cloze_anything_0.4.js
  - tests
---

# Goal

Apply the smallest source-proven corrections from the two verified GitHub
reviews that reduce avoidable DOM, observer, animation-frame, and subtree
work without changing Anki card semantics or introducing new infrastructure.

# Status and authority

This plan was explicitly approved for execution after the verified reviews of
`longdang193/anki_scripts` at
`0c1d1e7db37ba0f4da831aad878a2bafe`.

The repository's existing `docs/superpowers/plans/` artifacts are the
planning authority. No OpenSpec change artifact or separate General-OS plan is
needed. Native Codex remains the execution owner; this plan does not authorize
commits, pushes, live AnkiConnect writes, publication, or destructive cleanup.

# Current-state revalidation

- `origin/main` still resolves to
  `0c1d1e7db37ba0f4da831315ef81aad878a2bafe`; the reviewed GitHub revision has
  not changed.
- The checked-out `main` is five commits behind `origin/main`. Execution must
  first choose the reviewed SHA as its base or revalidate all source evidence
  against the actual execution base.
- The worktree contains unrelated existing changes and artifacts, including
  `src/blur-exclude-words.txt`, `packages/score_answer_anki`, `.serena/`, and
  generated/runtime files. They remain outside scope and must not be staged,
  overwritten, or discarded.
- The reviewed source still contains the material mechanisms: document-wide
  WaveSurfer mutation scanning, uncancellable sticky-player RAF work, Mermaid
  runtime loading before empty-source filtering, repeated Mermaid text/geometry
  work, and unconditional legacy ClozeAnything 0.4 `innerHTML` assignment.
- Existing plans already exclude broad Mermaid caching changes, WaveSurfer
  eager/demand loading changes, and test parallelism without fresh evidence.
  This plan preserves those exclusions.

# Approved decisions

These are constraints already established by repository guidance or the
planning request:

- Preserve existing rendering, cloze replacement, input geometry, playback,
  cancellation, teardown, local/file-backed media, deployment, and test
  isolation behavior.
- Use canonical source files under `src/` and `packages/`; do not edit
  generated Anki media outputs as the source of truth.
- Reuse existing browser/runtime fixtures and Node contract tests. Add no
  dependency, telemetry service, cache framework, benchmark service, or
  parallel runner.
- Keep serial child-process test execution and WaveSurfer loading policy
  unchanged unless a separately approved, measured change establishes a need.
- Preserve unrelated worktree changes and stop before any live external write.

# Proposed scope

## Task 1: Narrow WaveSurfer observer work and stale frame effects

**Files:**

- `packages/wavesurfer_anki/src/_player.js`
- `tests/test-wavesurfer-lifecycle-contract.js`
- `tests/test-wavesurfer-reinit-contract.js` only if assertions need to move
  from implementation syntax to the preserved lifecycle contract

**Change boundary:**

- Inspect `MutationObserver` records before scanning the global registry. Run
  the existing `isConnected` cleanup sweep only when removed nodes could contain
  a registered waveform; retain ancestor removal and reparenting correctness.
- Guard the sticky-player sizing callback against a stale generation with
  `!isActive()`, or make the already-throttled frame cancellable at generation
  invalidation by the existing cleanup owner. A disconnected-container check
  may be additive, but cannot substitute for stale-generation protection. Use
  one mechanism, not both unless the existing cleanup contract requires it.
- Do not refactor the full deferred initializer, change waveform loading
  policy, change media ownership, or alter generation invalidation.

**Acceptance:**

- Unrelated DOM mutations no longer trigger a full registry scan.
- Removing a waveform or its ancestor still tears down the owned player.
- Reparenting a still-connected player does not trigger teardown.
- A resize/orientation frame queued before card replacement cannot write stale
  player height after the old generation is inactive.
- Existing playback, cancellation, cleanup, and no-player card-transition
  behavior remains unchanged.

## Task 2: Apply low-risk Mermaid work only

**Files:**

- `src/mermaidRenderer.js`
- `tests/test-mermaid-renderer-contract.js`
- `tests/test-mermaid-renderer-runtime.js`

**Change boundary:**

- Before loading the Mermaid runtime, discard blocks that are already rendered
  or whose extracted source is empty. Do not alter nonempty rendering order or
  runtime retry behavior.
- After one or more fallback replacements, move empty `text.messageText`
  cleanup out of the per-replacement fallback loop into one bounded cleanup
  point for that rendered container. Do not clean containers that used no
  fallback replacement. Preserve replacement order, marker fallback behavior,
  cloze input indices, answer order, SVG identity, and `foreignObject`
  handling.
- Measure the existing replacement and input-fitting paths with temporary
  instrumentation during verification. Only if the workload shows a material
  cost should a later change batch geometry reads/writes or build a text-node
  index; those broader refactors are not part of this plan.

**Acceptance:**

- Empty Mermaid blocks do not load the Mermaid runtime.
- Nonempty diagrams render with unchanged cloze text, answers, inputs, IDs,
  theme behavior, and geometry.
- Replacement cleanup runs once per rendered container that used fallback
  replacement rather than once per fallback replacement, and does not broaden
  cleanup to containers with no fallback replacement.
- No persistent instrumentation or cache is added.
- Performance evidence records measured, unavailable, or unmeasured results;
  source inspection alone must not claim a latency win.

## Task 3: Avoid unchanged legacy ClozeAnything 0.4 rewrites

**Files:**

- `packages/cloze_anything/_cloze_anything_0.4.js`
- `tests/test-cloze-anything-block-content.js`
- `tests/test-cloze-anything-marker-alias.js` if the harness needs shared
  regression coverage

**Change boundary:**

- Preserve the existing four marker syntaxes, front/back semantics, custom
  keep-regex fallback, block-content wrappers, aliases, and `show` class.
- Keep the original HTML string and skip the `innerHTML` assignment when the
  processed HTML is identical; still assign changed output.
- Do not replace the legacy runtime with a new text-node parser or delete 0.4.
  Current templates primarily use 0.5, but deployment configuration and tests
  still retain 0.4 compatibility, so usage removal requires a separate decision.

**Acceptance:**

- An unchanged legacy subtree retains its existing content and does not incur
  an unnecessary assignment.
- Changed front/back and block-content output remains byte-for-byte compatible
  with current expected markup.
- Focused tests compare exact output strings for representative changed front,
  back, and block-content cases, and count `innerHTML` writes for unchanged
  versus changed input using the existing harness.
- Alias and invalid custom-regex regressions continue to pass.
- No listener, input-state, or descendant-identity claim is made beyond what
  the focused harness can actually prove.

## Task 4: Update only affected verification contracts

**Files:** existing focused tests and the canonical test runner only when
required by the preceding changes.

**Change boundary:**

- Replace syntax-sensitive assertions only where the approved small fixes make
  them stale; prefer observable cleanup, rendering, and no-extra-work
  assertions.
- Do not redesign `tests/run-all-tests.js`, add bounded parallelism, or merge
  isolated suites.
- Keep generated/deployment parity checks in the existing repository workflow.

# Dependencies and sequencing

1. Revalidate the execution base and isolate unrelated worktree entries.
2. Update WaveSurfer lifecycle behavior and its focused contracts.
3. Update Mermaid filtering/cleanup and its runtime/contract coverage.
4. Update the legacy ClozeAnything no-op path and focused coverage.
5. Run focused checks, then the complete repository checks and `git diff
   --check`.
6. If profiling shows that geometry batching or a text-node index is needed,
   stop and propose a separate measured plan rather than expanding this scope.

# Verification requirements

Run at minimum:

- `node tests/test-wavesurfer-lifecycle-contract.js`
- `node tests/test-wavesurfer-reinit-contract.js`
- `node tests/test-mermaid-renderer-contract.js`
- `node tests/test-mermaid-renderer-runtime.js`
- `node tests/test-cloze-anything-block-content.js`
- `node tests/test-cloze-anything-marker-alias.js`
- `node tests/run-all-tests.js`
- `python -m unittest discover -s tests -p "test_*.py"`
- `git diff --check`

Also verify, using existing browser/runtime surfaces where available:

- WaveSurfer unrelated-mutation callbacks, registry scans, teardown on removal,
  reparenting, rapid card replacement, and stale sizing frames.
- Mermaid empty-source request count, nonempty render output, cloze/input
  mapping, answer order, SVG identity, and representative layout behavior.
- ClozeAnything unchanged versus changed `innerHTML` assignment behavior,
  front/back output, aliases, block content, and invalid custom regex fallback.

Record timing, callback/scan counts, request counts, and retained DOM evidence
as exploratory measurements with workload and environment. Do not invent a
universal performance threshold where the project has none.

# Material unresolved questions

- Which runtime/device workload should own the performance acceptance target
  for Mermaid and WaveSurfer if temporary measurements show a meaningful but
  environment-specific difference?
- Is `_cloze_anything_0.4.js` still required by any external or user-maintained
  card outside the checked-in templates? Until that inventory is resolved,
  retain the compatibility path.
- If the checked-out branch cannot safely incorporate the reviewed
  `origin/main` revision without disturbing local changes, which clean base or
  worktree should execution use? Do not resolve this by discarding local state.

# Explicitly deferred

- Full Mermaid text-node indexing or geometry read/write batching without
  workload evidence.
- WaveSurfer eager-versus-demand loading changes.
- Full WaveSurfer initializer redesign.
- Blob-loader policy changes and contract reconciliation.
- Broad test-runner parallelism or process consolidation.
- ContextHighlighter regex micro-optimization and pronunciation fragment
  fast-path; low expected impact for this change.
- Autoplay deduplication and Mermaid marker-fallback remapping; source review
  did not establish a defect.
- SVG caching, waveform deferral, and deletion of ClozeAnything 0.4.

# Completion boundary

The owner approved the corrected scope for execution. Completion requires
fresh focused and full-test evidence on the actual execution state; review
output alone is not completion evidence.
