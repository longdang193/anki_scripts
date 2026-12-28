#!/usr/bin/env python3
"""Repair legacy VOCAB (German) v3 audio template substitutions in Anki."""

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
MODEL_NAME = "VOCAB (German) ver 3"


# Exact primary blocks used by every current VOCAB card that exposes both clips.
SENTENCE_AUDIO = '{{#de_1_audio}}<div class="gv-context-audio linkRender">{{de_1_audio}}</div>{{/de_1_audio}}'
WORD_AUDIO = '{{#word_audio}}<div class="gv-pronunciation linkRender">{{word_audio}}</div>{{/word_audio}}'
ADAPTIVE_BUTTONS = re.compile(
    r'(?P<sentence><button type="button" data-gv-audio-group="sentence"[^>]*>.*?</button>)'
    r'(?P<gap>\s*)'
    r'(?P<word><button type="button" data-gv-audio-group="word"[^>]*>.*?</button>)',
    re.DOTALL,
)


def order_audio(template: str) -> str:
    """Swap only known native replay blocks and the adaptive front buttons."""
    patched = template.replace(SENTENCE_AUDIO + WORD_AUDIO, WORD_AUDIO + SENTENCE_AUDIO)
    patched = ADAPTIVE_BUTTONS.sub(r'\g<word>\g<gap>\g<sentence>', patched)
    word, sentence = patched.find("{{word_audio}}"), patched.find("{{de_1_audio}}")
    if min(word, sentence) >= 0 and word > sentence:
        raise ValueError("Unrecognized audio pair layout; refusing to reorder unrelated markup")
    word_button = patched.find('data-gv-audio-group="word"')
    sentence_button = patched.find('data-gv-audio-group="sentence"')
    if min(word_button, sentence_button) >= 0 and word_button > sentence_button:
        raise ValueError("Unrecognized adaptive audio button layout")
    return patched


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
            r'  <section class="gv-section gv-pronunciation linkRender">\n'
            r'    {{word_audio}}\n'
            r'  </section>\n\n'
            r'\g<audio>\n\n'
            r'\g<head>',
            patched,
            count=1,
        )

    selector = ".sa2-audio-container" if "sa2-audio-container" in patched else ".gv-pronunciation"
    patched = patched.replace(
        'selector: "#audiomoney"',
        f'selector: "{selector}"',
    )
    return order_audio(patched)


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


def patch_model(
    model_name: str = MODEL_NAME,
    apply: bool = False,
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
    order_only: bool = False,
) -> list[str]:
    templates = invoke("modelTemplates", modelName=model_name)
    candidate = clone_templates(templates)
    patch = order_audio if order_only else patch_template
    for name, template in templates.items():
        front = patch(template["Front"])
        back = patch(template["Back"])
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
        if not order_only:
            verify_model(model_name)
    else:
        changed = validate_model_candidate(invoke, model_name, templates, candidate)
    return changed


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
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--apply", action="store_true")
    parser.add_argument("--order-only", action="store_true", help="Only place word audio before sentence audio")
    parser.add_argument("--snapshot", type=Path)
    parser.add_argument("--snapshot-dir", type=Path)
    args = parser.parse_args()

    changed = patch_model(
        args.model,
        apply=args.apply,
        snapshot_path=args.snapshot,
        snapshot_dir=args.snapshot_dir,
        order_only=args.order_only,
    )
    print(json.dumps({"model": args.model, "updatedTemplates": changed, "applied": args.apply}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
