Reusable, mobile-friendly WaveSurfer audio player you can use across many Anki cards without pasting big code blocks into each template.

Maintain the code in this project and **deploy to Anki's `collection.media` folder** using the unified deployment script whenever you update them.

## Project layout

```
wavesurfer_anki/
  src/
    _player.js                     # Main player logic (ES module)
    _player.css                    # Player styles (desktop + sticky mobile layout)
    _7.10.1_wavesurfer.esm.min.js  # WaveSurfer core (local copy)
    _7.10.1-regions.esm.min.js     # WaveSurfer Regions plugin (local copy)
  README.md
```

### Files overview

* **`_player.js`** — creates the WaveSurfer instance, region, pause-mark logic, “safe end parking” to avoid distortion, keyboard shortcuts, and hooks up the buttons.
* **`_player.css`** — styles for desktop and responsive sticky mobile player (speed chips, grid controls).
* **WaveSurfer libs** — local copies (avoid CSP/network issues in Anki).

## Anki field mapping

Provide these values from your **card template** (inline `<script>`). Anki replaces `{{fields}}` only in the card HTML, not inside external files.

| Config key | Typical source | Blank behavior |
| ------------ | -------------------- | ------------------------------------------------------------------------------------------------- |
| `wave` | `{{wave}}` | **Required.** Must be `[sound:foo.mp3]` or a direct media filename present in `collection.media`. |
| `start01` | `{{01_start}}` | Start at **0s**. |
| `end01` | `{{01_end}}` | Play until **audio end** (or see `start02`). |
| `start02` | `{{02_start}}` | If `end01` is blank and `start02` is valid, it’s used as the **end** time. |
| `pauseMarks` | `{{01_pause_marks}}` | Blank disables pause-at-marks logic entirely. |
| `timeMarks` | `{{time_marks}}` | Blank falls back to pause marks; when no marks exist, `h`/`j` navigate between the region start and audio end. |

**Mark format:** space/comma-separated timestamps like `2.5s, 00:05, 10.2s`. They're deduped, sorted, and clipped to the current region.

## Deploy to Anki's media folder

Anki serves **only top-level files** in `collection.media` (no subfolders). Use the unified deployment script at the repository root:

**PowerShell:**

```powershell
# Deploy wavesurfer package only
.\tools\deploy-media.ps1 wavesurfer

# Or deploy all packages (wavesurfer + card types)
.\tools\deploy-media.ps1 all
```

**PowerShell:**

```powershell
# Deploy wavesurfer package only
.\tools\deploy-media.ps1 wavesurfer

# Or deploy all packages (wavesurfer + card types)
.\tools\deploy-media.ps1 all
```

The unified script:

* Auto-detects your Anki media folder
* Supports environment variables (`ANKI_MEDIA` or `ANKI_MEDIA_PATH`)
* Deploys all wavesurfer files (`_player.js`, `_player.css`, `_7.10.1_wavesurfer.esm.min.js`, `_7.10.1-regions.esm.min.js`) in one command
* Can deploy multiple packages together

