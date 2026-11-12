---
layer: change
artifact_type: spec
status: proposed
template_id: draft-specification
name: cloze-anything-ssot-reveal
targets:
  - packages/cloze_anything
  - note_types/TF
  - note_types/speaking
  - tools/deploy-config.json
  - tests
---

# Cloze Anything SSOT Reveal

## Goal and Scope

- problem or opportunity: Cloze behavior is split between `_cloze_anything_0.4.js`, `_cloze_anything_blur_0.1.js`, and card-local template logic. The current Basic_with_cloze card has three separate `c1` occurrences, while the original runtime treats them as one cloze group.
- affected users or systems: Anki reviewers using Basic_with_cloze, True/False, speaking, and other templates that opt into Cloze Anything; package maintainers; media deployment configuration.
- desired outcome: One shared runtime owns parsing, reveal state, input handling, progress, and answer transition. Card types select declarative profiles that provide data and rendering strategy without copying controller logic.
- included scope: shared browser runtime; declarative profile contract; occurrence, blur-item, and group reveal units; native button and progress controls; desktop `L` shortcut; mobile-safe interaction; compatibility fallback; managed template migration; deployment and regression evidence.
- excluded scope: Anki scheduling, answer grading, audio playback, scoring packages, new cloze syntax, visual restyling unrelated to reveal behavior, and migration of the legacy `_cloze_anything_0.3.js` listener until its source ownership is established.

## User Flow and Business Rules

### User or System Flow

1. Card template renders a `#cloze` root and declares one profile ID through `data-cloze-profile`.
2. Shared runtime parses cloze occurrences in source order and assigns stable occurrence positions independently of cloze number.
3. Runtime resolves profile data from one registry and derives reveal units through that profile's strategy.
4. Runtime renders question state with unrevealed units hidden and one native reveal button available.
5. Reviewer clicks the button, clicks the next hidden unit, taps on mobile, or presses `L` on desktop.
6. All supported inputs call the same controller action and reveal exactly one next unit.
7. After the last unit, the button changes to `Show answer`.
8. The next button action calls one host adapter that invokes `window.pycmd('ans')` when available; mockup and unsupported hosts use an internal answer-state fallback.

### Business Rules

- Same-number clozes remain separate occurrences when the selected profile uses occurrence units.
- Reveal order is source order, not numeric cloze order and not DOM order after rendering.
- Profile data declares unit and renderer; templates do not implement reveal state or event handling.
- Plain profiles do not load blur-only assets or perform exclusion-word fetches.
- Blur profiles may use blur-specific rendering utilities, but controller state remains shared.
- Only one delegated cloze handler, one reveal-button handler, and one document keyboard handler may be attached per card root.
- `L` is handled only on desktop, outside text-entry controls, and only while question state has unrevealed units.
- Missing or unknown profile falls back to legacy non-interactive cloze rendering rather than failing card display.
- Answer transition is idempotent; clicks after answer state do not reveal or mutate question content.
- AnkiConnect reads `modelTemplates` with `modelName` and updates with `updateModelTemplates` using model `name`, then writes only exact template keys returned by AnkiConnect; no new note type is created.

## UI Intent and Known States

- target platform: Anki desktop and mobile card webviews; mockup browser preview.
- intended interaction: One compact action button, direct activation on the next hidden cloze unit, native progress indicator, and an optional visible `L` shortcut hint on desktop.
- loading, empty, success, error, disabled, and retry states:
  - loading: render source card immediately; load blur-only resources lazily and keep default exclusions if unavailable.
  - empty: show source content with no reveal action when no cloze occurrences exist.
  - success: reveal one unit per action and expose answer transition after completion.
  - error: preserve readable source content and report a scoped warning; do not block card review.
  - disabled: disable action after answer transition; do not disable hidden cloze controls before their turn.
  - retry: a failed optional blur-resource load uses defaults without repeated fetches during one card render.
