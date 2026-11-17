# Goal

Reduce unnecessary media work and retained renderer state, and make the test
runner complete and failure-safe, while preserving existing Anki card behavior
across desktop, file-backed pages, and AnkiDroid.

# Outcomes

- WaveSurfer has one explicit loading policy, and its implementation contracts
  agree with that policy instead of simultaneously asserting eager first-render
  loading and demand loading.
- Mermaid rendering either removes its persistent render cache or bounds it so
  unique diagrams cannot retain unbounded cloned SVG DOM in a long-lived
  WebView.
- The central test runner executes every committed JavaScript test exactly once
  (or records an explicit, justified exclusion), terminates hung child tests,
  and reports each child failure once.
- Existing playback, cancellation, card-transition, Mermaid cloze/answer
  rendering, geometry, keyboard, deployment, and test-isolation behavior remain
  intact.
- Fresh source, test, and runtime evidence distinguishes correctness from
  measured latency, memory, and operational improvements.

# Constraints / decisions

- Scope is limited to waveform-loading policy, Mermaid cache retention, and
  test-runner completeness/failure handling. Mermaid DOM traversal, global
  MutationObserver scope, dead utility removal, repeated template generation,
  SVG-ID changes, and bounded test parallelism remain measurement-only or
  explicitly excluded follow-ups.
- The implementation must first establish a fresh baseline for waveform and
  Mermaid behavior. Do not change eager versus demand loading based only on
  source inspection; select the policy from measured evidence and the required
  first-render behavior.
- Preserve local/file-backed and Android compatibility, generation-based
  cancellation, WaveSurfer teardown, first-render geometry requirements, and
  all existing Mermaid cloze-index, answer-color, input, and layout semantics.
- Keep canonical ownership in `src/`, `packages/`, `tests/`, and existing
  deployment configuration. Do not edit generated/minified deployment outputs
  directly; use the repository's existing deployment and synchronization
  path when derived artifacts must change.
- Prefer deletion, existing platform/library behavior, and small local changes.
  Do not add a new cache framework, benchmark service, configuration matrix,
  dependency, or concurrency layer.
- Existing unrelated worktree changes are outside this plan and must not be
  overwritten, staged, or folded into implementation work. This plan grants no
  commit, push, merge, or publication authority.
- The plan was revalidated against commit
  `64bec9354546604fc98855476d39275f75ebb89d`, including the intervening
  Mermaid cloze-feedback geometry fix; execution must still revalidate the
  current Git revision and source before editing.

# Task graph

## Task A

**Objective:**

Establish the decision evidence and acceptance baselines for waveform loading
and Mermaid cache retention.

**Scope:**

Measure current card-flip and first-play behavior, waveform requests/bytes,
peak media or heap retention, Mermaid render-cache reuse, retained DOM, and
representative renderer timing on supported desktop and Android environments
when available.

**Dependencies:**

None.

**Durable sequencing:**

Complete the baseline before choosing whether waveform loading remains eager or
becomes genuinely demand-driven, and before deciding whether the Mermaid cache
should be retained.

**Constraints / decisions:**

Use existing tests and runtime surfaces; do not introduce permanent telemetry or
benchmark infrastructure. If a required runtime is unavailable, preserve the
current behavior and return an incomplete result rather than claiming a
performance improvement.

**Acceptance:**

Fresh evidence records the current behavior and gives an explicit decision
threshold for waveform first-play latency, card-flip p95, media work, and
long-session Mermaid retention. The executor records which policy is selected
and why in the implementation handoff or change description.

**Verification:**

- Reproduce baseline behavior with no playback, first playback, rapid card
  transitions, local/file-backed media, and representative Mermaid diagrams.
- Capture both correctness outcomes and measurements; do not treat source-level
  contract tests as proof of resource usage.

**Stop / escalation conditions:**

Stop for an owner decision if product requirements do not establish whether a
waveform must be ready before user interaction, or if desktop and Android
measurements require incompatible policies that cannot be represented by the
existing shared path.

## Task B

**Objective:**

Reconcile WaveSurfer media loading with one measured, explicit policy and align
the contract tests to that policy.

**Scope:**

WaveSurfer initialization, first-play loading, local/file-backed fallback,
rapid-transition cancellation, and the focused waveform contract tests.

**Dependencies:**

Task A.

**Durable sequencing:**

Preserve the current cancellation and stale-generation guards while changing
only the loading decision. Update tests in the same change as the policy so no
contradictory contract remains.

**Constraints / decisions:**

Do not add a public configuration option unless the baseline proves that two
durable product modes are required. If eager loading remains the measured
choice, remove misleading demand-load assertions rather than adding a second
path. If demand loading wins, preserve first-play behavior and local/file-backed
compatibility explicitly. Treat eager media decode as a policy assertion, not
as an unconditional first-render invariant: the invariant is first-render
layout/geometry and the required first-play behavior. Task A must decide which
policy is required before Task B changes code. If eager readiness is a product
requirement, remove demand loading as a candidate and align the demand-load
test; if demand loading is selected, replace the eager assertion with a
first-render geometry/no-duplicate-decode contract and retain the play-before-
decode contract.

**Acceptance:**

- One loading policy is observable in source and tests.
- The first-render contract and demand-load contract agree with the selected
  policy; neither test may continue asserting the opposite media-loading
  behavior.
