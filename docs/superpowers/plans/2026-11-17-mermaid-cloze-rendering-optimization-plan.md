# Goal

Make Mermaid/ClozeAnything rendering correct and lower-overhead for reversed
cloze cards by removing the undefined input-fitting path, preserving occurrence
and answer identity when visible text repeats, avoiding duplicate render work,
and proving the behavior without changing existing card semantics.

# Outcomes

- HTML-label Mermaid inputs render without asynchronous `ReferenceError`
  failures, and SVG/HTML inputs retain their current sizing and containment
  behavior.
- Mermaid back-side cloze and submitted-answer replacements remain tied to the
  correct occurrence, role, input index, and answer styling even when visible
  answers repeat.
- Each render pass has one authoritative fitting owner, does not attach a
  redundant input keydown handler, and abandons expensive work when the card
  has been detached during asynchronous rendering.
- Regression coverage proves the actual reversed front/back template contract,
  duplicate-answer behavior, absence of browser errors, and Enter-key input
  behavior without fixed timing sleeps.
- Canonical source, deployed media, and the `T-F_Obsidian-v2` Anki model remain
  synchronized through the existing repository deployment workflow.

# Constraints / decisions

- Scope is limited to Mermaid replacement identity, Mermaid input fitting and
  lifecycle safety, related input initialization overhead, and regression
  coverage. Do not expand into cache frameworks, custom schedulers, broad SVG
  rewrites, WaveSurfer deduplication, or generalized template generation.
- Preserve the current shared `#cloze` ownership for reversed templates,
  ClozeAnything occurrence indexes, `data-cloze-input-id="{{nodeid}}"`,
  Enter-key submission/focus behavior, answer coloring, raw and processed
  cloze handling, HTML-label and SVG-label support, light/dark styling, and
  desktop/file-backed/AnkiDroid compatibility.
- Keep canonical ownership in `src/mermaidRenderer.js`, the existing
  `packages/cloze_anything/_cloze_anything_0.5.js` runtime, canonical
  `note_types/`, and tests. Do not edit `collection.media` or Anki model
  fields as source; derive them with the existing deployment and setup tools.
- Reuse ClozeAnything's existing delegated keydown and input-storage behavior.
  Add a per-input fallback only if a focused regression proves that an existing
  supported input path is not covered.
- Prefer deletion and existing platform/runtime behavior over new abstractions.
  Do not add persistent telemetry, a cache, a scheduler, a dependency, or a
  parallel test runner for this work.
- The plan grants no commit, push, merge, pull-request, or release authority.
  Existing unrelated dirty paths must remain untouched and unstaged.
- Plan basis is commit
  `e80f186a054313d936ac3f1d6e5e0d6e93919fba`; execution must revalidate the
  current Git revision and source before editing.

# Task graph

## Task A

**Objective:**

Make Mermaid back-side replacement identity unambiguous without changing the
visible cloze text or answer presentation.

**Scope:**

The Mermaid replacement pipeline and its existing cloze/input regression
boundary. Occurrence identity and answer role are the durable contract; the
implementation may choose the smallest representation that preserves that
contract.

**Dependencies:**

None.

**Durable sequencing:**

Establish the identity contract before consolidating traversal or fitting work,
so performance changes cannot conceal a wrong-node replacement.

**Constraints / decisions:**

Preserve the current `data-cloze-input-index` values and answer metadata. Do
not solve collisions by globally changing displayed Mermaid text or by adding
an external persistence layer.

**Acceptance:**

- Two Mermaid occurrences with the same visible answer remain distinct during
  back rendering.
- An answer entered into the wrong same-text occurrence retains incorrect-answer
  styling and the original input index instead of being consumed by another
  replacement.
- Existing single-occurrence, raw-cloze, processed-cloze, answer-color, and
  HTML/SVG rendering behavior remains unchanged.

**Verification:**

- Add or extend a focused runtime regression with duplicate visible answers in
  separate Mermaid nodes and distinct expected/input roles.
- Run the Mermaid contract/runtime tests and the reversed ClozeAnything runtime
  test on the current Git revision.

**Stop / escalation conditions:**

Stop if preserving occurrence identity requires changing persisted input keys,
the Anki note contract, or the existing shared `#cloze` ownership; return the
compatibility impact for an explicit decision.

## Task B

**Objective:**

Make Mermaid input rendering single-owner and safe across asynchronous card
transitions while preserving geometry and keyboard behavior.

**Scope:**

HTML/SVG input creation, post-render fitting, duplicate input event ownership,
and the async boundary around Mermaid rendering.

**Dependencies:**

Task A.

**Durable sequencing:**

After the identity regression is green, remove the undefined per-input fitting
callback and consolidate fitting behind the existing container-level pass.
Then remove redundant per-input keydown/storage work only where the existing
delegated ClozeAnything path proves sufficient. Add detached-card guards before
expensive post-`await` DOM work.

**Constraints / decisions:**

Keep one existing fitting strategy for each input type; do not introduce a
custom scheduler. Preserve SVG anchor positioning, foreignObject sizing,
cell-clamping, HTML-label fitting, Enter/Return/NumpadEnter behavior, and
answer reveal transitions.

**Acceptance:**

- No Mermaid input path calls an undefined function.
- A render pass performs fitting through one authoritative post-attachment
  owner, without duplicate per-input geometry work.
- Generated inputs do not perform duplicate storage or geometry work; retain the
  existing direct keydown fallback because the detached-input regression proves
  root delegation is insufficient after an input leaves `#cloze`.
