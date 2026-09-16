#!/usr/bin/env python3
"""
Automated Anki note type setup script using AnkiConnect API.

This script automatically creates or updates note types in Anki based on configuration.
It detects if the note type exists and updates it, or creates it if it doesn't exist.

Requirements:
    - Anki must be running
    - AnkiConnect plugin must be installed (Tools -> Add-ons -> Code: 2055492159)
    - requests library: pip install requests

Usage:
    python tools/setup_note_types.py <note_type_key>  # Setup specific note type
    python tools/setup_note_types.py --all            # Setup all note types
    python tools/setup_note_types.py                  # Show usage/help
"""

import argparse
import json
import os
import sys
from pathlib import Path

try:
    import requests
except ImportError:
    print("Error: 'requests' library not found.")
    print("Install it with: pip install requests")
    sys.exit(1)

# AnkiConnect API endpoint
ANKICONNECT_URL = "http://localhost:8765"


def invoke(action, **params):
    """Invoke AnkiConnect API action."""
    request_json = json.dumps(
        {"action": action, "version": 6, "params": params})
    try:
        response = requests.post(ANKICONNECT_URL, data=request_json, timeout=5)
        response.raise_for_status()
        result = json.loads(response.text)
        if len(result) != 2:
            raise Exception("Response has an unexpected number of fields")
        if "error" not in result:
            raise Exception("Response is missing required error field")
        if "result" not in result:
            raise Exception("Response is missing required result field")
        if result["error"] is not None:
            raise Exception(result["error"])
        return result["result"]
    except requests.exceptions.ConnectionError:
        raise Exception(
            "Could not connect to AnkiConnect. Make sure:\n"
            "  1. Anki is running\n"
            "  2. AnkiConnect plugin is installed (Tools -> Add-ons -> Code: 2055492159)\n"
            "  3. AnkiConnect is enabled"
        )
    except requests.exceptions.Timeout:
        raise Exception(
            "Connection to AnkiConnect timed out. Is Anki running?")


def check_anki_connect():
    """Check if AnkiConnect is available."""
    try:
        version = invoke("version")
        print(f"[OK] Connected to AnkiConnect (version: {version})")
        return True
    except Exception as e:
        print(f"[X] AnkiConnect check failed: {e}")
        return False


def note_type_exists(model_name):
    """Check if a note type exists."""
    try:
        model_names = invoke("modelNames")
        return model_name in model_names
    except Exception as e:
        print(f"Error checking if note type exists: {e}")
        return False


def get_template_names(model_name):
    """Get list of template names for a note type."""
    try:
        templates = invoke("modelTemplates", modelName=model_name)
        return list(templates.keys()) if templates else []
    except Exception as e:
        print(f"  [WARNING] Could not get template names: {e}")
        return []


def read_template_file(file_path):
    """Read template HTML file."""
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"Template file not found: {file_path}")
    with open(file_path, "r", encoding="utf-8") as f:
        return f.read()


def load_note_type_config(config_path=None):
    """Load note type configuration from JSON file."""
    if config_path is None:
        script_dir = Path(__file__).parent
        config_path = script_dir / "note-type-config.json"

    if not config_path.exists():
        raise FileNotFoundError(
            f"Configuration file not found: {config_path}\n"
            f"Please ensure tools/note-type-config.json exists."
        )

    with open(config_path, "r", encoding="utf-8") as f:
        config = json.load(f)

    if "note_types" not in config:
        raise ValueError("Configuration file missing 'note_types' key")

    return config["note_types"]


def get_note_type_config(note_type_key, config_path=None):
    """Get configuration for a specific note type key."""
    note_types = load_note_type_config(config_path)

    if note_type_key not in note_types:
        available = ", ".join(note_types.keys())
        raise ValueError(
            f"Note type '{note_type_key}' not found in configuration.\n"
            f"Available note types: {available}"
        )

    return note_types[note_type_key]


def get_templates_from_config(config):
    """Get templates list from config."""
    if "templates" not in config:
        raise ValueError("Config must have 'templates' array")
    return config["templates"]


