# Adaptive WORD reviews

The existing `WORD` card uses the actual `WORD_(REVERSE)` front layout when
its current review interval is at least 60 days and the note has a meaning.
It displays the existing `word` field first as a progressive letter mask,
followed by the original meaning, German example and translation. Multi-word
answers respect the exclusion list, while a single explicitly tested word
remains concealed even if it is listed. The same
Show Hint button or key 8 reveals letters across the word and context; no
separate gloss or additional field is needed. This is the scheduler's interval, not
days since the note was added. New, learning, relearning, and unresolved cards
stay German-first. The card keeps its ID, review history, and FSRS schedule.
The separate `WORD_(REVERSE)` card and all other siblings remain independent.

## WORD front setting

Edit one line in the existing **WORD** Front Template:

```js
const REVERSE_AFTER_DAYS = 60;   // Switch at a current review interval of 60 days.
```

Set the value to `null` to always use the forward WORD layout, without reading
scheduling data. Forward audio still plays if prepared as described below.

## Setup and test

1. Deploy the usual German vocabulary assets. Use the existing note-type setup
   workflow, or print the exact assembled front for manual installation:

   ```sh
   python tools/setup_note_types.py vocab_german_v3 --print-front WORD
   ```

   Paste that output into the existing **WORD** Front Template, not
   **WORD_(REVERSE)**. Don't paste the raw source with its include comment.
   Both fronts share the same reverse layout source. No gloss or manually
   filled field is required. The retired `adaptive_word_gloss` is never read or
   automatically deleted from collections that already added it. Forward
   audio needs no note field; the local media index is covered below.
2. **Anki Desktop:** In Deck Options > Custom Scheduling, use the contents
   of [shared Desktop scheduling hook](../../packages/adaptive_review/desktop-scheduling.js).
   If a previous adaptive snippet is present, replace it; keep any unrelated
   custom scheduling code. Reopen the reviewer. The hook reads the current
   state without changing the schedule. A preview cannot exercise this hook.
3. **AnkiDroid:** The front uses AnkiDroid's built-in JavaScript API; it does not
   need the Desktop snippet. The Android-style browser fixture is automated;
   actual devices still need a native smoke test. AnkiWeb and iOS are
   unverified and fall back to German-first without compatible interval data.
4. Test in Study Now with a WORD review at 59 days and one at 60 days.
   For a one-card filtered test, enable **Reschedule cards based on my
   answers**, look at the front and back without grading, then empty the deck.

### Preview a template update

With Anki Desktop and AnkiConnect running:

```sh
python tools/setup_note_types.py vocab_german_v3 --dry-run
```

This shows the front/back template diff without writing to Anki. Routine setup
preserves the installed WORD front's `REVERSE_AFTER_DAYS` (non-negative integer
or `null`) and `ADAPTIVE_WORD_AUTOPLAY` (`true` or `false`) when written as
single-line `const` declarations. Other template edits are not preserved; review
the diff first. Unsupported declarations stop the model update before it writes.
The separate offline `--print-front` command still prints Git defaults, so
reapply your choices if you paste that output manually.

## Keep forward audio

Anki queues native front sounds before card JavaScript can choose a direction,
including tags hidden in HTML. Adaptive WORD therefore plays the original
word and sentence clips itself **only after choosing the forward layout**.
Reverse stays silent, and the normal WORD back and its native audio do not
change. Notes without a meaning keep their legacy front controls and waveform.

1. With Anki Desktop and AnkiConnect open, replace the WORD front using the
   print command above and deploy the updated German vocabulary media assets.
   No field setup is required.
2. Start the optional automatic index watcher once on Anki Desktop:

   ```sh
   python tools/sync_adaptive_word_audio.py --apply --watch
   ```

   It builds the index immediately, then checks eligible note IDs and their
   modification times for new/recently edited notes every 30 seconds.
   Only new/changed note fields are read on ordinary checks;
   deletes and ambiguous duplicate keys are reconciled. The watcher writes
   only when index content changes and performs a complete audit every 15
   minutes (every 5 minutes if the server doesn't support note modification
   times). Stop with Ctrl+C. It reconnects when Anki returns, and scopes its
   memory to the active profile. It can also be started at login via the OS
   task scheduler; no additional Anki add-on or note field is required.
   No local cache or note content is saved by the watcher.

   **Windows:** to avoid forgetting to restart the watcher, opt in to a
   current-user scheduled task from the stable repository checkout. Stop any
   manually running watcher first:

   ```powershell
   ./tools/manage-adaptive-audio-watcher.ps1 -Action Install
   ./tools/manage-adaptive-audio-watcher.ps1 -Action Status
   ```

   The first command registers a login trigger and starts it immediately in
   the background, using the current Python installation. It does not install
   an Anki add-on or change any cards. The task runs without elevation and
   ignores duplicate task starts. Use `-Action Install -WhatIf` to preview,
   `-Action Remove` to stop and unregister it, and the foreground command
   above for troubleshooting. Reinstall after moving the checkout or changing
   Python. The task is optional; the one-time rebuild remains supported.

   For a one-time rebuild, run `python tools/sync_adaptive_word_audio.py`
   to preview coverage, then add `--apply` to write the single generated
   `_gv_adaptive_word_audio.json` media file. It reads `de_1_audio` and `word_audio` without changing notes,
   fields, audio files, or scheduling. It stores hashed prompt keys and local
   clip filenames, not the note text. Ambiguous matches are left silent.
   The reported `scanned` count is the number of notes whose fields were read.
   By default, Anki searches for notes with both a nonempty meaning and a
   nonempty audio field before their contents are read. Use `--full-scan`
   to bypass this search for troubleshooting. Every run builds from current
   notes; there is no local cache to invalidate. If you don't need a preview,
   run once with `--apply` to avoid reading the notes twice.
3. Below the threshold, WORD has separate **Play word** and **Play sentence**
   controls when those clips exist. **9** plays both in order. With the default
   threshold of 60 days, both controls are absent in reverse at 60 or more.
   Cards with audio fields reserve one compact row before the index is read,
   so the example does not jump when the buttons become ready. A missing
   index shows an updating message while recovery is pending; notes without audio
   reserve no extra space. The reviewer refreshes capped successful snapshots
   after 30 seconds. On a missing entry, a shared refresh can bypass the browser
   cache after 2 seconds. Retries run after 2 seconds, then 8 seconds,
   then four 10-second intervals while that exact question is open. Only an
   exhausted lookup shows the Desktop refresh warning. Late recovery enables
   the same two playback controls without
   unexpected delayed autoplay. Reverse questions do not request the index.
   `ADAPTIVE_WORD_AUTOPLAY = false` makes forward playback manual-only;
   some mobile playback policies may require the first tap.
4. Sync media to other devices after the watcher has updated the index.
   New notes and edits made while the watcher is running are picked up on its
   next check; a reviewer already open will discover updated media without
   needing a restart. On mobile, changes require syncing to Desktop, letting
   its watcher refresh the generated index, and syncing media back. If the
   watcher is not running, a one-time rebuild remains necessary after edits.
   A missing/unmatched entry cannot safely guess a filename; native back
   audio still works. The index is eventually consistent, not a live note
   field: a recent audio-only edit may briefly retain the previous clip until
   the watcher and reviewer refresh. If the prior version
   added an audio metadata field, it is no longer read; setup does not delete it.


Keep word, context, meaning, and translation fields free of embedded sound/TTS;
use the dedicated audio fields. If the reverse media modules cannot initialize,
the front falls back to German-first without showing an unmasked reverse prompt.
