#!/usr/bin/env python3
"""Synchronize one configured note type from AnkiConnect into the repository."""

import argparse
import json
import urllib.request
from pathlib import Path


ANKICONNECT_URL = "http://localhost:8765"


def invoke(action, **params):
    payload = json.dumps({"action": action, "version": 6, "params": params}).encode()
    request = urllib.request.Request(
        ANKICONNECT_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        result = json.load(response)
    if result.get("error") is not None:
        raise RuntimeError(result["error"])
    return result["result"]


def sync_note_type(config_key):
    root = Path(__file__).parent.parent
    config_path = root / "tools" / "note-type-config.json"
    config = json.loads(config_path.read_text(encoding="utf-8"))
    note_type = config["note_types"][config_key]
    model_name = note_type["name"]
    package_dir = root / "note_types" / note_type["package"]

    fields = invoke("modelFieldNames", modelName=model_name)
    note_type["fields"] = [{"name": name, "ord": ordinal} for ordinal, name in enumerate(fields)]

    templates = invoke("modelTemplates", modelName=model_name)
    configured_names = {template["template_name"] for template in note_type["templates"]}
    current_names = set(templates)
    if configured_names != current_names:
        raise RuntimeError(
            f"Template definitions differ. Config={sorted(configured_names)}, "
            f"Anki={sorted(current_names)}"
        )

    for template in note_type["templates"]:
        current = templates[template["template_name"]]
        for side in ("Front", "Back"):
            path = package_dir / template[f"{'front' if side == 'Front' else 'back'}_template"]
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(current[side], encoding="utf-8", newline="")

    styling_file = note_type.get("styling_file")
    if styling_file:
        styling_path = package_dir / styling_file
        styling_path.parent.mkdir(parents=True, exist_ok=True)
        styling_path.write_text(invoke("modelStyling", modelName=model_name)["css"], encoding="utf-8", newline="")

    config_path.write_text(json.dumps(config, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="")
    print(f"Synchronized {model_name}: {len(fields)} fields, {len(templates)} templates")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config_key")
    args = parser.parse_args()
    sync_note_type(args.config_key)


if __name__ == "__main__":
    main()
