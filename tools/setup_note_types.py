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
import difflib
import json
import os
import re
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
ADAPTIVE_WORD_MODEL = "VOCAB (German) ver 3"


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
    model_names = invoke("modelNames")
    if not isinstance(model_names, list) or not all(isinstance(name, str) for name in model_names):
        raise RuntimeError("AnkiConnect returned an invalid model name list")
    return model_name in model_names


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


_FRONT_INCLUDE = re.compile(r"<!-- @include ([a-z0-9_]+[.]html)#([a-z0-9-]+) -->")


def render_front_template(path):
    """Expand selected same-package front fragments; Anki receives plain HTML."""
    def include(match):
        name, fragment = match.groups()
        source = read_template_file(path.with_name(name))
        begin = f"<!-- BEGIN {fragment} -->"
        end = f"<!-- END {fragment} -->"
        if source.count(begin) != 1 or source.count(end) != 1:
            raise ValueError(f"{name}: expected one {fragment} fragment")
        _, _, remainder = source.partition(begin)
        body, found, _ = remainder.partition(end)
        if not found or "<!-- @include" in body:
            raise ValueError(f"{name}: invalid or nested {fragment} fragment")
        return body.strip("\n")

    result = _FRONT_INCLUDE.sub(include, read_template_file(path))
    if "<!-- @include" in result:
        raise ValueError(f"{path.name}: malformed front include")
    return result


def prepare_styling(config):
    """Read optional model styling from the configured package file."""
    styling_file = config.get("styling_file")
    if not styling_file:
        return ""
    return read_template_file(get_package_dir(config) / styling_file)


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


def get_package_dir(config):
    return Path(__file__).parent.parent / "note_types" / config["package"]


def prepare_templates(config):
    package_dir = get_package_dir(config)
    templates_config = get_templates_from_config(config)
    template_names = [template["template_name"] for template in templates_config]
    if len(template_names) != len(set(template_names)):
        raise ValueError(f"Duplicate template names in configuration: {template_names}")

    card_templates = []
    template_map = {}
    for template_config in templates_config:
        front_template_path = package_dir / template_config["front_template"]
        back_template_path = package_dir / template_config["back_template"]
        front_template = render_front_template(front_template_path)
        back_template = read_template_file(back_template_path)
        template = {
            "Name": template_config["template_name"],
            "Front": front_template,
            "Back": back_template,
        }
        card_templates.append(template)
        template_map[template["Name"]] = {
            "Front": front_template,
            "Back": back_template,
        }
    return card_templates, template_map


def validate_config(config):
    fields = config.get("fields")
    if not isinstance(fields, list) or not fields:
        raise ValueError("Configuration must define a non-empty 'fields' array")
    field_names = [field["name"] for field in fields]
    if len(field_names) != len(set(field_names)):
        raise ValueError(f"Duplicate field names in configuration: {field_names}")
    styling = prepare_styling(config)
    card_templates, template_map = prepare_templates(config)
    return card_templates, template_map, styling


def get_model_snapshot(invoke_fn, model_name, include_styling=False):
    snapshot = {
        "fields": list(invoke_fn("modelFieldNames", modelName=model_name) or []),
        "templates": invoke_fn("modelTemplates", modelName=model_name) or {},
    }
    if include_styling:
        snapshot["styling"] = (invoke_fn("modelStyling", modelName=model_name) or {}).get("css", "")
    return snapshot


def validate_model_state(
    invoke_fn, model_name, expected_fields, expected_templates, expected_styling=None
):
    actual_fields = list(invoke_fn("modelFieldNames", modelName=model_name) or [])
    missing_fields = sorted(set(expected_fields) - set(actual_fields))
    if missing_fields:
        raise RuntimeError(
            f"{model_name} read-back is missing field(s): {', '.join(missing_fields)}"
        )

    actual_templates = invoke_fn("modelTemplates", modelName=model_name) or {}
    for template_name, expected in expected_templates.items():
        if actual_templates.get(template_name) != expected:
            raise RuntimeError(
                f"{model_name} read-back does not match template '{template_name}'"
            )
    if expected_styling is not None:
        actual_styling = (invoke_fn("modelStyling", modelName=model_name) or {}).get("css", "")
        if actual_styling != expected_styling:
            raise RuntimeError(f"{model_name} read-back does not match model styling")
    return actual_fields, actual_templates


