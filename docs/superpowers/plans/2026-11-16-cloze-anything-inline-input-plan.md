---
layer: change
artifact_type: plan
contract_version: "1"
status: active
template_id: implementation-plan
name: cloze-anything-inline-input-tf1-pilot
targets:
  - packages/cloze_anything/_cloze_anything_0.5.js
  - note_types/TF/TF_clozeanything1_01_front.html
  - note_types/TF/TF_clozeanything1_02_back.html
  - tests/test-cloze-anything-profile.js
  - tests/test-tf-cloze-runtime-contract.js
  - tests
  - tools/deploy-config.json
---

# Goal

Add an opt-in inline fill-in-the-blank mode to the normal TF1 ClozeAnything card so users can type answers into cloze blanks, persist them across the real Anki front-to-back transition, and see the expected answers on the back without changing existing reveal-mode behavior or scorer ownership.

# Outcomes

- Normal TF1 cards can opt into inline inputs while non-opt-in cards retain the current ClozeAnything reveal interaction.
- Each active cloze occurrence renders as an accessible inline text input without being nested inside the existing reveal-button wrapper.
- Typed values survive the host answer transition, restore on the actual Anki answer side, and are isolated by a stable note/card/review identity.
- The back side displays Q-derived expected answers while preserving the independent A field and TF TRUE/FALSE coloring.
- Input mode supports native keyboard navigation, focused-first behavior, Enter-to-next-input, final-input answer transition, IME composition safety, and graceful storage/bridge failure.
- The pilot remains self-assessed: it does not integrate with native `typeans`, mutate note fields, copy Orca’s runtime, or add live correctness/diff coloring.
- Source, templates, tests, and deployment mapping remain SSOT-consistent; no new deployment asset is required unless implementation evidence proves the existing mapping insufficient.

# Constraints / decisions

- Scope is a TF1 normal-template pilot only: `TF_clozeanything1_01_front.html` and `TF_clozeanything1_02_back.html`. Do not enable reversed, side-Q, TF2, or TF3 templates in this plan.
- Input mode is opt-in through a declarative template signal such as `data-cloze-input="true"`; the exact attribute name may change only if the same explicit opt-in contract remains.
- Existing reveal mode is the compatibility baseline. Non-opt-in cards must keep click/Enter/Space reveal behavior and current answer fallback behavior.
- Do not place an input inside `.cloze-anything-unit` when that element retains `role="button"`, reveal handlers, or reveal semantics. Input mode must use a separate interactive element and must not full-root-rerender on each keystroke.
- TF1 front expected answers come from `Q`; the independent TF answer remains `A`. Do not generalize the mapping to every TF template. Existing mappings for Q_cloze2, Q_cloze3, reversed, and side-Q templates are out of scope.
- The back must receive explicit Q-derived expected-occurrence data or an equivalent source boundary. The back `#cloze` currently contains `A`, so local rendering of Q on the front is not proof that the real answer side is correct.
- `{{Card}}` may continue to identify the cloze number, but it is not an acceptable storage key by itself. Use an existing stable project-approved note/card/review identity or stop for an explicit decision; do not silently invent a collision-prone fallback.
- Typed answers are transient UI state only. Do not mutate Anki note fields, use native `{{type:...}}` as the primary mechanism, or overwrite `id="typeans"`.
- Keep inline expected-answer UI outside `#boolContainer`, or explicitly revise the TF color ownership contract with matching tests. The existing color script reads whole `#boolContainer.textContent` and owns only exact TRUE/FALSE coloring.
- Preserve all four recognized marker forms or explicitly limit the pilot and test the supported subset. The current renderer captures only the first three variants even though `parseClozeOccurrences` recognizes four.
- Reuse the existing answer bridge (`showAnswer`, `pycmd('ans')`, and mobile fallback) and existing deployment mapping. Do not copy Orca’s inline runtime bundle or add speculative infrastructure.
- The first scope intentionally defers character-level diffing, correctness coloring, answer grading, and automatic model-wide enablement.
- Native Codex/Orca runtime IDs, worker state, browser profiles, heartbeats, and temporary review artifacts are not plan state.

# Task graph

## Task A — Freeze the TF1 input contract and resolve durable identity

**Objective:**

Turn the approved pilot behavior into executable boundaries before runtime edits begin, including the stable storage identity and the Q-to-back expected-answer transport.

**Scope:**

Normal TF1 front/back template ownership, ClozeAnything input-mode contract, answer-transition boundary, transient storage lifecycle, and the existing TF answer-color owner.

**Dependencies:**

None.

**Durable sequencing:**

Resolve identity and back-side expected-answer transport before choosing runtime state shape or changing templates. Do not begin implementation with a placeholder key or inferred back-side source.

