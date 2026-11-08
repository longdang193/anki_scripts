#!/usr/bin/env python3
"""Remove stale Next Mark buttons from the live T-F_Obsidian-v2 templates."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys
import time
from typing import Any

import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tools.anki_connect_template_patch import (
    clone_templates,
    transactional_update,
    validate_model_candidate,
)


ANKICONNECT_URL = "http://localhost:8765"
MODEL_NAME = "T-F_Obsidian-v2"
NEXT_MARK_BUTTON = re.compile(
    r"[ \t]*<button\b[^>]*\bid=[\"']nextMarkButton[\"'][^>]*>.*?</button>[ \t]*\r?\n?",
    re.IGNORECASE | re.DOTALL,
)


def patch_template(template: str) -> str:
    """Remove the stale visible button while preserving all other controls."""
    return NEXT_MARK_BUTTON.sub("", template)


def invoke(action: str, **params: Any) -> Any:
    payload = {"action": action, "version": 6, "params": params}
    response = None
    for attempt in range(3):
        try:
            response = requests.post(
                ANKICONNECT_URL,
                json=payload,
                headers={"Connection": "close"},
                timeout=10,
            )
            break
        except requests.exceptions.ConnectionError:
            if attempt == 2:
                raise
            time.sleep(0.25)
    assert response is not None
    response.raise_for_status()
    result = response.json()
    if result.get("error") is not None:
        raise RuntimeError(result["error"])
    return result.get("result")


def patch_model(
    model_name: str = MODEL_NAME,
    apply: bool = False,
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
) -> list[str]:
    templates = invoke("modelTemplates", modelName=model_name)
    candidate = clone_templates(templates)
    for name, template in templates.items():
        front = patch_template(template["Front"])
        back = patch_template(template["Back"])
        candidate[name] = {"Front": front, "Back": back}

    if apply:
        changed, _ = transactional_update(
            invoke,
            model_name,
            templates,
            candidate,
            snapshot_path=snapshot_path,
            snapshot_dir=snapshot_dir,
        )
        verify_model(model_name)
    else:
        changed = validate_model_candidate(invoke, model_name, templates, candidate)
    return changed


def verify_model(model_name: str = MODEL_NAME) -> None:
    templates = invoke("modelTemplates", modelName=model_name)
    for name, template in templates.items():
        combined = template["Front"] + template["Back"]
        if "nextMarkButton" in combined or "Next Mark" in combined:
            raise RuntimeError(f"{model_name}/{name} still contains Next Mark markup")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=MODEL_NAME)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--apply", action="store_true")
    parser.add_argument("--snapshot", type=Path)
    parser.add_argument("--snapshot-dir", type=Path)
    args = parser.parse_args()

    changed = patch_model(
        args.model,
        apply=args.apply,
        snapshot_path=args.snapshot,
        snapshot_dir=args.snapshot_dir,
    )
    print(json.dumps({"model": args.model, "updatedTemplates": changed, "applied": args.apply}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