def rollback_model(invoke_fn, model_name, before, mutations, include_styling=False):
    current = get_model_snapshot(invoke_fn, model_name, include_styling=include_styling)
    before_templates = before["templates"]
    current_templates = current["templates"]
    conflicts = []

    common_templates = {}
    for name, candidate in mutations["updated_templates"].items():
        current_template = current_templates.get(name)
        if current_template == candidate:
            common_templates[name] = before_templates[name]
        elif current_template != before_templates.get(name):
            conflicts.append(f"template '{name}' changed concurrently")
    if common_templates:
        invoke_fn(
            "updateModelTemplates",
            model={"name": model_name, "templates": common_templates},
        )

    for template_name, candidate in mutations["added_templates"].items():
        current_template = current_templates.get(template_name)
        if current_template == candidate:
            invoke_fn(
                "modelTemplateRemove",
                modelName=model_name,
                templateName=template_name,
            )
        elif current_template is not None:
            conflicts.append(f"template '{template_name}' changed concurrently")

    for field_name in reversed(mutations["added_fields"]):
        if field_name not in current["fields"]:
            continue
        invoke_fn(
            "modelFieldRemove",
            modelName=model_name,
            fieldName=field_name,
        )

    if include_styling and mutations.get("updated_styling") is not None:
        current_styling = current["styling"]
        candidate = mutations["updated_styling"]
        if current_styling == candidate:
            invoke_fn(
                "updateModelStyling",
                model={"name": model_name, "css": before["styling"]},
            )
        elif current_styling != before["styling"]:
            conflicts.append("model styling changed concurrently")

    if conflicts:
        raise RuntimeError("concurrent changes preserved: " + "; ".join(conflicts))

    validate_model_state(
        invoke_fn,
        model_name,
        before["fields"],
        before["templates"],
        before.get("styling") if include_styling else None,
    )


def raise_with_rollback(
    invoke_fn, model_name, before, mutations, error, include_styling=False
):
    try:
        rollback_model(
            invoke_fn,
            model_name,
            before,
            mutations,
            include_styling=include_styling,
        )
    except Exception as rollback_error:
        raise RuntimeError(
            f"note type update failed and rollback failed: {rollback_error}"
        ) from rollback_error
    raise RuntimeError(f"note type update failed and was rolled back: {error}") from error


def create_note_type(config, *, prepared=None):
    """Create a note type with all fields and templates."""
    card_templates, _, styling = prepared if prepared is not None else validate_config(config)
    print(f"Reading templates:")
    for template in card_templates:
        print(f"  Template '{template['Name']}' is ready")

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


# Only explicit literals are supported. Never execute user template JavaScript.
WORD_SETTINGS = {
    "REVERSE_AFTER_DAYS": r"null|0|[1-9][0-9]*",
    "ADAPTIVE_WORD_AUTOPLAY": r"true|false",
}
SCRIPT_BODY = re.compile(r"<script\b[^>]*>(.*?)</script\s*>", re.IGNORECASE | re.DOTALL)


