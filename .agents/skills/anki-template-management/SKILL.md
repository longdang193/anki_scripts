---
name: anki-template-management
description: Use when maintaining Anki note types whose front templates, back templates, styles, shared media, or AnkiConnect state must stay synchronized and reviewable from one Git-owned source.
required_reads: []
distribution_tier: project
---

# Anki Template Management

## Overview

Keep Anki card models reproducible from Git. Treat templates and styles as source files, the model manifest as structural metadata, deployment mappings as transport configuration, and Anki as generated runtime state.

## When to Use

- Adding or changing a note type, card, front, back, or stylesheet.
- Reconciling `VOCAB (German) v3` or `TF_Obsidian-v2` through AnkiConnect.
- Reviewing template drift, duplicate ownership, or stale `collection.media` files.

## Ownership

- `tools/note-type-config.json`: model name, fields, card names, and source-file references.
- `note_types/<package>/**/*.html`: canonical front/back markup.
- `note_types/<package>/styles/*.css`: package styling.
- `src/` and `packages/`: shared behavior and shared styles.
- `tools/deploy-config.json`: source-to-media copy mappings only.
- Anki and `collection.media`: generated/runtime copies; never the review source.

Every fact has one owner. Move static CSS out of inline template blocks. Do not duplicate a template in a second package, generated file, or Anki editor field.

## Change Workflow

1. Update the manifest when model structure or file references change.
2. Edit the canonical HTML/CSS/shared module.
3. Validate referenced files, unique fields/card names, imports, and deployment mappings.
4. Run `node tests/run-all-tests.js` and the relevant focused contract tests.
5. Deploy media with `tools/deploy-media.ps1`.
6. Apply the manifest with `tools/setup_note_types.py` only when AnkiConnect is available.
7. Read the model back and compare fields, front, back, and styling before declaring success.

## Review Gate

Reject changes that edit Anki only, add a second owner for the same rule, omit a manifest/deployment update, or claim live validation without AnkiConnect/WebView evidence.

**REQUIRED SUB-SKILL:** Use `skill-systematic-debugging` for drift or rendering failures.
**REQUIRED SUB-SKILL:** Use `skill-test-driven-development` for behavior changes.