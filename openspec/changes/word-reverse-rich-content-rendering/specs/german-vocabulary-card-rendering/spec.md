## ADDED Requirements

### Requirement: Reverse card note links render on both sides

The German vocabulary `WORD_(REVERSE)` card MUST render supported note-link markers on its front and back using the same destinations and escaping behavior.

#### Scenario: Reverse-front context contains a note-link marker

- **GIVEN** a `WORD_(REVERSE)` front field contains `[Unterstützung|nid1718783286245]`
- **WHEN** the front finishes rendering
- **THEN** the marker is presented as a link with the platform-appropriate destination
- **AND** the literal marker syntax is not shown

#### Scenario: A field contains a link plus rich surrounding markup

- **GIVEN** a field contains a supported note-link marker inside or beside formatted HTML
- **WHEN** note-link rendering runs
- **THEN** the marker becomes a link
- **AND** surrounding formatting and unrelated links remain intact

#### Scenario: Link rendering is repeated

- **GIVEN** a note-link marker has already been rendered
- **WHEN** the rendering routine runs again
- **THEN** the link is not nested, duplicated, or corrupted

### Requirement: Reverse-front hint rendering preserves rich field content

When reverse-front hint/phrase rendering processes a field, it MUST preserve supported HTML structure and behavior while concealing matching text. Style, script, and template contents MUST NOT be emitted as visible card text or treated as phrase text.

#### Scenario: Yomitan glossary is processed by the reverse-front hint renderer

- **GIVEN** a processed field contains structured glossary HTML with nested lists, `<details>`, links, and an inline `<style>` block
- **WHEN** the reverse-front hint/phrase renderer runs
- **THEN** the glossary structure, details interaction, links, and field styling remain available
- **AND** CSS source text is not rendered as glossary prose
- **AND** matching vocabulary text follows the configured concealment behavior

#### Scenario: Matching text is nested in formatted elements

- **GIVEN** a concealment target occurs in text nested in supported inline or block elements
- **WHEN** hint rendering runs
- **THEN** only the matching text is transformed for concealment
- **AND** the element hierarchy and attributes are preserved

#### Scenario: Ordinary plain-text fields are processed

- **GIVEN** a processed field contains plain text without rich markup
- **WHEN** hint rendering runs
- **THEN** matching and progressive reveal behavior remains compatible with current behavior

#### Scenario: Rich content contains no concealment target

- **GIVEN** a rich field contains no text matching the configured concealment targets
- **WHEN** hint rendering runs
- **THEN** the field's visible text and markup remain unchanged

### Requirement: Reverse-front note links remain usable with hint rendering

Note-link rendering and hint/phrase rendering MUST compose without destroying note-link semantics. Concealment MUST NOT replace the link destination or leave the literal marker visible.

#### Scenario: A concealment target is also part of a note-link title

- **GIVEN** a note-link title contains text targeted by hint concealment
- **WHEN** both renderers finish
- **THEN** the title follows the configured concealment behavior
- **AND** the resulting note link retains its correct destination and remains navigable
