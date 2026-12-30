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

All five reversed fronts render the existing `Q_AUDIO` and `AUDIO` fields
as native replay buttons when populated, independently of the waveform.
Key `9` replays `AUDIO`. Empty fields do not create a button.

## Existing installations

Run setup normally (or preview with `--dry-run`) to rename the ten inherited
`TF_` templates. Setup checks for naming collisions and verifies the original
order and content after renaming. If a rename is interrupted, rerunning setup
resumes the remaining names; it does not recreate any cards. The separate
T-F_Obsidian-v2 note type is not renamed.

## Clear letter-dot mask

Concealed letters use equally spaced, subtle gray dots instead of a blur.
Each hidden letter occupies a half-em slot; word edges add a small gap
so adjacent concealed words remain easy to distinguish. First letters,
individual reveal and the Show Hint button retain their existing behavior,
and fully revealed words return to their natural spacing. The active
yellow underline remains continuous. Dot color adapts to light/dark mode.

The same letter-dot appearance is used by existing progressive vocabulary
and speaking masks through the shared card stylesheet. These cards keep
their existing hint and concealment logic; no script or template changes
are needed for their visual update. Whole-region audio/image concealment
and ordinary type-in cloze prompts are not affected.

Langcloze rotation, rating weighting, exclusions and review scheduling
are not changed. Normal text can reflow
when hidden letters turn back into natural glyph widths. Mermaid HTML
labels keep their measured glyph widths and word spacing to avoid expanding
fixed graph nodes; SVG labels continue to use non-answer dot glyphs,
now without blur. Forced-colors mode uses the system text color for dots
while keeping the hidden glyphs transparent. Deploy the changed JS and CSS
together; if either arrives first during media sync, the existing blur
remains usable until both versions are present.

## Stages

The **current scheduled review interval**, not note age, controls the front.
Each active ClozeAnything occurrence is evaluated independently. Other cloze
numbers and surrounding text remain visible.

| Review interval | Initial concealment |
| --- | --- |
| 0–13 days | 0 eligible words: hide none; 1–2: hide one; 3–5: hide two; 6+: hide three |
| 14–30 days | Reveal only the first letter of each eligible word |
| 31+ days | Conceal every eligible word with dots |

Eligible words are Unicode letter words not in "_blur-exclude-words.txt"
(case-insensitive). The early stage uses **difficulty-ranked rotation**:
order eligible occurrences by German subtitle frequency (rarer first), with
unlisted words grouped together and length/position as a fallback. Advance
through that fixed order by the number of hidden words per review. Each
occurrence receives equal coverage through a complete cycle; consecutive
selections do not overlap when enough alternatives exist. With exactly three eligible words,
consecutive ordinary selections share one word and rotate the other. The
choice remains fixed during a question, including late-rendered diagrams and
hint reveal.

New cards, learning/relearning, and missing or incompatible reviewer interval
data fall back to the earliest stage. The first-character stage starts on
day 14. Separate occurrences of the same cloze number count independently.

### Mobile and review history

AnkiDroid's asynchronous `ankiGetCardReps()` supplies the rotation round using
the actual review count (verified against the same card ID as its interval).
No localStorage permission or additional note field is needed in this path.
On a cold Android reviewer, the API may initialize after the first question
is mounted. The template waits within a bounded three-second mobile budget
while showing the safely masked prompt; normally the API responds immediately.
Desktop retains its original 850 ms lookup budget.
If the API or count is unavailable, the Desktop-style fallback is a bounded
local WebView counter keyed by a hash of the card template and question/answer
content. Only a limited-stage presentation advances that counter; no card
schedule, custom data, or review records are changed. This counter is local to
the device (not synced). If storage is unavailable or full, bounded session
memory still rotates. Anki Desktop can change its media-server origin when
restarted; an unseen key on that origin uses a calendar-day seed rather
than always restarting from the first words. Exact coverage across a reset
or across devices is not guaranteed by the fallback.
Identical content shares the fallback key; editing content starts a new cycle.