def word_setting(front, name, literals, *, required):
    """Return the one supported setting literal and its range in the front."""
    code = [match for match in SCRIPT_BODY.finditer(front)]
    identifier = rf"\b{name}\b"
    declaration = rf"\b(?:const|let|var)\s+{name}\b"
    definitions = sum(len(re.findall(declaration, script[1])) for script in code)
    if not definitions and not required and not any(
        re.search(identifier, script[1]) for script in code
    ):
        return None  # Older WORD fronts do not have this option yet.

    for script in code:
        # Keep offsets intact and do not treat commented-out declarations as active.
        body = re.sub(r"/\*.*?\*/", lambda m: " " * len(m[0]), script[1], flags=re.DOTALL)
        match = re.search(
            rf"^[ \t]*const[ \t]+{name}[ \t]*=[ \t]*({literals})[ \t]*;[ \t]*(?://[^\r\n]*)?\r?$",
            body,
            re.MULTILINE,
        )
        if definitions == 1 and match:
            start, end = match.span(1)
            offset = script.start(1)
            return match[1], start + offset, end + offset

    raise ValueError(
        f"Cannot preserve WORD setting {name}: expected one single-line const "
        "with a supported literal. Fix the setting in the WORD Front Template "
        "before running setup again."
    )


def preserve_word_settings(config, templates, installed):
    if config["name"] != ADAPTIVE_WORD_MODEL or "WORD" not in installed or "WORD" not in templates:
        return templates
    front = templates["WORD"]["Front"]
    installed_front = installed["WORD"]["Front"]
    edits = []
    preserved = []
    for name, literals in WORD_SETTINGS.items():
        default, start, end = word_setting(front, name, literals, required=True)
        local = word_setting(installed_front, name, literals, required=False)
        if local and local[0] != default:
            edits.append((start, end, local[0]))
            preserved.append(f"{name}={local[0]}")
    if not edits:
        return templates
    for start, end, value in sorted(edits, reverse=True):
        front = front[:start] + value + front[end:]
    print("  Preserved WORD settings: " + ", ".join(preserved))
    return {**templates, "WORD": {**templates["WORD"], "Front": front}}



LANGCLOZE_THRESHOLDS = (
    "data-langcloze-first-character-from-days",
    "data-langcloze-full-from-days",
)


def langcloze_thresholds(front, *, required):
    """Read the two validated numeric literals from the actual front root."""
    # Do not mistake commented examples for live settings; keep offsets intact.
    markup = re.sub(r"<!--.*?-->", lambda m: " " * len(m[0]), front, flags=re.DOTALL)
    roots = [
        match for match in re.finditer(r"<section\b[^>]*>", markup, re.IGNORECASE)
        if re.search(r"(?<![\w-])data-langcloze-front(?=[\s=>])", match[0])
    ]
    error = "Cannot preserve Langcloze interval thresholds: expected 0 <= first-character < full, using two quoted integer attributes on the front root."
    if len(roots) != 1:
        if not required and not any(name in markup for name in LANGCLOZE_THRESHOLDS):
            return None
        raise ValueError(error)
    root = roots[0]
    present = [len(re.findall(rf"(?<![\w-]){name}(?=[\s=>])", root[0])) for name in LANGCLOZE_THRESHOLDS]
    if not any(present) and not required:
        return None  # Installed fronts predating configurable thresholds.
    if present != [1, 1]:
        raise ValueError(error)
    values = []
    for name in LANGCLOZE_THRESHOLDS:
        match = re.search(rf"(?<![\w-]){name}\s*=\s*([\"'])(0|[1-9][0-9]*)\1", root[0])
        if not match or len(match[2]) > 16:
            raise ValueError(error)
        value = int(match[2])
        start, end = match.span(2)
        values.append((value, root.start() + start, root.start() + end))
    if not 0 <= values[0][0] < values[1][0] <= 9007199254740991:
        raise ValueError(error)
    # The stamp distinguishes a post-update custom 14/32 choice from the
    # identical old default, which otherwise cannot be identified on setup.
    updated = bool(re.search(r"""(?<![\w-])data-langcloze-threshold-version\s*=\s*(["'])2\1""", root[0]))
    return values, updated