- accessibility or responsive intent: use native `button` and `progress`; expose current progress through accessible labels and a polite live region; preserve visible focus; keep action reachable on narrow screens; hide shortcut text on mobile without disabling keyboard handling on desktop.
- durable design-system owner: existing Anki card styles and native browser controls; no new component library.

## Assumptions and Open Questions

### Verified Facts

- AnkiConnect `guiCurrentCard` returned card `1787051745450` with model `Basic_with_cloze` on August 31, 2026.
- The card contains three same-number clozes: `Romane`, `Geschichten`, and `auf wahren Begebenheiten beruhen`.
- Its current template loads `_cloze_anything_0.4.js` and renders `{{Back}}` and `{{Hint}}` on the question side.
- `packages/cloze_anything/_cloze_anything_0.4.js` renders by current cloze number and does not provide sequential reveal controls.
- `packages/cloze_anything/_cloze_anything_blur_0.1.js` has separate blur handlers, a reveal-all button path, and a document-level `L` handler.
- `tools/deploy-config.json` deploys `_cloze_anything_blur_0.1.js` and maps `src/blur-exclude-words.txt` to `_gv_blur-exclude-words.txt`, while the blur runtime defaults to `_blur-exclude-words.txt`.
- The approved mockup demonstrates one controller with declarative `occurrence`, `blur-item`, and `group` strategies.

### Assumptions

- Supported Anki hosts expose a callable answer-side bridge from card JavaScript, or the host-specific bridge can be isolated behind one adapter without changing controller behavior.
- Existing templates can opt into the shared runtime by adding one profile declaration and one shared action-button target.
- Legacy scripts can remain available during migration without being loaded by migrated templates.

### Open Questions

- Desktop `window.pycmd('ans')` works. Mobile requires host-specific fallback; runtime tries `showAnswer()`, then `pycmd('ans')`, then AnkiDroid `sendMessage2('ankitap', 'midCenter')`, then local fallback.
- Confirm whether legacy `_cloze_anything_0.3.js` belongs to this package owner; no source file for it exists under `packages/cloze_anything`.

## Prototype and Validation Findings

- prototype reference: `packages/cloze_anything/mockup.html`.
- UX approval: approved direction A — shared controller with declarative profile attributes.
- design export evidence or `Not required: browser mockup is the durable validation artifact`:
  - selected export method: local browser preview.
  - export task reference: current Codex task.
  - requested deliverable: interactive reveal mockup.
  - durable output identity: `packages/cloze_anything/mockup.html`.
  - independent review: Not applicable: user approved direction directly.
  - gate state: complete.
- scenario tested: Basic_with_cloze card with three same-number occurrences; True/False occurrence reveal; Speaking blur-item; desktop button, direct cloze click, `L`, mobile layout, and answer transition.
- observed result: one shared `next()` path handled all question-state transitions; native hidden-unit buttons and progress state worked across profiles.
- accepted behavior: source-order occurrence reveal; profile-specific unit derivation; final `Show answer` transition; no decorative SVG or animation.
- rejected behavior: separate per-card controllers; reveal-all button dead end; cloze-number-only ordering; profile-specific keyboard handlers.
- remaining uncertainty: native Anki answer-side bridge and legacy `_0.3.js` ownership.
- boundary implication when material: shared contract between card templates, deployed media runtime, and Anki host answer transition.

## Promotion Readiness

- owner approval or `Not approved: draft remains proposed until answer bridge and legacy ownership are confirmed`.
- approval reference: user approval of option A in current task.
- remaining blockers or `Anki answer-side bridge confirmation; legacy _0.3.js ownership confirmation`.
- approved deferrals with owner, rationale, trigger, and approval reference or `None identified`: keep legacy scripts deployed during migration; owner: package maintainer; rationale: rollback safety; trigger: all managed templates pass migrated-card verification; approval reference: option A approval.
- unresolved behavior-changing questions or `Anki answer-side bridge command and `_cloze_anything_0.3.js` source ownership`.