The 20,000-word German ranking is separate, loaded only when the interval
selects the limited stage. The first request waits up to 850 ms for local
media, and the result (including length fallback on missing/stalled media)
is pinned for the current reviewer WebView's JavaScript context. A late
successful import cannot change the ring within that context; warm
questions reuse the same lookup without requests or waits. Mature stages and backs never request
the corpus. Restart the reviewer after repairing or syncing missing media.
A new WebView context (for example after reopening the reviewer) may retry
and recover a formerly missing/stalled corpus; exact coverage across that
availability change is not guaranteed.
The list is derived from
[FrequencyWords/OpenSubtitles 2018](https://github.com/hermitdave/FrequencyWords/blob/525f9b560de45753a5ea01069454e72e9aa541c6/content/2018/de/de_50k.txt)
by Hermit Dave (data licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/));
source attribution, hash and deterministic transformation are embedded in the
asset. It is an approximate frequency heuristic, not a personalized vocabulary
mastery model.

### Optional rating-weighted rotation

The five reversed Langcloze fronts opt in with `data-langcloze-rating-weighted="true"`.
Set it to `"false"` on any individual front to retain ordinary difficulty-ranked
rotation. Setup preserves explicit opt-outs. Other card types are unaffected.
Only the limited stage uses feedback. A rating is a weak signal for the concealed
occurrences as a group, not proof that each word was recalled correctly.

When a verified native feedback bridge is present, the default selection
is still the ordinary balanced rotation. Again adds two priority points and
Hard adds one **only when the grade is worse than the previous answer**
(initial reference: Good); Good removes one and Easy removes two. Scores are
bounded to 0–4 and decay by one every four limited-stage graded reviews.
Repeated identical Hard/Again ratings therefore cannot indefinitely reinforce
the first selected words. This is a conservative group-level heuristic.

For an occurrence with `n` eligible words and `k` hidden words, a sweep is
`ceil(n/k)` review rounds. Every other complete sweep is ordinary rotation;
in the intervening sweep, only the last slot may be replaced by an occurrence
with strictly stronger feedback evidence. Equal-priority ties rotate in ring
order; equal scores in storage prefer recently observed gaps rather than
arbitrary hashes. In any `3*sweep-1` consecutive rounds, an entire ordinary
sweep protects coverage, provided eligibility/order stay unchanged. With no
differential evidence, every round is identical to ordinary rotation.

The card's existing `lcw` custom data holds a sparse maximum of three priority
IDs, the last grade, a coverage cursor, and a content fingerprint that resets
after edits. The last grade uses a reserved ID that can never be a real
occurrence hash. The existing v1 native wire format is unchanged: both native
bridges accept the value, and older feedback values migrate on the next
confirmed grade. No new fields, answer text, add-on reinstall or Custom
Scheduling changes are required if the rating bridge is already installed.
Deploy/sync Langcloze media together before reviewing across devices.
The native 100-byte total limit is enforced, unrelated keys are preserved,
and missing/invalid/unconfirmed feedback falls back to ordinary rotation or
skips its write. FSRS states, intervals and grading buttons are untouched.
Undo uses native card history; previewing a prompt does not record feedback.

**Enable the feedback bridge once on each platform:**

- Desktop: on Windows run `powershell -ExecutionPolicy Bypass -File tools/install-langcloze-rating-addon.ps1`
  (`-WhatIf` previews the install), then restart Anki. Alternatively copy the
  `langcloze_rating_addon` folder from [adaptive_review](../../packages/adaptive_review/)
  into Anki's `addons21` directory.
  The native pre-answer hook handles mouse and keyboard ratings atomically.
  Keep the existing read-only Desktop Custom Scheduling hook.
- AnkiDroid: append [langcloze-rating-scheduling.js](../../packages/adaptive_review/langcloze-rating-scheduling.js)
  to the existing global Custom Scheduling code in Deck Options on Desktop,
  preserving any other code, then sync. It uses native answer-specific custom
  data; only the chosen answer commits. It never replaces existing grade buttons.
  Reopen the reviewer after changing the script. If the bridge is not available,
  the card continues with ordinary rotation.

After adding the opt-in media and bridge, run Langcloze setup (dry-run first)
so the opt-in attributes reach the five live templates; sync templates and media.
The skill continues without either feedback bridge, including unsupported clients.
For pending or failed diagrams, feedback is skipped unless all selected gaps
are safely available within the bounded mobile capture window.

### Change the stage cutoffs

