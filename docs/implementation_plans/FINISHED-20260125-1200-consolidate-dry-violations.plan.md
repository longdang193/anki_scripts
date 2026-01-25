# Consolidate DRY Violations in src/, tools/, and packages/

## Goal

Eliminate code duplication and overlapping responsibilities across `src/`, `tools/`, and `packages/` by:
1. Extracting shared utilities into reusable modules
2. Consolidating deployment script logic
3. Applying SRP pragmatically without large refactors
4. Minimizing breaking changes

## Status

**Last Updated**: 2025-01-25

### Completed Steps
- ✅ Step 1: Create shared DOM utilities module
- ✅ Step 2: Create shared string utilities module
- ✅ Step 3: Consolidate DOM ready state handling
- ✅ Step 4: Extract deployment script common logic
- ✅ Step 5: Update modules to use shared utilities
- ✅ Step 6: Remove legacy duplicate scripts from note_types/german_vocab/_scripts/
- ✅ Step 7: Update deployment scripts to use shared logic
- ✅ Step 8: Test and verify all changes

### Pending Steps
- None - All steps completed

## Analysis: DRY Violations Identified

### Category 1: JavaScript Module Duplications (src/)

#### 1.1 `escapeRegExp` Function
**Location**: Duplicated in:
- `src/contextHighlighter.js:1`
- `src/concealWords.js:1`
- `note_types/german_vocab/_scripts/contextHighlighter.js:1` (legacy)
- `note_types/german_vocab/_scripts/concealWords.js:1` (legacy)
- Inline in `note_types/speaking_a2/expression_*.html` (2 instances)

**Pattern**: `const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");`

**Impact**: HIGH - Used in 5+ locations, critical for regex safety

#### 1.2 TreeWalker Pattern
**Location**: Used in:
- `src/contextHighlighter.js:65-70` (with filtering)
- `src/blurReveal.js:122-127` (text nodes only)
- `src/concealWords.js:5` (via `getTextNodes` helper)
- Inline in templates

**Pattern**: `document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null, false)`

**Impact**: MEDIUM - Similar pattern, could be abstracted

#### 1.3 DocumentFragment Pattern
**Location**: Used in:
- `src/contextHighlighter.js:36`
- `src/concealWords.js:32, 104`
- `src/blurReveal.js:31`
- Inline in templates

**Pattern**: `const fragment = document.createDocumentFragment(); ... node.parentNode.replaceChild(fragment, node);`

**Impact**: MEDIUM - Common DOM manipulation pattern

#### 1.4 `dataset.processed*` Idempotency Pattern
**Location**: Used in:
- `src/pronunciationTooltips.js:12, 18` (`processedPronunciation`)
- `src/contextHighlighter.js:63, 80` (`processedBold`)
- `src/separators.js:6, 13, 24` (`processedSeparators`)
- Inline in templates

**Pattern**: 
```javascript
if (element.dataset.processedX) return;
// ... processing ...
element.dataset.processedX = "true";
```

**Impact**: MEDIUM - Repeated pattern for idempotency

#### 1.5 DOM Ready State Checking
**Location**: Used in:
- `src/audioAutoplay.js:8-12` (`schedulePlay` function)
- `note_types/speaking_a2/ex_1_front.html:51-52`
- `note_types/speaking_a2/ex_1_back.html:74-75`
- Multiple other templates

**Pattern**: 
```javascript
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", fn);
} else {
  fn();
}
```

**Impact**: HIGH - Duplicated 10+ times across codebase

#### 1.6 Text Node Collection Pattern
**Location**: 
- `src/concealWords.js:3-8` (`getTextNodes` function)
- Similar pattern in `contextHighlighter.js` (inline)

**Pattern**: TreeWalker to collect text nodes

**Impact**: LOW - Could be shared utility

### Category 2: Deployment Script Duplications (tools/)

#### 2.1 Anki Media Path Detection
**Location**: Duplicated in:
- `tools/deploy-media.sh:13-25` (bash)
- `tools/deploy-media.ps1:14-30` (PowerShell)
- `packages/wavesurfer_anki/scripts/deploy-macos-linux.sh:10-20` (bash)
- `packages/wavesurfer_anki/scripts/deploy-windows.ps1:15-24` (PowerShell)

**Pattern**: Auto-detect Anki media folder from common locations

**Impact**: HIGH - Critical logic duplicated 4 times

#### 2.2 File Copying Logic
**Location**: Similar patterns in all deployment scripts

**Pattern**: Map source files to destination with prefix renaming

**Impact**: MEDIUM - Could be abstracted

#### 2.3 Error Handling and Validation
**Location**: Similar patterns across all deployment scripts

**Pattern**: Check file existence, validate paths, provide helpful error messages

**Impact**: MEDIUM - Repeated validation logic

### Category 3: Legacy Duplications

#### 3.1 Legacy Scripts in `note_types/german_vocab/_scripts/`
**Location**: Duplicate copies of:
- `audioAutoplay.js`
- `contextHighlighter.js`
- `concealWords.js`
- `pronunciationTooltips.js`
- `separators.js`

