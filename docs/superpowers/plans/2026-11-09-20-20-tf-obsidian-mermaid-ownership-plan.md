---
layer: change
artifact_type: plan
status: active
template_id: implementation-plan
name: tf-obsidian-mermaid-ownership
targets:
  - note_types/TF/TF_clozeanything1_02_back.html
  - note_types/TF/TF_reversed_clozeanything1_02_back.html
  - note_types/TF/TF_reversed_clozeanything2_02_back.html
  - note_types/TF/TF_reversed_clozeanything3_02_back.html
  - tests/test-tf-obsidian-mermaid-ownership.js
---

# T-F Obsidian Mermaid Ownership Plan

## Scope and root cause

Restore Mermaid rendering on the four `T-F_Obsidian-v2` backs without changing
card data or the native `{{AUDIO}}`/key `9` behavior. Live AnkiConnect evidence
shows card `1794172006255` contains valid Mermaid markup, while the rendered
back exposes raw source and the live model has no renderer script on any of its
four Q backs. The confirmed cause is canonical template drift: Mermaid was
installed as a live-only patch, but the four canonical back files never owned
that markup, so a later full template synchronization could restore backs
without the renderer. This is an overlapping ownership issue between canonical
template files and the live-only Mermaid patcher, not a defect in the audio
helper.

## Ordered tasks

### 1. Add failing ownership regression proof

- Add `tests/test-tf-obsidian-mermaid-ownership.js` to assert each four
  canonical T-F Obsidian back templates owns exactly one renderer tag and no
  direct `_mermaid.min.js` tag.
- Add the JavaScript test to `tests/run-all-tests.js`.
- Run the focused JavaScript test and record the expected failure before
  production edits.

### 2. Restore one canonical owner and preserve other owners

- Add one `<script defer src="_mermaidRenderer_v2.js"></script>` to the end of
  each four canonical back templates.
- Keep the audio block and `initAudioReplay({ selector: "#audiomoney", key: "9" })`
  unchanged.
- Leave `patch_vocab_audio_templates.py` unchanged: its current behavior
  preserves existing renderer markup, and no failing evidence justifies a
  broader patch.

### 3. Verify local behavior and ownership boundaries

- Run the focused ownership test.
- Run `node tests/test-mermaid-renderer-contract.js` and
  `node tests/test-mermaid-renderer-runtime.js`.
- Run `node tests/run-all-tests.js`,
  `python -m unittest discover -s tests -p "test_*.py"`, and `git diff --check`.
- Inspect all patchers that can write `T-F_Obsidian-v2` templates and confirm
  no second writer removes the renderer tag.

### 4. Repair and validate live Anki

- Use `python tools/patch_mermaid_templates.py --apply --model T-F_Obsidian-v2`
  after the local source/test gate passes.
- Read back `modelTemplates`, verify the four Q backs contain exactly one
  renderer tag, and verify the live model field inventory is unchanged.
- Recheck card `1794172006255` through AnkiConnect and the open Anki WebView;
  the back must show a Mermaid SVG rather than raw `flowchart` text.
- Preserve the live native audio block and key `9` binding in the same read-back.

### 5. Publish and finish

- Commit the focused source, test, and plan changes; push the branch.
- Open a pull request, run up to two sequential independent `review-1` review
  cycles, address confirmed findings, and merge only after the review gate.
- Deploy scripts locally using the repository deployment command after merge,
  then rerun the focused and full verification commands.

## Ownership and safety

- Canonical HTML templates own their markup; `tools/patch_mermaid_templates.py`
  owns live Mermaid installation; `tools/patch_vocab_audio_templates.py` owns
  only audio normalization.
- No parallel writes to the shared templates or live Anki model.
- Do not stage `.serena/`, Python cache directories, or unrelated artifacts.
- If live Anki read-back or WebView evidence cannot prove the SVG render, stop
  before claiming completion.

## Exit criteria

- Focused regression fails before the patch and passes afterward.
- All existing tests pass with no diff-check errors.
- Live card `1794172006255` renders Mermaid on the back and retains native audio
  behavior.
- Published commit is reachable from the remote and final review evidence is
  recorded.
