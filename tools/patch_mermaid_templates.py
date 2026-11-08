#!/usr/bin/env python3
"""Enable Mermaid rendering in the live T-F_Obsidian-v2 Q templates."""

from __future__ import annotations

import argparse
import json
import time
from typing import Any

import requests


ANKICONNECT_URL = "http://localhost:8765"
MODEL_NAME = "T-F_Obsidian-v2"
MERMAID_MARKUP = '\n'.join([
    '<script src="_mermaid.min.js"></script>',
    '<script src="_mermaidRenderer_v2.js"></script>',
])


def invoke(action: str, **params: Any) -> Any:
    payload = {"action": action, "version": 6, "params": params}
    for attempt in range(3):
        try:
            response = requests.post(
                ANKICONNECT_URL,
                json=payload,
                headers={"Connection": "close"},
                timeout=20,
            )
            response.raise_for_status()
            result = response.json()
            if result.get("error") is not None:
                raise RuntimeError(result["error"])
            return result.get("result")
        except requests.exceptions.ConnectionError:
            if attempt == 2:
                raise
            time.sleep(0.25)

    raise RuntimeError(f"Unable to call AnkiConnect action: {action}")


def patch_template(template: str) -> str:
    if "{{edit:Q}}" not in template:
        return template

    cleaned = template.replace('<script src="_mermaid.min.js"></script>\n', '').replace(
        '<script src="_mermaid.min.js"></script>', ''
    )
    for renderer_name in ("_mermaidRenderer.js", "_mermaidRenderer_v2.js"):
        cleaned = cleaned.replace(f'<script src="{renderer_name}"></script>', '')
    if "_mermaidRenderer_v2.js" in cleaned:
        return cleaned
    return f"{cleaned.rstrip()}\n\n{MERMAID_MARKUP}\n"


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
    q_templates = [
        template
        for template in templates.values()
        if "{{edit:Q}}" in template["Front"] or "{{edit:Q}}" in template["Back"]
    ]

    if not q_templates:
        raise RuntimeError(f"{model_name} has no Q templates")

    for template in q_templates:
        combined = template["Front"] + template["Back"]
        if combined.count("_mermaid.min.js") != 2:
            raise RuntimeError("Expected Mermaid runtime once on each Q side")
        if combined.count("_mermaidRenderer_v2.js") != 2:
            raise RuntimeError("Expected Mermaid renderer once on each Q side")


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
