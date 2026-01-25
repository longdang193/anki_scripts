# Create ex_1 Note Type and Card Templates

## Goal

Create a new Anki note type `ex_1` (stored in `speaking_a2/` package folder) with front and back card templates that:

1. Display English (`en_1`) on front, German (`de_1`) blurred with progressive reveal
2. Display German and English on back with audio playback
3. Use modular, reusable scripts and styles following DRY principles
4. Support automated deployment and note type creation

**Naming clarification:**

- `ex_1` = Anki note type/model name
- `speaking_a2/` = Package/theme folder containing templates and styles for this card type

## Status

**Last Updated**: 2025-01-25

### Completed Steps

- ✅ Step 1: Reorganize shared scripts structure
- ✅ Step 2: Create blurReveal.js module
- ✅ Step 3: Create speaking_a2 styles
- ✅ Step 4: Create ex_1_front.html template
- ✅ Step 5: Create ex_1_back.html template
- ✅ Step 6: Update deployment scripts
- ✅ Step 7: Create automation script for note type setup
- ✅ Step 8: Update documentation

### Pending Steps

- None - All steps completed!

## Preconditions

- Anki is installed and accessible
- AnkiConnect plugin can be installed (for automation)
- Python 3.x available (for automation script)
- Existing `german_vocab` card structure as reference

## Steps

### Step 1: Reorganize shared scripts structure (safe migration)

Copy shared scripts from `german_vocab/_scripts/` to root `_scripts/` directory to enable reuse across card types. Use a safe migration approach to avoid breaking existing cards.

**Tasks:**