def get_styling_from_config(config, package_dir):
    """Read optional model-level CSS from the note type package."""
    styling_file = config.get("styling_file")
    return read_template_file(package_dir / styling_file) if styling_file else ""


def create_note_type(config):
    """Create a note type with all fields and templates."""
    script_dir = Path(__file__).parent
    root = script_dir.parent
    package_dir = root / "note_types" / config["package"]

    # Get templates from config
    templates_config = get_templates_from_config(config)
    styling = get_styling_from_config(config, package_dir)

    # Read all template files
    card_templates = []
    print(f"Reading templates:")
    for template_config in templates_config:
        front_template_path = package_dir / template_config["front_template"]
        back_template_path = package_dir / template_config["back_template"]

        print(f"  Template '{template_config['template_name']}':")
        print(f"    Front: {front_template_path}")
        print(f"    Back: {back_template_path}")

        front_template = read_template_file(front_template_path)
        back_template = read_template_file(back_template_path)

        card_templates.append({
            "Name": template_config["template_name"],
            "Front": front_template,
            "Back": back_template,
        })

    # Create model
    print(f"\nCreating note type '{config['name']}'...")
    invoke(
        "createModel",
        modelName=config["name"],
        inOrderFields=[field["name"] for field in config["fields"]],
        css=styling,
        isCloze=False,
        cardTemplates=card_templates,
    )

    print(
        f"[OK] Created note type '{config['name']}' with {len(config['fields'])} fields")
    print(f"[OK] Added {len(card_templates)} template(s)")


