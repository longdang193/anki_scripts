# Matching (TF)

Interactive matching UI for Anki card templates.

This package renders a simple **chip pool → category columns** interface on the front side, then renders a **grading view** on the back side (correct / wrong / missed).

It is designed to work in Anki Desktop’s reviewer WebView without a build step.

## Files

```
matching/
  _matching_front.js   # Front-side interactive matching UI
  _matching_back.js    # Back-side grading view
  README.md            # This file
```

## Data format

The package expects a field (commonly named `items`) containing **one category per line**:

```
Category A::Item 1,,Item 2,,Item 3
Category B::Item 4,,Item 5
```

- Categories and items are split by `::`
- Items inside a category are split by `,,`
- The scripts are resilient to HTML (e.g. `<br>`) because Anki fields may be rendered as HTML

## Required DOM contract

### Front

Your front template must contain:

- `#cloze[data-card]` – provides the shared Anki card-template discriminator via `data-card="{{Card}}"`
- `#tf-items-raw` – contains the raw `{{items}}` field (hidden is fine)

Example:

```html
<div id="cloze" data-card="{{Card}}">
  {{edit:Q}}
</div>

<div id="tf-items-raw" style="display:none;">{{items}}</div>

<script src="_matching_front.js"></script>
```

The front script will insert the matching UI **right after** `#cloze`.

### Back

Your back template must contain:

- `#cloze[data-card]` – use the same `data-card="{{Card}}"` value as the front
- `#tf-items-solution-raw` – contains the raw `{{items}}` field (hidden is fine)
- `#tf-match-back` – render target

Example:

```html
<div id="cloze" data-card="{{Card}}">
  {{edit:Q}}
</div>

<div id="tf-items-solution-raw" style="display:none;">{{items}}</div>
<div id="tf-match-back"></div>

<script src="_matching_back.js"></script>
```

## Persistence behavior (important)

**Goal:** Don’t show the learner their previous placements when they see the card again later, but still allow the back side to grade what they just did.

Current behavior:

- Front stores placements in **`sessionStorage`** under key:
  - `tf_match:v2:<session-id>`
- Back reads that same key from `sessionStorage` and **clears it immediately** (one-shot).

The front side creates a per-review session token in `sessionStorage`, indexed by
the shared `{{Card}}` discriminator and rendered matching payload. The back side
resolves and consumes that same token exactly once. Anki does not expose a note
UUID to these external scripts, so this keeps front/back symmetric without adding
or renaming note fields. The auto-mount signature also includes rendered cloze
content, so same-node card replacement is detected even when `{{Card}}` remains
unchanged.

This means:

- Placements persist long enough for **front → back grading**
- Placements do **not** persist across future review sessions

## Styling

This package expects the shared TF matching stylesheet to be present:

- `src/styles/matching-tf-shared.css` → deployed as `_matching-tf-shared.css`

It styles:

- `.tf-match` (front root)
- `#tf-match-back` (back root)
- `.tf-chip`, `.tf-col`, `.tf-cols`, `.tf-actions`, etc.

If the UI looks unstyled, confirm `_matching-tf-shared.css` is deployed and imported by your note type styling.

## Deployment

Deploy the scripts to `collection.media` using your existing deployment tooling.

Expected destination filenames:

- `packages/matching/_matching_front.js` → `collection.media/_matching_front.js`
- `packages/matching/_matching_back.js` → `collection.media/_matching_back.js`

(Exact deployment commands depend on your repo’s deploy scripts; see root `README.md`.)

## Troubleshooting

### Matching UI doesn’t show on the front

- Confirm the front template includes `#cloze[data-card]` and `#tf-items-raw`
- Confirm `_matching_front.js` is present in `collection.media`
- Open Anki’s inspector and check console errors

### Back side always shows all items as missed

- Ensure the learner interacted on the front (placements must exist to grade)
- Confirm both sides use the same `data-card="{{Card}}"` and matching field payload
- Confirm `sessionStorage` is available in your WebView

### Items parsing seems wrong

- Ensure you’re using `Category::ItemA,,ItemB` per line
- Avoid extra `::` in category names if possible

## Related

- Shared styles: `src/styles/matching-tf-shared.css`
- TF note type templates (examples): `note_types/TF/`