- Input initialization reuses one render-pass storage snapshot or equivalent
  existing value map instead of rereading storage for every generated input.
- A card detached while Mermaid rendering is pending is not mutated by stale
  replacement or fitting work.
- Existing geometry, input focus progression, Enter-key submission, and answer
  rendering remain correct for HTML labels and SVG overlays.

**Verification:**

- Add focused runtime assertions for no `pageerror`, fitting ownership, input
  focus progression, and detached-card behavior where the existing browser
  fixture can observe them.
- Run the Mermaid renderer contract/runtime tests and all ClozeAnything input
  tests.
- Use source-level inspection only for claims that the fixture cannot measure;
  do not claim a production latency improvement without runtime evidence.

**Stop / escalation conditions:**

Stop if SVG-overlay inputs require a separate event or fitting path that cannot
be covered by the existing delegated/runtime ownership without changing public
card behavior.

## Task C

**Objective:**

Make the regression suite prove the real reversed-template contract and avoid
timing-dependent false positives.

**Scope:**

The existing reversed ClozeAnything runtime and template contract tests,
including actual front/back source assertions and browser error collection.

**Dependencies:**

Tasks A and B.

**Constraints / decisions:**

Extend existing tests instead of adding a new harness. Preserve the current
test isolation and serial runner behavior. Replace fixed sleeps with an
observable rendered-state condition; do not weaken timeouts or hide page errors.
Build the browser fixture from the canonical reversed templates
`note_types/TF/TF_reversed_clozeanything1_01_front.html`,
`note_types/TF/TF_reversed_clozeanything2_01_front.html`,
`note_types/TF/TF_reversed_clozeanything3_01_front.html`, and the shared
`note_types/TF/TF_reversed_clozeanything1_02_back.html`, applying deterministic
Anki field substitutions. Keep source assertions supplemental; do not use
synthetic markup as the only proof of template wiring.

**Acceptance:**

- Tests validate all three changed reversed front templates and the shared reversed
  back template for one input-enabled `#cloze` owner, both Q/A fields, and the
  `{{nodeid}}` input identity.
- The runtime fixture executes those three canonical fronts with the exact shared
  back template selected by `tools/note-type-config.json`; the unused
  `TF_reversed_clozeanything2_02_back.html` and
  `TF_reversed_clozeanything3_02_back.html` files are not treated as model
  ownership.
- Tests fail on browser `pageerror` and cover duplicate Mermaid token/answer
  cases.
- Tests wait for the expected rendered state rather than sleeping for a fixed
  duration.
- The complete repository test runner remains trustworthy and reports zero
  failures.

**Verification:**

- Run the focused reversed ClozeAnything, Mermaid renderer, template contract,
  and ClozeAnything input tests.
- Run `node tests/run-all-tests.js` and record the fresh result.

**Stop / escalation conditions:**

Stop if the real Anki template cannot be loaded into the existing fixture
without inventing a second template owner or a new browser harness.

## Task D

**Objective:**

Synchronize and verify the approved canonical changes in the live Anki model
only after source and test acceptance passes.

**Scope:**

The existing `mermaid` media deployment and `tf_obsidian_v2` AnkiConnect setup
workflow, followed by read-back verification.

**Dependencies:**

Task C.

**Constraints / decisions:**

Do not describe `tools/deploy-media.ps1 -Package mermaid` as Mermaid-only:
the existing command also copies all configured shared scripts, aliases, styles,
and data files. Run it only with that full blast radius explicitly accepted and
verify every file it actually writes. Do not run `tools/setup_note_types.py
tf_obsidian_v2` when no canonical template, style, or model-definition change
requires a model sync. If setup is required, treat it as a whole configured
model synchronization and verify the complete read-back. Do not edit unrelated
note types, cards, notes, or user media manually. If AnkiConnect or the target
collection is unavailable, report live verification incomplete; do not
downgrade source/test evidence into live success.

**Acceptance:**

- Every file written by the approved media command has a SHA-256 match with its
  canonical Git source; no unapproved configured file is silently treated as
  out of scope.
- AnkiConnect read-back shows the reversed templates and model styling match
  the canonical files, including the shared input-enabled `#cloze` boundary and
  consistent underline styling.
- No unrelated package or generated source is treated as canonical.

**Verification:**

- Run the existing `mermaid` deployment command and `tf_obsidian_v2` setup
  command only after Task C passes.
- Compare SHA-256 source/destination pairs for every deployed shared script.
- Read back `modelTemplates` and `modelStyling` through AnkiConnect and compare
  the relevant templates/styles with Git.
- Record any required Anki previewer restart or cache refresh as an operational
  follow-up, not as a source change.

**Stop / escalation conditions:**

Stop before mutation if the target model name, collection, or deployment
mapping does not resolve unambiguously to `T-F_Obsidian-v2` and User 1.

# Final verification

- Revalidate the current branch, commit, staged/unstaged/untracked state, and
  confirm unrelated dirty paths remain untouched.
- Run focused renderer, ClozeAnything, reversed-template, and regression tests,
  then `node tests/run-all-tests.js` on the final revision.
- Verify source-to-media hashes and AnkiConnect model read-back after deployment
  when the live runtime is available.
- Accept correctness only when duplicate-answer identity, no-pageerror behavior,
  HTML/SVG input geometry, Enter-key submission, and detached-card safety have
  fresh evidence. Report performance as source/test evidence unless a supported
  live WebView measurement is available.
- If any required runtime boundary is unavailable, return `incomplete` with the
  exact missing evidence instead of claiming completion.
