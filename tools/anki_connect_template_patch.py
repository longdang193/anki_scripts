"""Shared safety helpers for transactional AnkiConnect template patches."""

from __future__ import annotations

import copy
import json
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from tools.export_live_template_manifest import extract_references


def clone_templates(templates: dict[str, dict[str, str]]) -> dict[str, dict[str, str]]:
    return copy.deepcopy(templates)


def changed_templates(
    original: dict[str, dict[str, str]],
    candidate: dict[str, dict[str, str]],
) -> dict[str, dict[str, str]]:
    return {
        name: {"Front": candidate[name]["Front"], "Back": candidate[name]["Back"]}
        for name in sorted(original)
        if original[name] != candidate[name]
    }


def validate_template_candidate(
    original: dict[str, dict[str, str]],
    candidate: dict[str, dict[str, str]],
) -> None:
    if set(original) != set(candidate):
        raise ValueError("candidate template names do not match the live template set")

    for name in sorted(original):
        for side in ("Front", "Back"):
            if side not in candidate[name]:
                raise ValueError(f"candidate is missing {name}/{side}")
            new_html = candidate[name][side]
            for group, references in extract_references(new_html).items():
                if any(not reference.strip() for reference in references):
                    raise ValueError(f"{name}/{side} contains an empty {group} reference")


def write_snapshot(
    model_name: str,
    templates: dict[str, dict[str, str]],
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
) -> Path:
    if snapshot_path is None:
        root = snapshot_dir or Path(tempfile.gettempdir()) / "anki_scripts-template-snapshots"
        root.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        base = root / f"{model_name.replace(' ', '_')}-{stamp}"
        snapshot_path = base.with_suffix(".json")
        suffix = 1
        while snapshot_path.exists():
            snapshot_path = root / f"{base.name}-{suffix}.json"
            suffix += 1
    snapshot_path.parent.mkdir(parents=True, exist_ok=True)
    snapshot_path.write_text(
        json.dumps({"model": model_name, "templates": templates}, indent=2, sort_keys=True)
        + "\n",
        encoding="utf-8",
    )
    return snapshot_path


def _validate_model_fields(
    invoke: Callable[..., Any],
    model_name: str,
    expected_fields: list[str] | None = None,
) -> list[str]:
    fields = sorted(invoke("modelFieldNames", modelName=model_name) or [])
    if expected_fields is not None and fields != sorted(expected_fields):
        raise RuntimeError(f"{model_name} field inventory changed")
    return fields


def transactional_update(
    invoke: Callable[..., Any],
    model_name: str,
    original: dict[str, dict[str, str]],
    candidate: dict[str, dict[str, str]],
    *,
    snapshot_path: Path | None = None,
    snapshot_dir: Path | None = None,
) -> tuple[list[str], Path | None]:
    validate_template_candidate(original, candidate)
    changed = changed_templates(original, candidate)
    if not changed:
        return [], None

    fields_before = _validate_model_fields(invoke, model_name)
    snapshot = write_snapshot(model_name, original, snapshot_path, snapshot_dir)
    try:
        invoke("updateModelTemplates", model={"name": model_name, "templates": changed})
        read_back = invoke("modelTemplates", modelName=model_name)
        validate_template_candidate(original, read_back)
        if {name: read_back[name] for name in changed} != changed:
            raise RuntimeError("AnkiConnect read-back does not match the candidate templates")
        _validate_model_fields(invoke, model_name, fields_before)
    except Exception:
        try:
            invoke("updateModelTemplates", model={"name": model_name, "templates": {
                name: original[name] for name in changed
            }})
            rollback = invoke("modelTemplates", modelName=model_name)
            if {name: rollback[name] for name in changed} != {
                name: original[name] for name in changed
            }:
                raise RuntimeError("rollback read-back does not match the original templates")
        except Exception as rollback_error:
            raise RuntimeError(f"template update failed and rollback failed: {rollback_error}") from rollback_error
        raise
    return sorted(changed), snapshot


def validate_model_candidate(
    invoke: Callable[..., Any],
    model_name: str,
    original: dict[str, dict[str, str]],
    candidate: dict[str, dict[str, str]],
) -> list[str]:
    validate_template_candidate(original, candidate)
    _validate_model_fields(invoke, model_name)
    return sorted(changed_templates(original, candidate))
