# Adaptive WORD reviews (opt-in)

The existing `WORD` card can ask for German when its current review interval is
at least 60 days. This is the scheduler's interval, not 60 days since the note
was added. New cards, cards in learning or relearning, and cards whose interval
can't be read show the German word first. The card keeps its ID, review history,
and FSRS schedule. `WORD_(REVERSE)` and all existing sibling cards are untouched.

## Enable it on a test profile

1. Deploy the usual German vocabulary assets and update the note type through the
   normal template-management workflow. The new `adaptive_word_gloss` field
   is appended; existing fields, templates, and card ordinals stay in place.
2. On each note that should use the adaptive front, enter a plain-text reverse
   cue in `adaptive_word_gloss`, e.g. `the sequence`. Leave it blank to keep
   the existing WORD front, audio, waveform, and shortcuts unchanged.
   Keep the word and cue text-only: don't paste sound tags, TTS, or media into
   them. Use the existing audio fields for audio.
3. **Anki Desktop:** In Deck Options > Custom Scheduling, append the contents
   of [adaptive-word-desktop-scheduling.js](adaptive-word-desktop-scheduling.js)
   without replacing existing code. It reads Anki's current scheduling state,
   does not assign to that state or its custom data, and associates a response
   with the particular question render. This hook uses current Desktop
   reviewer functions; if unavailable or slow, the front stays in forward mode.
   Remove the snippet and reopen the reviewer to disable the stats bridge.
4. **AnkiDroid:** The same card uses the built-in AnkiDroid JavaScript API;
   no custom scheduling snippet is needed on Android. Native AnkiDroid
   validation is still required. iOS and AnkiWeb have not been verified for
   adaptive reversal and use forward mode if stats are unavailable.

The direction logic is embedded in the WORD front, so there is no separate
adaptive JavaScript media file to deploy. On opted-in cards both front modes
are deliberately text-only. Anki extracts
native front audio before template JavaScript runs, so simply hiding the
controls would still reveal the German answer in reverse mode. The normal
`WORD` back and its audio are unchanged.

Before enabling on existing notes at scale, try a new card, reviews at 59 and
60 days, and a lapse. Check in both directions that the front shows only its
prompt and the answer still has German audio. Use a disposable test profile
when testing the global Desktop snippet or the template deployment.
