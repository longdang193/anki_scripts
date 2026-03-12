# Hint Reveal Unification

## Goal

Refactor `hintReveal.js` to be a **superset extension of blurReveal.js**:

- Implement **character-position progressive reveal** across all words simultaneously (NOT letter-by-letter)
- **Show-all mode** reveals all concealed content instantly
- **Unify** phrase blur and word blur into single concealment mechanism
- All concealment logic should originate from blurReveal.js patterns

## Status

**Last Updated**: 2026-03-12

### Completed Steps

- ✅ Step 1: Create unified hintReveal.js module
- ✅ Step 2: Create unified keyboard shortcut handler
- ✅ Step 3: Update Card 1 template to use unified module
- ✅ Step 4: Update Card 2 template to use unified module
- ⏳ Step 5: Update Card 5 template to use unified module
- ⏳ Step 6: Refactor progressive reveal logic (character-position across all words)
- ⏳ Step 7: Unify phrase/word-blur into single mechanism
- ⏳ Step 8: Update deployment configuration
- ⏳ Step 9: Test all three cards

### Re-work Required

Based on 2026-03-12 clarifications:
1. Progressive reveal must work by **character position across all words** (not letter-by-letter)
2. `hintReveal.js` must **extend blurReveal.js** (not be separate)
3. Phrase blur and word blur must be **unified** into single mechanism
4. Show-all mode must reveal **all instantly** (not progressive)

## Preconditions

Understanding of current implementations:
- `concealWords.js`: CSS blur with `.hide_context` + `.noun` classes, reveal all at once
- `blurReveal.js`: Progressive letter-by-letter reveal via `.blurred-rest` spans
- Both use `blur-exclude-words.txt` for exclusion list
- Both use keyboard shortcut "L"

## Problems Occurred

### Problem 1: Progressive Mode Not Working on Card 2

**Issue**: Button click and "L" keyboard shortcut did nothing on Card 2.

**Root Cause**: In progressive mode with specific hide targets, the code started with `globalRevealed = 0` and checked `if (globalRevealed > 0)` before revealing, which meant nothing would reveal on first click.

**Fix**: Changed to start with `globalRevealed = step` so first click reveals letters, and replenish after each click.

```javascript
// Before
let globalRevealed = initialReveal !== undefined ? initialReveal : 0;

// After
let globalRevealed = step;
```

### Problem 2: Keyboard Shortcut "L" Failed on Different Card Types

**Issue**: The "L" key only worked on the first card type appearing but failed when switching to a different card type.

**Root Cause**: 
1. Event listener was not using `capture: true` which has higher priority
2. No mechanism to track unique handler IDs per card load

**Fix**: 
1. Added `capture: true` to event listeners for consistent behavior
2. Added unique handler IDs to prevent stale handlers from firing

```javascript
// Use capture: true to ensure this fires before other handlers
document.addEventListener("keydown", keyHandler, { passive: false, capture: true });
```

### Problem 3: Theme Inconsistency

**Issue**: Different visual styles for hiding content - Card 2 used orange blocks (`.concealed-char`) while progressive mode used blur filter (`.blurred-rest`).

**Root Cause**: Progressive mode was using different CSS classes than show-all mode.

**Fix**: Updated progressive mode to use `.concealed-char` and `.revealed-char` classes for consistent theme with show-all mode.

### Problem 4: Show-All Mode Keyboard Shortcut Not Working on Card 1

**Issue**: Keyboard shortcut "L" did nothing on Card 1.

**Root Cause**: In show-all mode, if `hideTokens.size === 0` (when base/variants fields are empty), the function returned early without setting up keyboard shortcut.

**Fix**: Moved keyboard shortcut setup before the early return check:

```javascript
function initShowAllMode(containers, hideTokens, keyboardKey) {
  // Always set up keyboard shortcut, even if no hide tokens
  if (keyboardKey) {
    setupKeyboardShortcut(() => { ... }, keyboardKey);
  }
  if (hideTokens.size === 0) return;
  // ... rest of logic
}
```

Also updated to handle `.hide_context` CSS blur for Card 1.

---

## Architectural Clarification (2026-03-12)

**IMPORTANT**: The following clarifications supercede earlier implementation decisions.

### 1. Architectural Principle

All reveal modes must **originate from and extend the logic implemented in**:

```
src/blurReveal.js
```

`hintReveal.js` is **not a separate system**, but rather an **evolution of blurReveal**.

This means:
- The **core concealment logic** (word detection, masking, DOM replacement, etc.) should remain the same as in `blurReveal.js`.
- New behavior (progressive reveal, show-all mode) should be **built on top of the existing blurReveal mechanics**, not reimplemented from scratch.
- `hintReveal.js` should effectively function as a **superset of blurReveal.js**.

