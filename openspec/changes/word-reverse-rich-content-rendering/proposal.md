## Why

`WORD_(REVERSE)` does not render note-link syntax on its front, even though its back renders the links. The reverse front also runs its hint/phrase renderer over rich vocabulary fields. That renderer currently reads field text and replaces the field HTML, which can discard structured Yomitan glossary markup and expose embedded style text as card content. The supplied screenshot and glossary HTML demonstrate the two failure classes. Review identified additional contract gaps around front-field coverage, matching across formatted text, renderer ordering, pronunciation tooltips, link clicks, and reproducible regression data.

## What Changes

- Render supported note-link markers in every displayed `WORD_(REVERSE)` meaning, German context, and translation field, using one behavior and platform-routing rule on both sides.
- Preserve rich field markup while the reverse-front hint/phrase renderer conceals target text, including phrase matches that cross inline element boundaries.
- Define deterministic renderer ordering and preserve matching, exclusion, tooltip, reveal, and link-navigation behavior.
- Specify a minimal reproducible Yomitan-shaped regression fixture and observable assertions.

## Capabilities

### New Capabilities

- `german-vocabulary-card-rendering`: Defines rich-content and note-link behavior for German vocabulary cards, including `WORD_(REVERSE)`.

### Modified Capabilities

- None.

## Impact

- Canonical German vocabulary front/back templates and shared rendering behavior, if needed to keep one source of truth.
- Focused template and runtime contract coverage for shared hint behavior and reverse-card DOM interactions.
- No note data migration is intended. Deployment, AnkiConnect read-back, and target-WebView checks are optional post-implementation rollout evidence, not completion gates for this OpenSpec change.
