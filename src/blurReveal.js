/**
 * @meta
 * name: blurReveal
 * type: utility
 * domain: speaking
 * responsibility:
 *   - Progressive letter reveal for blurred text
 *   - Preserve DOM structure for Anki edit functionality
 * inputs:
 *   - Container element with text content
 *   - Button element for triggering reveal
 * outputs:
 *   - Modified DOM with progressive reveal functionality
 * deploymentTarget: collection.media
 * mediaFiles:
 *   - _blurReveal.js
 * tags:
 *   - dom-manipulation
 *   - anki-compatible
 * lifecycle:
 *   status: active
 */

import { createTextNodeWalker } from "./_domUtils.js";

/**
 * Default exclusion list of words that should never be concealed.
 * Can be overridden by passing excludeWords parameter.
 * @type {Set<string>}
 */
let defaultExcludeWords = new Set(['ich', 'er', 'sie']);

/**
 * Default file for loading exclusion words.
 * @type {string}
 */
const DEFAULT_EXCLUDE_WORDS_FILE = '_blur-exclude-words.txt';

/**
 * Cached exclusion words loaded from file (to avoid repeated fetches).
 * @type {Promise<Set<string>>|null}
 */
const cachedExcludeWordsPromises = new Map();

/**
 * Loads exclusion words from a text file (one word per line).
 * Falls back to default list if file cannot be loaded.
 * Results are cached to avoid repeated file loads.
 * @param {string} filePath - Path to exclusion words file (default: '_blur-exclude-words.txt' in Anki media folder)
 * @param {boolean} [useCache=true] - Whether to use cached result if available
 * @returns {Promise<Set<string>>} Set of excluded words (lowercase)
 */
export async function loadExcludeWords(filePath = DEFAULT_EXCLUDE_WORDS_FILE, useCache = true) {
  // Return cached promise if available and caching is enabled
  if (useCache && cachedExcludeWordsPromises.has(filePath)) {
    return cachedExcludeWordsPromises.get(filePath);
  }
  
  const loadPromise = (async () => {
    try {
      const response = await fetch(filePath);
      if (!response.ok) {
        console.warn(`blurReveal: Could not load exclude words from ${filePath}, using defaults`);
        return defaultExcludeWords;
      }
      const text = await response.text();
      const words = text
        .split('\n')
        .map(line => line.trim().toLowerCase())
        .filter(word => word.length > 0);
      const wordSet = new Set(words);
      console.log(`blurReveal: Loaded ${wordSet.size} exclusion words from ${filePath}`);
      return wordSet;
    } catch (error) {
      console.warn(`blurReveal: Error loading exclude words from ${filePath}, using defaults:`, error);
      return defaultExcludeWords;
    }
  })();
  
  // Cache the promise if caching is enabled
  if (useCache) {
    cachedExcludeWordsPromises.set(filePath, loadPromise);
  }
  
  return loadPromise;
}

/**
 * Clears the cached exclusion words (useful for testing or reloading).
 */
export function clearExcludeWordsCache() {
  cachedExcludeWordsPromises.clear();
}

/**
 * Sets the default exclusion words list.
 * @param {string[]} words - Array of words to exclude (will be lowercased)
 */
export function setDefaultExcludeWords(words) {
  defaultExcludeWords = new Set(words.map(w => w.toLowerCase()));
}

/**
 * Normalizes excludeWords to a lowercase Set.
 * @param {Set<string>|string[]|null} excludeWords - Words to exclude
 * @returns {Set<string>} Normalized Set of lowercase words
 */
function normalizeExcludeWords(excludeWords) {
  if (!excludeWords) return defaultExcludeWords;
  if (excludeWords instanceof Set) {
    return new Set(Array.from(excludeWords, w => w.toLowerCase()));
  }
  return new Set(excludeWords.map(w => w.toLowerCase()));
}

/**
 * Resolves exclusion words from various sources.
 * @param {Set<string>|string[]|null} excludeWords - Explicitly provided words
 * @param {string|null} excludeWordsFile - Path to file with exclusion words
 * @returns {Promise<Set<string>|string[]|null>} Resolved exclusion words
 */
