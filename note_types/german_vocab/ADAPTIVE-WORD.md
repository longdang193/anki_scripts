# Adaptive WORD reviews

The existing `WORD` card uses the actual `WORD_(REVERSE)` front layout when
its current review interval is at least 60 days and the note has a meaning.
It uses the original meaning, German example, translation, and progressive hint
(button or key 8), not a separate gloss. This is the scheduler's interval, not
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
   automatically deleted from collections that already added it. The model
   setup adds the generated `adaptive_word_audio_data` field for audio.
2. **Anki Desktop:** In Deck Options > Custom Scheduling, use the contents
   of [adaptive-word-desktop-scheduling.js](adaptive-word-desktop-scheduling.js).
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

## Keep forward audio

Anki queues native front sounds before card JavaScript can choose a direction,
including tags hidden in HTML. Adaptive WORD therefore plays the original
sentence and word clips itself **only after choosing the forward layout**.
Reverse stays silent, and the normal WORD back and its native audio do not
change. Notes without a meaning keep their legacy front controls and waveform.

1. With Anki Desktop and AnkiConnect open, run the note-type setup and deploy the
   updated German vocabulary media assets once.
2. Run `python tools/sync_adaptive_word_audio.py` to preview the number of
   affected notes; add `--apply` to write the generated field. For a one-note test,
   add `--query "nid:123456789"` with the note's ID. This reads existing local
   `de_1_audio` and `word_audio` sound tags; it doesn't replace them, move media,
   or change scheduling. Don't type sound tags into the generated field.
3. On WORD, use the compact button or **9** to replay the sentence then the word.
   Set `ADAPTIVE_WORD_AUTOPLAY = false` in the WORD front for manual-only
   playback. Some mobile playback policies may require the first tap.
4. Sync to other devices. Rerun the audio sync after adding or replacing sound
   clips. If metadata is absent, the audio remains available on the back.

Keep word, context, meaning, and translation fields free of embedded sound/TTS;
use the dedicated audio fields. If the reverse media modules cannot initialize,
the front falls back to German-first without showing an unmasked reverse prompt.
