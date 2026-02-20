# TF ClozeAnything: Matching script for field `items` and `Q`

## Goal

Implement (or adapt) the matching script/logic needed by the TF note type front template (`note_types/TF/TF_clozeanything1_01_front.html`) so that:

- Field `Q` content (rendered via `{{edit:Q}}`) can be parsed/processed consistently with the existing matching system.
- The note can support *matching logic for field items and `Q`* (as referenced by the existing matching package), reusing the same assumptions/structure found in `packages/matching/decoded/decoded-payload.pretty.js` and `packages/matching/front.html`.

## Status

**Last Updated**: 2026-02-20

### Completed Steps

- ✅ Step 1: Review existing matching logic inputs/outputs in `packages/matching/decoded/decoded-payload.pretty.js`.
- ✅ Step 2: Inspect TF note front template (`note_types/TF/TF_clozeanything1_01_front.html`) to identify where `Q` is rendered and where new logic must attach.

### Pending Steps

- ⏳ Step 3: Extract the relevant data model from `packages/matching/front.html` (options/payload shape, where `items` and `Q` live).
- ⏳ Step 4: Define the exact matching requirements for TF (`items` + `Q`) in a small, testable spec.
- ⏳ Step 5: Implement the TF-specific matching adapter script (front-template JS) that:
  - normalizes `Q` HTML/text,
  - builds `items` from `Q` when needed,
  - calls into the shared matching logic (or ports a minimal subset).
- ⏳ Step 6: Add verification cards/samples and confirm behavior in Anki (Desktop/AnkiDroid) and in plain browser.

## Preconditions

- The repository contains the matching reference implementation:
  - `packages/matching/decoded/decoded-payload.pretty.js`
  - `packages/matching/front.html`
- The TF note type uses `Cloze Anything` front-side script:
  - `<script defer src="_cloze_anything_0.4.js"></script>`
- Access to at least one example note using `note_types/TF/TF_clozeanything1_01_front.html` that exercises the relevant `Q` and (if applicable) `items` patterns.

## Steps

### Step 3: Extract reference payload/options shape from `packages/matching/front.html`

**What the reference front expects** (from `packages/matching/front.html`):

- **Field sources (DOM)**:
  - Question is rendered into a hidden field element with id `at-field-question` (template token: `{{question}}`).
  - Items are rendered into a hidden field element with id `at-field-items` (template token: `{{items}}`).

- **Runtime bootstrapping**:
  - The file defines `window.atDefaultOptions = { ... }` near the top (the match UI reads options from this global).
  - The main bundle is **embedded as base64**, then executed via:
    - `decodeBase64(encodedStr)` → `eval(decodeBase64(code))`.

- **Items parsing format** (inside the embedded bundle):
  - The app reads `items` from the element `document.getElementById(FIELD_ID("items"))` and converts it to text.
  - It expects one category per line using the delimiter `::`:

    - `CategoryName:: item1, item2, item3`

  - It builds collections by:
    - splitting by newlines,
    - filtering lines that include `::`,
    - splitting the line into `{ category, items[] }`,
    - mapping those into `{ category: { name, id }, items: [{ name, id }] }`.

- **Stable integration entrypoint**:
  - The embedded bundle exposes a stable API:
    - `window.Matching = window.Matching || {}`
    - `window.Matching.mount = function mountMatching(opts) { ... }`
  - `mountMatching(opts)` can be used by other templates (e.g., TF) to mount matching without relying on auto-boot.
  - Supported integration options (best-effort, per the integration patch):
    - `opts.promptHtml`: written into hidden `FIELD_ID("Question")` (note: **capital Q** field name in this bundle).
    - `opts.pairs`: written as JSON into hidden `FIELD_ID("items")`.
    - `opts.mode`: set on `window.__matchingMode`.
    - `opts.showNote === false`: hides the note panel.
    - `opts.root`: custom mount root (will be forced to the expected container id internally).

1. Confirm the exact `FIELD_ID()` behavior in the bundle (field-name casing: `"Question"` vs `"question"` vs `"Q"`).
2. Decide TF mapping:
   - TF’s `Q` field content should be used as `opts.promptHtml`.
   - TF’s item source must be converted into the expected `items` line format, or provide `opts.pairs` in the JSON shape the integration patch writes.
3. Document the required DOM hooks and init sequence for TF:
   - ensure the hidden `at-field-question` / `at-field-items` fields exist or are created,
   - call `window.Matching.mount()` after `Q` has been rendered into `#cloze`.

**Success criteria**:

- This plan documents:
  - where `items` come from (`#at-field-items` / `FIELD_ID("items")`),
  - where question comes from (`#at-field-question` / `FIELD_ID("Question")`),
  - the integration entrypoint (`window.Matching.mount(opts)`).
