# Anki Card Scripts

A collection of modular, reusable Anki card templates with shared scripts and styles. This repository contains card types for German vocabulary learning and speaking practice.

## Project Structure

```text
anki_scrips/
├── src/                         # Shared JavaScript modules and styles (used by all card types)
│   ├── audioAutoplay.js        # Auto-play pronunciation audio
│   ├── audioReplay.js          # Keyboard replay for native audio
│   ├── pronunciationTooltips.js # Convert [(...)] markers to tooltips
│   ├── contextHighlighter.js   # Bold matching words in contexts
│   ├── separators.js           # Apply separators to <br>-delimited content
│   ├── concealWords.js         # Progressive word reveal functionality
│   ├── blurReveal.js           # Progressive letter reveal for blurred text
│   ├── domUtils.js             # Shared DOM utilities (escapeRegExp, getTextNodes, etc.)
│   ├── stringUtils.js          # Shared string utilities
│   ├── blur-exclude-words.txt  # Exclusion words for blur/reveal (never blurred)
│   └── styles/                 # Shared CSS styles
│       ├── card-base-shared.css    # Common base styles (colors, fonts, responsive, night mode)
│       └── tooltip-shared.css      # Common pronunciation tooltip styles
├── tools/                      # Deployment and automation scripts
│   ├── deploy-media.ps1        # Unified deployment script (PowerShell)
│   ├── deploy-config.json      # Deployment configuration (file mappings)
│   ├── note-type-config.json   # Note type definitions (fields, templates)
│   ├── setup_note_types.py     # Automated note type creation/update
│   └── generate_template_variants.py  # Generate template variants with different field indices
├── packages/                    # Reusable libraries/packages
│   ├── wavesurfer_anki/        # Audio player library (standalone package)
│   │   └── src/                # Player source files
│   ├── cloze_anything/         # Cloze deletion library
│   │   ├── _cloze_anything_0.4.js      # Original cloze script (dots/blanks)
│   │   └── _cloze_anything_blur_0.1.js # Blur/reveal version for cloze patterns
│   └── matching/               # Matching interaction package (TF)
│       ├── _matching_front.js  # Front interactive matching logic
│       └── _matching_back.js   # Back grading view
└── note_types/                 # All card type packages
    ├── german_vocab/           # German vocabulary cards
    ├── listening/              # Listening practice cards
    ├── speaking/               # Speaking practice cards
    ├── speaking_a2/            # Speaking A2 level cards
    └── TF/                     # TF card type
```

## Naming Conventions (Canonical)

This is the **single source of truth** for file naming conventions. All packages should follow these patterns.

### Shared Scripts

- **Location**: Root `src/` directory (source code)
- **Naming in source**: `scriptname.js` (e.g., `audioAutoplay.js`)
- **Deployment**: Copied to `collection.media` root as `_scriptname.js` (with `_` prefix)
- **Examples**:
  - Source: `src/audioAutoplay.js` → Deployed: `collection.media/_audioAutoplay.js`
  - Source: `src/audioReplay.js` → Deployed: `collection.media/_audioReplay.js`
  - Source: `src/blurReveal.js` → Deployed: `collection.media/_blurReveal.js`

### Package-Specific Styles

- **Location**: `{package}/styles/` directory
- **Naming**: `_<package>_filename.css` (with package prefix)
- **Deployment**: Copied to `collection.media` as `_<package>_filename.css`
- **Examples**:
  - `_gv_card-base.css` (german_vocab)
  - `_sa2_card-base.css` (speaking_a2)

### Shared Styles

- **Location**: Root `src/styles/` directory
- **Naming in source**: `*-shared.css` (e.g., `card-base-shared.css`)
- **Deployment**: Copied to `collection.media` root as `_*-shared.css` (with `_` prefix)
- **Examples**:
  - Source: `src/styles/card-base-shared.css` → Deployed: `collection.media/_card-base-shared.css`
  - Source: `src/styles/tooltip-shared.css` → Deployed: `collection.media/_tooltip-shared.css`
  - Source: `src/styles/matching-tf-shared.css` → Deployed: `collection.media/_matching-tf-shared.css`