Edit the two attributes at the top of a Langcloze reversed Front Template:

    data-langcloze-first-character-from-days="14"
    data-langcloze-full-from-days="31"

For example, 7 and 21 give the limited stage through day 6, first-character
from 7 through 20, and full concealment from day 21. Use quoted integers
where 0 <= first-character < full. Invalid runtime settings use the current
defaults and log a warning. These control the layout only; they never change
Anki's actual schedule or FSRS. The shared Git front fragment sets the defaults
for all five cards on creation; edit a live front to customize that card.
The setup dry-run and update preserve valid installed cutoffs, and stop
before writing if an installed cutoff is malformed. Older templates without
cutoffs receive the defaults. Setup upgrades the previous unmarked 14/32
default pair to 14/31 once; other custom pairs and rating settings are
preserved. The runtime treats that same old default as 14/31 during media
sync. Leave the generated threshold-version attribute in place so
a later explicit 14/32 choice remains customizable.

### Preparation and fallback latency

The prompt is prepared independently of the interval lookup. When a lookup or optional early-stage ranking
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

The existing WORD progressive-letter renderer and exclusion-list loader
are reused with Langcloze-specific dot styling. Tap one dot or use **Show Hint (8)** to reveal the next
letter in each still-hidden word. Hint steps preserve manual reveals and
change existing span classes rather than rebuilding the field or card.
Bold, italic, links, block separators and words spanning inline HTML are
preserved; marker delimiters themselves can span inline formatting. Active
pronunciation annotations remain on the back, so they cannot expose an
otherwise concealed word. Explicit ClozeAnything hints remain visible.
Mermaid clozes use the existing renderer's unique occurrence markers and
apply the same word selection to the **rendered** label text, not the diagram
syntax or HTML tags. Flowchart HTML labels preserve bold/italic and conceal
individual letters; SVG-only text labels (such as sequence diagrams) use
non-answer dot glyphs until revealed because HTML pseudo-elements are not available
on every reviewer. Graph layout is measured once and hint steps do not
rerender the graph. Only the exact active occurrence is concealed, including
duplicate label text and edge labels. Temporary measurement SVGs are kept
off-screen; if the renderer loses identity or cannot display a diagram,
the front shows an error rather than raw answers and the back can fall back
to readable source. Non-cloze diagrams keep their existing renderer.

Use the same ClozeAnything marker forms ("((c1::...))", "|(c1::...|)",
"INSTARTc1::...::INEND"). If the text contains literal closing double
parentheses, the INSTART/INEND form avoids the existing short-marker ambiguity.

## Numbered markers and nested clozes

Use numbered markers when authoring a cloze inside another cloze:

```text
INSTART-c1::avoid INSTART-c2::duration-based::c2-INEND timers::c1-INEND
```

On reversed Langcloze card 1, the active occurrence is "avoid duration-based
timers"; on card 2, only "duration-based" is active and "avoid" / "timers"
remain context. On the back, the entire text is shown, with the active
occurrence highlighted. At the early/initial/full stages the **existing**
adaptive selection, exclusion, rating and hint rules apply to the active
occurrence as before. Nesting the same number within itself counts only
the outer occurrence; separate same-number siblings remain independent.

On ordinary Langcloze text, a nested group's outer underline is lower and
its child underlines are stacked above it. The active study occurrence uses
the brighter line; inactive boundaries remain muted. This works over rich
text and wrapped lines without adding extra hidden words or hint groups.
Only nested groups use this layout (up to five visible tracks); unrelated
flat clozes and diagram labels retain their existing styling. During a
partial media sync, a previous numbered parser still masks safely with its
previous single-line display until the updated parser and CSS arrive.

Use a matching number at the end of each nested pair. Further nesting is
allowed. The content of a numbered marker is literal, including "::"; use
the existing flat syntax for explicit legacy hints. Old flat markers
continue to work unchanged and may appear alongside numbered clozes.
Do not mix old and numbered markers *inside* each other: convert the
outer old marker to numbered syntax first. Unmatched or crossed pairs
remain visible as literal source, not a partially interpreted cloze.