1. Create `_scripts/` directory at repo root
2. **Copy** (don't move) shared scripts from `german_vocab/_scripts/` to `_scripts/`:
   - `audioAutoplay.js`
   - `pronunciationTooltips.js`
   - `contextHighlighter.js`
   - `separators.js`
   - `concealWords.js`
3. Update `german_vocab` card templates to import from new shared location
4. Update deployment script to copy from root `_scripts/`
5. **Test**: Verify `german_vocab` cards work in Anki preview
6. **Cleanup**: After verification, delete old copies from `german_vocab/_scripts/` (keep only card-specific scripts if any)

**Migration safety:**

- Copy first, test, then delete old copies
- Keep old scripts until new imports verified
- Test in Anki preview before removing duplicates

**Success criteria:**

- `_scripts/` directory exists at repo root with all shared scripts
- `german_vocab` cards still work with updated import paths (verified in Anki)
- Deployment script copies shared scripts correctly
- Old duplicate scripts removed after verification

### Step 2: Create blurReveal.js module

Create a reusable module for blur/reveal functionality used in the front template. Use a simplified API that encapsulates state management.

**Tasks:**

1. Create `_scripts/blurReveal.js` with single entry point:
   - `initBlurReveal({container, button, step = 1})` - Main function that:
     - Reads text from container (preserves `{{edit:}}` field structure)
     - Stores original text in data attribute (doesn't mutate editable DOM)
     - Initializes blur state
     - Sets up button click handler
     - Encapsulates all state (revealed count, total letters) internally
   - Internal helper: `renderRevealableText(fullText, revealedCount)` - not exported
2. **Critical**: Preserve DOM structure for `{{edit:}}` fields:
   - Store original text in `data-original-text` attribute
   - Create separate rendering container (don't mutate `{{edit:}}` span directly)
   - Use `createTreeWalker` or `createDocumentFragment` for safe DOM manipulation
3. Add JSDoc type annotations
4. **ES Module fallback consideration**: If modules don't work in Anki, provide non-module version or bundle

**Success criteria:**

- `_scripts/blurReveal.js` exists with simplified API
- Single entry point function (`initBlurReveal`)
- DOM structure preserved for Anki `{{edit:}}` fields
- State encapsulated internally
- JSDoc annotations present
- Code follows workspace rules (type safety, DRY, SRP)

### Step 3: Create speaking_a2 package styles

Create card-specific styles for the `ex_1` note type (stored in `speaking_a2/` package folder).

**Tasks:**

1. Create `speaking_a2/_styles/` directory
2. Create `speaking_a2/_styles/card-base.css` with:
   - Base card layout and typography
   - Responsive design breakpoints
   - Night mode support
3. Create `speaking_a2/_styles/card-components.css` with:
   - Blur/reveal styles (`.blurred-rest`, `.exp-word`)
   - Pronunciation tooltip styles
   - Button styles (`.hint-button`)
   - Text styles (`.expression-text`, `.meaning-text`, `.audio-container`)
   - Night mode variants

**Success criteria:**

- Both CSS files exist in `speaking_a2/_styles/`
- Styles are modular and follow project conventions
- Night mode support included
- Responsive design implemented

### Step 4: Create ex_1_front.html template

Create the front template with English display and blurred German with progressive reveal.

**Tasks:**

1. Create `speaking_a2/ex_1_front.html` with:
   - HTML structure showing `en_1` (English)
   - Container for `de_1` (German) with blur effect
   - "Show Hint" button
   - Links to shared stylesheets
   - Module script importing `blurReveal.js`
   - Proper Anki field syntax (`{{edit:en_1}}`, `{{edit:de_1}}`)
2. Add file metadata block at top
3. Keep template minimal and clean (no inline styles/scripts)

**Success criteria:**

- Template file exists and is valid HTML
- Imports styles from `_styles/` directory
- Imports `blurReveal.js` module
- "Show Hint" button reveals letters progressively
- Template follows Anki field syntax conventions
- File metadata block present

### Step 5: Create ex_1_back.html template

Create the back template with German, English, and audio playback. Use only fields that are actually needed.

**Tasks:**

1. Create `speaking_a2/ex_1_back.html` with:
   - Display `de_1` (German) at top
   - Display `en_1` (English) below separator
   - Audio container for `de_audio_1` with autoplay
   - Wave container for `de_wave_1` (conditional, if field exists)
   - Links to shared stylesheets
   - **Script import strategy**:
     - Try ES modules first: `<script type="module">` importing shared modules
     - If modules fail in Anki, fallback to bundled/non-module approach
   - Module scripts importing shared modules:
     - `pronunciationTooltips.js`
     - `audioAutoplay.js`
   - Proper Anki field syntax and conditionals
   - **Note**: Only use `de_audio_1` and `de_wave_1` for now. `en_audio_1`, `en_wave_1`, and `reverse_1` are defined in model but not used in templates yet (can add later if needed)
2. Add file metadata block at top
3. Implement Anki hook for audio autoplay
4. **DOM preservation**: Ensure blur/reveal logic doesn't break `{{edit:}}` field editing

**Success criteria:**

- Template file exists and is valid HTML
- Imports styles and scripts correctly
- Audio autoplays when card is shown
- Pronunciation tooltips work with `[(...)]` syntax
- Template follows Anki field syntax conventions
- File metadata block present
- Only uses fields that are actually needed (`de_1`, `en_1`, `de_audio_1`, `de_wave_1`)

### Step 6: Create unified deployment script

Create a single unified deployment script at root level that handles all card types, avoiding duplication.

**Tasks:**

1. Create `scripts/deploy-media.sh` (and `scripts/deploy-media.ps1` for Windows) at repo root:
   - Accept optional package argument: `gv` (german_vocab) or `sa2` (speaking_a2) or `all`
   - Copy shared scripts from root `_scripts/` to `collection.media` with `_` prefix:
     - `_scripts/audioAutoplay.js` → `_audioAutoplay.js`
     - `_scripts/pronunciationTooltips.js` → `_pronunciationTooltips.js`
     - `_scripts/blurReveal.js` → `_blurReveal.js`
     - (all shared scripts)
   - Copy package-specific styles with package prefix:
     - `german_vocab/_styles/*.css` → `_gv_*.css` (if package is `gv` or `all`)
     - `speaking_a2/_styles/*.css` → `_sa2_*.css` (if package is `sa2` or `all`)
   - Handle Windows/macOS/Linux paths
2. Update `german_vocab/scripts/deploy-media.sh` to call root script or deprecate it
3. Test deployment script on target platform

**Naming conventions (canonical):**

- **Shared scripts**: `_scriptname.js` (no package prefix, shared across all card types)
- **Package-specific styles**: `_<package>_filename.css` (e.g., `_gv_card-base.css`, `_sa2_card-base.css`)
- **Package-specific scripts** (if any): `_<package>_scriptname.js` (e.g., `_gv_contextHighlighter.js`)

**Success criteria:**

- Single unified deployment script at root
- Handles all packages (gv, sa2, or all)
- Shared scripts use consistent naming (`_scriptname.js`)
- Package-specific files use package prefix (`_gv_`, `_sa2_`)
- Scripts work on Windows/macOS/Linux
- Files are copied to correct Anki media folder

### Step 7: Create automation script for note type setup

Create a unified Python script that automatically creates/updates the Anki note type. The script should automatically detect if the note type exists (update) or needs to be created (new), eliminating the need for UI interaction.

**Tasks:**

1. Create `scripts/setup_note_types.py` with unified approach:
   - **Primary method**: AnkiConnect API integration (REST API - easiest)
     - Test connection to AnkiConnect with version check
     - Automatic detection: Check if `ex_1` note type exists
     - **Create mode**: If note type doesn't exist, create it with `createModel`
       - Create all fields: `de_1`, `de_audio_1`, `de_wave_1`, `en_1`, `en_audio_1`, `en_wave_1`, `reverse_1`
       - Set templates from HTML files
     - **Update mode**: If note type exists, update it comprehensively:
       - Update templates with `updateModelTemplates`
       - Ensure all fields exist (add missing fields with `updateModelFields`)
       - Optionally update model CSS if using Anki's "Styling" tab (we use external CSS, so this may be empty)
     - Function `create_or_update_ex_1_note_type()` that handles both cases
     - Template reading from HTML files (`speaking_a2/ex_1_front.html`, `speaking_a2/ex_1_back.html`)
     - **Field definitions**: All 7 fields defined (even if not all used in templates yet):
       - `de_1`, `de_audio_1`, `de_wave_1` (used in templates)
       - `en_1` (used in templates)
       - `en_audio_1`, `en_wave_1`, `reverse_1` (defined for future use)
     - Clear user feedback indicating whether creating or updating
   - **Error handling**:
     - Clear error messages if AnkiConnect unavailable
     - Instructions for installing AnkiConnect plugin
     - File path validation for templates
   - **User experience**:
     - Progress indicators and status messages
     - Summary of actions taken
     - Next steps guidance after successful setup
2. Add `requirements.txt` with:
   - `requests` (for AnkiConnect API calls)
3. Add usage instructions in README:
   - How to install AnkiConnect plugin (Tools → Add-ons → Code: 2055492159)
   - How to run the script: `python scripts/setup_note_types.py`
   - Workflow: Run script → Make template changes → Run script again to update
   - Troubleshooting common issues (Anki not running, plugin not installed)

**Script Features:**

- **Automatic detection**: Checks if note type exists before deciding create vs update
- **Idempotent**: Safe to run multiple times (updates if exists, creates if not)
- **Template-driven**: Reads templates from file system, no manual copy-paste needed
- **Clear feedback**: Shows exactly what action is being taken (create/update)

**Success criteria:**

- Script exists and is executable
- Tries AnkiConnect first (recommended approach)
- Automatically detects if note type exists (no manual input needed)
- Can create note type with all 7 fields when it doesn't exist
- Can update existing note type when it already exists
- Reads templates from correct file paths (`speaking_a2/ex_1_front.html`, `speaking_a2/ex_1_back.html`)
- Provides clear status messages (creating/updating)
- Provides clear error messages and setup instructions if AnkiConnect unavailable
- `requirements.txt` includes `requests` dependency
- Documentation includes setup instructions and workflow
- Script can be run repeatedly without issues (idempotent)

### Step 8: Update documentation

Update README files to document the new card type and shared structure. Consolidate naming conventions in one canonical location.

**Tasks:**

1. Create or update root `README.md` with **canonical documentation**:
   - Project structure overview
   - **Naming conventions** (single source of truth):
     - Shared scripts: `_scriptname.js` (no prefix, in root `_scripts/`)
     - Package-specific styles: `_<package>_filename.css` (e.g., `_gv_`, `_sa2_`)
     - Package-specific scripts: `_<package>_scriptname.js` (if any)
   - Shared scripts location and purpose
   - How to add new card types
   - Deployment workflow
2. Update `german_vocab/README.md` to:
   - Reference root README for naming conventions (don't duplicate)
   - Update deployment instructions (point to unified script)
   - Link to shared scripts documentation
3. Create `speaking_a2/README.md` with:
   - Note type description (`ex_1` in `speaking_a2/` package)
   - Field definitions (which are used, which are reserved for future)
   - Deployment instructions (reference root script)
   - Usage examples
   - Link to root README for naming conventions

**Success criteria:**

- Root README contains canonical naming conventions (single source of truth)
- Package READMEs reference root README (no duplication)
- Documentation is clear and accurate
- Includes examples and usage instructions
- All README files updated/created

## Success Criteria (Overall)

- ✅ New `ex_1` note type can be created in Anki with all fields
- ✅ Front template displays English and blurred German with progressive reveal
- ✅ Back template displays German, English, and plays audio automatically
- ✅ All scripts are modular and reusable (DRY principle)
- ✅ Styles are organized and consistent
- ✅ Deployment scripts work correctly
- ✅ Automation script can create/update note type programmatically
- ✅ Documentation is complete and accurate
- ✅ Code follows workspace rules (type safety, SRP, reuse-first)
- ✅ Templates work correctly in Anki preview

## Notes

### Naming Conventions (Canonical - see root README)

- **Shared scripts**: `_scriptname.js` (no package prefix, shared across all card types)
- **Package-specific styles**: `_<package>_filename.css` (e.g., `_gv_card-base.css`, `_sa2_card-base.css`)
- **Package-specific scripts** (if any): `_<package>_scriptname.js` (e.g., `_gv_contextHighlighter.js`)

### Critical Considerations

- **DOM structure preservation**: Blur/reveal logic must preserve `{{edit:}}` field structure. Store original text in data attributes, create separate rendering containers.
- **ES Modules in Anki**: Test module imports in Anki preview. If modules don't work, provide fallback (bundled scripts or non-module approach).
- **Field usage**: Only `de_1`, `en_1`, `de_audio_1`, `de_wave_1` are used in templates. Other fields (`en_audio_1`, `en_wave_1`, `reverse_1`) are defined for future use.
- **Model updates**: Automation script must update templates AND fields (not just templates).
- **Testing**: Test in Anki preview after each major step, especially after DOM manipulation changes.
