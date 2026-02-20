# Speaking A2 Card Templates

Anki card templates for speaking practice at A2 level. The `ex_1` note type provides English-to-German practice with progressive reveal functionality.

> **Note**: For naming conventions and shared scripts documentation, see the [root README.md](../../README.md).

## Note Type: ex_1

The `ex_1` note type is designed for speaking practice where:

- **Front**: Shows English expression, German is blurred with progressive letter reveal
- **Back**: Shows German expression, English translation, and audio playback

## Files

```
speaking_a2/
  ex_1_front.html              # Front template (English + blurred German)
  ex_1_back.html               # Back template (German + English + audio)
  styles/
    card-base.css              # Base layout, typography, responsive design
    card-components.css        # Blur/reveal, tooltips, buttons
```

## Field Definitions

The `ex_1` note type includes the following fields:

### Used in Templates

- **`de_1`** (German): German expression displayed on back, blurred on front
- **`en_1`** (English): English expression displayed on front and back
- **`de_audio_1`** (German Audio): Audio file for German pronunciation (autoplays on back)
- **`de_wave_1`** (German Wave): Optional waveform visualization for German audio
- **`hide_1`** (Hide Phrases): Phrases to hide in `de_1` and `note_1`, separated by semicolons (e.g., "test;Guten Tag"). If empty, uses default word-by-word blur on `de_1` and uses `de_1` as source for `note_1`
- **`note_1`** (Example Note): Example sentence or context showing the expression in use

### Reserved for Future Use

- **`en_audio_1`** (English Audio): Reserved for English pronunciation audio
- **`en_wave_1`** (English Wave): Reserved for English waveform visualization
- **`reverse_1`** (Reverse): Reserved for reverse card functionality

## Features

### Front Template (`ex_1_front.html`)

- Displays English expression (`en_1`)
- Shows German expression (`de_1`) with blur effect
- "Show Hint" button for progressive letter reveal
- Uses `blurReveal.js` module for reveal functionality
- **Blur Behavior**:
  - **If `hide_1` has content**: Phrases from `hide_1` are blurred in both `de_1` and `note_1` (if present) using phrase hiding
  - **If `hide_1` is empty**: `de_1` uses word-by-word blur (default), and `note_1` uses phrase hiding with `de_1` as the source
- Clicking "Show Hint" reveals letters progressively in both the main expression and hidden phrases

### Back Template (`ex_1_back.html`)

- Displays German expression (`de_1`) at top
- Shows English translation (`en_1`) below separator
- Auto-plays German audio (`de_audio_1`) when card is shown
- Optional waveform display (`de_wave_1`) if field has content
- Pronunciation tooltips support for `[(...)]` markers

## How to Deploy