The current five reversed card types still use their existing reversed
field gates (reversed, reversed_2, ..., reversed_5); the new syntax does
not create or delete cards, modify scheduling, or add note fields. A
number only becomes active on its corresponding existing card type.
The same shared parser also supports numbered markers in the modern
ClozeAnything 0.5 profiles, including diagram labels. Older 0.4/blur
scripts are not changed.

Once the updated media is deployed and synced to your devices, the
numbered AHK authoring shortcut can be enabled; its legacy flat shortcut
remains available. If the Langcloze renderer arrives before its matching
ClozeAnything parser during a partial sync, numbered question sides show
an update-required message instead of revealing the answer. Flat-only
cards remain usable.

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
[shared Custom Scheduling hook](../../packages/adaptive_review/desktop-scheduling.js).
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

## Optional offline German speech reveal

On the five reversed Langcloze fronts, **Record** is an additional way to
reveal concealed words. Tap it, wait for the listening prompt, read the
**whole A phrase (including visible words)**, then tap **Stop**. Both recording
controls stay docked above the existing mobile hint and audio controls, or
at the lower-right of the Desktop reviewer. In a short viewport, the controls
share the hint row. Recording cancels safely if its controls become
inaccessible. **Retry** discards the current
ungraded recording and starts a fresh attempt in one tap; it does not undo
words already revealed by a completed recording or manual hints. Only words
exactly matched by the final German transcription in every minimum-edit
alignment reveal. An ambiguous repetition, omission or substitution leaves
that word concealed. Retries accumulate correctly revealed words. This is
speech recognition, not a pronunciation score; recognition errors are possible.
Do not play card audio while speaking. Show Hint, individual letter reveal,
cloze rotation, rating controls and scheduling stay unchanged. No new fields
or card types are required. Answer fields containing diagrams are excluded.

This is optional; the ordinary card works without the speech assets or
microphone access. The first recording can take a moment to initialize. The
model stays in memory only within the current reviewer WebView. A temporary
**Heard (live)** transcript updates while speaking; it may change as the
recognizer processes more audio. It does not reveal words until Stop, when
the final transcript replaces it. Feedback clears on a new recording or card
change. No recordings, transcripts, results or model state are stored in the
note or sent anywhere.
Recording stops at 60 seconds, on cancellation, card change or page hiding.
The speech module never calls native review/rating actions.

For installation, once you have chosen to enable the optional feature,
run the following with your actual existing Anki media directory (Python 3.11+):

    python tools/install_langcloze_voice.py --media "path/to/collection.media"

The installer explicitly downloads and SHA-256 verifies three pinned assets
(TinyASR single-thread WebAssembly, German/French model, Silero VAD; about 35 MB
total) from one fixed upstream revision. An offline source directory with the
same pinned assets may be provided using --source-dir. Re-running verifies and
reuses existing valid files. Do not copy model files from other releases.
The standard Langcloze media deployment includes the optional UI, Worker,
alignment scripts and third-party license notices, but **does not download the
model**. Deploy the changed media and setup templates together and sync the
underscore-prefixed model assets to Android if using the feature there.

**Anki Desktop (Qt 6.8+):** Anki's reviewer does not answer WebView microphone
permission requests by default. Install the optional, narrowly scoped bridge:

    powershell -ExecutionPolicy Bypass -File tools/install-langcloze-voice-addon.ps1

Restart Anki. On the first Record in the current Desktop session, approve
the native microphone consent prompt. Explicit approval is remembered only
in memory for that Anki profile/reviewer session and clears when the profile
closes or switches, or Anki restarts. A denied request can be retried. The
bridge never grants camera access, remote origins, other card types, or
automatic permission without consent. Each valid audio request is revalidated
and settled explicitly; Qt's cached decision is cleared after settling. On
Android, allow
microphone access for AnkiDroid in the system app permissions and finish
media sync.

Optional native permission regression (Windows, installed Qt 6.8+ Anki):

    python tests/probe_langcloze_voice_qt.py

It uses a temporary collection and a fake microphone, testing consecutive
requests in the same reviewer document without touching your collection.
Reviews use local media only; no provider, API key, service worker, remote
request or server setup is needed. The reviewer must provide microphone
permission and modern AudioWorklet/WebAssembly/Gzip APIs. If unsupported or
missing, use the existing manual hints.

Source and licensing: see [TinyASR notice and license](../../packages/langcloze_voice/NOTICE.txt).