- **Usage**: Package-specific styles import shared styles via `@import url("_card-base-shared.css")`

### Package-Specific Scripts

- **Location**: `{package}/src/` directory (for packages like wavesurfer_anki)
- **Naming**: Files keep their original names (e.g., `_player.js`)
- **Deployment**: Copied to `collection.media` as-is (with `_` prefix already in filename)
- **Examples**: `_player.js`, `_player.css` (wavesurfer_anki package)

**Package Prefixes:**

- `gv` = german_vocab
- `sa2` = speaking_a2

## Shared Scripts and Styles

All shared scripts and styles are located in the root `src/` directory (source code) and are deployed to Anki's `collection.media` folder with `_` prefix in the filename.

### Available Modules

- **`audioAutoplay.js`**: Automatically plays pronunciation audio when card is shown using Anki's `onShownHook`
- **`audioReplay.js`**: Replays native audio from a keyboard shortcut without owning autoplay
- **`pronunciationTooltips.js`**: Converts `[(...)]` markers in text into hoverable tooltip dots
- **`contextHighlighter.js`**: Bolds matching words (word, base form, variants) in context examples
- **`separators.js`**: Applies visual separators to content delimited by `<br>` tags
- **`concealWords.js`**: Progressive word reveal functionality for reversed cards
- **`blurReveal.js`**: Progressive letter reveal for blurred text (used in speaking cards). Supports:
  - Word-by-word blur/reveal (default when `hide_1` is empty)
  - Phrase hiding (when `hide_1` has content) - blurs only specified phrases in `de_1` and `note_1`
- **`cloze_anything_blur_0.1.js`**: Cloze patterns with blur/reveal functionality. Processes `((c1::content::hint))` patterns and applies blur/reveal instead of dots. See [packages/cloze_anything/README.md](packages/cloze_anything/README.md) for details.
- **`domUtils.js`**: Shared DOM utilities (escapeRegExp, getTextNodes, markProcessed, whenDOMReady, etc.)
- **`stringUtils.js`**: Shared string utilities (re-exports escapeRegExp from domUtils)

### Using Shared Scripts

Import shared scripts in your templates using ES module syntax:

```html
<script type="module">
  import { initPronunciationAutoplay } from "./_audioAutoplay.js";
  import { wrapPronunciations } from "./_pronunciationTooltips.js";
  
  initPronunciationAutoplay({ selector: "#audio-container" });
  wrapPronunciations(".expression-text");
</script>
```

### Pronunciation annotations

In `VOCAB (German) ver 3` and `T-F_Obsidian-v2`, append a marker such as
`reibungslos [(ˈʁaɪ̯bʊŋsloːs)]` to visible text. The reviewer keeps the word and
shows a compact pronunciation dot; hover, tap or focus it to read the annotation.
The stored fields and audio lookup identity remain unchanged. Markers in hidden
cloze content must not expose the answer before reveal. Audio, raw matching data,
diagram source, code blocks and other non-display data are not rewritten.
Deploy the updated templates and shared media together; no new fields are required.

### Using Shared Styles

Package-specific styles can import shared base styles:

```css
@import url("_card-base-shared.css");
@import url("_tooltip-shared.css");

/* Package-specific CSS variables (reference shared values) */
:root {
  --gv-font-heading: var(--shared-font-heading);
  --gv-color-accent: var(--shared-color-accent);
  /* ... package-specific overrides ... */
}
```

See `note_types/german_vocab/styles/card-base.css` and `note_types/speaking_a2/styles/card-base.css` for examples.

## Deployment Workflow

### Prerequisites

