"""Build the adaptive WORD audio index in Anki media without editing notes."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import time
import unicodedata
from collections.abc import Callable, Iterable
from html.parser import HTMLParser

try:
    from .setup_note_types import invoke
except ImportError:  # Direct invocation from tools/.
    from setup_note_types import invoke

MODEL = "VOCAB (German) ver 3"
INDEX_FILE = "_gv_adaptive_word_audio.json"
AUDIO_FIELDS = ("de_1_audio", "word_audio")
MEANING_FIELDS = ("meaning", "meaning_2", "meaning_3", "meaning_4")
SOUND = re.compile(r"\[sound:([^\]\r\n]+)]")
AUDIO_EXTENSION = re.compile(r"\.(?:mp3|wav|ogg|opus|m4a|aac|flac|webm|mp4)\Z", re.IGNORECASE)
UNSAFE_BASENAME = re.compile(r"[\x00-\x1f\x7f/\\:<>]")
MAX_TRACKS = 16
BATCH_SIZE = 200
MAX_INDEX_BYTES = 8 * 1024 * 1024
WATCH_INTERVAL_SECONDS = 30
WATCH_AUDIT_SECONDS = 900
WATCH_LEGACY_AUDIT_SECONDS = 300
MOD_BATCH_SIZE = 2000


class _TextContent(HTMLParser):
    """Match the actual card DOM's textContent, not rendered line breaks."""
    ignored = frozenset({"script", "style", "template"})

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.parts: list[str] = []

    def handle_starttag(self, tag, _attrs):
        if tag in self.ignored:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if self.stack and tag == self.stack[-1]:
            self.stack.pop()

    def handle_startendtag(self, _tag, _attrs):
        pass

    def handle_data(self, data):
        if not self.stack:
            self.parts.append(data)


def normalized_text(html: str) -> str:
    parser = _TextContent()
    parser.feed(html)
    parser.close()
    return " ".join(unicodedata.normalize("NFC", "".join(parser.parts)).replace("\ufeff", " ").split())


