#!/usr/bin/env python3
"""Compare two live Anki template manifests without changing Anki."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def side_map(manifest: dict[str, Any]) -> dict[tuple[str, str], dict[str, Any]]:
    return {(side["template"], side["side"]): side for side in manifest["sides"]}


def compare_model(before: dict[str, Any], after: dict[str, Any]) -> dict[str, Any]:
    before_sides = side_map(before)
    after_sides = side_map(after)
    hash_drift: list[str] = []
    reference_drift: list[str] = []
    field_drift: list[str] = []

    for key in sorted(set(before_sides) | set(after_sides)):
        old = before_sides.get(key)
        new = after_sides.get(key)
        label = f"{key[0]}/{key[1]}"
        if old is None or new is None:
            field_drift.append(f"{label}: side set changed")
            continue
        if old["sha256"] != new["sha256"]:
            hash_drift.append(label)
        if old["references"] != new["references"]:
            reference_drift.append(label)
    if before.get("fieldNames") != after.get("fieldNames"):
        field_drift.append("model field inventory")

    return {
        "hashDrift": hash_drift,
        "referenceDrift": reference_drift,
        "fieldDrift": sorted(set(field_drift)),
    }


def compare(before_path: Path, after_path: Path) -> dict[str, Any]:
    before = json.loads(before_path.read_text(encoding="utf-8"))["models"]
    after = json.loads(after_path.read_text(encoding="utf-8"))["models"]
    models = sorted(set(before) | set(after))
    result: dict[str, Any] = {}
    for model in models:
        if model not in before:
            result[model] = {
                "hashDrift": [],
                "referenceDrift": [],
                "fieldDrift": ["model added"],
            }
        elif model not in after:
            result[model] = {
                "hashDrift": [],
                "referenceDrift": [],
                "fieldDrift": ["model removed"],
            }
        else:
            result[model] = compare_model(before[model], after[model])

    result["fieldDriftFree"] = all(
        not details["fieldDrift"]
        for details in result.values()
        if isinstance(details, dict)
    )
    result["driftFree"] = all(
        not details["hashDrift"]
        and not details["referenceDrift"]
        and not details["fieldDrift"]
        for details in result.values()
        if isinstance(details, dict)
    )
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--before", required=True, type=Path)
    parser.add_argument("--after", required=True, type=Path)
    args = parser.parse_args()
    result = compare(args.before, args.after)
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0 if result["driftFree"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