def langcloze_rating_setting(front, *, required):
    """Preserve an explicit opt-in/opt-out on the actual root, not comments."""
    attr = "data-langcloze-rating-weighted"
    markup = re.sub(r"<!--.*?-->", lambda m: " " * len(m[0]), front, flags=re.DOTALL)
    roots = [match for match in re.finditer(r"<section\b[^>]*>", markup, re.IGNORECASE)
             if re.search(r"(?<![\w-])data-langcloze-front(?=[\s=>])", match[0])]
    error = "Cannot preserve Langcloze rating setting: expected one quoted true/false attribute on the front root."
    if len(roots) != 1:
        if not required and attr not in markup:
            return None
        raise ValueError(error)
    root = roots[0]
    present = len(re.findall(rf"(?<![\w-]){attr}(?=[\s=>])", root[0]))
    if not present and not required:
        return None
    if present != 1:
        raise ValueError(error)
    match = re.search(rf"(?<![\w-]){attr}\s*=\s*([\"'])(true|false)\1", root[0])
    if not match:
        raise ValueError(error)
    start,end=match.span(2)
    return match[2],root.start()+start,root.start()+end


def preserve_langcloze_settings(config, templates, installed):
    if config["name"] != "langcloze":
        return templates
    result = dict(templates)
    for name, template in templates.items():
        if not re.fullmatch(r"langcloze_reversed_clozeanything[1-5]", name) or name not in installed:
            continue
        front = template["Front"]
        defaults, _ = langcloze_thresholds(front, required=True)
        local, updated = langcloze_thresholds(installed[name]["Front"], required=False) or (None, False)
        # Migrate only the unmarked former default. All other installed
        # values (including an intentional 14/32 on a stamped front) survive.
        if local and not updated and tuple(value[0] for value in local) == (14, 32):
            local = None
        edits = [(start, end, str(value))
                 for (value, _, _), (default, start, end) in zip(local or defaults, defaults)
                 if value != default]
        default_rating, start, end = langcloze_rating_setting(front, required=True)
        local_rating = langcloze_rating_setting(installed[name]["Front"], required=False)
        if local_rating and local_rating[0] != default_rating:
            edits.append((start,end,local_rating[0]))
        for start, end, value in sorted(edits, reverse=True):
            front = front[:start] + value + front[end:]
        if edits:
            result[name] = {**template, "Front": front}
            if local:
                print(f"  Preserved Langcloze thresholds for {name}: {local[0][0]}, {local[1][0]}")
            if local_rating:
                print(f"  Preserved Langcloze rating weighting for {name}: {local_rating[0]}")
    return result


def plan_langcloze_template_renames(config, installed):
    """Normalize only the known inherited names, preserving their original ordinals."""
    if config["name"] != "langcloze":
        return {}, installed
    renames = {}
    for template in get_templates_from_config(config):
        old = template.get("legacy_template_name")
        new = template["template_name"]
        if old not in installed:
            continue
        if new in installed:
            raise ValueError(f"Langcloze template name collision: '{old}' and '{new}' both exist")
        renames[old] = new
    normalized = {renames.get(name, name): template for name, template in installed.items()}
    if renames and list(normalized) != [t["template_name"] for t in get_templates_from_config(config)]:
        raise ValueError("Langcloze template order or count differs from the expected 15 cards; "
                         "resolve the mismatch before renaming to preserve existing cards")
    return renames, normalized


def apply_langcloze_template_renames(model_name, renames, expected):
    """Use in-place rename, never template add/remove; interrupted runs can be resumed."""
    for old, new in renames.items():
        invoke("modelTemplateRename", modelName=model_name, oldTemplateName=old, newTemplateName=new)
        print(f"  [OK] Renamed card template: '{old}' -> '{new}'")
    actual = invoke("modelTemplates", modelName=model_name) or {}
    if list(actual.items()) != list(expected.items()):
        raise RuntimeError("Langcloze rename read-back differs in names, order or template content; "
                           "no further setup changes were attempted")


