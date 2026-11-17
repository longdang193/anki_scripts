# Goal

Close the verified stability and evidence gaps in the optimization work while
preserving existing Anki rendering, playback, cancellation, and test-isolation
behavior.

# Outcomes

- Timed-out test children cannot leave supported-platform descendants running,
  and aggregate test execution remains bounded and trustworthy.
- Python test discovery is tied to the repository rather than the caller's
  working directory.
- Mermaid static-render reuse is either removed or retained only with measured
  justification and no duplicate SVG identity or reference failures.
- WaveSurfer loading policy is selected from fresh desktop/Android evidence,
  or the current eager policy remains explicitly accepted when evidence favors
  it.
- Performance and resource claims are recorded as measured, unavailable, or
  incomplete rather than inferred from contract tests.

# Constraints / decisions

- Approved scope is limited to test-runner process-tree and working-directory
  safety, Mermaid static-cache correctness/retention, and WaveSurfer loading
  measurement and policy selection.
- Preserve existing card rendering, Mermaid cloze replacement, answer styling,
  input fitting, geometry, theme/viewport behavior, WaveSurfer playback,
  generation cancellation, teardown, local/file-backed media, and serial test
  isolation.
- Use existing Node, Python, Playwright, Mermaid, WaveSurfer, deployment, and
  test surfaces. Do not add telemetry infrastructure, a benchmark service,
  process supervisor, cache framework, dependency, or parallel runner.
- Mermaid cache removal is preferred when measured reuse does not justify
  retained DOM. Do not add general SVG-ID rewriting unless a real-Mermaid
  regression proves it is required to preserve retained-cache behavior.
- Do not change eager versus demand WaveSurfer loading from source inspection
  alone. If the current eager policy wins the measured decision, keep it and
  record that result rather than refactoring for symmetry.
- Run source changes through canonical `src/`, `packages/`, `tests/`, and the
  existing deployment/synchronization path. Never edit generated outputs as
  the source of truth.
- Revalidate the current Git revision before execution. Existing unrelated
  worktree changes remain untouched and must not be staged, overwritten, or
  included.
- This plan grants no commit, push, merge, publication, deployment, or
  external-review authority. Native Codex remains the execution owner; Orca or
  delegated workers are not implied by this plan.

# Open decisions

- The owner must confirm the acceptable first-play readiness/latency threshold
  before approving a change from eager to demand loading.
- The cache decision remains evidence-led: remove the Mermaid cache unless
  measured reuse and retention benefit justify keeping it without SVG identity
  or reference regressions.
- If AnkiDroid or another required runtime is unavailable, the owner must
  decide whether to accept a correctness-only result or defer performance
  acceptance; desktop evidence must not stand in for missing device evidence.

# Task graph

## Task A

**Objective:**

Establish two independent, reproducible baselines and decision records: one
for WaveSurfer loading and one for Mermaid cache retention.

**Scope:**

Supported desktop and Android runtime surfaces when available, existing
WaveSurfer and Mermaid test/runtime paths, and a short durable measurement
record with separate WaveSurfer and Mermaid evidence tracks.

**Dependencies:**

None.

**Durable sequencing:**

Complete each evidence track before changing its corresponding policy. Missing
WaveSurfer/Android evidence must not block a supportable Mermaid decision, and
missing Mermaid-runtime evidence must not block test-runner or WaveSurfer work.

**Constraints / decisions:**

Use temporary measurement runs and existing tooling only. No permanent
telemetry or new benchmark service. Mark Android or other unavailable runtime
evidence as incomplete instead of extrapolating from desktop or source tests.

**Acceptance:**

- Evidence records no-play and first-play waveform load counts/bytes, first-play
  latency, card-flip p50/p95, cancellation behavior, and local/file-backed
  behavior where supported.
- Evidence records Mermaid cache reuse, retained DOM/heap trend, duplicate-ID
  or fragment-reference behavior, and representative render timing where the
  runtime permits.
