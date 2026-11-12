---
layer: change
artifact_type: plan
contract_version: "1"
status: completed
template_id: implementation-plan
name: mermaid-cloze-geometry-safety
targets:
  - src/mermaidRenderer.js
  - tests/test-mermaid-renderer-runtime.js
  - tools/deploy-media.ps1
---

# Goal

Make Mermaid use the visible cloze content, or a syntax-safe representation with the same rendered width, before layout; apply highlighting after render without changing label geometry or clipping text; and preserve ownership when raw and processed cloze forms coexist.

## Implementation Outcomes

### Syntax-safe layout input

`src/mermaidRenderer.js` normalizes raw and processed back-side clozes into one Mermaid source path. Grammar-significant cloze characters are encoded with Mermaid-supported entity forms (or an equivalent syntax-safe representation) while the rendered label still displays the original text and measured width. The source token and rendered replacement token are tracked separately when encoding changes their serialized form.

### Stable post-render highlighting

Back-side highlighting keeps partial clozes inline and leaves Mermaid's wrapping behavior intact. Full-label clozes may be centered within the existing label container, but no highlight span is promoted to a block or forced to nowrap when it is only a substring. Rendered marks remain inside their `foreignObject` or SVG label bounds.

### Ownership and regression proof

Raw and `.current-cloze` forms are normalized compositionally with explicit ownership. Focused browser-runtime tests cover Mermaid metacharacters, mixed raw/processed clozes, repeated text in unowned labels, partial labels, long text, and pre/post geometry. The deployed `_mermaidRenderer_v2.js` is refreshed from the canonical source and its digest is recorded.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `git-tracked`
- Required skills: `skill-systematic-debugging`, `skill-test-driven-development`, `skill-verification-before-completion`
- Isolation: `current workspace`
- Commit policy: `no commits during execution`
- Preauthorized local actions: inspect source/tests, edit `src/mermaidRenderer.js` and `tests/test-mermaid-renderer-runtime.js`, run focused/full tests, run the configured local media deployment, and inspect generated hashes
- User-approval actions: push, merge, external Anki writes, live AnkiConnect/WebView validation, and destructive cleanup
- Parallel ownership: `none`
- Sequential fallback: `Task 1` normalization and ownership must finish before `Task 2` highlight styling; `Task 3` owns all regression and deployment proof after both implementation tasks

## Coordination State

- Coordination owner: `single lead controller`
- Coordination schema: `2`
- Branch: `codex/tf-mobile-platform-order-fix`
- Base commit: `dc48f7049e97b0c431749580ed35240b9a1d1db1`
- Expected workspace: `renderer and focused tests modified; generated test caches pending cleanup; plan evidence pending final verification`
- Next action: `run final verification, reconcile evidence, and publish the implementation commit`
- Blockers: `none`

| Task | State | Workspace | Executor | Depends On | Required Proof | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Task 1 | `completed` | current | `none (lead controller)` | none | mixed normalization and syntax-safety runtime assertions | `node tests/test-mermaid-renderer-runtime.js` passed |
| Task 2 | `completed` | current | `none (lead controller)` | Task 1 | partial-label geometry and overflow assertions | `node tests/test-mermaid-renderer-runtime.js` passed |
| Task 3 | `completed` | current | `none (lead controller)` | Tasks 1-2 | full test suite, deployment digest, clean diff | `35/35` suites passed; source/deployed SHA-256 matched `A66146FE0925F072930AAE3AC6367D819E9A67970586BCE7A34E96B409A48E08` |

## Task Breakdown

### Task 1: Normalize raw and processed clozes through one ownership-aware source path

**Purpose:**
- Prevent Mermaid grammar from interpreting cloze content as diagram syntax and prevent mixed representations from losing highlighting ownership.

**Task Function:**
- Reconcile Mermaid source normalization and replacement ownership.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: bounded source/test change with known symbols and no external dependency.

**Specification Coverage:**
- Use actual visible cloze text or a syntax-safe equivalent-width representation before Mermaid layout.
- Preserve raw-marker ownership and `.current-cloze` ownership when both forms occur in one code block.