1. Locate your Anki `collection.media` folder:
   - **Windows**: `%APPDATA%\Anki2\User 1\collection.media` (typically `C:\Users\<YourName>\AppData\Roaming\Anki2\User 1\collection.media`)

2. Set the `ANKI_MEDIA` or `ANKI_MEDIA_PATH` environment variable (optional):

   ```powershell
   $env:ANKI_MEDIA = "C:\path\to\collection.media"
   # or
   $env:ANKI_MEDIA_PATH = "C:\path\to\collection.media"
   ```

   The script will auto-detect common locations if not set.

### Deploying Files

Use the unified deployment script to copy files to Anki's media folder.

Compact playback icons on both sides use the existing shared
`_card-base-shared.css`. Native replay links still use Anki's own handlers.
To update an existing collection, deploy the shared media and WaveSurfer files,
and update the WORD front and Listening front from the repository. No note
fields or Custom Scheduling changes are needed.


Make sure you're in the project root directory (`anki_scrips/`) before running:

```powershell
# Navigate to project root (if not already there)
cd "C:\path\to\anki_scrips"

# Deploy all packages (default)
.\tools\deploy-media.ps1 all

# Or if calling from another shell:
powershell -ExecutionPolicy Bypass -File .\tools\deploy-media.ps1 all

# Deploy specific package
.\tools\deploy-media.ps1 gv         # german_vocab and its media dependencies
.\tools\deploy-media.ps1 sa2        # speaking_a2 only
.\tools\deploy-media.ps1 wavesurfer # wavesurfer_anki only
```

**Note**: If you encounter execution policy errors, use the `-ExecutionPolicy Bypass` flag or run PowerShell as Administrator and set the execution policy: `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`

The script will:

1. Copy shared scripts from `src/` to `collection.media` root with `_` prefix in filename (e.g., `src/audioAutoplay.js` → `collection.media/_audioAutoplay.js`)
2. Copy shared data files from `src/` to `collection.media` root (e.g., `src/blur-exclude-words.txt` → `collection.media/_blur-exclude-words.txt`)
3. Copy shared styles from `src/styles/` to `collection.media` root (e.g., `src/styles/card-base-shared.css` → `collection.media/_card-base-shared.css`)
4. Copy package-specific styles with package prefix (`_gv_`, `_sa2_`)
5. Copy package-specific files (e.g., wavesurfer_anki files, cloze_anything files)
6. All files are placed directly in `collection.media` root (no subfolders)

**Important**: After deployment, restart Anki's preview or sync devices to pick up changes.

## Adding New Card Types

To add a new card type:

1. **Create package directory**: `note_types/{package_name}/`
2. **Create styles directory**: `note_types/{package_name}/styles/`
3. **Create templates**: `note_types/{package_name}/*.html`
4. **Use shared scripts**: Import from `collection.media` (files deployed from `src/` with `_` prefix)
5. **Use shared styles**: Import shared styles in your `card-base.css` via `@import url("_card-base-shared.css")`
6. **Follow naming conventions**: Use package prefix for styles (e.g., `_<prefix>_card-base.css`)
7. **Update deployment config**: Add package mapping to `tools/deploy-config.json` (scripts read from this file automatically)
8. **Update note type config**: Add note type definition to `tools/note-type-config.json` (see [CREATE_NEW_NOTE_TYPE.md](docs/CREATE_NEW_NOTE_TYPE.md))
9. **Create README**: Document the card type in `note_types/{package_name}/README.md` (reference root README for conventions)

The script validates selected assets and dependencies before writing, and leaves
byte-identical media files untouched. A full deployment still checks all
packages. Updates are staged first, and a caught write failure rolls back
changes already made. Don't run two deployments at once or sync media during
deployment. Rollback is not crash recovery; if it fails, backup paths are reported.

### Example Package Structure

```text
my_package/
├── styles/
│   ├── card-base.css          # Imports shared styles, will deploy as _mp_card-base.css
│   └── card-components.css   # Package-specific components, will deploy as _mp_card-components.css
├── my_card_front.html
├── my_card_back.html
└── README.md
```

