## ADDED Requirements

### Requirement: Reverse card note links render on both sides

The German vocabulary `WORD_(REVERSE)` card MUST render supported note-link markers on its front and back using the same destinations and escaping behavior. On the front, eligible displayed fields are `meaning`, `meaning_2` through `meaning_4`, `de_1` through `de_4`, and `en_1` through `en_4`, when present. Hidden hint-target cache fields MUST remain unchanged and MUST NOT be linkified.

#### Scenario: Any eligible reverse-front field contains a note-link marker

- **GIVEN** any eligible displayed `WORD_(REVERSE)` front field contains `[Unterstützung|nid0000000000001]`
- **WHEN** the front finishes rendering
- **THEN** the marker is presented as a link with the platform-appropriate destination
- **AND** the literal marker syntax is not shown

#### Scenario: A hidden hint-target field contains marker-like text

- **GIVEN** a hidden `#gv-data-cache` field contains text used as a hint target
- **WHEN** note-link and hint rendering run
- **THEN** that field's text remains unchanged for target extraction
- **AND** it is not converted into a displayed note link

#### Scenario: A field contains a link plus rich surrounding markup

- **GIVEN** a field contains a supported note-link marker inside or beside formatted HTML
- **WHEN** note-link rendering runs
- **THEN** the marker becomes a link
- **AND** surrounding formatting and unrelated links remain intact
- **AND** marker text is treated as text and cannot create nested anchors or markup from its title

#### Scenario: An escaped opening bracket occurs in the note-link title

- **GIVEN** an eligible field contains `[\[reference|nid0000000000001]`
- **WHEN** note-link rendering runs
- **THEN** the link title displays `[reference`
- **AND** the existing platform-specific destination is retained

Supported markers MUST be contiguous within one text node. A marker split by formatting markup, malformed, or located in an attribute or in `<style>`, `<script>`, or `<template>` content remains literal and MUST NOT alter that non-prose content. Existing anchors MUST NOT be nested.

#### Scenario: Link rendering is repeated

- **GIVEN** a note-link marker has already been rendered
- **WHEN** the rendering routine runs again
- **THEN** the link is not nested, duplicated, or corrupted

### Requirement: Reverse-front hint rendering preserves rich field content

Progressive hint rendering on the reverse front MUST preserve supported field DOM while concealing matches. It MUST match DOM-ordered text across inline boundaries and map ranges to original text nodes. `<br>` is a newline. Block elements mark token boundaries without adding characters. Style, script, template, and pronunciation-tooltip contents MUST remain intact, invisible as prose, and excluded from matching.

#### Scenario: Yomitan glossary is processed by the reverse-front hint renderer

- **GIVEN** a processed field contains structured glossary HTML with nested lists, `<details>`, links, and an inline `<style>` block
- **WHEN** the reverse-front hint/phrase renderer runs
- **THEN** the glossary structure, details interaction, links, and field styling remain available
- **AND** CSS source text is not rendered as glossary prose
- **AND** matching vocabulary text follows the configured concealment behavior
- **AND** matching across inline markup follows the same word-boundary and phrase rules as plain text

#### Scenario: Matching text is nested in formatted elements

- **GIVEN** a concealment target occurs in text nested in supported inline or block elements
- **WHEN** hint rendering runs
- **THEN** only the matching text is transformed for concealment
- **AND** the element hierarchy and attributes are preserved

#### Scenario: Adjacent block elements contain separate words

- **GIVEN** one block ends with `Grammar` and the next begins with `schulden` without whitespace in the source HTML
- **AND** `schulden` is a concealment target
- **WHEN** hint rendering runs
- **THEN** `Grammar` remains visible and `schulden` follows the configured concealment behavior
- **AND** no whitespace or other character is inserted into the field

#### Scenario: A phrase crosses an inline formatting boundary

- **GIVEN** a field contains `to <b>board</b> a train`
- **AND** the configured target is `to board a train`
- **WHEN** hint rendering runs
- **THEN** all whitespace-delimited words overlapping that phrase match are concealed according to the configured mode
- **AND** the `<b>` element remains around `board`
- **AND** no match is created by inserting whitespace at an element boundary

#### Scenario: Ordinary plain-text fields are processed

- **GIVEN** a processed field contains plain text without rich markup
- **WHEN** hint rendering runs
- **THEN** matching and progressive reveal behavior remains compatible with current behavior

#### Scenario: Rich content contains no concealment target

- **GIVEN** a rich field contains no text matching the configured concealment targets
- **WHEN** hint rendering runs
- **THEN** the field's visible text and markup remain unchanged

#### Scenario: Empty progressive targets use the existing fallback

- **GIVEN** the configured target set is empty
- **WHEN** progressive hint rendering runs
- **THEN** the current fallback conceals all eligible words

#### Scenario: Nonmatching progressive targets leave text visible

- **GIVEN** the configured target set is nonempty but none of its targets match
- **WHEN** progressive hint rendering runs
- **THEN** the field remains visible

#### Scenario: Exclusions and pronunciation tooltips remain protected

- **GIVEN** a matching target overlaps a word in the exclusion list and the field contains a `.pronunciation-tooltip`
- **WHEN** progressive hint rendering runs
- **THEN** excluded words and the tooltip subtree remain visible and intact
- **AND** eligible matching text outside those regions follows the configured concealment behavior

#### Scenario: Show-all callers retain their existing contract

- **GIVEN** a caller uses show-all mode with matching hide targets
- **WHEN** the shared hint renderer processes the field
- **THEN** show-all mode retains its existing target matching and reveal behavior
- **AND** rich-DOM changes to progressive mode do not flatten or alter the show-all caller's content

#### Scenario: An early progressive keyboard shortcut survives asynchronous setup

- **GIVEN** progressive mode is loading exclusion words
- **AND** the user presses its keyboard shortcut before setup completes
- **WHEN** initialization finishes
- **THEN** the queued shortcut advances the progressive reveal once
- **AND** subsequent reveal reaches completion without removing preserved markup

### Requirement: Reverse-front note links remain usable with hint rendering

The reverse front MUST capture hint-target values from the unchanged hidden cache, render note links in eligible displayed fields, and then initialize hint rendering over those fields using the captured targets. Note-link rendering and hint/phrase rendering MUST compose without destroying note-link semantics. Concealment MUST NOT replace the link destination or leave the literal marker visible.

#### Scenario: A concealment target is also part of a note-link title

- **GIVEN** a note-link title contains text targeted by hint concealment
- **WHEN** both renderers finish
- **THEN** the title follows the configured concealment behavior
- **AND** the resulting note link retains its correct destination and remains navigable

#### Scenario: Clicking a concealed character inside a note link does not navigate

- **GIVEN** a note-link title contains a concealed character
- **WHEN** the user clicks that concealed character
- **THEN** the character is revealed
- **AND** that click does not navigate away

#### Scenario: Ordinary link activation retains navigation

- **GIVEN** a rendered note link has visible text
- **WHEN** the user activates the link normally
- **THEN** navigation uses the original platform-appropriate destination
- **AND** button or keyboard reveal does not activate the link