async function resolveExcludeWords(excludeWords, excludeWordsFile) {
  if (excludeWords) return excludeWords;
  if (excludeWordsFile) return loadExcludeWords(excludeWordsFile);
  return loadExcludeWords(DEFAULT_EXCLUDE_WORDS_FILE, true);
}

/**
 * Resolves a selector string or element to an HTMLElement.
 * @param {HTMLElement|string} value - Element or selector string
 * @returns {HTMLElement|null} Resolved element or null
 */
function resolveElement(value) {
  return typeof value === 'string' ? document.querySelector(value) : value;
}

/**
 * Parses text into words with their character positions.
 * @param {string} text - Text to parse
 * @returns {Array<{word: string, start: number, end: number, isExcluded: boolean}>} Word info array
 */
function parseWordsWithPositions(text, excludeWords) {
  const words = [];
  const wordRegex = /\p{L}+/gu;
  let match;
  
  while ((match = wordRegex.exec(text)) !== null) {
    const word = match[0];
    const lowercaseWord = word.toLowerCase();
    words.push({
      word: word,
      start: match.index,
      end: match.index + word.length,
      isExcluded: excludeWords.has(lowercaseWord)
    });
  }
  
  return words;
}

/**
 * Finds pronunciation tooltip ranges like [(...)] to exclude from blur.
 * @param {string} text - Text to parse
 * @returns {Array<{start: number, end: number}>} Range info array
 */
function findPronunciationRanges(text) {
  const ranges = [];
  let searchIndex = 0;

  while (searchIndex < text.length) {
    const start = text.indexOf("[(", searchIndex);
    if (start === -1) break;

    const end = text.indexOf(")]", start + 2);
    if (end === -1) break;

    ranges.push({ start, end: end + 2 });
    searchIndex = end + 2;
  }

  return ranges;
}

/**
 * Counts letters within pronunciation tooltip ranges.
 * @param {string} text - Text to parse
 * @returns {number} Number of letters inside pronunciation ranges
 */
function countPronunciationLetters(text) {
  const ranges = findPronunciationRanges(text);
  if (ranges.length === 0) return 0;

  const letterRegex = /\p{L}/u;
  let count = 0;

  ranges.forEach(({ start, end }) => {
    for (let i = start; i < end; i++) {
      if (letterRegex.test(text[i])) {
        count += 1;
      }
    }
  });

  return count;
}

/**
 * Counts revealable letters, excluding pronunciation ranges and excluded words.
 * @param {string} text - Text to parse
 * @param {Set<string>} excludeSet - Set of excluded words (lowercase)
 * @returns {number} Revealable letter count
 */
export function countRevealableLetters(text, excludeSet) {
  const letterCount = (text.match(/\p{L}/gu) || []).length;
  const wordInfo = parseWordsWithPositions(text, excludeSet);
  const excludedLetterCount = wordInfo
    .filter(w => w.isExcluded)
    .reduce((sum, w) => sum + (w.word.match(/\p{L}/gu) || []).length, 0);
  const pronunciationLetterCount = countPronunciationLetters(text);

  return Math.max(0, letterCount - excludedLetterCount - pronunciationLetterCount);
}

/**
 * Renders text with progressive reveal, showing revealedCount letters.
 * Uses Unicode letter detection to count only letters (not spaces/punctuation).
 * Words in the exclusion list are never concealed.
 * All punctuation is never concealed.
 * 
 * @param {string} fullText - The complete text to render
 * @param {number} revealedCount - Number of letters to reveal
 * @param {Set<string>|string[]} [excludeWords] - Set or array of words to never conceal (case-insensitive)
 * @returns {DocumentFragment} Fragment containing rendered text
 */
