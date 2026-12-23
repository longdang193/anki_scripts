# Adaptive Langcloze

"langcloze" is a separate note type forked from "T-F_Obsidian-v2". It
keeps the existing 38 fields, their order, and all 15 cards. The ten unchanged
templates use the `langcloze_` prefix but reference the original TF source
files and model stylesheet. Existing installations are renamed in place by setup,
without adding or deleting cards. Only
"langcloze_reversed_clozeanything1" through "langcloze_reversed_clozeanything5"
use the new layout, with the original reversed-field gates, Q/A, media,
explanation and Obsidian link. The existing T-F note type and its type-in
feature are not modified; the five Langcloze cards have no type-in slot. The five front files use a single shared Langcloze front fragment; setup expands the includes into ordinary Anki HTML.

## Existing installations

Run setup normally (or preview with `--dry-run`) to rename the ten inherited
`TF_` templates. Setup checks for naming collisions and verifies the original
order and content after renaming. If a rename is interrupted, rerunning setup
resumes the remaining names; it does not recreate any cards. The separate
T-F_Obsidian-v2 note type is not renamed.

## Stages

The **current scheduled review interval**, not note age, controls the front.
Each active ClozeAnything occurrence is evaluated independently. Other cloze
numbers and surrounding text remain visible.

| Review interval | Initial concealment |
| --- | --- |
| 0–13 days | 0 eligible words: hide none; 1–3: hide one; 4+: hide two |
| 14–31 days | Reveal only the first letter of each eligible word |
| 32+ days | Blur every eligible word |

Eligible words are Unicode letter words not in "_blur-exclude-words.txt"
(case-insensitive). The early stage selects the longest eligible word
occurrences first, left to right for equal lengths, even if a word repeats.
New cards, learning/relearning, missing or incompatible reviewer interval
data fall back to the earliest stage. The first-character stage starts on
day 14. Separate occurrences of the same cloze number count independently.

### Change the stage cutoffs

Edit the two attributes at the top of a Langcloze reversed Front Template:

    data-langcloze-first-character-from-days="14"
    data-langcloze-full-from-days="32"

For example, 7 and 21 give the limited stage through day 6, first-character
from 7 through 20, and full concealment from day 21. Use quoted integers
where 0 <= first-character < full. Invalid runtime settings use the original
defaults and log a warning. These control the layout only; they never change
Anki's actual schedule or FSRS. The shared Git front fragment sets the defaults
for all five cards on creation; edit a live front to customize that card.
The setup dry-run and update preserve valid installed cutoffs, and stop
before writing if an installed cutoff is malformed. Older templates without
cutoffs receive the defaults.

### Preparation and fallback latency

The prompt is prepared independently of the interval lookup. When a lookup
is genuinely pending, the visible prompt initially conceals every eligible
word, without exposing extra clues for a mature card. The hint button stays
disabled until the actual interval is known. The selected stage is then
applied to the existing letter nodes; the field, waveform and diagram are
not recreated. If Desktop has no scheduling hook after the first bounded
lookup, subsequent cards use the earliest stage immediately rather than
repeating the 850 ms timeout. A late/pending hook is checked on every
question; it can recover within the same reviewer. If an interval is
unavailable, the hint button's tooltip and reviewer console explain the
fallback. Reopen the reviewer after installing/changing the scheduling hook.

For correct adaptive stages on Desktop you still need the existing WORD
Custom Scheduling hook. Fast fallback cannot infer a missing interval.

The existing WORD blur renderer, exclusion-list loader and 8px blur styling
are reused. Tap one blurred letter or use **Show Hint (8)** to reveal the next
letter in each still-hidden word. Hint steps preserve manual reveals and
change existing span classes rather than rebuilding the field or card.
Bold, italic, links, block separators and words spanning inline HTML are
preserved; marker delimiters themselves can span inline formatting. Active
pronunciation annotations remain on the back, so they cannot expose an
otherwise concealed word. Explicit ClozeAnything hints remain visible.
Mermaid clozes use the existing renderer's unique occurrence markers and
apply the same word selection to the **rendered** label text, not the diagram
syntax or HTML tags. Flowchart HTML labels preserve bold/italic and blur
individual letters; SVG-only text labels (such as sequence diagrams) use
non-answer glyphs until revealed because per-letter SVG blur is not reliable
on every reviewer. Graph layout is measured once and hint steps do not
rerender the graph. Only the exact active occurrence is concealed, including
duplicate label text and edge labels. Temporary measurement SVGs are kept
off-screen; if the renderer loses identity or cannot display a diagram,
the front shows an error rather than raw answers and the back can fall back
to readable source. Non-cloze diagrams keep their existing renderer.

Use the same ClozeAnything marker forms ("((c1::...))", "|(c1::...|)",
"INSTARTc1::...::INEND"). If the text contains literal closing double
parentheses, the INSTART/INEND form avoids the existing short-marker ambiguity.

## Install after review

With Anki Desktop and AnkiConnect running:

1. Deploy the media scripts and CSS:

   powershell -ExecutionPolicy Bypass -File tools/deploy-media.ps1 langcloze

2. Preview the new note type:

   python tools/setup_note_types.py langcloze --dry-run

3. Create/update only the Langcloze note type:

   python tools/setup_note_types.py langcloze

The setup does not migrate notes from T-F or add any fields to it. Do not
change a live note's type without reviewing the card mapping if you need to
retain review histories; the existing T-F note type is independent.

Desktop uses the existing
[adaptive WORD Custom Scheduling hook](../german_vocab/adaptive-word-desktop-scheduling.js).
If already installed, no additional script is necessary. It reads current
review state, matches the question ticket, and does not change scheduling.
AnkiDroid uses its built-in JavaScript API and needs no Desktop hook. Sync
media and note types to mobile after installation. Native AnkiDroid still
needs device verification; unsupported clients use the easiest stage. If
Desktop always stays in the limited stage, check that the hook is installed.

Print an exact front template offline if needed:

    python tools/setup_note_types.py langcloze --print-front langcloze_reversed_clozeanything1

## Verify

    node tests/test-langcloze-runtime.js
    node tests/run-all-tests.js

The Chromium fixtures use the assembled template, deployed media names,
existing Desktop scheduling hook, and Android-style reviewer API. For a
manual check use a disposable note or a filtered deck with rescheduling
enabled; check 13, 14, 31 and 32 day intervals without grading.