- No unnecessary duplicate waveform request/decode occurs for the chosen policy.
- Playback, seeking, pause marks, first-play behavior, rapid card flips,
  cancellation, and Android/file-backed loading remain correct.
- Measured card-flip and first-play results meet the Task A decision threshold;
  otherwise the task is not accepted.

**Verification:**

- Run the focused WaveSurfer contract and lifecycle tests.
- Exercise no-play, first-play, rapid-flip, hidden/delayed-layout, and
  local/file-backed cases.
- Compare bytes, load count, first-play latency, card-flip p50/p95, and peak
  media/heap retention against the Task A baseline.

**Stop / escalation conditions:**

Stop if changing the policy breaks the required first-render waveform contract,
local/file-backed media, or cancellation semantics and the conflict cannot be
resolved without a new product decision.

## Task C

**Objective:**

Prevent unbounded Mermaid renderer retention while preserving visual and cloze
semantics.

**Scope:**

The persistent Mermaid render-cache ownership and its existing runtime and
contract tests. The cache may be removed if measured reuse is insignificant;
otherwise it must have a small bounded retention policy.

**Dependencies:**

Task A.

**Durable sequencing:**

Choose removal versus bounded retention from measured hit rate and retained-DOM
evidence before changing cache behavior. Keep cache-key distinctions for theme,
viewport class, and source text when retention is kept.

**Constraints / decisions:**

Do not broaden this task into a Mermaid rendering rewrite. Preserve raw and
processed clozes, answer styling, input anchors, SVG/foreignObject handling,
geometry fitting, and render cancellation/error behavior.

**Acceptance:**

- Long-lived renderer state cannot retain unique diagrams without a recorded
  finite bound selected from the baseline, or the cache is removed.
- Repeated static diagrams still render correctly when cache reuse is retained.
- The existing Mermaid runtime regression durably asserts cache removal or the
  selected finite bound after many unique static diagrams; when caching is
  retained, it also proves a repeated static diagram takes the cache-hit path.
- Cloze-bearing diagrams continue to bypass unsafe static caching behavior.
- Retention, rendering, and answer-style behavior remain correct across light,
  dark, narrow, and wide cases.

**Verification:**

- Run existing Mermaid contract and runtime tests.
- Render repeated and 100–200 unique diagrams in one persistent page when the
  runtime is available; verify cache bound/removal, retained DOM/heap trend,
  and visual/cloze equivalence.
- Treat SVG-ID collision checks as a separate regression only if a reproducible
  fixture demonstrates the problem; do not add speculative ID rewriting.

**Stop / escalation conditions:**

Stop if the only way to bound retention changes Mermaid output identity,
cloze ownership, or geometry semantics without a separate design decision.

## Task D

**Objective:**

Make the central test runner complete, bounded, and accurate without removing
intentional process isolation.

**Scope:**

JavaScript test discovery/manifest ownership, child-process timeout and
termination behavior, failure settlement, and the existing Python discovery
step.

**Dependencies:**

None.

**Durable sequencing:**

Ensure every committed `test-*.js` file is included exactly once or is covered
by a documented, justified exclusion before changing execution behavior.

**Constraints / decisions:**

Keep serial execution and isolated child processes by default. Bounded
parallelism is explicitly out of scope until a separate benchmark proves that
its operational benefit outweighs added ordering and resource risk. The same
bounded timeout, termination, and single-settlement contract applies to every
spawned child, including Python unittest discovery; if Python requires a
different timeout or termination mechanism, document and test that policy
explicitly rather than leaving it implicit.

**Acceptance:**

- The runner discovers and executes every committed JavaScript test exactly
  once, or declares explicit exclusions with a durable reason; the current
  baseline is 42 tests before adding this runner regression.
- A hung child terminates within a bounded interval and causes a nonzero result.
- A child spawn failure is counted once, not once per process event.
- JavaScript children and Python unittest discovery both obey the timeout,
  termination, and settle-once behavior.
- Python unittest discovery remains part of the aggregate result and the final
  exit status remains trustworthy.

**Verification:**

- Run the complete test runner and compare discovered versus executed tests.
- Use controlled failure fixtures or an equivalent isolated harness to verify
  timeout, termination, spawn-error settlement, and nonzero exit behavior.
- Confirm existing runtime/browser tests retain their required isolation.

**Stop / escalation conditions:**

Stop if any committed test requires an environment-specific exclusion that is
not documented by its owning test contract, or if timeout cleanup cannot avoid
leaving child processes behind on a supported host.

# Final verification

- Revalidate current Git state and confirm unrelated worktree changes remain
  untouched.
- Run focused WaveSurfer, Mermaid, and test-runner checks, then the complete
  JavaScript/Python test runner.
- Re-run the baseline scenarios from Task A and compare correctness, card-flip
  p50/p95, first-play latency, media bytes/load count, retained DOM/heap, and
  test-run wall time.
- Verify generated/deployed surfaces through the existing repository workflow;
  do not accept direct edits to generated outputs as canonical proof.
- Accept only when every outcome above has fresh evidence on the current Git
  revision. If live AnkiDroid or another required runtime is unavailable,
  report the performance portion incomplete rather than inferring it from
  source tests.