**Constraints / decisions:**

- The identity must distinguish at least note/card/review instances sufficiently to prevent stale answers from appearing on another card, while remaining available to the card webview without note-field mutation.
- Define save-before-transition, restore-on-back, cleanup-after-answer/abandonment, card isolation, stale-state handling, and storage-unavailable behavior.
- Define how expected Q occurrences and occurrence indices reach the answer side independently of A.
- Keep the input mode opt-in and limited to TF1 normal until the contract has separate evidence for other mappings.

**Acceptance:**

- The implementation contract names the chosen stable identity source and its collision/cleanup behavior.
- The contract names the back-side Q expected-answer source and occurrence-index mapping.
- The contract explicitly preserves reveal mode, `#boolContainer` ownership, scorer isolation, and all listed non-goals.

**Verification:**

- Re-check current templates, note-type configuration, runtime bridge, and scorer boundary against the chosen contract.
- Record a stop decision if no stable identity is available without changing the note schema or if the host cannot expose the required back-side metadata.

**Stop / escalation conditions:**

- Stop for user/project-owner decision if identity requires a new note field, persistent external storage, or a model-wide schema migration.
- Stop if the answer bridge cannot prove a real Anki answer-side transition on either supported host; do not replace it with local Q rendering.
- Stop if the proposed transport would mix Q-derived expected answers into `A` or change TF answer-color ownership implicitly.

## Task B — Implement the opt-in inline-input runtime

**Objective:**

Extend the canonical ClozeAnything 0.5 runtime with the smallest input-mode controller that renders, updates, saves, restores, and submits TF1 cloze answers without disturbing reveal mode.

**Scope:**

The shared ClozeAnything runtime’s parser/tokenization, input renderer, event handling, transient storage boundary, answer bridge, and back-side restoration path.

**Dependencies:**

Task A complete.

**Durable sequencing:**

Keep input mode as a separate branch from reveal mode. Establish occurrence identity and storage lifecycle before adding keyboard submission. Save all input state before invoking the host answer bridge, and invoke exactly one transition attempt per submission event.

**Constraints / decisions:**

- Use the existing parser/profile architecture and browser primitives; do not introduce a new runtime bundle or dependency.
- Use accessible inline `<input>` controls with stable occurrence metadata, labels/associations, and native Tab/Shift+Tab behavior.
- Ignore Enter-to-submit while an input is composing text; Enter advances to the next input and submits only from the final input after state is saved.
- Input-mode event delegation must ignore reveal click/Enter/Space handlers and must not replace the root on every `input` event.
- Storage writes and reads must be guarded so unavailable or malformed storage degrades to empty/restored-in-memory behavior without blocking card review.
- Normalize occurrence handling once so supported marker forms cannot silently lose number/text during render or answer reconstruction. If the pilot deliberately excludes a legacy form, expose and test that limit rather than claiming universal support.
- On back, restore typed values and show expected Q text by occurrence; do not grade or recolor typed text in this scope.

**Acceptance:**

- Opt-in TF1 front shows one input per active occurrence, supports multiple same-number occurrences, and leaves inactive occurrences rendered according to existing before/after rules.
- Non-opt-in cards pass the existing reveal behavior unchanged.
- Input mode does not trigger cloze reveal on click, Enter, or Space; typing does not rerender away focus or text.
- Final submission saves state, requests the host answer transition once, and has a defined fallback when no bridge succeeds.
- Back restoration is card-isolated, stale-safe, and shows Q-derived expected answers while A remains independently rendered and colorable.

**Verification:**

- Add focused runtime/contract tests for marker forms, opt-in/off behavior, occurrence identity, same-number occurrences, keyboard semantics, IME composition, storage failure, stale cleanup, host-bridge fallback, and back restoration.
- Use browser/runtime evidence to confirm focus retention and absence of root rerender while typing; committed tests remain the authoritative regression proof.

**Stop / escalation conditions:**

- Stop if the runtime cannot distinguish input-mode events from reveal-mode events without changing the existing reveal contract.
- Stop if state cannot be restored on the actual answer side, or if bridge failure would leave the reviewer unable to continue safely.
- Stop if implementing marker compatibility requires a broad parser rewrite beyond the TF1 pilot; narrow and document the supported marker set instead.

## Task C — Enable only the normal TF1 templates and preserve adjacent owners

**Objective:**

Wire the approved input-mode contract into the normal TF1 front/back templates while keeping template field ownership, TF answer coloring, deployment, and scorer boundaries intact.

**Scope:**

The two normal TF1 templates, their declared ClozeAnything metadata, expected-answer boundary, and any focused contract assertions needed to prove ownership.

**Dependencies:**

