import base64
import copy
import hashlib
import json
import unittest
from unittest.mock import patch

from tools import sync_adaptive_word_audio as sync


def note_fields(**values):
    return {name: {"value": value} for name, value in values.items()}


def note(nid=721, audio="pronunciation.ogg"):
    return {
        "noteId": nid,
        "modelName": sync.MODEL,
        "fields": note_fields(
            word="<b>A&amp;B</b>",
            meaning="X-rays",
            de_1="Before<br>after",
            de_1_audio="[sound:example.mp3]",
            word_audio=f"[sound:{audio}]",
        ),
    }


class FakeCollection:
    def __init__(self, notes=None):
        self.notes = notes if notes is not None else [note()]
        self.writes = []
        self.media = {}
        self.calls = []
        self.profile = "test"
        self.mod_supported = True
        self.recent = None
        self.mods = {n["noteId"]: 1 for n in self.notes}

    def __call__(self, action, **params):
        self.calls.append((action, params))
        if action == "getActiveProfile":
            return self.profile
        if action == "modelNames":
            return [sync.MODEL]
        if action == "notesModTime":
            if not self.mod_supported:
                raise RuntimeError("unsupported action")
            return [{"noteId": nid, "mod": self.mods.get(nid, 1)} for nid in params["notes"]]
        if action == "findNotes":
            if params["query"] == f'note:"{sync.MODEL}" edited:1':
                return [n["noteId"] for n in self.notes if self.recent is None or n["noteId"] in self.recent]
            if params["query"] == f'note:"{sync.MODEL}"':
                return [n["noteId"] for n in self.notes]
            self.assert_candidate_query(params["query"])
            return [n["noteId"] for n in self.notes
                    if any(n["fields"].get(f, {}).get("value") for f in sync.MEANING_FIELDS)
                    and any(n["fields"].get(f, {}).get("value") for f in sync.AUDIO_FIELDS)]
        if action == "notesInfo":
            return [copy.deepcopy(n) for n in self.notes if n["noteId"] in params["notes"]]
        if action == "retrieveMediaFile":
            return self.media.get(params["filename"], False)
        if action == "storeMediaFile":
            assert params["deleteExisting"]
            self.writes.append(params["filename"])
            self.media[params["filename"]] = params["data"]
            return params["filename"]
        raise AssertionError(action)

    @staticmethod
    def assert_candidate_query(query):
        assert query == (f'note:"{sync.MODEL}" '
                         '(meaning:_* or meaning_2:_* or meaning_3:_* or meaning_4:_*) '
                         '(de_1_audio:_* or word_audio:_*)'), query


class AdaptiveWordAudioSyncTests(unittest.TestCase):
    def test_hash_matches_rendered_dom_and_clips_stay_separate(self):
        key, tracks = sync.note_audio_identity(note()["fields"])
        canonical = json.dumps(["A&B", "Beforeafter", "X-rays", True, True], separators=(",", ":"))
        self.assertEqual(key, hashlib.sha256(canonical.encode()).hexdigest())
        self.assertEqual(tracks, [["example.mp3"], ["pronunciation.ogg"]])

    def test_rejects_nonlocal_and_nonmedia_filenames(self):
        _, tracks = sync.note_audio_identity(note_fields(
            word="Word", meaning_2="alternate",
            de_1_audio="[sound:example.mp3] [sound:https://example.invalid/x.mp3]",
            word_audio="[sound:pronunciation 2.ogg] [sound:../external.ogg] [sound:picture.jpg]",
        ))
        self.assertEqual(tracks, [["example.mp3"], ["pronunciation 2.ogg"]])
        self.assertIsNone(sync.note_audio_identity(note_fields(word="Word", word_audio="[sound:example.mp3]")))

    def test_apply_only_updates_media_and_is_idempotent(self):
        collection = FakeCollection()
        before = copy.deepcopy(collection.notes)
        self.assertEqual(sync.sync_adaptive_word_audio(collection)["indexed"], 1)
        self.assertEqual(collection.writes, [])
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["media_updated"], 1)
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["media_updated"], 0)
        self.assertEqual(collection.writes, [sync.INDEX_FILE])
        self.assertEqual(collection.notes, before)
        self.assertNotIn(b"Beforeafter", base64.b64decode(collection.media[sync.INDEX_FILE]))

    def test_conflicting_clips_with_identical_text_never_get_an_index_entry(self):
        collection = FakeCollection([note(1), note(2, "other.wav"), note(3)])
        counts = sync.sync_adaptive_word_audio(collection, apply=True)
        self.assertEqual(counts["ambiguous"], 1)
        self.assertEqual(counts["indexed"], 0)
        self.assertEqual(json.loads(base64.b64decode(collection.media[sync.INDEX_FILE]))["entries"], {})

    def test_candidate_search_preserves_full_scan_output_and_ambiguity(self):
        def row(nid, **updates):
            result = note(nid)
            result["fields"].update(note_fields(**updates))
            return result

        rows = [row(i, meaning="") for i in range(1, 202)]
        rows += [
            row(202), row(203, word_audio="unsupported but nonempty"),
            row(204, word="Only alternate meaning", meaning="", meaning_4="<i>word</i>"),
            row(205, word="Nothing to play", de_1_audio="", word_audio=""),
        ]
        narrowed = FakeCollection(rows)
        full = FakeCollection(rows)
        narrowed_counts = sync.sync_adaptive_word_audio(narrowed, apply=True)
        full_counts = sync.sync_adaptive_word_audio(full, apply=True, full_scan=True)
        self.assertEqual(full.media, narrowed.media)
        self.assertEqual(narrowed_counts["ambiguous"], 1)
        self.assertEqual(narrowed_counts["indexed"], 1)
        self.assertEqual(narrowed_counts["scanned"], 3)
        self.assertEqual(full_counts["scanned"], len(rows))
        self.assertEqual(sum(a == "notesInfo" for a, _ in narrowed.calls), 1)
        self.assertEqual(sum(a == "notesInfo" for a, _ in full.calls), 2)

    def test_search_failure_and_empty_result_fall_back_to_full_scan(self):
        for result in ([], ValueError("search not supported"), None):
            with self.subTest(result=result):
                collection = FakeCollection()

                def call(action, **params):
                    if action == "findNotes" and " or " in params["query"]:
                        if isinstance(result, Exception):
                            raise result
                        return result
                    return collection(action, **params)

                self.assertEqual(sync.sync_adaptive_word_audio(call)["indexed"], 1)

    def test_next_run_recomputes_changes_and_drops_deleted_rows(self):
        collection = FakeCollection([note(1), note(2, "alt.ogg")])
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["indexed"], 0)
        collection.notes.pop()
        collection.notes[0]["fields"]["word_audio"]["value"] = "[sound:updated.ogg]"
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["indexed"], 1)
        entries = json.loads(base64.b64decode(collection.media[sync.INDEX_FILE]))["entries"]
        self.assertEqual(list(entries.values()), [[["example.mp3"], ["updated.ogg"]]])

