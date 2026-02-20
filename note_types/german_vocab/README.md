# German Vocab Card Template

Modular HTML/CSS/JS for the German vocab card templates. The goal is to keep Anki cards clean by loading shared assets (styles + scripts) from your media folder.

> **Note**: For naming conventions and shared scripts documentation, see the [root README.md](../../README.md).

## Files

```
german_vocab/
  german_vocab_card_1_01_front.html   # Front template
  german_vocab_card_1_02_back.html     # Back template
  german_vocab_card_2_reversed_01_front.html  # Reversed card template
  styles/
    card-base.css                      # Global deck styling / layout helpers
    card-components.css                # Component-specific rules (contexts, tooltips)
```

## How to Deploy

Use the **unified deployment script** at the repository root. See [root README.md](../../README.md#deployment-workflow) for details.

**Quick start:**

**PowerShell:**

```powershell
# Deploy german_vocab package
.\tools\deploy-media.ps1 gv
```

The script copies:

| Source                               | Destination in `collection.media` |
|--------------------------------------|-----------------------------------|
| `styles/card-base.css`               | `_gv_card-base.css`               |
| `styles/card-components.css`         | `_gv_card-components.css`         |
| Shared scripts from root `src/` | `_audioAutoplay.js`, `_pronunciationTooltips.js`, etc. (deployed to `collection.media` root) |

> **Note**: Shared scripts are in the root `src/` directory (source) and are deployed to `collection.media` root as `_scriptname.js` (with `_` prefix in filename). See [root README.md](../../README.md#naming-conventions-canonical) for details.

## Using the Card Template

1. Open the Anki note type, go to Back Template, and paste the contents of `german_vocab_card_1_back.html`.
2. Sync/preview to ensure the card loads `_gv_*` files from `collection.media`.
3. Whenever you change any CSS/JS, rerun `.\tools\deploy-media.ps1 gv`, then refresh the preview or resync devices.

## Fields & Behaviors

| Purpose            | Field(s) used                     |
|--------------------|-----------------------------------|
| Word header        | `{{edit:WORD}}`                   |
| Phonetics          | `{{edit:Phonetic symbols}}`       |
| Pronunciation slot | `{{Pronunciation}}` (with audio)  |
| Contexts           | `{{context_de}}`, `{{context_de_2}}`, `{{context_de_3}}` |
| Gender             | `{{type::Gender}}` (optional)     |
| Bold logic cache   | `{{base_form}}`, `{{Different forms}}` |

### Shared Scripts

This card type uses shared scripts from the root `src/` directory:

- **`contextHighlighter.js`**: Reads cached spans (`data-key="word"/"base"/"variants"`) and bolds matches in `.hide_context`
- **`pronunciationTooltips.js`**: Converts `[(...)]` markers inside contexts into hoverable tooltip dots
- **`audioAutoplay.js`**: Auto-plays the first `.soundLink` or `.replaybutton` inside `#audiomoney` via `onShownHook`
- **`separators.js`**: Applies dotted separators to content delimited by `<br>` tags
- **`concealWords.js`**: Progressive word reveal functionality for reversed cards
- **`cloze_anything_blur_0.1.js`**: Cloze patterns with blur/reveal functionality (used in speaking cards)

For details on shared scripts and DOM structure preservation, see [root README.md](../../README.md#shared-scripts).