def update_note_type(config):
    """Update existing note type with latest templates and ensure all fields exist."""
    script_dir = Path(__file__).parent
    root = script_dir.parent
    package_dir = root / "note_types" / config["package"]
    styling = get_styling_from_config(config, package_dir)

    # Get current field names and add missing fields
    current_field_names = set()
    try:
        current_field_names = set(
            invoke("modelFieldNames", modelName=config["name"]))
        print(f"  [INFO] Found {len(current_field_names)} existing field(s)")
    except Exception:
        print(f"  [WARNING] Could not get field names")
        print(f"  Will attempt to add all fields from config (AnkiConnect will ignore duplicates)")

    # Rename explicitly retired fields before adding new fields.
    for field_def in config["fields"]:
        old_name = field_def.get("rename_from")
        new_name = field_def["name"]
        if old_name and old_name in current_field_names and new_name not in current_field_names:
            try:
                invoke(
                    "modelFieldRename",
                    modelName=config["name"],
                    oldFieldName=old_name,
                    newFieldName=new_name,
                )
                current_field_names.remove(old_name)
                current_field_names.add(new_name)
                print(f"  [OK] Renamed field '{old_name}' to '{new_name}'")
            except Exception as e:
                print(f"  [WARNING] Could not rename field '{old_name}' to '{new_name}': {e}")

    # Determine which fields to add
    missing_fields = []
    if current_field_names:
        # Only add fields that don't exist
        for field_def in config["fields"]:
            if field_def["name"] not in current_field_names:
                missing_fields.append(field_def)
    else:
        # If we couldn't get field names, try to add all fields
        # AnkiConnect will ignore duplicates gracefully
        missing_fields = config["fields"]

    # Always attempt to add missing fields (this must happen BEFORE template updates)
    # Use modelFieldAdd (correct AnkiConnect action name)
    if missing_fields:
        print(f"\nAdding {len(missing_fields)} field(s) from config...")
        # Sort missing fields by ord to maintain order when adding
        missing_fields_sorted = sorted(
            missing_fields, key=lambda f: f.get("ord", 999))

        for field_def in missing_fields_sorted:
            try:
                invoke(
                    "modelFieldAdd",
                    modelName=config["name"],
                    fieldName=field_def["name"],
                )
                print(f"  [OK] Added field: {field_def['name']}")
            except Exception as e:
                # If field already exists, that's okay - just continue
                error_msg = str(e).lower()
                if "already exists" in error_msg or "duplicate" in error_msg or "field name already exists" in error_msg:
                    print(
                        f"  [INFO] Field '{field_def['name']}' already exists, skipping")
                else:
                    print(
                        f"  [WARNING] Could not add field '{field_def['name']}': {e}")
    else:
        print(f"\n[INFO] All fields from config already exist")

    # Update templates
    print(f"\nUpdating templates...")
    # Strategy:
    # - For existing templates: use updateModelTemplates to update them
    # - For new templates: use modelTemplateAdd to add them

    # Get templates from config
    templates_config = get_templates_from_config(config)

    # Get existing template names
    existing_template_names = get_template_names(config["name"])

    # Rename explicitly retired templates before updating or adding templates.
    for template_config in templates_config:
        old_name = template_config.get("rename_from")
        new_name = template_config["template_name"]
        if old_name and old_name in existing_template_names and new_name not in existing_template_names:
            try:
                invoke(
                    "modelTemplateRename",
                    modelName=config["name"],
                    oldTemplateName=old_name,
                    newTemplateName=new_name,
                )
                existing_template_names.remove(old_name)
                existing_template_names.append(new_name)
                print(f"  [OK] Renamed template '{old_name}' to '{new_name}'")
            except Exception as e:
                print(f"  [WARNING] Could not rename template '{old_name}' to '{new_name}': {e}")

    # Separate templates into existing (to update) and new (to add)
    templates_to_update = {}
    templates_to_add = []

    print(f"Reading templates:")
    for template_config in templates_config:
        template_name = template_config["template_name"]
        front_template_path = package_dir / template_config["front_template"]
        back_template_path = package_dir / template_config["back_template"]

        print(f"  Template '{template_name}':")
        print(f"    Front: {front_template_path}")
        print(f"    Back: {back_template_path}")

        front_template = read_template_file(front_template_path)
        back_template = read_template_file(back_template_path)

        if template_name in existing_template_names:
            # Template exists - add to update dict
            print(f"    [INFO] Template exists, will update")
            templates_to_update[template_name] = {
                "Front": front_template,
                "Back": back_template
            }
        else:
            # Template doesn't exist - add to add list
            print(f"    [INFO] Template doesn't exist, will add new")
            templates_to_add.append({
                "Name": template_name,
                "Front": front_template,
                "Back": back_template
            })

    # Update existing templates
    if templates_to_update:
        try:
            invoke(
                "updateModelTemplates",
                model={
                    "name": config["name"],
                    "templates": templates_to_update
                }
            )
            print(
                f"  [OK] Updated {len(templates_to_update)} existing template(s)")
        except Exception as e:
            print(f"  [WARNING] Could not update existing templates: {e}")

    # Add new templates
    if templates_to_add:
        for template in templates_to_add:
            try:
                invoke(
                    "modelTemplateAdd",
                    modelName=config["name"],
                    template=template
                )
                print(f"  [OK] Added new template: '{template['Name']}'")
            except Exception as e:
                error_msg = str(e).lower()
                if "already exists" in error_msg or "duplicate" in error_msg:
                    print(
                        f"  [INFO] Template '{template['Name']}' already exists, skipping")
                else:
                    print(
                        f"  [WARNING] Could not add template '{template['Name']}': {e}")

    if config.get("styling_file"):
        try:
            invoke(
                "updateModelStyling",
                model={"name": config["name"], "css": styling},
            )
            print("  [OK] Updated model styling")
        except Exception as e:
            print(f"  [WARNING] Could not update model styling: {e}")

    total_templates = len(templates_to_update) + len(templates_to_add)
    if total_templates > 0:
        print(
            f"  [OK] Template operations completed ({total_templates} template(s) processed)")
    else:
        print(f"  [INFO] No template changes needed")

    print(f"\n[OK] Updated note type '{config['name']}'")
    if missing_fields:
        print(f"[OK] Added {len(missing_fields)} missing field(s)")


