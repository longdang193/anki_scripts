## Context

The configured `WORD_(REVERSE)` template uses `german_vocab_card_2_reversed_01_front.html` and `german_vocab_card_2_reversed_02_back.html`. The front marks German context fields as `.linkRender`, but does not include the note-link renderer present on the back. Its hint renderer processes meaning and German-context fields. In shared `hintReveal.js`, progressive rendering derives text from a field and replaces that field's contents, so arbitrary field markup is not preserved.

The supplied Yomitan example contains nested lists, `<details>`, links, and a field-local `<style>` block. Rich card fields must continue to work when passed through hint rendering. The exact field assignment for the cited card has not been read from Anki; the contract therefore applies to all rich fields routed through the reverse-front renderer.

The user-reported reproduction card is `cidd1797083003923`. It is a validation reference only; its live collection data has not been read.

## Goals

- Keep note-link behavior consistent across the `WORD_(REVERSE)` front and back.
- Let the reverse-front hint/phrase behavior operate without flattening rich HTML or turning style/script contents into visible prose.
- Preserve existing plain-text field behavior and supported mobile link destinations.
- Keep shared rendering behavior under one canonical owner where front and back need the same rule.

## Non-Goals

- Changing the note-link marker syntax or destination behavior.
- Reformatting, sanitizing, or migrating stored Yomitan/card content.
- Changing card scheduling, field definitions, or reverse-card semantics.
- Claiming live Anki validation from source-level evidence.

## Decisions

### Note links use one shared, idempotent rendering rule

The front and back must recognize the existing `[title|nid<13 digits>]` syntax, including escaped opening brackets, and preserve the current desktop, iOS, and AnkiDroid destinations. Rendering must preserve surrounding HTML and must not convert an already-rendered marker a second time. A shared implementation is preferred over maintaining independent front/back copies.

### Hint rendering transforms text while preserving the field DOM

Hint concealment must work over text nodes while retaining the surrounding element tree, attributes, links, media, and supported interactive elements. It must not treat `<style>`, `<script>`, or template contents as user-visible prose. Style rules embedded in a field must remain attached to that field and continue to apply after hint rendering.

The transformed text must retain the existing target-matching, reveal-step, keyboard/button, and plain-text behavior. A matching word inside inline markup may be concealed, but its markup and any containing note link must remain intact.

### Keep rendering and phrase processing compatible across callers

Because hint rendering is shared, the rich-DOM behavior must preserve existing plain-text outcomes for its other callers. Rich-content regression cases belong alongside the shared behavior contract; the reverse-card template contract must also assert that the front initializes note-link rendering.

## Risks

- Replacing whole-field HTML is simple but conflicts with rich Anki fields; DOM-preserving traversal needs coverage for nested and adjacent text nodes.
- Processing text inside links can affect click and reveal interactions. Acceptance must verify both reveal behavior and link navigation.
- A field-level style block can affect the full card document by nature of HTML style scoping. This change preserves existing field styling behavior; it does not introduce sanitization or a new CSS isolation model.

## Validation Evidence

- Source review confirms the reverse front has `.linkRender` fields but no note-link conversion, while its back has an inline conversion routine.
- Source review confirms the shared progressive hint renderer rebuilds processed field contents from text.
- The supplied glossary HTML is the representative rich-content fixture; its full contents are not duplicated in this artifact.
- Live Anki/WebView and card-field verification are outstanding until implementation is deployed and read back in the target runtime.
