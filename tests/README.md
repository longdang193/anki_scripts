# Test Suite

This test suite helps prevent common deployment and import issues that can break Anki cards.

## Test Files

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

- `test-audio-autoplay-contract.js` — verifies autoplay registration deduplication, ready-state handling, and cleanup.
- `test-context-highlighter-contract.js` — verifies stable text-node traversal for context highlighting.
- `test-pronunciation-tooltips-contract.js` — verifies targeted tooltip replacement without subtree reparsing.
- `test-wavesurfer-lifecycle-contract.js` — verifies centralized player teardown and owned-media boundaries.
- `test-cloze-anything-block-content.js` — verifies block-content rendering and malformed regex fallback.
- `test-german-vocab-note-links-contract.js` — verifies shared note-link ownership, deployment mapping, reverse-front field selection, and OTHER note-field eligibility.
- `test-german-vocab-image-order-contract.js` — verifies image fields remain after THINK on German vocabulary backs.
- `test-hint-reveal-rich-dom-runtime.js` — browser-checks Yomitan-shaped rich content, note-link rendering, phrase concealment, and reveal behavior.
- `test-hint-reveal-line-breaks.js` — verifies logical `<br>` boundaries map through progressive hint rendering.

Run an individual focused check with:

```bash
node tests/test-audio-autoplay-contract.js
node tests/test-context-highlighter-contract.js
node tests/test-pronunciation-tooltips-contract.js
node tests/test-wavesurfer-lifecycle-contract.js
node tests/test-cloze-anything-block-content.js
node tests/test-german-vocab-note-links-contract.js
node tests/test-hint-reveal-rich-dom-runtime.js
node tests/test-hint-reveal-line-breaks.js
```

**Run:**
```bash
node tests/test-module-exports.js
```

## Running All Tests

Run all tests at once:

```bash
node tests/test-import-paths.js && node tests/test-deployment-config.js && node tests/test-module-exports.js
```

Or use npm scripts (if added to `package.json`):

```bash
npm test
```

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







