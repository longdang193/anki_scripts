# How to Create a New Note Type in Anki

This guide explains how to use the `setup_note_types.py` script with the configuration file approach to create a new note type in Anki.

## Prerequisites

1. **Anki must be running**
2. **AnkiConnect plugin installed**:
   - Open Anki → Tools → Add-ons
   - Click "Get Add-ons"
   - Enter code: `2055492159`
   - Restart Anki
3. **Python dependencies**:

   ```bash
   pip install requests
   ```

## Step-by-Step Instructions

### Step 1: Identify Your Fields

Look at your template HTML files and find all Anki field references like `{{FieldName}}` or `{{edit:FieldName}}`.

**Example**: If your template has:

- `{{word}}`
- `{{translation}}`
- `{{audio}}`

Then your fields are: `word`, `translation`, `audio`

### Step 2: Prepare Template Files

Place your template files in the appropriate directory:

- `note_types/{package_name}/{note_type}_front.html`
- `note_types/{package_name}/{note_type}_back.html`

**Example**: For a note type called `vocab_card` in the `german_vocab` package:

- `note_types/german_vocab/vocab_card_front.html`
- `note_types/german_vocab/vocab_card_back.html`

#### Generating Template Variants (Optional)

If you need multiple similar templates with different field indices (e.g., `ex_1`, `ex_2`, `ex_3`), use the template generation script instead of manually copying files:

```bash
# Generate ex_2 and ex_3 variants from ex_1
python tools/generate_template_variants.py 1 2,3 speaking_a2

# Generate ex_2 variant only
python tools/generate_template_variants.py 1 2 speaking_a2
```

The script automatically:

- Replaces field indices (`de_1` → `de_2`, `en_1` → `en_2`, etc.)
- Updates Anki field syntax (`{{de_1}}` → `{{de_2}}`, `{{edit:en_1}}` → `{{edit:en_2}}`, etc.)
- Updates conditional blocks (`{{#de_wave_1}}` → `{{#de_wave_2}}`, etc.)
- Updates metadata comments (name, ankiFields, inputs, outputs)

**When to use**: If your templates are identical except for field indices (e.g., `de_1`/`en_1` vs `de_2`/`en_2`), this script saves time and reduces errors.

### Step 3: Add Note Type to Configuration File

Edit `tools/note-type-config.json` and add your note type definition.

**Single template format:**

```json
{
  "note_types": {
    "ex_1": {
      "name": "Speaking_Expression",
      "package": "speaking_a2",
      "front_template": "ex_1_front.html",
      "back_template": "ex_1_back.html",
      "template_name": "Card 1",
      "fields": [
        {"name": "word", "ord": 0},
        {"name": "translation", "ord": 1},
        {"name": "audio", "ord": 2}
      ]
    }
  }
}
```

**Multiple templates format (recommended for variants):**

```json
{
  "note_types": {
    "ex_1": {
      "name": "Speaking_Expression",
      "package": "speaking_a2",
      "fields": [
        {"name": "de_1", "ord": 0},
        {"name": "en_1", "ord": 1},
        {"name": "de_2", "ord": 2},
        {"name": "en_2", "ord": 3}
      ],
      "templates": [
        {
          "template_name": "Expression_1",
          "front_template": "ex_1_front.html",
          "back_template": "ex_1_back.html"
        },
        {
          "template_name": "Expression_2",
          "front_template": "ex_2_front.html",
          "back_template": "ex_2_back.html"
        }
      ]
    }
  }
}
```

**Configuration fields explained:**

- **`your_note_type_key`**: A unique key to identify this note type (used in command-line)
- **`name`**: The name as it appears in Anki (e.g., "Your_Note_Type_Name")
- **`package`**: The package directory name (e.g., "german_vocab", "speaking_a2")
- **`front_template`**: Filename of the front template (relative to `note_types/{package}/`)
- **`back_template`**: Filename of the back template (relative to `note_types/{package}/`)
- **`template_name`**: Template name in Anki (usually "Card 1" for single-card note types)
- **`fields`**: Array of field definitions with `name` and `ord` (order) starting from 0

### Step 4: Run the Script

```bash
# Setup your specific note type
python tools/setup_note_types.py your_note_type_key

# Or setup all note types at once
python tools/setup_note_types.py --all

# Show usage and available note types
python tools/setup_note_types.py
```

The script will:

- Load configuration from `tools/note-type-config.json`
- Check if AnkiConnect is available
- Detect if the note type exists (update) or needs creation
- **Automatically add missing fields** using AnkiConnect's `modelFieldAdd` action (if note type exists, new fields from config are added)
- Create/update all fields and templates based on configuration
- Show success messages

**Important**: If you add new fields to an existing note type's configuration, the script will automatically detect and add them. Fields are added in order based on their `ord` value. Existing notes will have the new fields empty until you fill them.

### Step 5: Verify in Anki

1. Open Anki
2. Go to **Tools → Manage Note Types**
3. Verify your note type exists
4. Create a test note using this note type
5. Preview the card to ensure templates work correctly

## Example: Creating a "vocab_card" Note Type

Here's a complete example configuration entry in `tools/note-type-config.json`:

```json
{
  "note_types": {
    "vocab_card": {
      "name": "German_Vocab_Card",
      "package": "german_vocab",
      "front_template": "vocab_card_front.html",
      "back_template": "vocab_card_back.html",
      "template_name": "Card 1",
      "fields": [
        {"name": "word", "ord": 0},
        {"name": "translation", "ord": 1},
        {"name": "example", "ord": 2},
        {"name": "audio", "ord": 3}
      ]
    }
  }
}
```

Then run:

```bash
python tools/setup_note_types.py vocab_card
```

The script automatically:

- Reads the configuration
- Finds templates at `note_types/german_vocab/vocab_card_front.html` and `vocab_card_back.html`
- Creates or updates the note type with all fields

## Troubleshooting

### "Could not connect to AnkiConnect"

- Make sure Anki is running
- Verify AnkiConnect plugin is installed and enabled
- Check that AnkiConnect is not blocked by firewall

### "Template file not found"

- Verify template file paths are correct
- Check that files exist in the specified location
- Ensure file names match exactly (case-sensitive)

### "Field already exists" or field order issues

- The script automatically detects and adds missing fields when updating existing note types
- If a field already exists, the script will skip it (no error)
- If a field exists but in wrong order, you may need to manually reorder in Anki
- Consider deleting and recreating the note type if field order is critical
- **Adding new fields**: Simply add them to the `fields` array in `note-type-config.json` and run the script again. The script uses `modelFieldNames` to detect existing fields and `modelFieldAdd` to add missing ones.

## Next Steps

After creating the note type:

1. **Deploy media files**: Run `.\tools\deploy-media.ps1 {package}` to deploy CSS/JS files
2. **Test the card**: Create a test note and preview it
3. **Update documentation**: Add your note type to the relevant README

## Benefits of Configuration-Based Approach

The configuration file approach provides:

- ✅ **No code changes needed**: Add new note types by editing JSON only
- ✅ **Multiple note types**: Support for multiple note types in one configuration file
- ✅ **Command-line flexibility**: Setup specific note types or all at once
- ✅ **Single source of truth**: All note type definitions in one place
- ✅ **Easy maintenance**: Update fields or templates by editing JSON

## Adding to Deployment Configuration

After creating a note type, also update `tools/deploy-config.json` if your package needs deployment:

```json
{
  "packages": {
    "your_package": {
      "styles": {
        "note_types/your_package/styles/card-base.css": "_yp_card-base.css"
      }
    }
  }
}
```

Then deploy with:

```powershell
.\tools\deploy-media.ps1 your_package
```
