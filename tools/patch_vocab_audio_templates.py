#!/usr/bin/env python3
"""Repair legacy VOCAB (German) v3 audio template substitutions in Anki."""

from __future__ import annotations

import argparse
import json
import re
import time
from typing import Any

import requests


ANKICONNECT_URL = "http://localhost:8765"
MODEL_NAME = "VOCAB (German) ver 3"


def patch_template(template: str) -> str:
    """Remove the legacy selector and restore the native word-audio block."""
    patched = template.replace(r"\n", "\n")
    patched = patched.replace(' id="audiomoney"', "")

    if "{{word_audio}}" not in patched:
        legacy_block = re.compile(
            r'(?P<audio>\s*\{\{#de_1_audio\}\}\s*'
            r'<div class="gv-context-audio linkRender">\{\{de_1_audio\}\}</div>\s*'
            r'\{\{/de_1_audio\}\})\s*'
            r'(?P<head><div class="gv-head-meta">)'
        )
        patched, count = legacy_block.subn(
            r'\g<audio>\n\n'
            r'  <section class="gv-section gv-pronunciation linkRender">\n'
            r'    {{word_audio}}\n'
            r'  </section>\n\n'
            r'\g<head>',
            patched,
            count=1,
        )

    selector = ".sa2-audio-container" if "sa2-audio-container" in patched else ".gv-pronunciation"
    patched = patched.replace(
        'selector: "#audiomoney"',
        f'selector: "{selector}"',
    )
    return patched


def invoke(action: str, **params: Any) -> Any:
    payload = {"action": action, "version": 6, "params": params}
    response = None
    for attempt in range(5):
        try:
            response = requests.post(
                ANKICONNECT_URL,
                json=payload,
                headers={"Connection": "close"},
                timeout=10,
            )
            break
        except requests.exceptions.RequestException:
            if attempt == 4:
                raise
            time.sleep(0.25 * (attempt + 1))
    assert response is not None
    response.raise_for_status()
    payload = response.json()
    if payload.get("error") is not None:
        raise RuntimeError(payload["error"])
    return payload.get("result")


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
        if "audiomoney" in combined:
            raise RuntimeError(f"{model_name}/{name} still contains audiomoney")
        if r"\n" in combined:
            raise RuntimeError(f"{model_name}/{name} still contains literal \\n")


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