## Automated Note Type Setup

Use the Python script to automatically create or update Anki note types.

### Quick Start

1. **Install AnkiConnect plugin**:

   - Open Anki → Tools → Add-ons
   - Click "Get Add-ons"
   - Enter code: `2055492159`
   - Restart Anki

2. **Install Python dependencies**:

   ```bash
   pip install requests
   ```

3. **Run setup script**:

   ```bash
   # Setup a specific note type
   python tools/setup_note_types.py ex_1
   
   # Setup all note types defined in configuration
   python tools/setup_note_types.py --all
   
   # Show usage and available note types
   python tools/setup_note_types.py
   ```

The script will:

- Load note type definitions from `tools/note-type-config.json`
- Automatically detect if note type exists (update) or needs creation
- **Automatically add missing fields** using AnkiConnect's `modelFieldAdd` action
- Create/update all fields and templates
- Read templates from HTML files based on configuration
- Automatically rename templates when config template names don't match existing ones

**Note**: If you add new fields to `note-type-config.json`, the script will automatically detect and add them to existing note types. Fields are added in order based on their `ord` value in the configuration.

### Generating Template Variants

If you need multiple similar templates with different field indices (e.g., `ex_1`, `ex_2`, `ex_3` with fields `de_1`/`en_1`, `de_2`/`en_2`, `de_3`/`en_3`), use the template generation script:

```bash
# Generate ex_2 and ex_3 variants from ex_1
python tools/generate_template_variants.py 1 2,3 speaking_a2

# Generate ex_2 variant only
python tools/generate_template_variants.py 1 2 speaking_a2

# Generate multiple variants
python tools/generate_template_variants.py 1 2,3,4 speaking_a2
```

The script will:

- Read base templates (e.g., `ex_1_front.html`, `ex_1_back.html`)
- Replace all field indices (`de_1` → `de_2`, `en_1` → `en_2`, etc.)
- Update metadata comments
- Generate new template files (e.g., `ex_2_front.html`, `ex_2_back.html`, `ex_3_front.html`, `ex_3_back.html`)

**Example workflow:**

1. Generate template files: `python tools/generate_template_variants.py 1 2,3 speaking_a2`
2. Update `tools/note-type-config.json` to include the new templates
3. Run setup script: `python tools/setup_note_types.py ex_1`

### Creating a New Note Type

**📖 See detailed guide**: [`docs/CREATE_NEW_NOTE_TYPE.md`](docs/CREATE_NEW_NOTE_TYPE.md)

**Quick steps**:

1. Identify fields from your template files (`{{FieldName}}`)
2. Place templates in `note_types/{package}/{note_type}_front.html` and `*_back.html`
3. Add note type definition to `tools/note-type-config.json`:

   ```json
   {
     "note_types": {
       "your_note_type_key": {
         "name": "Your_Note_Type_Name",
         "package": "package_name",
         "front_template": "your_note_type_front.html",
         "back_template": "your_note_type_back.html",
         "template_name": "Card 1",
         "fields": [
           {"name": "field1", "ord": 0},
           {"name": "field2", "ord": 1}
         ]
       }
     }
   }
   ```

4. Run:

   ```bash
   python tools/setup_note_types.py your_note_type_key
   ```

## DOM Structure Preservation

**Critical**: When creating or modifying JavaScript modules, **always preserve the original DOM structure**. This is essential for:

1. Anki's `{{edit:}}` field editing functionality
2. Other scripts that may process the same elements
3. Maintaining event listeners and script interactions

**Best Practices:**

- Use `createTreeWalker` to traverse text nodes
- Use `createDocumentFragment` and `replaceChild` instead of `innerHTML`
- Store original text in `data-*` attributes when needed
- Only modify specific nodes rather than replacing entire element contents

See `src/contextHighlighter.js` and `src/blurReveal.js` for examples of safe DOM manipulation.