def create_or_update_note_type(note_type_key):
    """Main function: create or update a note type."""
    try:
        config = get_note_type_config(note_type_key)
    except (FileNotFoundError, ValueError) as e:
        print(f"[X] Error loading configuration: {e}")
        sys.exit(1)

    print("=" * 60)
    print(f"Anki Note Type Setup: {note_type_key}")
    print(f"Note Type Name: {config['name']}")
    print("=" * 60)
    print()

    # Check AnkiConnect connection
    if not check_anki_connect():
        print("\nPlease install AnkiConnect:")
        print("  1. Open Anki")
        print("  2. Go to Tools -> Add-ons")
        print("  3. Click 'Get Add-ons'")
        print("  4. Enter code: 2055492159")
        print("  5. Restart Anki")
        print("  6. Run this script again")
        sys.exit(1)

    print()

    # Check if note type exists
    exists = note_type_exists(config["name"])

    if exists:
        print(f"Note type '{config['name']}' exists. Updating...")
        print()
        update_note_type(config)
        print()
        print("[OK] Update complete!")
    else:
        print(f"Note type '{config['name']}' not found. Creating...")
        print()
        create_note_type(config)
        print()
        print("[OK] Creation complete!")

    print()
    print("=" * 60)
    print("Next steps:")
    print("  1. Open Anki and go to Tools -> Manage Note Types")
    print(f"  2. Verify that '{config['name']}' note type exists")
    print("  3. Create a new note using this note type")
    print("  4. Test the card in Anki preview")
    print("=" * 60)


def setup_all_note_types():
    """Setup all note types defined in configuration."""
    try:
        note_types = load_note_type_config()
    except (FileNotFoundError, ValueError) as e:
        print(f"[X] Error loading configuration: {e}")
        sys.exit(1)

    print("=" * 60)
    print("Anki Note Type Setup: All Note Types")
    print("=" * 60)
    print()

    # Check AnkiConnect connection
    if not check_anki_connect():
        print("\nPlease install AnkiConnect:")
        print("  1. Open Anki")
        print("  2. Go to Tools -> Add-ons")
        print("  3. Click 'Get Add-ons'")
        print("  4. Enter code: 2055492159")
        print("  5. Restart Anki")
        print("  6. Run this script again")
        sys.exit(1)

    print()

    for note_type_key in note_types:
        print(f"\n{'=' * 60}")
        print(f"Processing: {note_type_key}")
        print(f"{'=' * 60}")
        try:
            create_or_update_note_type(note_type_key)
        except Exception as e:
            print(f"[X] Error processing {note_type_key}: {e}")
            print("Continuing with next note type...")
            continue

    print()
    print("=" * 60)
    print("[OK] All note types processed!")
    print("=" * 60)


def print_usage():
    """Print usage information."""
    print("Usage:")
    print("  python tools/setup_note_types.py <note_type_key>  # Setup specific note type")
    print("  python tools/setup_note_types.py --all            # Setup all note types")
    print("  python tools/setup_note_types.py                  # Show this help")
    print()
    print("Available note types:")
    try:
        note_types = load_note_type_config()
        for key, config in note_types.items():
            print(f"  {key:15} -> {config['name']}")
    except Exception as e:
        print(f"  Error loading note types: {e}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Setup Anki note types from configuration",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python tools/setup_note_types.py ex_1      # Setup ex_1 note type
  python tools/setup_note_types.py --all     # Setup all note types
        """
    )
    parser.add_argument(
        "note_type_key",
        nargs="?",
        help="Note type key from configuration (e.g., 'ex_1')"
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Setup all note types defined in configuration"
    )

    args = parser.parse_args()

    try:
        if args.all:
            setup_all_note_types()
        elif args.note_type_key:
            create_or_update_note_type(args.note_type_key)
        else:
            print_usage()
    except KeyboardInterrupt:
        print("\n\nOperation cancelled by user.")
        sys.exit(1)
    except Exception as e:
        print(f"\n[X] Error: {e}")
        sys.exit(1)