def note_audio_identity(fields: dict) -> tuple[str, list[list[str]]] | None:
    def value(key):
        return fields.get(key, {}).get("value", "")

    # Skip native-only notes, which already play their normal question sounds.
    if not any(value(field).strip() for field in MEANING_FIELDS):
        return None
    word = normalized_text(value("word"))
    if not word:
        return None
    identity = [
        word, normalized_text(value("de_1")), normalized_text(value("meaning")),
        *(bool(value(field).strip()) for field in AUDIO_FIELDS),
    ]
    content = json.dumps(identity, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    key = hashlib.sha256(content).hexdigest()
    clips = [
        [
            match.group(1)
            for match in SOUND.finditer(value(field))
            if len(match.group(1).encode("utf-16-le")) <= 510
            and AUDIO_EXTENSION.search(match.group(1))
            and not UNSAFE_BASENAME.search(match.group(1))
        ][:MAX_TRACKS]
        for field in AUDIO_FIELDS
    ]
    return key, clips


def find_candidate_notes(call: Callable, *, full_scan: bool) -> list[int]:
    model_query = f'note:"{MODEL}"'
    if not full_scan:
        # Keep every note that could share a lookup key with playable audio.
        # Nonempty but unsupported audio still counts for ambiguity detection.
        meanings = " or ".join(f"{field}:_*" for field in MEANING_FIELDS)
        audio = " or ".join(f"{field}:_*" for field in AUDIO_FIELDS)
        try:
            candidates = call("findNotes", query=f"{model_query} ({meanings}) ({audio})")
        except Exception:
            candidates = None
        if isinstance(candidates, list) and candidates and all(type(nid) is int for nid in candidates):
            return candidates
        # A legacy, failed, or unexpectedly empty search must not empty the media index.
    return call("findNotes", query=model_query)


def read_note_rows(call: Callable, note_ids: list[int]) -> dict[int, tuple[str, list[list[str]]] | None]:
    rows = {}
    for offset in range(0, len(note_ids), BATCH_SIZE):
        requested = note_ids[offset:offset + BATCH_SIZE]
        notes = call("notesInfo", notes=requested)
        if not isinstance(notes, list) or len(notes) != len(requested) or set(requested) != {
            note.get("noteId") for note in notes if isinstance(note, dict)
        }:
            raise RuntimeError("Anki returned an incomplete note batch; no media file was changed.")
        for note in notes:
            if note.get("modelName") != MODEL or not isinstance(note.get("fields"), dict):
                raise RuntimeError("A note type changed during sync; no media file was changed.")
            rows[note["noteId"]] = note_audio_identity(note["fields"])
    return rows


def encode_index(rows: Iterable[tuple[str, list[list[str]]] | None]) -> tuple[str, int, int]:
    entries: dict[str, list[list[str]]] = {}
    ambiguous: set[str] = set()
    for row in rows:
        if row is None:
            continue
        key, clips = row
        if key in ambiguous:
            continue
        if key in entries and entries[key] != clips:
            entries.pop(key)
            ambiguous.add(key)
        else:
            entries[key] = clips
    playable = {key: clips for key, clips in entries.items() if any(clips)}
    raw = json.dumps({"version": 1, "entries": playable}, ensure_ascii=False, sort_keys=True).encode("utf-8")
    if len(raw) > MAX_INDEX_BYTES:
        raise RuntimeError("Audio index exceeds its supported size; no media file was changed.")
    return base64.b64encode(raw).decode("ascii"), len(playable), len(ambiguous)


def write_index(call: Callable, payload: str, *, profile: str | None = None) -> bool:
    def check_profile():
        if profile is not None and call("getActiveProfile") != profile:
            raise RuntimeError("Anki profile changed during refresh; no further media writes attempted.")

    check_profile()
    if call("retrieveMediaFile", filename=INDEX_FILE) == payload:
        return False
    check_profile()
    name = call("storeMediaFile", filename=INDEX_FILE, data=payload, deleteExisting=True)
    check_profile()
    if name != INDEX_FILE or call("retrieveMediaFile", filename=INDEX_FILE) != payload:
        raise RuntimeError("Audio-index media read-back failed; rerun the sync.")
    return True


def sync_adaptive_word_audio(
    call: Callable = invoke, *, apply: bool = False, full_scan: bool = False
) -> dict[str, int]:
    note_ids = find_candidate_notes(call, full_scan=full_scan)
    if not isinstance(note_ids, list) or not note_ids:
        raise RuntimeError(f"No {MODEL} notes found; no media file was changed.")
    payload, indexed, ambiguous = encode_index(read_note_rows(call, note_ids).values())
    changed = apply and write_index(call, payload)
    return {"scanned": len(note_ids), "indexed": indexed, "ambiguous": ambiguous, "media_updated": int(changed)}


def read_mod_times(call: Callable, note_ids: list[int]) -> dict[int, int]:
    result = {}
    for offset in range(0, len(note_ids), MOD_BATCH_SIZE):
        requested = note_ids[offset:offset + MOD_BATCH_SIZE]
        records = call("notesModTime", notes=requested)
        if not isinstance(records, list) or len(records) != len(requested) or any(
            not isinstance(row, dict) or type(row.get("noteId")) is not int
            or type(row.get("mod")) is not int for row in records
        ) or {row["noteId"] for row in records} != set(requested):
            raise RuntimeError("Anki returned incomplete note modification times; no media file was changed.")
        result.update((row["noteId"], row["mod"]) for row in records)
    return result


class AudioIndexWatcher:
    """One memory-only snapshot of eligible note IDs, hashes and clips.

    Never stores note text or changes note fields. A complete audit bounds the
    stale window for same-second edits and older AnkiConnect versions.
    """

    def __init__(self, call: Callable = invoke, *, full_scan: bool = False):
        self.call = call
        self.full_scan = full_scan
        self.reset()

    def reset(self):
        self.profile = None
        self.rows = {}
        self.mod_times = {}
        self.mod_supported = True
        self.last_audit = None
        self.counts = (0, 0)
        self.payload = None

    def refresh(self, *, now: float | None = None) -> dict[str, int]:
        now = time.monotonic() if now is None else now
        profile = self.call("getActiveProfile")
        if not isinstance(profile, str) or not profile:
            raise RuntimeError("No active Anki profile; no media file was changed.")
        if profile != self.profile:
            self.reset()
            self.profile = profile
        note_ids = find_candidate_notes(self.call, full_scan=self.full_scan)
        if not isinstance(note_ids, list) or any(type(nid) is not int for nid in note_ids) or len(set(note_ids)) != len(note_ids):
            raise RuntimeError("Invalid candidate notes; no media file was changed.")
        # An empty collection is safe only when the expected model still exists.
        if not note_ids and MODEL not in self.call("modelNames"):
            raise RuntimeError(f"No {MODEL} note type found; no media file was changed.")
        ids = set(note_ids)
        mods = {}
        if self.mod_supported:
            # Checking every note's modification time can block Anki on a
            # large collection. Only newly eligible and recently edited note
            # IDs need the fast check. The periodic full audit catches older
            # merged/synced edits and second-resolution timestamp ties.
            try:
                recent = self.call("findNotes", query=f'note:"{MODEL}" edited:1')
                if not isinstance(recent, list) or any(type(nid) is not int for nid in recent):
                    raise ValueError("Invalid recent-note search")
                changed_candidates = sorted(ids.intersection(recent) | (ids - self.rows.keys()))
            except Exception:
                changed_candidates = note_ids
            try:
                mods = read_mod_times(self.call, changed_candidates)
            except Exception as error:
                message = str(error).lower()
                if not any(marker in message for marker in ("unsupported action", "unknown action", "action not supported")):
                    raise
                self.mod_supported = False
        audit_interval = WATCH_AUDIT_SECONDS if self.mod_supported else WATCH_LEGACY_AUDIT_SECONDS
        audit = self.last_audit is None or now - self.last_audit >= audit_interval
        read_ids = [nid for nid in note_ids if audit or nid not in self.rows or
                    (nid in mods and self.mod_times.get(nid) != mods[nid])]
        changed = audit or bool(read_ids) or ids != self.rows.keys()
        if not changed:
            return {"scanned": 0, "indexed": self.counts[0], "ambiguous": self.counts[1], "media_updated": 0}

        # Stage a fresh snapshot; partial/error responses never replace the last index.
        fresh_rows = read_note_rows(self.call, read_ids)
        # Unrelated field/tag edits and unchanged audits do not change the
        # indexed identity or clips. Keep the existing serialized snapshot;
        # audits still verify the media file itself below.
        if (self.payload is None or ids != self.rows.keys() or
                any(row != self.rows[nid] for nid, row in fresh_rows.items())):
            rows = {nid: row for nid, row in self.rows.items() if nid in ids}
            rows.update(fresh_rows)
            payload, indexed, ambiguous = encode_index(rows.values())
        else:
            rows = self.rows
            payload = self.payload
            indexed, ambiguous = self.counts
        # Check the on-disk index again on an audit even if our snapshot is unchanged.
        updated = (audit or payload != self.payload) and write_index(self.call, payload, profile=profile)
        if self.call("getActiveProfile") != profile:
            raise RuntimeError("Anki profile changed during refresh; discard the snapshot.")
        self.rows = rows
        self.mod_times = {nid: mod for nid, mod in self.mod_times.items() if nid in ids}
        self.mod_times.update(mods)
        self.payload = payload
        self.counts = (indexed, ambiguous)
        if audit:
            self.last_audit = now
        return {"scanned": len(read_ids), "indexed": indexed, "ambiguous": ambiguous, "media_updated": int(updated)}


def watch_adaptive_word_audio(*, interval: float, full_scan: bool = False):
    watcher = AudioIndexWatcher(full_scan=full_scan)
    last_error = None
    print("Watching adaptive WORD audio. Keep AnkiConnect running; Ctrl+C stops the watcher.", flush=True)
    while True:
        try:
            counts = watcher.refresh()
            if counts["scanned"] or counts["media_updated"] or last_error is not None:
                print(json.dumps(counts), flush=True)
            last_error = None
        except Exception as error:
            watcher.reset()  # Reconnect starts a complete, profile-scoped rebuild.
            message = str(error)
            if message != last_error:
                print(f"Audio refresh deferred: {message}", flush=True)
            last_error = message
        time.sleep(interval)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help=f"Update the generated {INDEX_FILE} media file only.")
    parser.add_argument("--full-scan", action="store_true", help="Read every note instead of using Anki's field search.")
    parser.add_argument("--watch", action="store_true", help="Automatically refresh the index while Anki is running (requires --apply).")
    parser.add_argument("--interval", type=float, default=WATCH_INTERVAL_SECONDS, help="Poll interval in seconds (minimum 10).")
    args = parser.parse_args()
    if args.watch:
        if not args.apply:
            parser.error("--watch requires --apply")
        if not 10 <= args.interval <= 3600:
            parser.error("--interval must be between 10 and 3600 seconds")
        try:
            watch_adaptive_word_audio(interval=args.interval, full_scan=args.full_scan)
        except KeyboardInterrupt:
            print("Audio watcher stopped.", flush=True)
    else:
        print(json.dumps(sync_adaptive_word_audio(apply=args.apply, full_scan=args.full_scan)))


if __name__ == "__main__":
    main()
