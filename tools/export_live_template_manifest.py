#!/usr/bin/env python3
"""Export a deterministic read-only manifest of live Anki templates."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Iterable

import requests

ANKICONNECT_URL = "http://127.0.0.1:8765"
FIELD_TOKEN_RE = re.compile(r"\{\{\s*([#/!]?)(?:edit:)?([^{}]+?)\s*\}\}")
IMPORT_RE = re.compile(
    r"(?:import\s+(?:[^;]*?\s+from\s+)?|import\s*\()\s*['\"]([^'\"]+)['\"]"
)


class ReferenceParser(HTMLParser):
    """Collect ordinary HTML script and stylesheet references."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.script_sources: list[str] = []
        self.stylesheet_sources: list[str] = []
        self.inline_modules: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if tag.lower() == "script":
            source = values.get("src")
            if source:
                self.script_sources.append(source)
            elif values.get("type", "").lower() == "module":
                self.inline_modules.append("")
        elif tag.lower() == "link" and values.get("rel", "").lower() == "stylesheet":
            href = values.get("href")
            if href:
                self.stylesheet_sources.append(href)

    def handle_data(self, data: str) -> None:
        if self.inline_modules:
            self.inline_modules[-1] += data

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "script" and self.inline_modules and self.inline_modules[-1] == "":
            self.inline_modules.pop()


def invoke(action: str, **params: Any) -> Any:
    payload = {"action": action, "version": 6, "params": params}
    last_error: Exception | None = None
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
        except (requests.RequestException, ValueError, RuntimeError) as error:
            last_error = error
            if attempt < 2:
                time.sleep(0.25 * (attempt + 1))
    raise RuntimeError(f"AnkiConnect {action} failed after 3 attempts: {last_error}")


def ordered_unique(values: Iterable[str]) -> list[str]:
    return list(dict.fromkeys(value for value in values if value))


def extract_fields(html: str) -> list[str]:
    fields: list[str] = []
    for marker, value in FIELD_TOKEN_RE.findall(html):
        name = value.strip()
        if marker in {"#", "/", "!"} or name.startswith("#") or name.startswith("/"):
            continue
        if name.startswith("type:"):
            continue
        fields.append(name)
    return sorted(set(fields))


def extract_references(html: str) -> dict[str, list[str]]:
    parser = ReferenceParser()
    parser.feed(html)
    inline_imports: list[str] = []
    for module in parser.inline_modules:
        inline_imports.extend(IMPORT_RE.findall(module))
    return {
        "scripts": ordered_unique(parser.script_sources),
        "moduleImports": ordered_unique(inline_imports),
        "styles": ordered_unique(parser.stylesheet_sources),
    }


def template_side_manifest(template_name: str, side: str, html: str) -> dict[str, Any]:
    encoded = html.encode("utf-8")
    return {
        "template": template_name,
        "side": side,
        "sha256": hashlib.sha256(encoded).hexdigest(),
        "bytes": len(encoded),
        "fields": extract_fields(html),
        "references": extract_references(html),
    }


def build_manifest(
    model_name: str,
    templates: dict[str, dict[str, str]],
    field_names: list[str],
    media_files: dict[str, list[str]] | None = None,
) -> dict[str, Any]:
    sides = [
        template_side_manifest(template_name, side, html)
        for template_name in sorted(templates)
        for side, html in (("Front", templates[template_name]["Front"]), ("Back", templates[template_name]["Back"]))
    ]
    references = sorted(
        {
            reference
            for side in sides
            for group in side["references"].values()
            for reference in group
        }
    )
    return {
        "model": model_name,
        "fieldNames": sorted(field_names),
        "templateCount": len(templates),
        "sideCount": len(sides),
        "references": references,
        "mediaMatches": media_files or {},
        "sides": sides,
    }


def export_model(model_name: str) -> dict[str, Any]:
    templates = invoke("modelTemplates", modelName=model_name)
    field_names = invoke("modelFieldNames", modelName=model_name)
    manifest = build_manifest(model_name, templates, field_names)
    media_matches: dict[str, list[str]] = {}
    for reference in manifest["references"]:
        if reference.startswith(("http://", "https://", "data:", "./", "../")):
            continue
        try:
            media_matches[reference] = sorted(invoke("getMediaFilesNames", pattern=reference) or [])
        except RuntimeError:
            media_matches[reference] = []
    manifest["mediaMatches"] = media_matches
    return manifest


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", action="append", required=True, dest="models")
    parser.add_argument("--output", required=True, type=Path)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    manifests = {model: export_model(model) for model in sorted(set(args.models))}
    payload = {
        "ankiConnectUrl": ANKICONNECT_URL,
        "models": manifests,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps({"models": sorted(manifests), "output": str(args.output)}))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"Manifest export failed: {error}", file=sys.stderr)
        raise
