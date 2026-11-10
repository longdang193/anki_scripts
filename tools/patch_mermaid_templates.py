#!/usr/bin/env python3
"""Enable conditional Mermaid rendering in live T-F_Obsidian-v2 Q templates."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
import sys
import time
from typing import Any

import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tools.anki_connect_template_patch import transactional_update, validate_model_candidate


ANKICONNECT_URL = "http://localhost:8765"
MODEL_NAME = "T-F_Obsidian-v2"
MERMAID_MARKUP = '<script defer src="_mermaidRenderer_v2.js"></script>'
MERMAID_TEMPLATE_FIELD = re.compile(r"\{\{edit:(?:Q|side_Q\d*)\}\}")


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
    if not MERMAID_TEMPLATE_FIELD.search(template):
        return template

    cleaned = template.replace('<script src="_mermaid.min.js"></script>\n', '').replace(
        '<script src="_mermaid.min.js"></script>', ''
    )
    for renderer_name in ("_mermaidRenderer.js", "_mermaidRenderer_v2.js"):
        cleaned = cleaned.replace(f'<script src="{renderer_name}"></script>', '')
        cleaned = cleaned.replace(f'<script defer src="{renderer_name}"></script>', '')
    return f"{cleaned.rstrip()}\n\n{MERMAID_MARKUP}\n"


def build_candidate_templates(
    templates: dict[str, dict[str, str]],
) -> tuple[dict[str, dict[str, str]], list[str]]:
    updated: dict[str, dict[str, str]] = {}
    candidate = {name: dict(template) for name, template in templates.items()}

    for name, template in templates.items():
        front = patch_template(template["Front"])
        back = patch_template(template["Back"])
        if front != template["Front"] or back != template["Back"]:
            updated[name] = {"Front": front, "Back": back}
            candidate[name] = {"Front": front, "Back": back}

    return candidate, sorted(updated)


def verify_templates(model_name: str, templates: dict[str, dict[str, str]]) -> None:
    q_templates = [
        template
        for template in templates.values()
        if (
            MERMAID_TEMPLATE_FIELD.search(template["Front"])
            or MERMAID_TEMPLATE_FIELD.search(template["Back"])
        )
    ]

    if not q_templates:
        raise RuntimeError(f"{model_name} has no Q templates")

    for template in q_templates:
        combined = template["Front"] + template["Back"]
        if combined.count("_mermaid.min.js") != 0:
            raise RuntimeError("Expected Mermaid runtime to load conditionally")
        if combined.count("_mermaidRenderer_v2.js") != 2:
            raise RuntimeError("Expected Mermaid renderer once on each Q side")


def patch_model(
    model_name: str = MODEL_NAME,
    apply: bool = False,
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
) -> list[str]:
    templates = invoke("modelTemplates", modelName=model_name)
    candidate, changed = build_candidate_templates(templates)
    verify_templates(model_name, candidate)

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
        validate_model_candidate(invoke, model_name, templates, candidate)

    return changed


def verify_model(model_name: str = MODEL_NAME) -> None:
    templates = invoke("modelTemplates", modelName=model_name)
    verify_templates(model_name, templates)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=MODEL_NAME)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="validate the candidate without writing")
    mode.add_argument("--apply", action="store_true", help="update AnkiConnect after validation")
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