export function renderRevealableText(fullText, revealedCount, excludeWords = null) {
  const fragment = document.createDocumentFragment();
  const letterRegex = /\p{L}/u;

  // Normalize excludeWords to a Set (use helper to avoid repeated conversion)
  const excludeSet = excludeWords instanceof Set ? excludeWords : normalizeExcludeWords(excludeWords);

  // Parse words with positions
  const wordInfo = parseWordsWithPositions(fullText, excludeSet);
  const pronunciationRanges = findPronunciationRanges(fullText);
  
  // Create a map of character positions to word exclusion status
  const charExclusionMap = new Map();
  wordInfo.forEach(({ start, end, isExcluded }) => {
    for (let i = start; i < end; i++) {
      charExclusionMap.set(i, isExcluded);
    }
  });
  
  let letterIndex = 0; // Only counts non-excluded letters
  let charIndex = 0;
  let pronunciationIndex = 0;
  let currentPronunciationRange = pronunciationRanges[pronunciationIndex] || null;
  
  for (const char of fullText) {
    const isInPronunciationRange = currentPronunciationRange
      ? charIndex >= currentPronunciationRange.start && charIndex < currentPronunciationRange.end
      : false;

    if (currentPronunciationRange && charIndex >= currentPronunciationRange.end) {
      pronunciationIndex += 1;
      currentPronunciationRange = pronunciationRanges[pronunciationIndex] || null;
    }

    if (letterRegex.test(char)) {
      // It's a letter
      const isInExcludedWord = charExclusionMap.get(charIndex) === true;
      
      if (isInExcludedWord || isInPronunciationRange) {
        // Always reveal excluded words and pronunciation tooltips
        fragment.appendChild(document.createTextNode(char));
        // Don't increment letterIndex for excluded words or pronunciation ranges
      } else if (letterIndex < revealedCount) {
        // Revealed letter (within revealed count)
        fragment.appendChild(document.createTextNode(char));
        letterIndex++;
      } else {
        // Blurred letter - wrap in span with blur class
        const span = document.createElement('span');
        span.classList.add('blurred-rest');
        span.textContent = char;
        fragment.appendChild(span);
        letterIndex++;
      }
    } else {
      // Not a letter (space, punctuation, etc.) - append as-is (never concealed)
      fragment.appendChild(document.createTextNode(char));
    }
    charIndex++;
  }

  return fragment;
}

/**
 * Global registry to track which buttons already have keyboard shortcuts.
 * Prevents duplicate keyboard handlers for the same button.
 * @type {WeakMap<HTMLElement, {cleanup: Function, key: string}>}
 */
const buttonKeyboardRegistry = new WeakMap();

/**
 * Global registry to ensure only one shortcut per key is active at a time.
 * @type {Map<string, {cleanup: Function}>}
 */
const keyShortcutRegistry = new Map();

/**
 * Global registry to track click handlers for blur reveal.
 * @type {WeakMap<HTMLElement, {cleanup: Function}>}
 */
const blurRevealClickRegistry = new WeakMap();

/**
 * Global registry to track click handlers for word-by-word blur.
 * @type {WeakMap<HTMLElement, {cleanup: Function}>}
 */
const wordBlurClickRegistry = new WeakMap();

/**
 * Global registry to track click handlers for phrase hiding.
 * @type {WeakMap<HTMLElement, {cleanup: Function}>}
 */
const phraseHidingClickRegistry = new WeakMap();

/**
 * Sets up keyboard shortcut to trigger a button click.
 * Prevents default behavior when the key is pressed (unless in an input field).
 * Only sets up one keyboard shortcut per button (subsequent calls are ignored).
 * Uses a data attribute as a secondary check to prevent race conditions.
 * @param {HTMLElement} buttonEl - Button element to trigger
 * @param {string} [key='l'] - Keyboard key to use (case-insensitive)
 * @returns {Function} Cleanup function to remove the event listener
 */
