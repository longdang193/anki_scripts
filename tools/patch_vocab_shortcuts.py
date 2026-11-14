#!/usr/bin/env python3
"""Repair VOCAB (German) v3 keyboard shortcuts in live Anki templates."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.patch_vocab_audio_templates import invoke
from tools.anki_connect_template_patch import (
    clone_templates,
    transactional_update,
    validate_model_candidate,
)


MODEL_NAME = "VOCAB (German) ver 3"
NATIVE_AUDIO_REPLAY = 'initAudioReplay({ selector: ".gv-pronunciation", key: "9" });'
PATCHED_NATIVE_AUDIO_REPLAY = (
    'initAudioReplay({ selector: ".gv-context-audio, .gv-pronunciation", key: "9" });'
)


def has_vocab_native_audio(template: str) -> bool:
    """Return whether a VOCAB back contains the word-audio replay contract."""
    return (
        "{{word_audio}}" in template
        and ".gv-pronunciation" in template
        and "initAudioReplay" in template
    )


def patch_front_hint_shortcut(template: str) -> str:
    """Bind every VOCAB front hint reveal to the shared key 8 contract."""
    if "initHintReveal" not in template:
        return template

    patched = template.replace("Show Hint (L)", "Show Hint (8)", 1)
    return patched.replace('keyboardKey: "l"', 'keyboardKey: "8"', 1)


def patch_listening_front(template: str) -> str:
    """Bind LISTENING hint reveal to 8 and native audio replay to 9."""
    patched = template.replace("Show Hint (L)", "Show Hint (8)", 1)
    patched = patched.replace('keyboardKey: "l"', 'keyboardKey: "8"', 1)
    patched = patched.replace(
        'import { initPronunciationAutoplay } from "./_audioAutoplay.js";',
        'import { initPronunciationAutoplay } from "./_audioAutoplay.js";\n'
        '  import { initAudioReplay } from "./_audioReplay.js";',
        1,
    )
    if 'initAudioReplay({ selector: ".sa2-audio-container", key: "9" });' not in patched:
        patched = re.sub(
            r'(?m)^(\s*)initPronunciationAutoplay\(\{ selector: "\.sa2-audio-container" \}\);$',
            r'\1initPronunciationAutoplay({ selector: ".sa2-audio-container" });\n'
            r'\1initAudioReplay({ selector: ".sa2-audio-container", key: "9" });',
            patched,
            count=1,
        )
    return patched


def patch_vocab_back(template: str) -> str:
    """Make key 9 replay the first available native audio block."""
    patched = template.replace(
        'import { initPronunciationAutoplay } from "./_gv_audioAutoplay.js";',
        'import { initPronunciationAutoplay } from "./_gv_audioAutoplay.js";\n'
        'import { initAudioReplay } from "./_audioReplay.js";',
        1,
    )
    patched = patched.replace(
        'import { initAudioReplay } from "./_audioAutoplay.js";',
        'import { initAudioReplay } from "./_audioReplay.js";',
        1,
    )
    return patched.replace(NATIVE_AUDIO_REPLAY, PATCHED_NATIVE_AUDIO_REPLAY)


def patch_model(
    model_name: str = MODEL_NAME,
    apply: bool = False,
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
) -> list[str]:
    templates = invoke("modelTemplates", modelName=model_name)
    candidate = clone_templates(templates)
    for name, template in templates.items():
        front = patch_front_hint_shortcut(template["Front"])
        if name == "LISTENING":
            front = patch_listening_front(front)
        back = patch_vocab_back(template["Back"]) if has_vocab_native_audio(template["Back"]) else template["Back"]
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
        front = template["Front"]
        if "initHintReveal" in front and 'keyboardKey: "8"' not in front:
            raise RuntimeError(f"{model_name}/{name} front is not bound to key 8")

    listening = templates["LISTENING"]["Front"]
    if 'initAudioReplay({ selector: ".sa2-audio-container", key: "9" });' not in listening:
        raise RuntimeError("LISTENING front is not bound to key 9")

    for name, template in templates.items():
        if not has_vocab_native_audio(template["Back"]):
            continue
        if PATCHED_NATIVE_AUDIO_REPLAY not in template["Back"]:
            raise RuntimeError(f"{model_name}/{name} back does not replay first native audio")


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