### 2. "Show-All" Mode Behavior

When the configured key is pressed (e.g., `L`):
- **All concealed characters are revealed immediately.**
- No progressive logic applies.
- This mirrors the **instant reveal capability already present in blurReveal**.

Example:
```
Before: i__ g___ h____ n___ H____
After L: ich gehe heute nach Hause
```

### 3. Progressive Reveal Logic (CORRECTED)

The original plan suggested **letter-by-letter reveal**, which was incorrect.

The correct behavior is **character-position progressive reveal across all words simultaneously**:

Example phrase: `ich gehe heute nach Hause`

| Key Press | Result |
|-----------|--------|
| Initial | `i__ g___ h____ n___ H____` |
| 1st press | `ic_ ge__ he___ na__ Ha___` |
| 2nd press | `ich geh heu nac Hau__` |

Important:
- Reveal progression occurs **by character index across all words simultaneously**.
- It does **NOT reveal words sequentially**.
- It does **NOT reveal characters one word at a time**.

### 4. Unified Concealment Mechanism

The distinction between:
- **phrase blur**
- **word blur**

is **unnecessary**.

All concealment should operate on **tokenized words within text content**.

```
phrase blur = word blur applied across multiple tokens
```

The system only needs **one concealment mechanism**.

## Proposed API (Updated)

```javascript
/**
 * @typedef {Object} HideTarget
 * @property {string} field - Field ID to read hide targets from (e.g., "base", "variants", "hide_1")
 * @property {boolean} [optional] - Whether this field is optional
 */

/**
 * @typedef {Object} ExcludeWordsConfig
 * @property {string} [source] - "file" or "array"
 * @property {string} [filePath] - Path to exclude file (default: "_gv_blur-exclude-words.txt")
 * @property {string[]} [words] - Array of words (if source="array")
 */

/**
 * @typedef {Object} HintRevealConfig
 * @property {string|string[]} content - Container selector(s) with text to conceal
 * @property {HideTarget[]} [hideTargets] - Fields to read conceal targets from
 * @property {ExcludeWordsConfig} [excludeWords] - Exclusion words config
 * @property {"progressive"|"show-all"} mode - Reveal mode
 *   - show-all: Reveal all concealed characters instantly (Card 1)
 *   - progressive: Character-position progressive reveal across all words simultaneously (Cards 2/5)
 * @property {number} [step=1] - Character positions to reveal per click (progressive mode)
 * @property {"auto"|number} [initialReveal] - Initial revealed position ("auto" or number)
 * @property {string} [keyboardKey="l"] - Keyboard shortcut to trigger reveal
 * @property {string} [button] - Button selector for progressive mode
 */

initHintReveal({
  content: "#de_1",
  hideTargets: [{ field: "base" }, { field: "variants", optional: true }],
  excludeWords: { source: "file" },
  mode: "progressive",
  step: 1,
  keyboardKey: "l",
  button: "#hintButton"
});
```

### Progressive Reveal Behavior (CORRECTED)

The progressive reveal works by **character index across all words simultaneously**:

Example phrase: `ich gehe heute nach Hause`

| Key Press | Result |
|-----------|--------|
| Initial | `i__ g___ h____ n___ H____` |
| 1st press | `ic_ ge__ he___ na__ Ha___` |
| 2nd press | `ich geh heu nac Hau__` |

This is NOT:
- Letter-by-letter (one letter at a time per word)
- Word-by-word (complete words at a time)

## Steps

### Step 1: Create unified hintReveal.js module

Create `src/hintReveal.js` that **extends blurReveal.js**:
- Import and reuse core functions from blurReveal.js:
  - `loadExcludeWords()` - Exclusion word loading
  - `renderRevealableText()` - Core rendering logic
  - `countRevealableLetters()` - Letter counting
  - `findPronunciationRanges()` - Pronunciation tooltip handling
- Implement reveal modes as extensions of blurReveal's concealment logic:
  - **show-all**: Remove all concealment filters/classes instantly
  - **progressive**: Character-position progressive reveal across all words simultaneously (NOT letter-by-letter)
  - **word-blur**: Unified mechanism - blur all words, reveal by position
- Unified keyboard shortcut handler with capture: true
- Export `initHintReveal(config)` function

**Key architectural decision**: `hintReveal.js` is a **superset** of blurReveal.js. All concealment originates from blurReveal logic.

### Step 2: Create unified keyboard shortcut handler

Extract keyboard handling to be reusable by both modes:
- Accept button element or callback function
- Debounce support
- Skip when typing in input fields
- Use `capture: true` for consistent behavior
- Track unique handler IDs per card load
- **Special behavior for show-all mode**: Keyboard shortcut should trigger **instant reveal of all** concealed content (not progressive)

