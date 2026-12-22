import base64
import copy
import hashlib
import json
import unittest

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

    def __call__(self, action, **params):
        self.calls.append((action, params))
        if action == "findNotes":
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
