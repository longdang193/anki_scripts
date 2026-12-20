# Cloze Anything - Blur/Reveal Extension

An extension of the original `cloze_anything` script that supports blur/reveal functionality instead of dots for cloze patterns with hints.

## Overview

The `_cloze_anything_blur_0.1.js` script processes cloze deletion patterns and applies blur/reveal effects when hints are present, providing a more interactive learning experience.

## Files

```
cloze_anything/
  _cloze_anything_0.4.js          # Original version (dots/blanks)
  _cloze_anything_0.5.js          # Profile-aware runtime used by TF ClozeAnything templates
  _cloze_anything_blur_0.1.js     # Blur/reveal version
  README.md                        # This file
```

## Pattern Format

### With Hint (Blur/Reveal)

```
((c1::content::hint))

INSTARTc1::content::hint::INEND
```

**Example:**
```
Mit meinen Freunden ((c1::mache ich viele verschiedene Dinge::a lot of activities with friends)).
```

- **Content**: "mache ich viele verschiedene Dinge" (gets blurred)
- **Hint**: "a lot of activities with friends" (gets displayed)

### Without Hint (Dots/Blanks)

```
((c1::content))
```

Uses the original behavior (dots/blanks) for backward compatibility.

## Usage

### Basic Setup

1. **HTML Structure:**

```html
<div id="cloze" data-card="{{Card}}">
  <div id="transcript">{{edit:transcript}}</div>
</div>

<button id="hint-button" class="hint-button" type="button">
  Show Hint (L)
</button>

<script defer src="_cloze_anything_blur_0.1.js"></script>
```

2. **Card Template Format:**

Use the pattern `((c1::content::hint))` in your transcript field:

```
Mit meinen Freunden ((c1::mache ich viele verschiedene Dinge::a lot of activities with friends)).
```

### Configuration Options

Add data attributes to the `#cloze` element:

| Attribute | Default | Description |
|-----------|---------|-------------|
| `data-cloze-blur-hint-display` | `'inline'` | How to display hint: `'inline'`, `'tooltip'`, or `'none'` |
| `data-cloze-reveal-button` | `'#hint-button'` | CSS selector for the reveal button |
| `data-cloze-reveal-step` | `1` | Number of letters to reveal per click |

**Example:**

```html
<div id="cloze" 
     data-card="{{Card}}"
     data-cloze-blur-hint-display="inline"
     data-cloze-reveal-button="#hint-button"
     data-cloze-reveal-step="1">
  <div id="transcript">{{edit:transcript}}</div>
</div>
```

## Features

### Answer-side emphasis

The back template must contain an element with `id="back"`, and the cloze
container must keep `data-card="{{Card}}"` so the script can identify the
current number. Every occurrence of that number is underlined at full opacity.
Other numbered clozes keep their normal text contrast and get a translucent
gold underline. Surrounding text and typed answer feedback are unchanged.
Override `--cloze-other-underline-color` in the note type’s styling to adjust
the underline color or alpha. Question-side visibility and
reveal behavior are unchanged.

### Blur/Reveal Behavior

- **Initial state**: Content is fully blurred
- **Progressive reveal**: Click button or press 'L' to reveal letters one at a time
- **Word-by-word**: Each word reveals independently
- **Excluded words**: Words in the exclusion list are never blurred (configurable via `_blur-exclude-words.txt`)

### Exclusion Words

The script automatically loads exclusion words from `_blur-exclude-words.txt` in your `collection.media` folder. Words in this file (one per line) will never be blurred, even when the rest of the text is blurred.

**Default exclusion words** (if file is not found): `ich`, `er`, `sie`

**File format:**
```
ich
er
sie
Tag
sehr
und
um
muss
wir
du
auch
```

The file is loaded asynchronously and cached to avoid repeated requests. If the file cannot be loaded, the script falls back to the default exclusion list.

**Deployment:** The exclusion words file is deployed as part of shared data:
- Source: `src/blur-exclude-words.txt`
- Destination: `collection.media/_blur-exclude-words.txt`

### Keyboard Shortcut

- **'L' key**: Triggers reveal (same as clicking button)
- **Debounce**: 150ms to prevent rapid repeated triggers
- **Smart handling**: Only processes if blurred items exist (avoids conflicts with audio player)

### Hint Display Modes

