# Test Suite

This test suite helps prevent common deployment and import issues that can break Anki cards.

## Test Files

### `test-mobile-image-hint-viewport.js`

Renders the actual VOCAB `IMAGE_Q` front with deployed CSS and reveal scripts in Chromium. Covers 412px and 320px mobile viewports, wide, tall/multiple and small images, the installed legacy model stylesheet with updated shared media, desktop layout, and hint taps before and after scrolling. A large image must never expand the visible reviewer viewport.

Run: `node tests/test-mobile-image-hint-viewport.js`.

### `test-import-paths.js`
Verifies that import paths in source files and templates match the deployed filenames.

**Checks:**
- Source files use `_domUtils.js` (deployed name) instead of `domUtils.js` (source name)
- Templates import deployed filenames (with `_` prefix)
- No mismatched import paths that cause 404 errors

**Run:**
```bash
node tests/test-import-paths.js
```

### `test-deployment-config.js`
Verifies that all files referenced in templates are included in `deploy-config.json`.

**Checks:**
- All imported JavaScript files are in deployment config
- All linked CSS files are in deployment config
- No missing deployment mappings

**Run:**
```bash
node tests/test-deployment-config.js
```

### `test-module-exports.js`
Verifies that imported functions/values are actually exported from their modules.

**Checks:**
- Named imports match named exports
- Default imports match default exports
- No runtime errors from missing exports

### Focused optimization contracts

These tests protect the reviewed lifecycle and DOM behavior without adding a browser or DOM dependency:

- `test-adaptive-review-runtime.js` - exercises the shared review context and generic stage policy, optional native repetitions, late platform APIs, missing-bridge caching and stale questions.
- `test-adaptive-audio-player-runtime.js` - exercises real indexed-audio playback in Chromium desktop and mobile layouts; checks lazy player reuse, playlist order, failed clips, interruptions, media release and card replacement.
- `test_sync_adaptive_word_audio.py` - verifies watcher refreshes preserve the same encoded index on unrelated edits and unchanged audits while still repairing damaged media and detecting changed audio.
- `test-audio-autoplay-contract.js` — verifies autoplay registration deduplication, ready-state handling, and cleanup.
- `test-context-highlighter-contract.js` — verifies stable text-node traversal for context highlighting.
- `test-pronunciation-tooltips-contract.js` — verifies targeted tooltip replacement without subtree reparsing.
- `test-langcloze-runtime.js` - verifies the fork schema and unchanged templates, configurable scheduler boundaries, early safe rendering, missing-bridge caching and recovery, active occurrence selection, rich-text formatting, exclusion words, progressive reveal, real Mermaid labels, media fallback, and shortcut handoff in Chromium.
- `test-langcloze-weighted-rotation.js` - exercises v1 rating state, occurrence IDs, malformed/oversize fallback, exact neutral rotation, bounded coverage, uniform-grade fairness, differential adaptation and decay.
- `test_langcloze_rating_addon.py` - verifies Desktop opt-in scope, exact question tokens, native branch preparation and unrelated custom-data preservation.
- `test-langcloze-rotation-runtime.js` - verifies complete coverage, non-repeating difficulty-ranked selection, real German data, Android review count with disabled storage, desktop persistence and Mermaid.
- `test-hint-reveal-retained-dom-runtime.js` - verifies live tooltip, link and input retention and skips unchanged word pieces in Chromium.
- `test-wavesurfer-lifecycle-contract.js` — verifies centralized player teardown and owned-media boundaries.
- `test-wavesurfer-resource-runtime.js` - exercises real bundled WaveSurfer in Chromium (desktop/mobile); checks one initial canvas render, detached-player teardown and late work after audio replacement.
- `test-langcloze-mobile-hint-dock.js` - exercises assembled Langcloze fronts with delayed synthetic audio, actual WaveSurfer height changes, scrolling, no-player transitions, portrait/landscape, and legacy speaking templates with long concealed phrases and their old inline 280px offset; preserves desktop flow.
- `test-responsive-card-spacing.js` - actual vocabulary, speaking, listening, legacy dialogue, TF and Langcloze template layout; desktop and three Android viewport sizes, responsive font/gutters and no horizontal overflow. Optional baseline metrics and screenshots.
- `test-mermaid-mobile-viewer.js` - verifies Android-only diagram collapse, explicit modal zoom/fit/pan, TF inputs and SVG overlays, short landscape, gesture isolation, redraw and card lifecycle with the real Mermaid runtime in Chromium.
- `test-mermaid-batched-runtime.js` - exercises actual TF front/back with the bundled Mermaid runtime, verifies exact occurrence and grade identity, one SVG traversal and one label fit per foreignObject on desktop/mobile.
- `test-cloze-anything-block-content.js` — verifies block-content rendering and malformed regex fallback.

Run an individual focused check with:

```bash
node tests/test-audio-autoplay-contract.js
node tests/test-context-highlighter-contract.js
node tests/test-pronunciation-tooltips-contract.js
node tests/test-wavesurfer-lifecycle-contract.js
node tests/test-cloze-anything-block-content.js
```

**Run:**
```bash
node tests/test-module-exports.js
```

## Running All Tests

Run the aggregate suite from the repository root with Node.js, npm and Python
available. The runtime suites use Playwright Chromium; install it in this
checkout before the first run:

~~~sh
python -m pip install -r requirements.txt
npm install --no-save --no-package-lock playwright@1.66.1
npx playwright install chromium
node tests/run-all-tests.js
~~~

The Windows deployment test targets a disposable folder; it does not use a
live Anki installation. Other platforms report it as skipped, not passed.
The setup tests use a fake AnkiConnect endpoint.

## Common Issues Detected

### Import Path Mismatches
- ❌ `import { whenDOMReady } from "./domUtils.js"` (source name)
- ✅ `import { whenDOMReady } from "./_domUtils.js"` (deployed name)

### Missing Deployment Config
- ❌ Template imports `_myModule.js` but it's not in `deploy-config.json`
- ✅ All imported files are listed in deployment config

### Export/Import Mismatches
- ❌ Template imports `initFunction` but module exports `initFunc`
- ✅ All imports match actual exports

## Integration with CI/CD

These tests can be run in CI/CD pipelines to catch issues before deployment:

```yaml
# Example GitHub Actions
- name: Run tests
  run: |
    node tests/test-import-paths.js
    node tests/test-deployment-config.js
    node tests/test-module-exports.js
```

## Adding New Tests

When adding new functionality:

1. **Add imports to templates** → Run `test-import-paths.js` to verify paths
2. **Add new source files** → Add to `deploy-config.json` and run `test-deployment-config.js`
3. **Export new functions** → Run `test-module-exports.js` to verify imports work

## Troubleshooting

### Tests fail but code works
- Check if you're using note-type-specific files (e.g., `_gv_*`) which aren't in shared config
- Verify deployment actually happened (files exist in `collection.media`)

### Import path errors
- Remember: source files use source names, but templates must use deployed names
- Check `tools/deploy-config.json` for the correct deployed filename

### Export errors
- Verify function names match exactly (case-sensitive)
- Check if you're importing a default export vs named export