function setupKeyboardShortcut(buttonEl, key = 'l') {
  if (!buttonEl) return () => {};
  
  // Check if this button already has a keyboard shortcut (using both registry and data attribute)
  const existing = buttonKeyboardRegistry.get(buttonEl);
  if (existing) {
    existing.cleanup();
  }

  if (buttonEl.dataset.keyboardShortcutAttached === 'true') {
    buttonEl.dataset.keyboardShortcutAttached = 'false';
  }
  
  const keyLower = key.toLowerCase();

  const existingKey = keyShortcutRegistry.get(keyLower);
  if (existingKey) {
    existingKey.cleanup();
  }

  let lastTriggerTime = 0;
  const DEBOUNCE_MS = 150; // Prevent rapid repeated triggers (increased from 100ms)
  
  function keyHandler(e) {
    // Don't trigger if user is typing in an input field
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    
    // Check if the pressed key matches (case-insensitive)
    if ((e.key || '').toLowerCase() === keyLower) {
      e.preventDefault();
      e.stopPropagation(); // Prevent event from bubbling to other handlers
      e.stopImmediatePropagation(); // Prevent other handlers on the same element
      
      // Debounce: prevent rapid repeated triggers
      const now = Date.now();
      if (now - lastTriggerTime < DEBOUNCE_MS) {
        return;
      }
      lastTriggerTime = now;
      
      // Trigger button click if button is not disabled
      // Use setTimeout to ensure it happens after current event processing
      if (!buttonEl.disabled) {
        setTimeout(() => {
          if (!buttonEl.disabled) {
            buttonEl.click();
          }
        }, 0);
      }
    }
  }
  
  document.addEventListener('keydown', keyHandler, { passive: false });
  
  // Mark button as having keyboard shortcut attached
  buttonEl.dataset.keyboardShortcutAttached = 'true';
  
  // Create cleanup function
  const cleanup = () => {
    document.removeEventListener('keydown', keyHandler);
    buttonKeyboardRegistry.delete(buttonEl);
    if (buttonEl.dataset) {
      buttonEl.dataset.keyboardShortcutAttached = 'false';
    }
    if (keyShortcutRegistry.get(keyLower)?.cleanup === cleanup) {
      keyShortcutRegistry.delete(keyLower);
    }
  };
  
  // Register this button's keyboard shortcut
  buttonKeyboardRegistry.set(buttonEl, { cleanup, key: keyLower });
  keyShortcutRegistry.set(keyLower, { cleanup });
  
  // Return cleanup function
  return cleanup;
}

/**
 * Initializes blur/reveal functionality for a container element.
 * Preserves DOM structure for Anki {{edit:}} fields by storing original text
 * in a data attribute and creating a separate rendering container.
 * 
 * @param {Object} config - Configuration object
 * @param {HTMLElement|string} config.container - Container element or selector
 * @param {HTMLElement|string} config.button - Button element or selector
 * @param {number} [config.step=1] - Number of letters to reveal per click
 * @param {Set<string>|string[]} [config.excludeWords] - Words to never conceal (case-insensitive)
 * @param {string} [config.excludeWordsFile] - Path to file with exclusion words (one per line)
 * @param {string} [config.keyboardKey='l'] - Keyboard key to trigger button (set to null to disable)
 */