**Impact**: HIGH - These should be removed after migration verification

## Consolidation Approach

### Principle 1: Reuse-First
- Extract shared utilities to `src/domUtils.js` and `src/stringUtils.js`
- Create shared deployment configuration
- Update existing modules to import from shared utilities

### Principle 2: SRP Pragmatically
- Keep modules focused on their primary responsibility
- Extract only common patterns, not entire modules
- Don't over-abstract simple one-liners

### Principle 3: Minimize Breaking Changes
- Add shared utilities alongside existing code
- Update imports incrementally
- Keep backward compatibility during transition
- Test each step before proceeding

## Steps

### Step 1: Create shared DOM utilities module

Create `src/domUtils.js` with:
- `escapeRegExp(str)` - Regex escaping utility
- `getTextNodes(root)` - Collect text nodes using TreeWalker
- `createTextNodeWalker(root, filterFn?)` - TreeWalker factory
- `markProcessed(element, key)` - Idempotency marker
- `isProcessed(element, key)` - Check if processed
- `whenDOMReady(fn)` - DOM ready state handler

**Success criteria**:
- `src/domUtils.js` exists with all utilities
- JSDoc annotations present
- No breaking changes to existing code

### Step 2: Create shared string utilities module

Create `src/stringUtils.js` with:
- `escapeRegExp(str)` - Re-export from domUtils (or consolidate)
- Any other string manipulation utilities if needed

**Note**: May consolidate with domUtils if small enough.

**Success criteria**:
- String utilities available
- No duplication with domUtils

### Step 3: Consolidate DOM ready state handling

Extract `whenDOMReady` function to `domUtils.js` and update:
- `src/audioAutoplay.js` to use `whenDOMReady`
- Templates can import or use inline (keep flexibility)

**Success criteria**:
- `schedulePlay` in `audioAutoplay.js` uses `whenDOMReady`
- Function works correctly in Anki preview

### Step 4: Extract deployment script common logic

Create `tools/deploy-common.js` (Node.js) or extract to shared config:
- Anki media path detection logic
- File mapping configuration
- Validation helpers

**Alternative**: Create `tools/deploy-config.json` with file mappings and use in both scripts.

**Success criteria**:
- Common logic extracted
- Both bash and PowerShell scripts use shared config/logic
- Deployment still works correctly

### Step 5: Update modules to use shared utilities

Update in order (test after each):
1. `src/contextHighlighter.js` - Use `escapeRegExp` and `getTextNodes` from domUtils
2. `src/concealWords.js` - Use `escapeRegExp` and `getTextNodes` from domUtils
3. `src/pronunciationTooltips.js` - Use `markProcessed`/`isProcessed` from domUtils
4. `src/separators.js` - Use `markProcessed`/`isProcessed` from domUtils
5. `src/blurReveal.js` - Use `createTextNodeWalker` from domUtils

**Success criteria**:
- All modules import from `domUtils.js`
- No duplicate `escapeRegExp` functions
- All tests pass in Anki preview
- No breaking changes

### Step 6: Remove legacy duplicate scripts

After verifying all note types work with root `src/`:
1. Verify `note_types/german_vocab` templates import from root `src/`
2. Delete `note_types/german_vocab/_scripts/` directory
3. Update `german_vocab/README.md` to remove references

**Success criteria**:
- Legacy scripts directory removed
- All card types still work
- Documentation updated

### Step 7: Update deployment scripts to use shared logic

Update `tools/deploy-media.sh` and `tools/deploy-media.ps1`:
- Use shared configuration file or common logic extraction
- Reduce duplication between bash and PowerShell versions

**Success criteria**:
- Deployment scripts work correctly
- Less duplication between bash/PowerShell
- Can add new packages easily

### Step 8: Test and verify all changes

1. Test each card type in Anki preview
2. Verify deployment scripts work
3. Check browser console for errors
4. Verify DOM structure preservation

**Success criteria**:
- All card types render correctly
- No JavaScript errors in console
- Deployment works on target platform
- Anki edit functionality preserved

## Success Criteria (Overall)

- ✅ No duplicate `escapeRegExp` functions in `src/`
- ✅ Shared DOM utilities module created and used
- ✅ DOM ready state handling consolidated
- ✅ Deployment script duplication reduced
- ✅ Legacy duplicate scripts removed
- ✅ All card types work correctly in Anki
- ✅ No breaking changes introduced
- ✅ Code follows reuse-first and SRP principles

## Notes

### Breaking Change Considerations
- Adding new modules is non-breaking (additive)
- Updating imports is breaking but can be done incrementally
- Legacy scripts removal requires verification first

### Testing Strategy
- Test each module update in Anki preview before proceeding
- Verify DOM structure preservation (critical for Anki edit functionality)
- Check browser console for errors after each change

### Rollback Plan
- Each step is independent and can be reverted
- Keep legacy scripts until verification complete
- Git commits after each successful step