Use the **unified deployment script** at the repository root. See [root README.md](../../README.md#deployment-workflow) for details.

**Quick start:**

**PowerShell:**

```powershell
# Deploy speaking_a2 package
.\tools\deploy-media.ps1 sa2
```

The script copies:

| Source                               | Destination in `collection.media` |
|--------------------------------------|-----------------------------------|
| `styles/card-base.css`               | `_sa2_card-base.css`               |
| `styles/card-components.css`         | `_sa2_card-components.css`       |
| Shared scripts from root `src/` | `_audioAutoplay.js`, `_pronunciationTooltips.js`, `_blurReveal.js`, etc. (deployed to `collection.media` root) |

## Automated Setup

### Generating Template Variants

If you need multiple expression templates (e.g., `ex_1`, `ex_2`, `ex_3`), use the template generation script to automatically create variants:

```bash
# Generate ex_2 and ex_3 variants from ex_1
python tools/generate_template_variants.py 1 2,3 speaking_a2

# Generate ex_2 variant only
python tools/generate_template_variants.py 1 2 speaking_a2
```

This will create `ex_2_front.html`, `ex_2_back.html`, etc. with all field indices automatically replaced (`de_1` → `de_2`, `en_1` → `en_2`, etc.).

### Setting Up Note Types

Use the Python script to automatically create or update note types:

1. **Install AnkiConnect plugin** (see [root README.md](../../README.md#automated-note-type-setup))
2. **Run setup script**:

   ```bash
   # Setup specific note type
   python tools/setup_note_types.py ex_1
   
   # Setup all note types
   python tools/setup_note_types.py --all
   ```

The script will:

- Load configuration from `tools/note-type-config.json`
- Automatically detect if note type exists (update) or needs creation
- Create/update all fields and templates
- Automatically rename templates to match config (e.g., "Card 1" → "Expression_1")
- Read templates from HTML files based on configuration

## Usage Examples

### Creating a Note

1. In Anki, select the `ex_1` note type
2. Fill in the required fields:
   - `de_1`: German expression (e.g., "Guten Tag")
   - `en_1`: English translation (e.g., "Good day")
   - `de_audio_1`: Audio file for German pronunciation
3. Optionally add:
   - `de_wave_1`: Waveform visualization
   - `note_1`: Example sentence (e.g., "Guten Tag, wie geht es dir?")
   - `hide_1`: Phrases to hide in `de_1` and `note_1`, separated by semicolons (e.g., "test;Guten Tag"). If empty, uses default word-by-word blur on `de_1`
4. Save the note

### Using the Card

**Front Side:**

- Read the English expression
- Try to recall the German expression
- Click "Show Hint" to reveal letters progressively:
  - **If `hide_1` has content**: Only phrases from `hide_1` are blurred in `de_1` and `note_1`
  - **If `hide_1` is empty**: All words in `de_1` are blurred word-by-word (default behavior)
- Continue clicking until all letters are revealed

**Back Side:**

- Review the German expression
- Listen to the auto-played audio
- Review the English translation
- Hover over pronunciation markers `[(...)]` for tooltips

## Shared Scripts Used

This card type uses the following shared scripts (deployed from root `src/` to `collection.media`):

- **`blurReveal.js`**: Progressive letter reveal for blurred text (front template)
  - `initWordByWordBlur()`: Initializes word-by-word blur/reveal (default when `hide_1` is empty)
  - `initPhraseHiding()`: Initializes phrase hiding in `de_1` and `note_1` with progressive reveal (when `hide_1` has content)
  - `renderRevealableText()`: Utility function for rendering text with progressive letter reveal
- **`audioAutoplay.js`**: Auto-play German audio when card is shown (back template)
- **`pronunciationTooltips.js`**: Convert `[(...)]` markers to hoverable tooltips (back template)

**Note**: For cloze patterns with blur/reveal (e.g., `((c1::content::hint))`), see `cloze_anything_blur_0.1.js` in the [cloze_anything package](../../packages/cloze_anything/README.md).

For details on shared scripts, see [root README.md](../../README.md#shared-scripts).

## Styling

The card uses package-specific styles with the `sa2-` prefix:

- **Base styles** (`_sa2_card-base.css`): Typography, layout, responsive design, night mode
- **Component styles** (`_sa2_card-components.css`): Blur/reveal effects, tooltips, buttons

Styles follow the naming convention: `_sa2_*.css` (see [root README.md](../../README.md#naming-conventions-canonical)).

## Troubleshooting

### Audio Not Playing

- Ensure `de_audio_1` field contains a valid audio file reference
- Check that `_audioAutoplay.js` is deployed to `collection.media`
- Verify Anki's `onShownHook` is working (check browser console in Anki inspector)

### Blur/Reveal Not Working

- Ensure `_blurReveal.js` is deployed to `collection.media`
- Check that `_sa2_card-components.css` is deployed (contains `.blurred-rest`, `.exp-word`, and `.hidden-phrase` styles)
- Verify ES modules are supported in your Anki version
- If phrase hiding isn't working:
  - Ensure `hide_1` field has content (semicolon-separated phrases)
  - Verify phrases in `hide_1` actually appear in `de_1` or `note_1` text
  - Check that `note_1` field contains the example text if you want phrase hiding there
- If word-by-word blur isn't working, ensure `hide_1` field is empty (uses default behavior)

### Templates Not Updating

- Run the deployment script again: `.\tools\deploy-media.ps1 sa2`
- Restart Anki preview or sync devices
- Clear Anki's cache if needed