export async function initBlurReveal({ container, button, step = 1, excludeWords = null, excludeWordsFile = null, keyboardKey = 'l' } = {}) {
  if (!container || !button) {
    console.warn('initBlurReveal: container and button are required');
    return;
  }

  // Resolve elements
  const containerEl = resolveElement(container);
  const buttonEl = resolveElement(button);

  if (!containerEl || !buttonEl) {
    console.warn('initBlurReveal: container or button element not found');
    return;
  }

  // Normalize step parameter
  const normalizedStep = Math.max(1, Number(step) || 1);

  // Resolve exclusion words
  const finalExcludeWords = await resolveExcludeWords(excludeWords, excludeWordsFile);
  const excludeSet = normalizeExcludeWords(finalExcludeWords);

  // Store original text in data attribute (preserves {{edit:}} structure)
  // This allows Anki to still edit the field even after DOM manipulation
  if (!containerEl.dataset.originalText) {
    // Get text content while preserving {{edit:}} structure
    const textContent = containerEl.textContent.trim();
    containerEl.dataset.originalText = textContent;
  }

  const originalText = containerEl.dataset.originalText;
  // Count only letters (matching renderRevealableText logic)
  // Exclude letters in excluded words and pronunciation ranges from the count
  const totalLetters = countRevealableLetters(originalText, excludeSet);
  
  // If no letters found, nothing to blur
  if (totalLetters === 0) {
    console.warn('initBlurReveal: no letters found in text, skipping blur initialization');
    return;
  }
  
  // Initialize revealed count
  let revealedCount = 0;
  
  // Create rendering container if it doesn't exist
  // We preserve the container structure by wrapping content in a span
  let renderContainer = containerEl.querySelector('.blur-reveal-render');
  if (!renderContainer) {
    // Store original HTML structure if needed for Anki editing
    if (!containerEl.dataset.originalHtml) {
      containerEl.dataset.originalHtml = containerEl.innerHTML;
    }
    
    // Create a wrapper span for the rendered content
    // This preserves the container element structure for Anki's {{edit:}} fields
    renderContainer = document.createElement('span');
    renderContainer.className = 'blur-reveal-render';
    
    // Clear only text nodes, preserving element structure
    const textNodes = [];
    const walker = createTextNodeWalker(containerEl);
    let node;
    while ((node = walker.nextNode())) {
      // Only remove text nodes that are direct children or in non-edit elements
      const parent = node.parentNode;
      if (parent === containerEl || !parent.hasAttribute('contenteditable')) {
        textNodes.push(node);
      }
    }
    textNodes.forEach(n => n.remove());
    
    // Append render container
    containerEl.appendChild(renderContainer);
  }
  
  // Initial render (all blurred)
  function render() {
    const fragment = renderRevealableText(originalText, revealedCount, excludeSet);
    renderContainer.replaceChildren(fragment);

    // Disable button if all letters are revealed
    if (revealedCount >= totalLetters) {
      buttonEl.disabled = true;
      buttonEl.textContent = buttonEl.dataset.completeText || 'Complete';
    } else {
      buttonEl.disabled = false;
    }
  }

  // Button click handler - use WeakMap to prevent duplicates
  function handleClick() {
    revealedCount = Math.min(revealedCount + normalizedStep, totalLetters);
    render();
  }

  // Clean up existing handler if any
  const existingClickHandler = blurRevealClickRegistry.get(buttonEl);
  if (existingClickHandler) {
    buttonEl.removeEventListener('click', existingClickHandler.cleanup);
  }

  buttonEl.addEventListener('click', handleClick);
  blurRevealClickRegistry.set(buttonEl, { cleanup: handleClick });
  
  // Set up keyboard shortcut if enabled
  let keyboardCleanup = null;
  if (keyboardKey) {
    keyboardCleanup = setupKeyboardShortcut(buttonEl, keyboardKey);
  }

  // Initial render
  render();

  // Return cleanup function (optional, for advanced use cases)
  return () => {
    const clickHandler = blurRevealClickRegistry.get(buttonEl);
    if (clickHandler) {
      buttonEl.removeEventListener('click', clickHandler.cleanup);
      blurRevealClickRegistry.delete(buttonEl);
    }
    if (keyboardCleanup) {
      keyboardCleanup();
    }
  };
}

/**
 * Builds a word-by-word blurred fragment from text.
 * @param {string} text - Text to split into word spans
 * @param {Set<string>|string[]} excludeWords - Words to never conceal
 * @returns {DocumentFragment} Fragment with .exp-word spans
 */
function buildWordByWordFragment(text, excludeWords) {
  const fragment = document.createDocumentFragment();
  const words = text.trim().length ? text.trim().split(/\s+/) : [];
  const pronunciationTokenRegex = /^\[\([^\]]+?\)\]/;

  words.forEach((word, i) => {
    if (pronunciationTokenRegex.test(word)) {
      fragment.appendChild(document.createTextNode(word));
    } else {
      const span = document.createElement('span');
      span.classList.add('exp-word');
      span.setAttribute('data-text', word);
      span.setAttribute('data-revealed', '0');
      span.appendChild(renderRevealableText(word, 0, excludeWords));
      fragment.appendChild(span);
    }
    if (i < words.length - 1) {
      fragment.appendChild(document.createTextNode(' '));
    }
  });

  return fragment;
}

/**
 * Builds a word-by-word blurred fragment with precomputed letter totals.
 * @param {string} text - Text to split into word spans
 * @param {Set<string>} excludeSet - Normalized Set of words to never conceal
 * @returns {DocumentFragment} Fragment with .exp-word spans with data-total-letters
 */
