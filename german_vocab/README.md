# German Vocab Card Template

Modular HTML/CSS/JS for the German vocab card back template. The goal is to keep Anki cards clean by loading shared assets (styles + scripts) from your media folder.

## Files

```
german_vocab/
  german_vocab_card_1_back.html   # Paste into Back Template
  _styles/
    card-base.css                 # Global deck styling / layout helpers
    card-components.css           # Component-specific rules (contexts, tooltips)
  _scripts/
    contextHighlighter.js         # Bolds WORD/base/different forms in contexts
    pronunciationTooltips.js      # Converts [(…)] markers into hover dots
    audioAutoplay.js              # Auto-plays the main pronunciation audio
    separators.js                 # Applies dotted separators to <br>-delimited content
  scripts/
    deploy-media.sh               # Copies/renames assets for Anki collection.media
```

## How to Deploy

Anki only serves files that live directly in `collection.media` (no subfolders). Use the provided script to copy/rename everything with leading underscores so Anki leaves them alone.

1. Edit `scripts/deploy-media.sh` and set `ANKI_MEDIA` to your Anki profile’s media folder (or export `ANKI_MEDIA_PATH` before running).
2. Make the script executable:  
   `chmod +x german_vocab/scripts/deploy-media.sh`
3. Run it:  
   `german_vocab/scripts/deploy-media.sh`

The script copies:

| Source                               | Destination in `collection.media` |
|--------------------------------------|-----------------------------------|
| `_styles/card-base.css`              | `_gv_card-base.css`               |
| `_styles/card-components.css`        | `_gv_card-components.css`         |
| `_scripts/contextHighlighter.js`     | `_gv_contextHighlighter.js`       |
| `_scripts/pronunciationTooltips.js`  | `_gv_pronunciationTooltips.js`    |
| `_scripts/audioAutoplay.js`          | `_gv_audioAutoplay.js`            |
| `_scripts/separators.js`             | `_gv_separators.js`                |
| `_scripts/concealWords.js`           | `_gv_concealWords.js`              |

## Using the Card Template

1. Open the Anki note type, go to Back Template, and paste the contents of `german_vocab_card_1_back.html`.
2. Sync/preview to ensure the card loads `_gv_*` files from `collection.media`.
3. Whenever you change any CSS/JS, rerun `deploy-media.sh`, then refresh the preview or resync devices.

## Fields & Behaviors

| Purpose            | Field(s) used                     |
|--------------------|-----------------------------------|
| Word header        | `{{edit:WORD}}`                   |
| Phonetics          | `{{edit:Phonetic symbols}}`       |
| Pronunciation slot | `{{Pronunciation}}` (with audio)  |
| Contexts           | `{{context_de}}`, `{{context_de_2}}`, `{{context_de_3}}` |
| Gender             | `{{type::Gender}}` (optional)     |
| Bold logic cache   | `{{base_form}}`, `{{Different forms}}` |

### JS Modules
- `contextHighlighter` reads the cached spans (`data-key="word"/"base"/"variants"`) and bolds matches in `.hide_context`.
- `pronunciationTooltips` turns `[(...)]` markers inside contexts into the gray dot tooltip.
- `audioAutoplay` clicks the first `.soundLink` or `.replaybutton` inside `#audiomoney` via `onShownHook`.
- `separators` applies dotted separators to content delimited by `<br>` tags.
- `decorateArticles` highlights article markers (e.g., `[die]`, `[der]`) in the basic form field.

**Important: DOM Structure Preservation**

When creating or modifying JavaScript modules that manipulate DOM content, **always preserve the original DOM structure**. This is critical because:

1. Other scripts (like Anki's edit script) may depend on the original DOM structure
2. Using `innerHTML.replace()` can break existing event listeners and script interactions
3. Multiple scripts may need to process the same elements

**Best practices:**
- Use `createTreeWalker` to traverse text nodes
- Use `createDocumentFragment` and `replaceChild` instead of `innerHTML`
- Only modify specific nodes rather than replacing entire element contents
- See `contextHighlighter.js`, `separators.js`, and `decorateArticles` in the template for examples

Feel free to add new modules; just copy them to `collection.media` (with `_prefix`) and import them from the template.