def print_update_preview(before, missing_fields, template_updates, template_adds, styling):
    print("[DRY RUN] No changes written.")
    for field in missing_fields:
        print(f"  Would add field: {field['name']}")
    for template in template_adds:
        print(f"  Would add card template: {template['Name']}")
    for name, template in template_updates.items():
        for side in ("Front", "Back"):
            for line in difflib.unified_diff(
                before["templates"][name][side].splitlines(),
                template[side].splitlines(),
                fromfile=f"installed/{name}/{side}",
                tofile=f"proposed/{name}/{side}",
                lineterm="",
            ):
                print(line)
    if styling is not None:
        print("  Would update model styling")


def update_note_type(config, *, prepared=None, dry_run=False):
    """Update existing note type with latest templates and ensure all fields exist."""
    _, template_map, styling = prepared if prepared is not None else validate_config(config)
    include_styling = bool(config.get("styling_file"))
    before = get_model_snapshot(
        invoke, config["name"], include_styling=include_styling
    )
    renames, normalized = plan_langcloze_template_renames(config, before["templates"])
    before["templates"] = normalized
    template_map = preserve_word_settings(config, template_map, before["templates"])
    template_map = preserve_langcloze_settings(config, template_map, before["templates"])
    current_field_names = set(before["fields"])
    print(f"  [INFO] Found {len(current_field_names)} existing field(s)")

    missing_fields = [
        field for field in config["fields"]
        if field["name"] not in current_field_names
    ]
    templates_to_update = {
        name: template for name, template in template_map.items()
        if name in before["templates"] and before["templates"][name] != template
    }
    templates_to_add = [
        {"Name": name, **template} for name, template in template_map.items()
        if name not in before["templates"]
    ]
    updated_styling = styling if include_styling and before["styling"] != styling else None
    # Validate settings and all intended edits before the standalone rename migration.
    # Its changes are safe to retain even if the subsequent content update fails.
    if renames:
        if dry_run:
            for old, new in renames.items():
                print(f"  Would rename card template in place: '{old}' -> '{new}'")
        else:
            apply_langcloze_template_renames(config["name"], renames, normalized)
    if not (missing_fields or templates_to_update or templates_to_add or updated_styling is not None):
        if renames:
            print("[DRY RUN] No changes written." if dry_run else
                  f"[OK] Renamed {len(renames)} Langcloze templates; no other changes needed.")
            return
        print(f"[OK] Note type '{config['name']}' already matches; no changes needed.")
        return

    if dry_run:
        print_update_preview(before, missing_fields, templates_to_update, templates_to_add, updated_styling)
        return

    mutations = {
        "added_fields": [],
        "added_templates": {},
        "updated_styling": updated_styling,
        "updated_templates": templates_to_update,
    }

    try:
        for field_def in sorted(missing_fields, key=lambda f: f.get("ord", 999)):
            invoke(
                "modelFieldAdd",
                modelName=config["name"],
                fieldName=field_def["name"],
            )
            mutations["added_fields"].append(field_def["name"])
            print(f"  [OK] Added field: {field_def['name']}")

        if templates_to_update:
            invoke(
                "updateModelTemplates",
                model={
                    "name": config["name"],
                    "templates": templates_to_update
                }
            )
            print(
                f"  [OK] Updated {len(templates_to_update)} existing template(s)")
        for template in templates_to_add:
            mutations["added_templates"][template["Name"]] = {
                "Front": template["Front"],
                "Back": template["Back"],
            }
            invoke(
                "modelTemplateAdd",
                modelName=config["name"],
                template=template
            )
            print(f"  [OK] Added new template: '{template['Name']}'")

        if mutations["updated_styling"] is not None:
            invoke(
                "updateModelStyling",
                model={"name": config["name"], "css": styling},
            )
            print("  [OK] Updated model styling")

        expected_fields = list(before["fields"])
        expected_fields.extend(field["name"] for field in missing_fields)
        validate_model_state(
            invoke,
            config["name"],
            expected_fields,
            template_map,
            styling if include_styling else None,
        )
    except Exception as error:
        raise_with_rollback(
            invoke,
            config["name"],
            before,
            mutations,
            error,
            include_styling=include_styling,
        )

    total_templates = len(templates_to_update) + len(templates_to_add)
    if total_templates > 0:
        print(
            f"  [OK] Template operations completed ({total_templates} template(s) processed)")
    else:
        print(f"  [INFO] No template changes needed")

    print(f"\n[OK] Updated note type '{config['name']}'")
    if missing_fields:
        print(f"[OK] Added {len(missing_fields)} missing field(s)")