function buildWordByWordFragmentWithTotals(text, excludeSet) {
  const fragment = document.createDocumentFragment();
  const words = text.trim().length ? text.trim().split(/\s+/) : [];
  const pronunciationTokenRegex = /^\[\([^\]]+?\)\]/;

  words.forEach((word, i) => {
    if (pronunciationTokenRegex.test(word)) {
      fragment.appendChild(document.createTextNode(word));
    } else {
      const span = document.createElement('span');
      span.classList.add('exp-word');
      span.setAttribute('data-text', word);
      span.setAttribute('data-revealed', '0');
      // Precompute and store total letters
      const totalLetters = countRevealableLetters(word, excludeSet);
      span.setAttribute('data-total-letters', totalLetters.toString());
      span.appendChild(renderRevealableText(word, 0, excludeSet));
      fragment.appendChild(span);
    }
    if (i < words.length - 1) {
      fragment.appendChild(document.createTextNode(' '));
    }
  });

  return fragment;
}

/**
 * Initializes word-by-word blur/reveal functionality.
 * Splits text into words, wraps each word in a .exp-word span,
 * and reveals letters progressively across all words simultaneously.
 * 
 * @param {Object} config - Configuration object
 * @param {HTMLElement|string} config.container - Container element or selector
 * @param {HTMLElement|string} config.button - Button element or selector
 * @param {number} [config.step=1] - Number of letters to reveal per click
 * @param {Set<string>|string[]} [config.excludeWords] - Words to never conceal (case-insensitive)
 * @param {string} [config.excludeWordsFile] - Path to file with exclusion words (one per line)
 * @param {string} [config.keyboardKey='l'] - Keyboard key to trigger button (set to null to disable)
 */
export async function initWordByWordBlur({ container, button, step = 1, excludeWords = null, excludeWordsFile = null, keyboardKey = 'l' } = {}) {
  if (!container || !button) {
    console.warn('initWordByWordBlur: container and button are required');
    return;
  }

  // Resolve elements
  const containerEl = resolveElement(container);
  const buttonEl = resolveElement(button);

  if (!containerEl || !buttonEl) {
    console.warn('initWordByWordBlur: container or button element not found');
    return;
  }

  // Normalize step parameter
  const normalizedStep = Math.max(1, Number(step) || 1);

  // Resolve exclusion words
  const finalExcludeWords = await resolveExcludeWords(excludeWords, excludeWordsFile);
  const excludeSet = normalizeExcludeWords(finalExcludeWords);

  // Check if phrase hiding has already been applied (preserve hidden-phrase spans)
  // Check both the main container and any nested structures
  if (containerEl.querySelectorAll('.hidden-phrase').length > 0 ||
      containerEl.querySelector('.word-by-word-render')?.querySelectorAll('.exp-word').length > 0) {
    return; // Already processed
  }

  // Get original text (preserve {{edit:}} structure)
  // Store in data attribute for Anki edit functionality
  if (!containerEl.dataset.originalText) {
    const textContent = containerEl.textContent.trim();
    containerEl.dataset.originalText = textContent;
  }

  const rawExpr = containerEl.dataset.originalText;

  if (!rawExpr.length) {
    console.warn('initWordByWordBlur: no words found in text');
    return;
  }

  // Check if already initialized (preserve existing word-by-word structure)
  let renderContainer = containerEl.querySelector('.word-by-word-render');
  if (!renderContainer) {
    // Store original HTML for Anki editing
    if (!containerEl.dataset.originalHtml) {
      containerEl.dataset.originalHtml = containerEl.innerHTML;
    }

    // Create wrapper span for rendered content (preserves DOM structure)
    renderContainer = document.createElement('span');
    renderContainer.className = 'word-by-word-render';

    // Remove text nodes but preserve element structure
    const textNodes = [];
    const walker = createTextNodeWalker(containerEl);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentNode;
      if (parent === containerEl || !parent.hasAttribute('contenteditable')) {
        textNodes.push(node);
      }
    }
    textNodes.forEach(n => n.remove());

    // Append render container
    containerEl.appendChild(renderContainer);
  }

  // Build and render word-by-word fragment
  const wordFragment = buildWordByWordFragmentWithTotals(rawExpr, excludeSet);
  renderContainer.replaceChildren(wordFragment);

  // Button click handler - use WeakMap to prevent duplicates
  function handleWordBlurClick() {
    const wordContainer = containerEl.querySelector('.word-by-word-render');
    if (!wordContainer) return;

    wordContainer.querySelectorAll('.exp-word').forEach(span => {
      const fullText = span.getAttribute('data-text') || '';
      let revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
      const totalLetters = parseInt(span.getAttribute('data-total-letters') || '0', 10);

      if (revealed >= totalLetters) return;

      revealed = Math.min(revealed + normalizedStep, totalLetters);
      span.setAttribute('data-revealed', revealed.toString());
      span.replaceChildren(renderRevealableText(fullText, revealed, excludeSet));
    });
  }

  // Clean up existing handler if any
  const existingHandler = wordBlurClickRegistry.get(buttonEl);
  if (existingHandler) {
    buttonEl.removeEventListener('click', existingHandler.cleanup);
  }

  buttonEl.addEventListener('click', handleWordBlurClick);
  wordBlurClickRegistry.set(buttonEl, { cleanup: handleWordBlurClick });

  // Set up keyboard shortcut if enabled
  let keyboardCleanup = null;
  if (keyboardKey) {
    keyboardCleanup = setupKeyboardShortcut(buttonEl, keyboardKey);
  }

  // Return cleanup function (optional, for advanced use cases)
  return () => {
    const clickHandler = wordBlurClickRegistry.get(buttonEl);
    if (clickHandler) {
      buttonEl.removeEventListener('click', clickHandler.cleanup);
      wordBlurClickRegistry.delete(buttonEl);
    }
    if (keyboardCleanup) {
      keyboardCleanup();
    }
  };
}