class AudioIndexWatcherTests(unittest.TestCase):
    def index(self, collection):
        return json.loads(base64.b64decode(collection.media[sync.INDEX_FILE]))["entries"]

    def test_import_edit_delete_and_noop_refresh(self):
        collection = FakeCollection([note(1)])
        watcher = sync.AudioIndexWatcher(collection)
        self.assertEqual(watcher.refresh(now=0)["indexed"], 1)
        self.assertEqual(watcher.refresh(now=30)["scanned"], 0)
        self.assertEqual(collection.writes, [sync.INDEX_FILE])
        new = note(2, "Bezeichnung.ogg")
        new["fields"].update(note_fields(word="Bezeichnung", de_1="Ich habe die Bezeichnung des Films vergessen.", meaning="designation"))
        new2 = note(3, "vergebens.ogg")
        new2["fields"].update(note_fields(word="vergebens", de_1="Ich wartete vergebens.", meaning="in vain"))
        collection.notes += [new, new2]
        counts = watcher.refresh(now=60)
        self.assertEqual((counts["scanned"], counts["indexed"]), (2, 3))
        self.assertEqual(watcher.refresh(now=90)["scanned"], 0)
        self.assertEqual(len(collection.writes), 2)
        new["fields"]["word_audio"]["value"] = "[sound:changed.mp3]"
        collection.mods[2] = 2
        self.assertEqual(watcher.refresh(now=120)["scanned"], 1)
        key, tracks = sync.note_audio_identity(new["fields"])
        self.assertEqual(self.index(collection)[key], tracks)
        collection.notes.remove(new2)
        self.assertEqual(watcher.refresh(now=150)["indexed"], 2)

    def test_edited_prompt_replaces_stale_key_without_guessing_audio(self):
        collection = FakeCollection([note(1), note(2, "unrelated.ogg")])
        collection.notes[1]["fields"].update(note_fields(word="Other", meaning="other"))
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        old_key, original_clips = sync.note_audio_identity(collection.notes[0]["fields"])
        self.assertIn(old_key, self.index(collection))
        collection.notes[0]["fields"].update(note_fields(meaning="edited definition", de_1="Edited example"))
        collection.mods[1] = 2
        new_key, current_clips = sync.note_audio_identity(collection.notes[0]["fields"])
        self.assertNotEqual(old_key, new_key)
        self.assertNotIn(new_key, self.index(collection))
        self.assertEqual(watcher.refresh(now=30)["scanned"], 1)
        entries = self.index(collection)
        self.assertNotIn(old_key, entries)
        self.assertEqual(entries[new_key], original_clips)
        self.assertEqual(entries[new_key], current_clips)
        self.assertEqual(len(entries), 2)

    def test_ambiguity_can_be_created_and_resolved_by_import_deletion(self):
        collection = FakeCollection([note(1)])
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        collection.notes.append(note(2, "other.ogg"))
        counts = watcher.refresh(now=30)
        self.assertEqual((counts["indexed"], counts["ambiguous"]), (0, 1))
        collection.notes.pop()
        self.assertEqual(watcher.refresh(now=60)["indexed"], 1)

    def test_same_second_edit_and_external_index_damage_repaired_at_audit(self):
        collection = FakeCollection()
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        collection.notes[0]["fields"]["de_1_audio"]["value"] = "[sound:changed.mp3]"
        # A note's mod timestamp can remain identical for same-second edits.
        self.assertEqual(watcher.refresh(now=30)["scanned"], 0)
        collection.media[sync.INDEX_FILE] = "damaged"
        counts = watcher.refresh(now=sync.WATCH_AUDIT_SECONDS)
        self.assertEqual((counts["scanned"], counts["media_updated"]), (1, 1))
        self.assertEqual(list(self.index(collection).values()), [[["changed.mp3"], ["pronunciation.ogg"]]])

    def test_unsupported_mod_time_falls_back_to_bounded_full_audit(self):
        collection = FakeCollection()
        collection.mod_supported = False
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        self.assertEqual(watcher.refresh(now=30)["scanned"], 0)
        collection.notes[0]["fields"]["word_audio"]["value"] = "[sound:changed.ogg]"
        self.assertEqual(watcher.refresh(now=sync.WATCH_LEGACY_AUDIT_SECONDS)["media_updated"], 1)
        self.assertEqual(sum(a=="notesModTime" for a,_ in collection.calls), 1)

    def test_incomplete_mod_and_note_read_preserve_previous_index(self):
        collection = FakeCollection()
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        old = copy.deepcopy(collection.media)
        collection.mods[721] = 2
        for bad_action in ("notesModTime", "notesInfo"):
            def call(action, **params):
                if action == bad_action:
                    return []
                return collection(action, **params)
            watcher.call = call
            with self.assertRaises(RuntimeError):
                watcher.refresh(now=30)
            self.assertEqual(collection.media, old)
        watcher.call = collection
        self.assertEqual(watcher.refresh(now=60)["scanned"], 1)

    def test_profile_switch_during_read_prevents_media_write(self):
        collection = FakeCollection()
        def call(action, **params):
            result = collection(action, **params)
            if action == "notesInfo":
                collection.profile = "other"
            return result
        with self.assertRaisesRegex(RuntimeError, "profile changed"):
            sync.AudioIndexWatcher(call).refresh(now=0)
        self.assertEqual(collection.writes, [])

    def test_last_candidate_removed_clears_index_for_existing_type(self):
        collection = FakeCollection()
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        collection.notes.clear()
        counts = watcher.refresh(now=30)
        self.assertEqual((counts["indexed"], counts["media_updated"]), (0, 1))

    def test_idle_older_notes_avoid_mod_reads_and_recent_edits_are_detected(self):
        collection = FakeCollection([note(i) for i in range(1, 21)])
        collection.recent = set()
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        collection.calls.clear()
        counts = watcher.refresh(now=30)
        self.assertEqual(counts["scanned"], 0)
        self.assertFalse(any(action in ("notesInfo", "notesModTime", "retrieveMediaFile") for action, _ in collection.calls))
        collection.recent.add(4)
        collection.mods[4] = 2
        collection.notes[3]["fields"]["word_audio"]["value"] = "[sound:changed.mp3]"
        collection.calls.clear()
        self.assertEqual(watcher.refresh(now=60)["scanned"], 1)
        self.assertEqual([p["notes"] for a, p in collection.calls if a == "notesModTime"], [[4]])
        self.assertEqual([p["notes"] for a, p in collection.calls if a == "notesInfo"], [[4]])

    def test_unrelated_edit_and_unchanged_audit_reuse_serialized_index(self):
        collection = FakeCollection([note(1), note(2)])
        watcher = sync.AudioIndexWatcher(collection)
        watcher.refresh(now=0)
        original = collection.media[sync.INDEX_FILE]
        # A note modification may be a change to an unrelated field or tag.
        collection.notes[0]["fields"].update(note_fields(meaning_2="unrelated"))
        collection.mods[1] = 2
        with patch.object(sync, "encode_index", wraps=sync.encode_index) as encode:
            counts = watcher.refresh(now=30)
            self.assertEqual((counts["scanned"], counts["media_updated"]), (1, 0))
            self.assertEqual(encode.call_count, 0)
            self.assertEqual(watcher.refresh(now=60)["scanned"], 0)
            # A full audit must still check and repair a damaged media file.
            collection.media[sync.INDEX_FILE] = "damaged"
            counts = watcher.refresh(now=sync.WATCH_AUDIT_SECONDS)
            self.assertEqual((counts["scanned"], counts["media_updated"]), (2, 1))
            self.assertEqual(encode.call_count, 0)
        self.assertEqual(collection.media[sync.INDEX_FILE], original)
        # A real audio change must still invalidate the serialized snapshot.
        collection.notes[0]["fields"]["word_audio"]["value"] = "[sound:changed.mp3]"
        collection.mods[1] = 3
        with patch.object(sync, "encode_index", wraps=sync.encode_index) as encode:
            self.assertEqual(watcher.refresh(now=sync.WATCH_AUDIT_SECONDS + 30)["ambiguous"], 1)
            self.assertEqual(encode.call_count, 1)