- The Mermaid track states the threshold and rationale used to keep/remove the
  cache.
- The WaveSurfer track states the threshold and rationale used to keep/change
  eager loading.

**Verification:**

- Reproduce representative cards with no playback, first playback, rapid card
  transitions, local/file-backed media, repeated Mermaid diagrams, and many
  unique Mermaid diagrams.
- Separate correctness observations from latency, memory, and resource
  measurements.

**Stop / escalation conditions:**

Stop for an owner decision if first-render readiness requirements are unclear,
desktop and Android require incompatible shared policies, or the available
runtime cannot establish a trustworthy cache-retention decision.

## Task B

**Objective:**

Make the aggregate test runner process-safe, working-directory independent,
and single-settlement accurate.

**Scope:**

The shared child-process helper, central JavaScript/Python runner, and focused
runner contract tests.

**Dependencies:**

None.

**Durable sequencing:**

Preserve serial execution and existing per-child isolation while adding
cross-platform descendant cleanup and repository-root execution for Python
discovery.

**Constraints / decisions:**

POSIX children must have a terminable process-group boundary; Windows must
retain tree termination. All termination attempts remain bounded and report
failure rather than pretending cleanup succeeded. Spawn errors, normal exits,
timeouts, and forced-kill fallbacks must settle once.

**Acceptance:**

- A timed-out parent/grandchild fixture proves descendants are gone on each
  supported host path and the aggregate result is nonzero.
- Windows tree termination has a bounded execution path and a truthful failure
  result when cleanup cannot be confirmed.
- Running the central runner from the repository root and an unrelated working
  directory discovers the same repository-owned JavaScript and Python tests.
- Every committed `test-*.js` file still runs exactly once, Python discovery
  remains included, and ordinary pass/fail/spawn-error behavior is unchanged.

**Verification:**

- Run focused timeout, descendant-cleanup, spawn-error, and CWD-independence
  contracts on available platforms.
- Record each supported but unavailable host as incomplete and escalate it;
  do not claim cross-platform acceptance from one host's evidence.
- Run the complete JavaScript/Python aggregate runner and compare discovered,
  executed, passed, and failed counts.
- Confirm unrelated worktree changes remain unmodified and unstaged.

**Stop / escalation conditions:**

Stop if a supported host cannot provide bounded descendant cleanup, if required
host evidence is unavailable and the owner has not accepted an incomplete
cross-platform result, or if a platform-specific fallback would require a new
supervisor or weaken the aggregate exit contract.

## Task C

**Objective:**

Resolve Mermaid static-cache retention and SVG identity safety without changing
cloze, answer, geometry, theme, or cancellation semantics.

**Scope:**

Persistent static-render cache ownership and its existing runtime/contract
tests.

**Dependencies:**

Task A — Mermaid evidence track only.

**Durable sequencing:**

Use Task A evidence to choose removal or retention. Before retaining reuse,
prove repeated real-Mermaid diagrams do not create duplicate IDs or broken
fragment references when they coexist.

**Constraints / decisions:**

Prefer deletion when cache reuse is insignificant. If retention is justified,
keep the smallest finite bound selected from evidence and preserve theme,
viewport, and source distinctions. Do not introduce general SVG-ID rewriting
or broaden into a Mermaid rendering rewrite without a separate decision.

**Acceptance:**

- Unique diagrams cannot accumulate unbounded renderer-owned DOM.
- Repeated static diagrams remain visually and semantically correct, including
  SVG identity/reference behavior when the real runtime is available.
- Cloze-bearing diagrams continue to bypass unsafe static reuse.
- Existing light/dark, narrow/wide, cloze, answer-style, geometry, and
  cancellation tests remain green.

**Verification:**

- Run focused Mermaid contract and runtime tests.
- Exercise repeated diagrams and 100–200 unique diagrams in one persistent
  page when available; record cache size/removal, retained DOM/heap trend, and
  visual equivalence.
- If real-Mermaid evidence is unavailable, leave the cache decision incomplete
  rather than claiming the clone path is safe.

