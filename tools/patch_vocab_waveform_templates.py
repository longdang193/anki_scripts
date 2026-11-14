#!/usr/bin/env python3
"""Repair duplicate/generic waveform ownership in VOCAB (German) v3."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tools.patch_vocab_audio_templates import MODEL_NAME, invoke
from tools.anki_connect_template_patch import (
    clone_templates,
    transactional_update,
    validate_model_candidate,
)


SIDE_WAVE_FIELDS = {
    ("LISTENING", "Front"): "de_1_wave",
    ("LISTENING", "Back"): "de_1_wave",
    ("SPEAKING", "Front"): "de_1_speaking",
    ("SPEAKING", "Back"): "de_1_wave",
}


def patch_hint_reference(template: str) -> str:
    """Use the canonical deployed hint-reveal implementation."""
    return template.replace("./_gv_hintReveal_0.2.js", "./_gv_hintReveal.js")


def patch_speaking_front(template: str) -> str:
    return patch_hint_reference(template)


def patch_speaking_back(template: str) -> str:
    patched = patch_hint_reference(template)
    marker = re.search(r'(?m)^(?P<indent>[ \t]*)<div class="sa2-audio-container">', patched)
    if "{{de_1_audio}}" not in patched and marker:
        indent = marker.group("indent")
        native_audio = (
            f'{indent}<div class="sa2-audio-container">\n'
            + indent + "  {{#de_1_audio}}\n"
            f'{indent}  <div class="sa2-native-audio linkRender">{{{{de_1_audio}}}}</div>\n'
            + indent + "  {{/de_1_audio}}"
        )
        patched = patched[: marker.start()] + native_audio + patched[marker.end() :]

    replay_call = '  initAudioReplay({ selector: ".sa2-audio-container", key: "9" });'
    if replay_call not in patched:
        script_end = patched.find("</script>")
        if script_end >= 0:
            patched = patched[:script_end] + f"{replay_call}\n" + patched[script_end:]

    return patched


def collapse_field_gates(template: str, field: str) -> str:
    """Keep one outer gate when a template contains redundant same-field gates."""
    open_tag = f"{{{{#{field}}}}}"
    close_tag = f"{{{{/{field}}}}}"

    if template.count(open_tag) > 1:
        first_open = template.find(open_tag)
        template = (
            template[: first_open + len(open_tag)]
            + template[first_open + len(open_tag) :].replace(open_tag, "")
        )

    if template.count(close_tag) > 1:
        last_close = template.rfind(close_tag)
        template = (
            template[:last_close].replace(close_tag, "")
            + template[last_close:]
        )

    return template


def patch_template(template: str, template_name: str, side: str) -> str:
    """Use dedicated waveform fields and keep native audio as the autoplay owner."""
    patched = patch_hint_reference(template)
    if 'id="waveform"' in patched:
        patched = re.sub(
            r"\s*initPronunciationAutoplay\([^;]*\);\s*",
            "\n",
            patched,
        )
        patched = re.sub(
            r'import\s*\{\s*initAudioReplay\s*,\s*initPronunciationAutoplay\s*\}\s*from\s*["\']\.\/\_audioAutoplay\.js["\'];',
            'import { initAudioReplay } from "./_audioReplay.js";',
            patched,
        )
        patched = re.sub(
            r'import\s*\{\s*initAudioReplay\s*\}\s*from\s*["\']\.\/\_audioAutoplay\.js["\'];',
            'import { initAudioReplay } from "./_audioReplay.js";',
            patched,
        )
        patched = re.sub(
            r'(?m)^\s*import\s*\{\s*initPronunciationAutoplay\s*\}\s*from\s*["\']\.\/_audioAutoplay\.js["\'];\s*\r?\n?',
            "",
            patched,
        )

    wave_field = SIDE_WAVE_FIELDS.get((template_name, side))
    if not wave_field:
        return patched

    if "{{#word_wave}}" in patched:
        patched = patched.replace("word_wave", wave_field)

    patched = collapse_field_gates(patched, wave_field)

    return patched


def patch_model(
    model_name: str = MODEL_NAME,
    apply: bool = False,
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
) -> list[str]:
    templates = invoke("modelTemplates", modelName=model_name)
    candidate = clone_templates(templates)
    for name, template in templates.items():
        front = patch_template(template["Front"], name, "Front")
        back = patch_template(template["Back"], name, "Back")
        if name == "SPEAKING":
            front = patch_speaking_front(front)
            back = patch_speaking_back(back)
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
    for name, sides in templates.items():
        for side, template in sides.items():
            if "_gv_hintReveal_0.2.js" in template:
                raise RuntimeError(f"{model_name}/{name}/{side} still uses stale hint reveal script")

    for name in ("LISTENING", "SPEAKING"):
        for side in ("Front", "Back"):
            template = templates[name][side]
            wave_field = SIDE_WAVE_FIELDS[(name, side)]
            if "word_wave" in template:
                raise RuntimeError(f"{model_name}/{name}/{side} still contains word_wave")
            if template.count(f"{{{{#{wave_field}}}}}") != 1:
                raise RuntimeError(f"{model_name}/{name}/{side} must contain one {wave_field} gate")
            if template.count(f"{{{{/{wave_field}}}}}") != 1:
                raise RuntimeError(f"{model_name}/{name}/{side} must close one {wave_field} gate")
            if template.count('id="waveform"') != 1:
                raise RuntimeError(f"{model_name}/{name}/{side} must contain one waveform")
            if "initPronunciationAutoplay(" in template:
                raise RuntimeError(
                    f"{model_name}/{name}/{side} must not start competing native autoplay"
                )
            if not re.search(
                rf"wave:\s*['\"]\{{\{{{re.escape(wave_field)}\}}\}}['\"](?:\.trim\(\))?",
                template,
            ):
                raise RuntimeError(
                    f"{model_name}/{name}/{side} must pass {wave_field} as a raw WaveSurfer filename"
                )

    speaking_back = templates["SPEAKING"]["Back"]
    if "{{de_1_audio}}" not in speaking_back:
        raise RuntimeError(f"{model_name}/SPEAKING/Back must retain native de_1_audio")
    if 'initAudioReplay({ selector: ".sa2-audio-container", key: "9" });' not in speaking_back:
        raise RuntimeError(f"{model_name}/SPEAKING/Back must bind native audio replay")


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
