## Context

The configured `WORD_(REVERSE)` template uses `german_vocab_card_2_reversed_01_front.html` and `german_vocab_card_2_reversed_02_back.html`. The front has no note-link conversion. Its visible meaning, German-context, and translation fields are not all routed through the current `.linkRender` selector. Its hint renderer processes meaning and German-context fields. In shared `hintReveal.js`, progressive rendering derives a flattened text stream from a field and replaces that field's contents, so arbitrary field markup is not preserved and matches cannot be mapped back across formatted nodes.

An AnkiConnect read of note `1797083015830` (`VOCAB (German) ver 3`) confirmed that its `meaning` field contains nested Yomitan lists, `<details>`, formatted text, links, and a field-local `<style>` block. The note currently has only generated card ordinal `0` (`WORD`), so the content was mounted in the browser runtime harness with the reverse-front renderer inputs; it was not a live `WORD_(REVERSE)` preview. The full reverse-front meaning, context, and translation field set remains covered by template contracts.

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

The front and back must recognize the existing `[title|nid<13 digits>]` syntax, including escaped opening brackets, and preserve the current desktop, iOS, and AnkiDroid destinations. The front's eligible displayed fields are `meaning`, `meaning_2` through `meaning_4`, `de_1` through `de_4`, and `en_1` through `en_4`, when present. Hidden `#gv-data-cache` fields are excluded from link conversion and remain the unchanged source of hint targets.

Conversion operates on eligible text nodes, never attributes or the contents of `<style>`, `<script>`, or `<template>`. It skips existing anchors, creates the link title as text (not parsed HTML), and leaves malformed markers literal. A marker must be contiguous within one text node; a marker split by markup boundaries is unsupported and remains literal. Repeated initialization must not nest or duplicate links. A shared implementation is preferred over maintaining independent front/back copies.

### Renderer order is deterministic

The reverse front captures the raw hint-target values from the hidden cache before changing any displayed field. It then converts note-link markers in eligible displayed fields and initializes hint rendering over those fields using the captured target values. Hint initialization may load exclusions asynchronously; early keyboard input remains queued as in the current progressive mode. Hidden cache nodes are not transformed.

### Hint rendering transforms text while preserving the field DOM

Hint concealment builds one logical text stream per field from eligible text nodes in DOM order. A `<br>` contributes a newline; element boundaries contribute no implicit characters. Block-element boundaries additionally mark word/token boundaries without inserting characters, while inline boundaries remain transparent for phrase matching. This keeps adjacent Yomitan block content such as `Grammar</summary><div>schulden` separable without changing displayed text. The renderer maps matched ranges back to the original text nodes while retaining the surrounding element tree, attributes, links, media, and supported interactive elements.

Matching remains case-insensitive with Unicode letter/number word boundaries. Hide targets are split on semicolons, newlines, or commas, normalized to lowercase, and matched longest-first; overlapping matched ranges keep the existing longest-first precedence. Every whitespace-delimited token that overlaps a matched range follows the configured concealment behavior, including when a phrase spans multiple text nodes. If the target set is empty, the current progressive-mode fallback conceals all eligible words; a nonempty target set with no match leaves the text visible. Existing exclusion-word behavior remains in force.

The renderer must not process `<style>`, `<script>`, or `<template>` contents, or descendants of `.pronunciation-tooltip`. Embedded styles and pronunciation tooltips remain attached and functional. The transformed text retains the existing reveal-step, keyboard/button, and plain-text behavior. A matching word inside inline markup may be concealed, but its markup and any containing note link must remain intact.

Clicking a concealed character inside a link reveals that character and suppresses navigation for that click. Ordinary activation of a visible link still navigates. Button and keyboard reveal do not activate links.

### Keep rendering and phrase processing compatible across callers

Because hint rendering is shared, the rich-DOM behavior must preserve existing plain-text outcomes for its other callers, including show-all mode, the empty-target versus nonmatching-target distinction, exclusions, pronunciation-tooltip preservation, progressive reveal through completion, and queued early keyboard input during asynchronous exclusion loading. Rich-content regression cases belong alongside the shared behavior contract; the reverse-card template contract must also assert the exact eligible note-link fields and renderer order.

### Minimal reproducible rich-content regression fixture

The runtime fixture must use a visible `meaning` field containing a `.yomitan-glossary` root, a nested ordered list, a `<details><summary>Grammar</summary>…</details>` section, a glossary link, and a `<style>` block scoped to `.yomitan-glossary`. Include the phrase `to <b>board</b> a train` so the target `to board a train` crosses an inline-node boundary, plus the note-link marker `[Unterstützung|nid0000000000001]`. Tests must assert the nested structure and open-details behavior survive, the glossary style element remains active without its CSS source appearing as prose, the cross-node phrase is concealed and progressively revealed, and the note link retains its platform-specific destination. The fixture is a test input; it must not be copied into product fields.

Use this minimal fixture shape, substituting only the target platform's normal note-link destination in assertions:

```html
<div class="yomitan-glossary">
  <ol><li>
    <details><summary>Grammar</summary><div>besteigen (strong verb)</div></details>
    <ol><li><div>to <b>board</b> a train</div></li></ol>
    <a href="https://example.test/entry">Glossary source</a>
    <p>[Unterstützung|nid0000000000001]</p>
  </li></ol>
  <style>.yomitan-glossary { border-left: 1px solid; }</style>
</div>
```

## Risks

- Replacing whole-field HTML is simple but conflicts with rich Anki fields; DOM-preserving traversal needs coverage for nested and adjacent text nodes.
- Processing text inside links can affect click and reveal interactions. Acceptance must verify both reveal behavior and link navigation.
- A field-level style block can affect the full card document by nature of HTML style scoping. This change preserves existing field styling behavior; it does not introduce sanitization or a new CSS isolation model.

## Validation Evidence

- Source review confirms the reverse front has `.linkRender` fields but no note-link conversion, while its back has an inline conversion routine.
- Source review confirms the shared progressive hint renderer rebuilds processed field contents from text.
- The supplied glossary HTML informs the reproducible minimal fixture defined above; its full contents are not duplicated in this artifact.
- The requested note was read from AnkiConnect and its `meaning` HTML passed a local browser runtime check for nested lists, `<details>`, CSS preservation, and concealment of `schulden`. Its existing generated card is `WORD`, so this does not establish a live `WORD_(REVERSE)` card preview. AnkiConnect read-back confirms all 55 fields, all 20 template sides, and styling match Git after the selected-template update.
- The focused contracts, Playwright runtime tests, and repository suite passed (47/47). The regular `WORD` front retains its existing `de_1_audio` block, confirmed by the audio contract and Anki model read-back.
- Deployment, source/deployed hash comparison, and target-WebView verification are optional rollout evidence, not a condition for completing this OpenSpec change. Report them separately from source/runtime test results and only after authorized deployment and read-back.