**Required Skills:**
- `skill-systematic-debugging`, `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `src/mermaidRenderer.js:normalizeRawClozes`, `src/mermaidRenderer.js:normalizeProcessedClozes`, `src/mermaidRenderer.js:getMermaidSource`
- Modify: `src/mermaidRenderer.js:normalizeRawClozes`, `src/mermaidRenderer.js:normalizeProcessedClozes`, `src/mermaidRenderer.js:getMermaidSource`
- Verify: `tests/test-mermaid-renderer-runtime.js`

**Dependencies:**
- Base commit `dc48f7049e97b0c431749580ed35240b9a1d1db1`; the current defect evidence is the direct raw-path branch in `getMermaidSource()` and the `clozeReplacements.length === 0` fallback gate.

**Authority:**
- Preauthorized local actions: edit the named renderer functions and add focused runtime fixtures/assertions in the named test file.
- Stop for: a required change outside the named renderer/test files, a Mermaid-version compatibility decision not provable by the local runtime, or any external write.

**Steps:**
- [x] Step 1: Add failing real-runtime fixtures containing `]`, `[`, `|`, quotes, ampersands, angle brackets, and statement delimiters inside owned raw and processed cloze text; assert the diagram still renders with the original visible text.
- [x] Step 2: Add a syntax-safe encoding helper or equivalent-width safe representation that keeps Mermaid parsing delimiters outside the cloze payload, and keep separate source-serialization and rendered-text replacement values when encoding is used.
- [x] Step 3: Compose processed normalization first with raw normalization over its resulting source, concatenate replacement records without duplicate ownership, and remove the global fallback behavior that suppresses or over-highlights processed clozes in mixed blocks.
- [x] Step 4: Add a mixed raw/processed fixture with different cloze indices and repeated ordinary text; assert only owned occurrences receive `.anki-mermaid-cloze-text`.

**Verification:**
- [x] `node tests/test-mermaid-renderer-runtime.js`
- Expected: syntax-sensitive raw and processed diagrams render, visible cloze text is preserved, and mixed ownership assertions pass.

**Exit Criteria:**
- One normalization pipeline handles raw and processed forms; Mermaid never receives unescaped cloze grammar; mixed ownership is explicit and tested.

### Task 2: Preserve Mermaid label geometry during highlighting

**Purpose:**
- Prevent post-render CSS from changing line layout, increasing label height, or clipping long cloze text.

**Task Function:**
- Constrain highlighting to the geometry Mermaid already computed.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: focused DOM/CSS behavior in one renderer and one runtime test file.

**Specification Coverage:**
- Highlight after layout without changing computed geometry.
- Keep partial labels inline, center only full-label marks, and avoid clipping/wrap regressions.

**Required Skills:**
- `skill-systematic-debugging`, `skill-test-driven-development`

**Files And Symbols:**
- Inspect: `src/mermaidRenderer.js:setHighlightStyle`, `src/mermaidRenderer.js:centerClozeLabel`, `src/mermaidRenderer.js:highlightTextInLabel`, `src/mermaidRenderer.js:replaceTextTokens`
- Modify: `src/mermaidRenderer.js:setHighlightStyle`, `src/mermaidRenderer.js:centerClozeLabel`, `src/mermaidRenderer.js:highlightTextInLabel`, `src/mermaidRenderer.js:replaceTextTokens`
- Verify: `tests/test-mermaid-renderer-runtime.js`

**Dependencies:**
- Task 1 replacement records must distinguish full-label and partial-label ownership before styling is changed.

**Authority:**
- Preauthorized local actions: edit the named renderer styling/label functions and add focused browser-runtime assertions.
- Stop for: a required card-template change, a change to Mermaid runtime assets, or a need for live Anki validation before source behavior is proven.

**Steps:**
- [x] Step 1: Add a failing partial-label fixture with prefix and suffix text plus a long cloze phrase; capture baseline plain-label dimensions and final `foreignObject`/SVG label dimensions.
- [x] Step 2: Make partial marks remain inline with inherited wrapping, and apply full-width centering only when the mark is the complete label content; do not force `white-space: nowrap` on wrapped partial labels.
- [x] Step 3: Assert final mark `scrollWidth`/`scrollHeight` do not exceed their label container, and assert node/foreignObject width and height remain equivalent to the matching unclozed diagram within the existing one-pixel tolerance.
- [x] Step 4: Retain the existing whole-label subgraph centering behavior and prove it separately so the geometry fix does not regress cluster labels.

**Verification:**
- [x] `node tests/test-mermaid-renderer-runtime.js`
- Expected: partial labels remain inline, long text is not clipped, full-label subgraphs remain centered, and geometry assertions pass.

**Exit Criteria:**
- Highlighting changes color/decoration only for partial labels; any centering change is confined to the already-sized label container and all overflow assertions pass.

### Task 3: Run repository proof and refresh the Anki media deployment

**Purpose:**
- Prove the combined change across existing contracts and refresh the deployed renderer from the canonical source.

**Task Function:**
- Complete regression, deployment, and release-readiness verification.

**Template Profile:**
- Controller-selected: `none (lead controller)`
- Selection basis: deterministic repository checks and the existing deployment script.

**Specification Coverage:**
- Behavioral changes have focused regression proof and the renderer is redeployed before runtime acceptance.

**Required Skills:**
- `skill-test-driven-development`, `skill-verification-before-completion`

**Files And Symbols:**
- Inspect: `tests/run-all-tests.js`, `tools/deploy-media.ps1`, `tools/deploy-config.json`
- Modify: generated Anki media only through `tools/deploy-media.ps1`; do not edit generated files directly
- Verify: `src/mermaidRenderer.js`, `tests/test-mermaid-renderer-runtime.js`, deployed `_mermaidRenderer_v2.js`

**Dependencies:**
- Tasks 1 and 2 pass their focused runtime tests.

**Authority:**
- Preauthorized local actions: run repository tests, run `tools/deploy-media.ps1`, hash the configured deployed renderer, and inspect Git status/diff.
- Stop for: missing Anki media directory, AnkiConnect/WebView access requirement, deployment target mismatch, or any external publication action.

**Steps:**
- [x] Step 1: Run `node tests/run-all-tests.js` and retain the complete pass/fail output.
- [x] Step 2: Run `git diff --check` and verify the source tree contains only the intended renderer, test, plan, and generated deployment changes.
- [x] Step 3: Deploy with `powershell -ExecutionPolicy Bypass -File tools/deploy-media.ps1 all` and verify the configured media copy of `_mermaidRenderer_v2.js` has the same SHA-256 as `src/mermaidRenderer.js`.
- [x] Step 4: Live AnkiConnect/WebView validation was not run; source/runtime tests and filesystem deployment verification are the recorded evidence for this execution.

**Verification:**
- [x] `node tests/run-all-tests.js`
- [x] `git diff --check`
- [x] `Get-FileHash src/mermaidRenderer.js -Algorithm SHA256` and `Get-FileHash "$env:USERPROFILE\AppData\Roaming\Anki2\User 1\collection.media\_mermaidRenderer_v2.js" -Algorithm SHA256`
- Expected: all tests pass, diff check passes, source/deployed hashes match, and any live validation result is explicitly recorded.

**Exit Criteria:**
- Repository proof is fresh, deployment is synchronized, no unverified behavior is claimed, and the implementation is ready for commit/publication review.

## Verification

- `node tests/run-all-tests.js`
- `git diff --check`
- `Get-FileHash src/mermaidRenderer.js -Algorithm SHA256`
- `Get-FileHash "$env:USERPROFILE\AppData\Roaming\Anki2\User 1\collection.media\_mermaidRenderer_v2.js" -Algorithm SHA256`

## Completion Criteria

The plan is ready for completion verification when:

1. syntax-safe raw and processed normalization is implemented and owned occurrences are preserved in mixed blocks
2. partial and long highlighted labels preserve Mermaid geometry and do not clip
3. whole-label centering remains covered
4. focused runtime and full repository tests pass
5. the local media renderer matches the canonical source digest
6. any unavailable live Anki validation or external publication step is recorded explicitly

The plan remains `proposed` until implementation is approved and executed; it must not be marked `completed` without fresh verification evidence.