def create_or_update_note_type(note_type_key, *, dry_run=False):
    """Main function: create or update a note type."""
    try:
        config = get_note_type_config(note_type_key)
    except (FileNotFoundError, ValueError) as e:
        raise RuntimeError(f"Error loading configuration: {e}") from e

    _apply_note_type(note_type_key, config, dry_run=dry_run)


def _apply_note_type(note_type_key, config, *, existing_models=None, dry_run=False):
    prepared = validate_config(config)

    print("=" * 60)
    print(f"Anki Note Type Setup: {note_type_key}")
    print(f"Note Type Name: {config['name']}")
    print("=" * 60)
    print()

    # Check AnkiConnect connection
    if existing_models is None:
        if not check_anki_connect():
            raise RuntimeError("AnkiConnect is unavailable; no note type mutation was attempted")
        exists = note_type_exists(config["name"])
    else:
        exists = config["name"] in existing_models
    print()

    if dry_run:
        if exists:
            update_note_type(config, prepared=prepared, dry_run=True)
        else:
            print(f"[DRY RUN] Would create note type '{config['name']}'; no changes written.")
        return

    if exists:
        print(f"Note type '{config['name']}' exists. Updating...")
        print()
        update_note_type(config, prepared=prepared)
        print()
        print("[OK] Update complete!")
    else:
        print(f"Note type '{config['name']}' not found. Creating...")
        print()
        create_note_type(config, prepared=prepared)
        if existing_models is not None:
            existing_models.add(config["name"])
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
        raise RuntimeError(f"Error loading configuration: {e}") from e

    print("=" * 60)
    print("Anki Note Type Setup: All Note Types")
    print("=" * 60)
    print()

    # Check AnkiConnect connection
    if not check_anki_connect():
        raise RuntimeError("AnkiConnect is unavailable; no note type mutation was attempted")

    print()

    existing_models = set(invoke("modelNames"))
    failures = []
    for note_type_key, config in note_types.items():
        print(f"\n{'=' * 60}")
        print(f"Processing: {note_type_key}")
        print(f"{'=' * 60}")
        try:
            _apply_note_type(note_type_key, config, existing_models=existing_models)
        except Exception as e:
            print(f"[X] Error processing {note_type_key}: {e}")
            failures.append((note_type_key, e))

    print()
    print("=" * 60)
    if failures:
        details = "; ".join(f"{key}: {error}" for key, error in failures)
        raise RuntimeError(f"Note type setup incomplete: {details}")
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

    parser.add_argument("--dry-run", action="store_true", help="Preview a single note type update without writing to Anki")
    parser.add_argument("--print-front", metavar="CARD_TYPE", help="Print expanded front without connecting to Anki")
    args = parser.parse_args()

    try:
        if args.dry_run and (not args.note_type_key or args.all or args.print_front):
            parser.error("--dry-run requires exactly one note type key and cannot be combined with --print-front")
        if args.print_front:
            if not args.note_type_key or args.all:
                parser.error("--print-front requires exactly one note type key")
            _, templates = prepare_templates(load_note_type_config()[args.note_type_key])
            sys.stdout.buffer.write(templates[args.print_front]["Front"].encode("utf-8"))
        elif args.all:
            setup_all_note_types()
        elif args.note_type_key:
            create_or_update_note_type(args.note_type_key, dry_run=args.dry_run)
        else:
            print_usage()
    except KeyboardInterrupt:
        print("\n\nOperation cancelled by user.")
        sys.exit(1)
    except Exception as e:
        print(f"\n[X] Error: {e}")
        sys.exit(1)
