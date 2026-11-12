---
artifact_type: plan
template_id: implementation-plan
contract_version: "1"
status: active
layer: change
---

# T-F Obsidian Native Audio Plan

## Goal

Render Anki's native `{{AUDIO}}` field on the backs of the four requested
`T-F_Obsidian-v2` cards and bind the shared audio replay helper to key `9`,
without changing existing card fields, matching behavior, Mermaid behavior, or
waveform controls.

## Root-Cause Evidence

- `src/audioAutoplay.js` already owns key replay through `initAudioReplay` and
  defaults to key `9`.
- The four TF back templates do not render `{{AUDIO}}`, do not expose a native
  audio container, and do not import or initialize `initAudioReplay`.
- Existing German vocabulary and speaking templates demonstrate the supported
  native-audio container and shared-helper pattern.

## Execution Approach

- Mode: `inline sequential`
- Coordination: `none`
- Required skills: `skill-systematic-debugging`,
  `skill-test-driven-development`, `skill-backend-verification`,
  `skill-verification-before-completion`
- Isolation: current workspace
- Commit policy: commit and push only after verification, per user request
- External writes: the user explicitly authorized live AnkiConnect write or
  WebView validation; use a bounded AnkiConnect template write with exact
  read-back and rollback on mismatch
- Parallel ownership: `none`; all four templates share one behavior and are
  changed together

## Task Breakdown

### Task 1: Add regression contract

**Purpose:** Prove each requested back template renders native audio and binds
key `9` before implementation.

**Files And Symbols:** `tests/test-tf-obsidian-audio-contract.js`,
`tests/run-all-tests.js`.

**Steps:** Add a focused contract test for the four named back templates. Assert
the `{{AUDIO}}` field is inside the dedicated `#audiomoney` container, the
template imports `_audioAutoplay.js`, and it calls `initAudioReplay` with key
`9` and that selector. Register the test in the full runner.

**Verification:** `node tests/test-tf-obsidian-audio-contract.js` fails because
the current templates lack the required contract.

**Exit Criteria:** The failure is specific to missing native audio/replay
ownership, not a test harness or syntax failure.

### Task 2: Patch the four canonical back templates

**Purpose:** Implement the smallest shared pattern that renders native audio
and gives key `9` one replay owner per card.

**Files And Symbols:**
`note_types/TF/TF_clozeanything1_02_back.html`,
`note_types/TF/TF_reversed_clozeanything1_02_back.html`,
`note_types/TF/TF_reversed_clozeanything2_02_back.html`,
`note_types/TF/TF_reversed_clozeanything3_02_back.html`.

**Steps:** Add a conditional `#audiomoney` native-audio container containing
`{{AUDIO}}`. Add one module script per template that imports
`initAudioReplay` from `_audioAutoplay.js` and initializes it for
`#audiomoney` with key `9`. Preserve all existing fields and scripts.

**Verification:** Re-run the focused contract and inspect the diff for one
container and one replay registration per target template.

**Exit Criteria:** The focused test passes and no unrelated template content
changes.

### Task 3: Verify source, live boundary, and publication

**Purpose:** Prove the templates and deployed media remain coherent, then
publish and deploy the verified change.

**Files And Symbols:** All four templates, `src/audioAutoplay.js`, generated
`_audioAutoplay.js`, deployment configuration, and live
`T-F_Obsidian-v2` templates through AnkiConnect.

**Steps:** Run the focused test, full JavaScript suite, Python unittest suite,
and `git diff --check`. Perform read-only AnkiConnect model/template and media
checks where available. Commit and push the source change, verify the pushed
full SHA is reachable, then deploy the scripts locally and recheck configured
file hashes.

**Verification:** Record exact commands and exit status. For live validation,
confirm all four live back templates contain `{{AUDIO}}`, the replay import,
and key `9`; confirm `_audioAutoplay.js` matches the source hash.

**Exit Criteria:** Tests pass, live/read-back evidence is consistent, pushed
commit is reachable, and local deployment is complete without staging cache
artifacts.

## Execution Evidence

- Focused red test before implementation: `node
  tests/test-tf-obsidian-audio-contract.js` failed on the missing native audio
  container in `TF_clozeanything1_02_back.html`.
- Focused green test after implementation: the same command passed.
- Full proof: `node tests/run-all-tests.js` passed with 29 suites; Python
  discovery passed 27 tests; `git diff --check` passed.
- Live proof: AnkiConnect `updateModelTemplates` changed exactly the four
  requested back templates in `T-F_Obsidian-v2`; read-back matched each source
  body, all four original front bodies were preserved, and the model retained
  all 31 fields.
- Ownership proof: each target back has exactly one `#audiomoney` native audio
  container and one key-9 registration; replay remains owned by
  `src/audioAutoplay.js`.