**Files modified:**
- `src/hintReveal.js` (add keyboard handler)

**Success criteria:**
- Keyboard shortcut triggers instant reveal in show-all mode
- Keyboard shortcut triggers progressive reveal in progressive mode
- Works consistently when switching between cards

### Step 3: Update Card 1 template to use unified module

Modify `note_types/german_vocab/german_vocab_card_1_01_front.html`:
- Remove inline reveal script
- Import and call `initHintReveal()` with `mode: "show-all"`
- Keep existing HTML structure (de_1, de_2, de_3 with `.hide_context`)

**Files modified:**
- `note_types/german_vocab/german_vocab_card_1_01_front.html`

**Success criteria:**
- Card 1 works with show-all mode
- "L" key reveals hidden context

### Step 4: Update Card 2 template to use unified module

Modify `note_types/german_vocab/german_vocab_card_2_reversed_01_front.html`:
- Remove inline reveal script
- Import and call `initHintReveal()` with `mode: "progressive"`
- Keep existing HTML structure

**Files modified:**
- `note_types/german_vocab/german_vocab_card_2_reversed_01_front.html`

**Success criteria:**
- Card 2 works with progressive mode
- Button click and "L" key reveal letters progressively

### Step 5: Update Card 5 template to use unified module

Modify `note_types/german_vocab/german_vocab_card_5_01_front.html`:
- Remove inline reveal script and old blurReveal.js import
- Import and call `initHintReveal()` with `mode: "progressive"`:
  - When `hide_1` has content: conceal those specific phrases
  - When no content: conceal entire content word-by-word (same mechanism)
- Keep existing HTML structure

**Files modified:**
- `note_types/german_vocab/german_vocab_card_5_01_front.html`

**Success criteria:**
- Card 5 works with progressive mode
- Button click and "L" key work correctly

### Step 6: Refactor progressive reveal logic

Refactor `initProgressiveMode()` in `hintReveal.js` to implement **character-position progressive reveal across all words simultaneously**:

- Instead of revealing letters one at a time per word, reveal by character index across ALL words
- Each key press reveals the Nth character of every concealed word
- Example: 1st press reveals 1st char of all words, 2nd press reveals 2nd char of all words

Implementation approach:
1. Calculate maximum word length among all concealed words
2. Track current "position" (0, 1, 2, ...)
3. On each reveal, show characters at position N for all words where word length > N
4. Use blurReveal.js `renderRevealableText()` logic as foundation

**Files modified:**
- `src/hintReveal.js`

**Success criteria:**
- Progressive reveal shows character 1 of all words, then character 2, etc.
- "ich gehe heute nach Hause" → `i__ g___ h____ n___ H____` → `ic_ ge__ he___ na__ Ha___` → `ich geh heu nac Hau__`

### Step 7: Unify phrase blur and word blur

Remove separate `phrase` and `word-blur` modes. Implement unified mechanism:

- If `hideTargets` specified: conceal only those words (phrases = multi-word targets)
- If no `hideTargets`: conceal ALL words in content
- Both use same concealment and reveal logic
- Remove `phrase` and `word-blur` mode options from API

**Files modified:**
- `src/hintReveal.js`
- API documentation

**Success criteria:**
- Single mode handles both phrase hiding and full content blur
- Removed mode options: `phrase`, `word-blur`
- Only modes: `progressive`, `show-all`

### Step 8: Update deployment configuration

Add `hintReveal.js` to deployment config for german_vocab package.

**Files modified:**
- `tools/deploy-config.json`

**Success criteria:**
- `_gv_hintReveal.js` is deployed to collection.media

### Step 9: Test all three cards

Verify in Anki:
- Card 1: Show-all reveals all hidden context instantly on "L" press
- Card 2: Progressive reveals by character position across all words on "L" press / button click
- Card 5: Progressive reveal works (conceal specific phrases or all words)

**Success criteria:**
- All three cards work correctly in Anki preview
- Progressive reveal behavior verified: `ich gehe heute nach Hause` → `i__ g___ h____ n___ H____` → `ic_ ge__ he___ na__ Ha___` → `ich geh heu nac Hau__`

## Success Criteria (Overall)

- Unified `initHintReveal()` function supports two modes: `progressive` and `show-all`
- Progressive reveal works by character-position across all words simultaneously
- Show-all mode reveals all concealed content instantly
- All three german_vocab cards work correctly with unified module
- Configuration is consistent across all cards
- Code is maintainable (single module to update)
- Backward compatibility maintained for existing deployments
- **Architecture**: hintReveal.js extends blurReveal.js logic (not a separate system)