Tasks A and B complete.

**Durable sequencing:**

Enable the opt-in signal only after the runtime contract and tests pass. Keep other TF variants unchanged and do not perform Anki model writes as part of this plan.

**Constraints / decisions:**

- The front must identify Q as the expected-answer source for active occurrences.
- The back must carry explicit Q-derived expected-occurrence metadata or equivalent, while retaining A inside its existing ClozeAnything boundary and retaining `#boolContainer` as the answer-color scope.
- Do not put the typed-answer UI inside `#boolContainer` or reuse `typeans`.
- Keep the existing `_cloze_anything_0.5.js` deployment mapping; change `tools/deploy-config.json` only if a focused parity check proves a required canonical asset is missing.

**Acceptance:**

- Focused template tests prove only TF1 normal is opted in, Q/A ownership is explicit, expected-answer metadata is present on the back, TF coloring remains isolated, and all referenced assets resolve.
- Reversed, side-Q, TF2, and TF3 templates remain byte-for-behavior unchanged by the feature.

**Verification:**

- Run focused template/profile/deployment checks and inspect the rendered template boundaries.
- If live AnkiConnect is available, read back the target model and verify that the plan’s source-owned templates are the ones deployed; absence of live evidence must be reported, not inferred.

**Stop / escalation conditions:**

- Stop before enabling any additional template family if its expected-answer mapping differs from TF1 Q or its back transport is not proven.
- Stop if deployment requires changing generated media or manually editing Anki templates outside the Git-owned SSOT.

## Task D — Prove host behavior and complete regression evidence

**Objective:**

Demonstrate the pilot works on the actual Anki desktop and AnkiDroid answer transitions, then reconcile source, tests, deployment, and workspace state for handoff.

**Scope:**

Fresh runtime tests, browser interaction evidence, desktop/mobile host proof, scorer isolation, deployment parity, and final Git hygiene.

**Dependencies:**

Tasks A–C complete.

**Durable sequencing:**

Run focused committed tests before live host checks. Treat desktop and AnkiDroid transition proof as separate evidence. Only accept the feature when the actual answer-side DOM is observed after the bridge call.

**Constraints / decisions:**

- Browser/UI evidence cannot replace committed runtime/contract tests.
- Do not claim scorer integration; prove `id="typeans"` remains untouched and the submodule boundary remains unchanged.
- Do not clean, stage, commit, push, or modify unrelated pre-existing workspace entries as part of this plan unless separately authorized.
- Rollback is the smallest safe operation: remove the TF1 opt-in signal or disable the input-mode attribute while leaving reveal-mode runtime and templates deployable.

**Acceptance:**

- Focused and full repository tests pass, including the existing test runner and new input-mode coverage.
- Desktop and AnkiDroid evidence shows typed values saved before transition, the real answer side appears, typed values restore, Q-derived expected answers display, and subsequent review can continue after bridge/storage failure.
- Keyboard, IME, repeated occurrence, stale-state, color-boundary, scorer-isolation, marker-compatibility, and deployment-parity evidence is recorded.
- Git diff/status shows only authorized plan/implementation paths changed; existing unrelated dirty paths remain untouched.

**Verification:**

- Run the repository’s focused Node tests and full `node tests/run-all-tests.js` from fresh processes.
- Run `git diff --check`, inspect the final diff, and verify deployment/source parity.
- Perform live AnkiConnect read-back and desktop/AnkiDroid card checks when available; explicitly mark missing host evidence as incomplete.

**Stop / escalation conditions:**

- Stop and report `incomplete` if either host cannot be exercised or the answer-side transition cannot be observed.
- Stop on any failed required test, storage collision, unexpected template-family change, or unrelated workspace mutation.
- Escalate any request to add grading, reversed/side-Q support, TF2/TF3 support, persistent note storage, or live correctness coloring as a separate approved scope.

# Final verification

- Fresh focused tests prove parser/marker behavior, TF1 source mapping, input-mode accessibility and event isolation, storage lifecycle, host-bridge behavior, back restoration, color ownership, and scorer isolation.
- `node tests/run-all-tests.js` passes after focused tests pass.
- Deployment/source checks prove `_cloze_anything_0.5.js` and any changed template assets resolve from canonical Git-owned sources; no unnecessary deployment asset is added.
- Live desktop Anki and AnkiDroid checks, when available, observe the actual answer-side transition rather than treating local fallback rendering as equivalent.
- Final Git evidence proves the accepted scope, preserves unrelated pre-existing changes, and leaves the opt-in disable path documented.

The plan remains `proposed` until implementation and fresh verification establish every acceptance criterion. Any unresolved identity or back-side metadata decision is a pre-implementation gate, not an invitation to improvise during coding.