/**
 * Escapes special regex characters in a string.
 * @param {string} str - String to escape
 * @returns {string} Escaped string safe for use in RegExp
 */
function escapeForRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Initializes phrase hiding functionality for example containers.
 * Wraps specified phrases in example text with .hidden-phrase spans
 * and applies progressive blur/reveal when the hint button is clicked.
 * 
 * @param {Object} config - Configuration object
 * @param {string} config.hideFieldSelector - Selector for element containing phrases to hide (semicolon-separated)
 * @param {string} config.expressionSelector - Selector for expression element (fallback if hideField is empty)
 * @param {string[]} config.exampleSelectors - Array of selectors for example containers
 * @param {HTMLElement|string} config.button - Button element or selector for triggering reveal
 * @param {number} [config.step=1] - Number of letters to reveal per click
 * @param {Set<string>|string[]} [config.excludeWords] - Words to never conceal (case-insensitive)
 * @param {string} [config.excludeWordsFile] - Path to file with exclusion words (one per line)
 * @param {string} [config.keyboardKey='l'] - Keyboard key to trigger button (set to null to disable)
 */
export async function initPhraseHiding({
  hideFieldSelector,
  expressionSelector,
  exampleSelectors,
  button,
  step = 1,
  excludeWords = null,
  excludeWordsFile = null,
  keyboardKey = 'l'
} = {}) {
  if (!hideFieldSelector || !exampleSelectors || !Array.isArray(exampleSelectors) || exampleSelectors.length === 0) {
    console.warn('initPhraseHiding: hideFieldSelector and exampleSelectors are required');
    return;
  }

  const hideFieldEl = resolveElement(hideFieldSelector);
  const expressionEl = expressionSelector ? resolveElement(expressionSelector) : null;
  const buttonEl = resolveElement(button);

  if (!hideFieldEl) {
    console.warn('initPhraseHiding: hideField element not found');
    return;
  }

  // Normalize step parameter
  const normalizedStep = Math.max(1, Number(step) || 1);

  // Resolve exclusion words
  const finalExcludeWords = await resolveExcludeWords(excludeWords, excludeWordsFile);
  const excludeSet = normalizeExcludeWords(finalExcludeWords);

  // Get phrases to hide from hide_1 field
  const toHideRaw = hideFieldEl.textContent.trim() || '';

  // Get expression text as fallback (check for stored original text if container was modified)
  let expressionRaw = '';
  if (expressionEl) {
    expressionRaw = (expressionEl.dataset.originalText || expressionEl.textContent || '').trim();
  }

  // If hide_1 has content, use it; otherwise fall back to expression text
  const sourceRaw = toHideRaw.length > 0 ? toHideRaw : expressionRaw;

  // Build list of unique phrases, sorted by length (longest first) to avoid partial matches
  const allPhrasesToHide = [...new Set(
    sourceRaw
      .split(';')
      .map(item => item.trim())
      .filter(item => item.length > 0)
  )];
  allPhrasesToHide.sort((a, b) => b.length - a.length);

  if (allPhrasesToHide.length === 0) {
    console.warn('initPhraseHiding: no phrases to hide found');
    return;
  }

  // Cache hidden phrase spans to avoid repeated DOM queries
  const hiddenPhraseSpans = [];

  // Wrap phrases in example containers
  exampleSelectors.forEach(selector => {
    const container = resolveElement(selector);
    if (!container) return;

    // Store original HTML if not already stored
    if (!container.dataset.originalHtml) {
      container.dataset.originalHtml = container.innerHTML;
    }

    let html = container.innerHTML;

    // Wrap each phrase with .hidden-phrase span (longest first to avoid partial matches)
    allPhrasesToHide.forEach(phrase => {
      const escaped = escapeForRegex(phrase);
      const regex = new RegExp(`\\b(${escaped})\\b`, 'g');
      html = html.replace(
        regex,
        `<span class="hidden-phrase" data-text="$1" data-revealed="0"></span>`
      );
    });

    container.innerHTML = html;

    // Ensure phrases have word-level spans with precomputed totals
    container.querySelectorAll('.hidden-phrase').forEach(span => {
      const fullText = span.getAttribute('data-text') || '';
      span.replaceChildren(buildWordByWordFragmentWithTotals(fullText, excludeSet));
      // Cache for click handler
      hiddenPhraseSpans.push(span);
    });
  });

  // Add click handler to button if provided
  // Works together with initWordByWordBlur's handler - both fire on same button click
  let keyboardCleanup = null;
  if (buttonEl) {
    // Use WeakMap to prevent duplicate handlers
    function handlePhraseHidingClick() {
      hiddenPhraseSpans.forEach(span => {
        span.querySelectorAll('.exp-word').forEach(wordSpan => {
          const fullText = wordSpan.getAttribute('data-text') || '';
          let revealed = parseInt(wordSpan.getAttribute('data-revealed') || '0', 10);
          const totalLetters = parseInt(wordSpan.getAttribute('data-total-letters') || '0', 10);

          if (revealed >= totalLetters) return;

          revealed = Math.min(revealed + normalizedStep, totalLetters);
          wordSpan.setAttribute('data-revealed', revealed.toString());
          wordSpan.replaceChildren(renderRevealableText(fullText, revealed, excludeSet));
        });
      });
    }

    // Clean up existing handler if any
    const existingHandler = phraseHidingClickRegistry.get(buttonEl);
    if (existingHandler) {
      buttonEl.removeEventListener('click', existingHandler.cleanup);
    }

    buttonEl.addEventListener('click', handlePhraseHidingClick);
    phraseHidingClickRegistry.set(buttonEl, { cleanup: handlePhraseHidingClick });

    // Set up keyboard shortcut if enabled
    if (keyboardKey) {
      keyboardCleanup = setupKeyboardShortcut(buttonEl, keyboardKey);
    }
  }

  // Return cleanup function (optional, for advanced use cases)
  return () => {
    const clickHandler = phraseHidingClickRegistry.get(buttonEl);
    if (clickHandler) {
      buttonEl.removeEventListener('click', clickHandler.cleanup);
      phraseHidingClickRegistry.delete(buttonEl);
    }
    if (keyboardCleanup) {
      keyboardCleanup();
    }
  };
}