- The plan contains concrete evidence from `packages/matching/front.html`:
  - template fields: `#at-field-question` / `#at-field-items` (around lines ~13–14)
  - base64 boot/eval: `decodeBase64` + `eval(decodeBase64(code))` (around lines ~21–25)
  - integration patch: `window.Matching.mount = function mountMatching(opts) { ... }` (present in the embedded bundle; see the extracted output around where `window.Matching.mount` is defined).

### Step 4: Define TF matching requirements for `Q` + `items` (baseline = TF copy templates)

**Baseline implementation to reuse**:

- Front baseline: `note_types/TF/TF_clozeanything1_01_front copy.html`
- Back baseline: `note_types/TF/TF_clozeanything1_02_back copy.html`

This TF baseline is implemented in **vanilla DOM** (Anki-safe) and uses **localStorage** to persist the user’s placements from front → back.

#### Data sources

- **`Q` source**: rendered HTML inside `#cloze` from `{{edit:Q}}`.
- **`items` source**: Anki field `{{items}}`.
  - front baseline stores it in hidden `#tf-items-raw`
  - back baseline stores it in hidden `#tf-items-solution-raw`

#### `items` syntax (TF field format)

- Each category is one line (or `<br>`), using delimiter `::`:

  - `CategoryName::ItemA,,ItemB,,ItemC`

- Items within a category are delimited by `,,` (double comma).

#### Normalization

- Convert HTML → text:
  - replace `<br>` with `\n`
  - strip remaining tags
  - minimally decode entities
    - back baseline: only `&nbsp;`
    - front baseline: `&nbsp;`, `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`
- Normalize text:
  - replace NBSP with spaces
  - collapse whitespace
  - trim
  - lower-case

#### State model (front)

- Item id format: `id = Category + "::" + Item`.
- Placement map shape: `placed[id] = category | null`.
- Storage key: `tf_match:v1:<CardId>` where `CardId` is read from `#cloze[data-card]`.

#### Review model (back)

- Solution is derived from `{{items}}`:
  - `solution[id] = expectedCategory`
- Placement is loaded from localStorage.
- Classification:
  - **missed**: `placed[id]` is empty
  - **correct**: `placed[id] === expectedCategory`
  - **wrong**: otherwise, rendered under the *placed* category with label `Item (→ ExpectedCategory)`
- Summary:
  - show `correctCount / total`

#### Relationship to `packages/matching/front.html`

- The TF front baseline already creates hidden nodes compatible with the reference DOM ids:
  - `#at-field-question`
  - `#at-field-items`

But TF currently uses these only for compatibility/debug. The reference matching app expects a different `items` wire format, so treat TF baseline as the source of truth unless we explicitly migrate to `window.Matching.mount(opts)`.

**Success criteria**:

- A concrete mini-spec exists that matches the TF baseline behavior.
- Spec includes at least 5 example `{{items}}` inputs and expected outcomes:
  - parsed groups
  - front placement behavior
  - back grading output

### Step 5: Implement TF matching by reusing the TF copy templates (preferred path)

1. Keep TF baseline behavior (vanilla DOM + localStorage) as the initial implementation target.
2. Port matching code blocks with minimal diff:
   - `note_types/TF/TF_clozeanything1_01_front copy.html` → `note_types/TF/TF_clozeanything1_01_front.html`
   - `note_types/TF/TF_clozeanything1_02_back copy.html` → `note_types/TF/TF_clozeanything1_02_back.html`
3. Ensure shared identifiers are consistent:
   - `storageKey()` logic matches on both sides
   - item id format `Category::Item` matches on both sides
4. Optional follow-up (only if needed): add an adapter to call `window.Matching.mount(opts)`.

**Success criteria**:

- Front renders TF matching UI for any note with `{{items}}`.
- Front saves placements and they are visible on the back.
- Back grading matches the TF copy template:
  - correct/wrong/missed colors
  - wrong chips labeled with `→ ExpectedCategory`
  - summary `X / total correct`
- No regressions to `Cloze Anything` or waveform behavior.

### Step 6: Verification and sample fixtures

1. Create 3–5 sample notes (or JSON fixtures) representing realistic TF `Q` values:
   - plain text,
   - HTML,
   - cloze deletions,
   - multiple potential items.
2. Add a simple debug mode (flag) that prints:
   - normalized `Q`,
   - derived `items`,
   - match decisions.
3. Validate on:
   - Anki Desktop (QtWebEngine),
   - AnkiDroid (WebView) if relevant,
   - plain browser by opening exported HTML.

**Success criteria**:

- All sample notes produce the expected match outputs.
- No environment-specific failures (e.g., missing APIs).

## Success Criteria (Overall)

- TF note type has a clear, documented mapping from `Q` → normalized text → matchable `items`.
- The TF matching behavior aligns with the existing matching system’s payload assumptions.
- The implementation is robust across Anki rendering environments and does not break `Cloze Anything` or the optional waveform feature.