1. **Inline** (default): Hint appears as text before the blurred content
2. **Tooltip**: Hint appears as a tooltip icon (💡) on hover
3. **None**: Hint is stored but not displayed

## Deployment

The script is deployed as part of shared scripts using the unified deployment script:

```powershell
# Deploy all packages (includes cloze_anything_blur_0.1.js)
.\tools\deploy-media.ps1 all
```

**Deployment path:**
- Source: `packages/cloze_anything/_cloze_anything_0.5.js`
- Destination: `collection.media/_cloze_anything_0.5.js`
- Source: `packages/cloze_anything/_cloze_anything_blur_0.1.js`
- Destination: `collection.media/_cloze_anything_blur_0.1.js`

**Exclusion words file:**
- Source: `src/blur-exclude-words.txt`
- Destination: `collection.media/_blur-exclude-words.txt`

## Styling

The script uses the following CSS classes (add to your card stylesheet):

```css
/* Blurred letters */
.blurred-rest {
  display: inline-block;
  filter: blur(8px);
  user-select: none;
  transition: filter 0.3s ease;
}

/* Word containers */
.exp-word {
  color: var(--color-accent);
  font-weight: 600;
}

/* Cloze blur item container */
.cloze-blur-item {
  display: inline;
}

/* Hint display */
.cloze-hint {
  display: inline-block;
  margin-right: var(--space-xs);
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(240, 173, 78, 0.2);
  color: var(--color-accent);
  font-size: 0.9em;
  font-style: italic;
}

/* Hint button */
.hint-button {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  margin: var(--space-md) auto;
  padding: 0.6rem 1.5rem;
  border: none;
  border-radius: 999px;
  background: rgba(240, 173, 78, 0.8);
  color: #fff;
  font-size: 1rem;
  cursor: pointer;
  transition: transform 0.2s ease, background 0.2s ease;
}

.hint-button:hover:not(:disabled) {
  transform: translateY(-1px);
  background: rgba(240, 173, 78, 1);
}

.hint-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

See `note_types/german_vocab/styles/card-components.css` for a complete example.

## Backward Compatibility

- Patterns without hints (`((c1::content))`) still use dots/blanks (original behavior)
- All original `cloze_anything_0.4.js` features are preserved
- Can be used alongside the original script if needed

## Differences from Original

| Feature | Original (`0.4`) | Blur Version (`blur_0.1`) |
|---------|-------------------|---------------------------|
| Pattern with hint | Shows dots + hint | Shows blurred content + hint |
| Pattern without hint | Shows dots/blanks | Shows dots/blanks (same) |
| Reveal mechanism | N/A | Progressive letter reveal |
| Keyboard shortcut | N/A | 'L' key support |

## Troubleshooting

### Blur Not Working

- Ensure `_cloze_anything_blur_0.1.js` is deployed to `collection.media`
- Check that `#cloze` element exists with `data-card` attribute
- Verify hint button exists with ID matching `data-cloze-reveal-button`
- Check browser console for JavaScript errors

### Keyboard Shortcut Not Working

- Ensure no other scripts are intercepting 'L' key (e.g., audio player)
- The script uses capture phase to handle events first
- Check that blurred items exist (script only processes if items found)

### Hint Not Displaying

- Check `data-cloze-blur-hint-display` attribute value
- Verify CSS for `.cloze-hint` is loaded
- Ensure hint format is correct: `((c1::content::hint))` or `INSTARTc1::content::hint::INEND`.
- `INSTARTcN::...::INEND` is Mermaid-safe shorthand; the second `::` is the explicit closing delimiter.

### Exclusion Words Not Working

- Ensure `_blur-exclude-words.txt` is deployed to `collection.media`
- Check file format (one word per line, lowercase recommended)
- Verify file is accessible (check browser console for loading errors)
- If file is missing, script will use default exclusion words (`ich`, `er`, `sie`)

### Button Not Revealing

- Verify button selector matches `data-cloze-reveal-button`
- Check that `.exp-word` spans exist (created during processing)
- Ensure CSS for `.blurred-rest` is loaded

## Related Documentation

- [Root README.md](../../README.md): Project structure and deployment
- [Implementation Plan](../../docs/implementation_plans/20250127-0000-cloze-blur-reveal-feature.plan.md): Detailed implementation details

## Credits

- Original `cloze_anything` by Matthew Hayes (2019-2021)
- Blur/reveal extension based on `blurReveal.js` utilities