> **Note**: See [root README.md](../../README.md#deployment-workflow) for detailed deployment instructions.

> **Tip**: Add version suffixes (e.g., `_player.v3.js`) and update the import in your card to avoid browser caching after updates.

## Add to your Anki card

1. **Include CSS**

```html
<link rel="stylesheet" href="_player.css">
```

1. **HTML structure** (IDs/classes must match CSS/JS)

```html
<div id="playerSafetySpacer" aria-hidden="true"></div>

<div id="playerContainer">
  <div id="speedRow" class="controls-row">
    <button class="btn-speed" type="button" onclick="setSpeed(0.3)">0.3</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.4)">0.4</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.5)">0.5</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.6)">0.6</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.8)">0.8</button>
    <button class="btn-speed" type="button" onclick="setSpeed(1)">1</button>
  </div>

  <div id="waveform"></div>
  <div id="timestamp"></div>

  <div id="controls">
    <button id="skipBackwardButton" type="button">-3s (g)</button>
    <button id="prevMarkButton"    type="button">Prev Mark (h)</button>
    <button id="playPauseButton"   type="button">Play/Pause (k)</button>
    <button id="stopButton"        type="button">Stop</button>

    <!-- Desktop-only (hidden by CSS on mobile) -->
    <button class="btn-speed" type="button" onclick="setSpeed(0.3)">0.3x</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.4)">0.4x</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.5)">0.5x</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.6)">0.6x</button>
    <button class="btn-speed" type="button" onclick="setSpeed(0.8)">0.8x</button>
    <button class="btn-speed" type="button" onclick="setSpeed(1)">Normal</button>

    <button id="resetRegionButton" type="button">Reset Region</button>
  </div>
</div>
```

1. **Inline init script** (Anki substitutes fields here)

```html
<script type="module">
  import initPlayer from "./_player.js";
  initPlayer({
    wave: "{{wave}}".trim(),
    start01: "{{01_start}}".trim(),
    end01: "{{01_end}}".trim(),
    start02: "{{02_start}}".trim(),
    pauseMarks: "{{01_pause_marks}}".trim(),
    timeMarks: "{{time_marks}}".trim()
  });
</script>
```

**Important:** keep `{{fields}}` only in the inline script. Anki does **not** substitute inside external files.

## Keyboard shortcuts

* `g` → -3s
* `h` → jump to previous time mark (or pause mark) and play
* `j` → jump to next time mark, or pause mark, or audio end when no marks exist
* `k` → play/pause
* `l` / `p` → -100s

(Inputs/textareas are ignored.)

**Note**: If you're using `cloze_anything_blur_0.1.js` for cloze patterns with blur/reveal, the 'l' key will be handled by the cloze script when blurred items are present. The audio player's 'l' key shortcut will only work when no blurred cloze items exist.

## Troubleshooting

* **Waveform doesn’t show**
  * Check the browser console (Previewer → right-click → Inspect → Console) for 404 or module errors.
  * Ensure all four files exist at the **top level** of `collection.media`.
  * Confirm `{{wave}}` resolves to `[sound:foo.mp3]` (or a valid filename present in `collection.media`).
* **`{{wave}}` prints literally**
  * You put placeholders into an external file. Keep them **only** in the inline `<script>`.
* **Works on desktop but not on phone**
  * Sync your media to AnkiDroid.
  * Avoid importing from subfolders—Anki serves only the root.
   * The player uses an XHR/blob path on Android and file-backed cards because WaveSurfer's fetch-based decoder may be blocked by the WebView's local-media policy.
* **Audio distorts at end / won’t restart**
  * The code “parks” a few ms before the end to avoid ended-state glitches. Press play or click the waveform; it will snap to the region start if parked.
* **CSS not applying**
  * Verify IDs in your HTML match `_player.css`.
  * If using the Styling tab instead of `<link>`, add:

  ```css

    @import url("_player.css");

    ```

## Readiness verification

The Playwright readiness suite runs in Chromium, including scenarios with
ResizeObserver disabled. It checks DOM readiness and external stylesheet
loading using a stub at the WaveSurfer creation boundary. This does **not**
verify Anki's embedded WebView, its local-media policy, or audio playback.

Manual host verification is still outstanding. In a disposable Anki profile
or collection, deploy this package and preview a test card with local audio:

1. Record the Anki version, platform, and whether the WebView exposes ResizeObserver.
2. Start the waveform hidden, then reveal it after the two-second warning.
   Also try a delayed linked stylesheet that changes its width without a card
   edit or window resize. Test with ResizeObserver disabled in the fixture.
3. Confirm the player only initializes when measurable and plays once. Flip
   or remove the card before a reveal and confirm the old waveform stays stopped.

## Maintenance workflow

1. Edit files in `src/`.
2. Run the unified deploy script: `.\tools\deploy-media.ps1 wavesurfer`
3. Refresh the Anki preview (or sync and reopen on mobile).

## Credits / License

* Uses [WaveSurfer](https://wavesurfer-js.org/) and its Regions plugin.
* Add a license file if you plan to share/distribute your player.