**Stop / escalation conditions:**

Stop if preserving cache reuse requires changing SVG identity, cloze ownership,
or geometry semantics beyond the approved scope.

## Task D

**Objective:**

Select and document one evidence-backed WaveSurfer loading policy without
  regressing playback or media compatibility.

**Scope:**

WaveSurfer initialization and first-play loading, focused policy contracts,
rapid-transition cancellation, and supported desktop/file-backed/Android
behavior.

**Dependencies:**

Task A — WaveSurfer evidence track only.

**Durable sequencing:**

Keep the current eager policy while evidence is pending. Change to demand
  loading only when the measured no-play resource savings outweigh any first-
  play latency or readiness regression.

**Constraints / decisions:**

Retain one loading owner, existing play-time fallback, generation cancellation,
  teardown, local/file-backed behavior, and first-render requirements. Do not
  rename contracts or restructure lifecycle code merely to match terminology.

**Acceptance:**

- If eager loading is retained, the selected policy is recorded with baseline
  measurements and the decision rationale. If policy changes, record both
  baseline and post-change measurements. Mark the result incomplete where
  required runtime evidence is unavailable.
- No-play media work, first-play latency, card-flip p50/p95, cancellation,
  and file-backed behavior meet the recorded decision threshold.
- Existing playback and focused WaveSurfer tests remain green.

**Verification:**

- Run focused WaveSurfer lifecycle, mobile, source, timestamp, and policy
  contracts.
- Re-run the representative runtime scenarios from Task A on each available
  target surface.
- Do not treat source-level assertions as proof of latency or memory benefit.

**Stop / escalation conditions:**

Stop for an owner decision if the required first-play readiness threshold is
  missing or if desktop and Android measurements select incompatible policies.

# Final verification

- Revalidate the current Git revision and preserve all unrelated local changes.
- Run focused runner, Mermaid, and WaveSurfer checks, then the complete
  JavaScript/Python aggregate suite.
- Verify every timeout and CWD acceptance condition with fresh evidence.
- Verify generated/deployed surfaces through the existing canonical workflow if
  source changes require derived outputs.
- Record measured latency/resource outcomes separately from correctness tests,
  and mark unavailable Android or hardware evidence incomplete.
- Accept only when each approved outcome has fresh evidence on the current
  revision; otherwise return the specific incomplete condition for owner
  decision.

# Execution record

- Revision: `ebb80cf8c137ac5f1887ad1480c9af14cc77dd63`.
- Task B completed on Windows: the timeout fixture covers parent/grandchild
  cleanup, POSIX process groups are terminated together, Windows tree-kill is
  bounded, Python discovery uses the repository root, and settlement remains
  single-shot. Cross-platform host evidence is incomplete because no supported
  non-Windows host was available in this execution.
- Task C completed: the static Mermaid DOM cache was removed rather than
  retained. Real-Mermaid repeated-diagram coverage proves unique SVG IDs, and
  the focused runtime/contract tests pass without changing cloze, geometry,
  theme, or cancellation ownership.
- Task D remains correctness-only and intentionally keeps the existing eager
  WaveSurfer policy. No Android runtime or measured latency/resource harness
  was available, so no demand-loading claim is made and performance acceptance
  remains incomplete pending owner-provided first-play thresholds and device
  evidence.
- Fresh verification: focused runner and Mermaid tests pass; the complete
  aggregate suite passes with 44 JavaScript/Python test entries and 0 errors;
  `git diff --check` passes.
- Deployment verification: `tools/deploy-media.ps1 mermaid` copied the changed
  Mermaid and shared scripts to the requested Anki `collection.media`; source
  and destination SHA-256 hashes match for the deployed files.
- Post-review remediation: the independent review's two findings were fixed by
  checking lingering POSIX process groups after parent close and by running
  every JavaScript child from `rootDir`; the contract now exercises both the
  exited-parent cleanup case and the complete aggregate runner from an
  unrelated CWD.
