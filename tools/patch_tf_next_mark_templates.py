#!/usr/bin/env python3
"""Remove stale Next Mark buttons from the live T-F_Obsidian-v2 templates."""

from __future__ import annotations

import argparse
import json
import re
import time
from typing import Any

import requests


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


def patch_model(model_name: str = MODEL_NAME) -> list[str]:
    templates = invoke("modelTemplates", modelName=model_name)
    updated: dict[str, dict[str, str]] = {}
    for name, template in templates.items():
        front = patch_template(template["Front"])
        back = patch_template(template["Back"])
        if front != template["Front"] or back != template["Back"]:
            updated[name] = {"Front": front, "Back": back}

    if updated:
        invoke(
            "updateModelTemplates",
            model={"name": model_name, "templates": updated},
        )
    return sorted(updated)


def verify_model(model_name: str = MODEL_NAME) -> None:
    templates = invoke("modelTemplates", modelName=model_name)
    for name, template in templates.items():
        combined = template["Front"] + template["Back"]
        if "nextMarkButton" in combined or "Next Mark" in combined:
            raise RuntimeError(f"{model_name}/{name} still contains Next Mark markup")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=MODEL_NAME)
    args = parser.parse_args()

    changed = patch_model(args.model)
    verify_model(args.model)
    print(json.dumps({"model": args.model, "updatedTemplates": changed}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
