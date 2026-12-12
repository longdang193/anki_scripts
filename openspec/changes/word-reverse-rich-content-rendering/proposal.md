## Why

`WORD_(REVERSE)` does not render note-link syntax on its front, even though its back renders the links. The reverse front also runs its hint/phrase renderer over rich vocabulary fields. That renderer currently reads field text and replaces the field HTML, which can discard structured Yomitan glossary markup and expose embedded style text as card content. The supplied screenshot and glossary HTML demonstrate the two failure classes.

## What Changes

- Render supported note-link markers on the `WORD_(REVERSE)` front using the same behavior and platform routing as the back.
- Preserve rich field markup while the reverse-front hint/phrase renderer conceals target text.
- Define regression coverage for note links, Yomitan-style structured content, inline styles, and ordinary text fields.

## Capabilities

### New Capabilities

- `german-vocabulary-card-rendering`: Defines rich-content and note-link behavior for German vocabulary cards, including `WORD_(REVERSE)`.

### Modified Capabilities

- None.

## Impact

- Canonical German vocabulary front/back templates and shared rendering behavior, if needed to keep one source of truth.
- Focused template and runtime contract coverage.
- No note data migration is intended. Anki runtime deployment and read-back remain separate from this specification change.