## Cloze Patterns with Blur/Reveal

The `cloze_anything_blur_0.1.js` script extends the original cloze functionality to support blur/reveal instead of dots for patterns with hints.

### Usage

Use the format `((c1::content::hint))` in your card templates:

```html
<div id="cloze" data-card="{{Card}}">
  Mit meinen Freunden ((c1::mache ich viele verschiedene Dinge::a lot of activities with friends)).
</div>

<button id="hint-button" class="hint-button" type="button">
  Show Hint (L)
</button>

<script defer src="_cloze_anything_blur_0.1.js"></script>
```

### Features

- **Blur instead of dots**: When a hint is present (`((c1::content::hint))`), content is blurred instead of replaced with dots
- **Progressive reveal**: Click the hint button or press 'L' to reveal letters progressively
- **Backward compatible**: Patterns without hints (`((c1::content))`) still use dots/blanks
- **Keyboard shortcut**: Press 'L' key to trigger reveal (with debounce to prevent conflicts with audio player)
- **Exclusion words**: Words in `_blur-exclude-words.txt` are never blurred (e.g., common words like `ich`, `er`, `sie`)

### Configuration

Add data attributes to the `#cloze` element:

- `data-cloze-blur-hint-display`: `'inline'` (default), `'tooltip'`, or `'none'`
- `data-cloze-reveal-button`: Selector for reveal button (default: `'#hint-button'`)
- `data-cloze-reveal-step`: Number of letters to reveal per click (default: `1`)

### Deployment

The script is deployed as part of shared scripts:

```powershell
.\tools\deploy-media.ps1 all
```

This deploys:

- `packages/cloze_anything/_cloze_anything_blur_0.1.js` → `collection.media/_cloze_anything_blur_0.1.js`
- `src/blur-exclude-words.txt` → `collection.media/_blur-exclude-words.txt` (exclusion words file)

### Exclusion Words

The script automatically loads exclusion words from `_blur-exclude-words.txt` in your `collection.media` folder. Words listed in this file (one per line) will never be blurred, even when the rest of the text is blurred.

**Default exclusion words** (if file is not found): `ich`, `er`, `sie`

**Example file content:**

```text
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

The file is loaded asynchronously and cached. If the file cannot be loaded, the script falls back to the default exclusion list.

## Package Documentation

- **[note_types/german_vocab/README.md](note_types/german_vocab/README.md)**: German vocabulary card documentation
- **[note_types/speaking_a2/README.md](note_types/speaking_a2/README.md)**: Speaking practice card documentation
- **[packages/wavesurfer_anki/README.md](packages/wavesurfer_anki/README.md)**: Audio player library documentation
- **[packages/cloze_anything/README.md](packages/cloze_anything/README.md)**: Cloze patterns with blur/reveal functionality

## Anki Template SSOT Management

Use [the Anki template management skill](.agents/skills/anki-template-management/SKILL.md) and [the Anki Template SSOT Rule](docs/superpowers/rules/anki-template-ssot.md) when maintaining `VOCAB (German) v3`, `TF_Obsidian-v2`, or another note type. Git-tracked templates, styles, shared media, and `tools/note-type-config.json` are canonical; Anki and `collection.media` are generated runtime state.

## Adaptive review package

The VOCAB WORD and Langcloze front layouts share a read-only interval lookup,
platform bridge, optional review-count request and stage resolver. For future
adaptive card types, use [the adaptive review package](packages/adaptive_review/README.md)
rather than duplicating platform scheduling logic. The existing Desktop hook
works unchanged; `gv` and `langcloze` deployments include the common asset.

## Adaptive Langcloze

The optional `langcloze` note type is a fork of `T-F_Obsidian-v2` with the same 38 fields and 15 cards. Only the five reversed ClozeAnything templates use adaptive word blur rather than type-in. See [Langcloze setup and scheduling](note_types/langcloze/README.md).
