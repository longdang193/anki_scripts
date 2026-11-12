# Anki Template SSOT Rule

## Rule

Git is the source of truth for Anki note types. The Anki editor, `collection.media`, and exported model JSON are runtime/generated state, not places for permanent edits.

The ownership boundary is:

- `tools/note-type-config.json` owns note-type names, fields, card names, and front/back/style references.
- `note_types/<package>/` owns card markup and package styles.
- `src/` and `packages/` own reusable scripts, libraries, and shared CSS.
- `tools/deploy-config.json` owns deployment mappings, not template content.

Each rule, selector, field, and card must have one canonical owner. Inline CSS is allowed only when its value is data-dependent. Manual Anki edits must be copied back into the canonical source or discarded.

## Required Review Evidence

A template change is complete only when:

1. The manifest resolves every referenced file.
2. Front, back, and style changes are covered by focused contract tests.
3. `node tests/run-all-tests.js` passes.
4. Deployment completes successfully and source/deployed hashes match where applicable.
5. AnkiConnect read-back confirms the target model when live validation is available.
6. Missing live evidence is stated explicitly, never inferred from source tests.

## Drift and Overlap Checks

Before changing a rendering rule, search all callers, templates, stylesheets, and deployed mappings. If the same behavior is implemented in both a template and a package/shared stylesheet, keep the shared owner and remove the duplicate after regression coverage.