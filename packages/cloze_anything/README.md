# Cloze Anything

Shared cloze runtime for Anki card types. One controller owns parsing, reveal state, controls, keyboard input, and answer transition. Card templates select behavior with `data-cloze-profile`.

## Runtime

```html
<div id="cloze" data-card="{{Card}}" data-cloze-profile="basic">
  {{edit:Back}}
</div>
<script defer src="_cloze_anything_0.5.js"></script>
```

Profiles: `basic` reveals each occurrence, `tf` groups same-number occurrences, `speaking` uses blurred items, and missing profiles use non-interactive legacy rendering.

Patterns: `((c1::content))`, `((c1::content::hint))`, `|(c1::content|)`, and `|(c1::content::hint|)`.

`Cloze (FITB)` accepts `|(c1::content|)` while editing `Text`. The Anki add-on
normalizes that authoring syntax to native `{{c1::content}}` before save, so
Anki remains the only card-generation owner. `Cloze (FITB)` does not load this
browser runtime.

Its audio fields use the shared WaveSurfer player: `Audio_wave` stores the
media filename, `Timestamps` stores comma- or space-separated seconds such as
`0.8, 2.4, 5.0`, and key `9` toggles playback. `Audio` remains the fallback
when `Audio_wave` is empty.

## Controls

Runtime reuses `#cloze-action` or existing `#hint-button`; otherwise it creates native `<button>` after `#cloze`. It adds native `<progress>` and a compact `0/3`-style `aria-live` status. Button actions reveal one unit. After final reveal, button changes to `Show Answer`.

On desktop Anki, answer transition calls `window.pycmd('ans')`. On mobile, runtime tries `showAnswer()`, then `pycmd('ans')`, then AnkiDroid's `sendMessage2('ankitap', 'midCenter')`. Browser preview renders answer locally. `L` works on desktop outside text-entry controls; mobile uses button.

## Deployment

Deploy `packages/cloze_anything/_cloze_anything_0.5.js` as `_cloze_anything_0.5.js` in `collection.media`.

Legacy `_cloze_anything_0.4.js`, `_cloze_anything_blur_0.1.js`, and listening `_cloze_anything_0.3.js` remain available for rollback or unmigrated templates. `0.5` does not fetch exclusion-word data.

## Test

```powershell
node tests/test-cloze-anything-contract.js
node tests/run-all-tests.js
```
