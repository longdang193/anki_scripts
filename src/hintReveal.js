/**
 * @meta
 * name: hintReveal
 * type: utility
 * domain: vocab
 * responsibility:
 *   - Unified hint reveal with show-all and progressive modes
 *   - Extends blurReveal.js logic (DRY principle)
 *   - show-all: Reveal all concealed content instantly
 *   - progressive: Reveal letters in ALL words on each click
 *   - Preserve DOM structure for Anki edit functionality
 * inputs:
 *   - Container elements with text content
 *   - Hide target fields (base, variants, hide_1, etc.)
 *   - Exclude words list
 * outputs:
 *   - Modified DOM with reveal functionality
 * deploymentTarget: collection.media
 * mediaFiles:
 *   - _gv_hintReveal.js
 * tags:
 *   - dom-manipulation
 *   - anki-compatible
 * lifecycle:
 *   status: active
 * dependsOn:
 *   - blurReveal.js (core logic)
 */

// ============================================================================
// IMPORTS FROM blurReveal.js (DRY - reuse existing logic)
// ============================================================================

import {
  loadExcludeWords,
  clearExcludeWordsCache,
  setDefaultExcludeWords,
  renderRevealableText,
  countRevealableLetters
} from "./_blurReveal.js";

import { createTextNodeWalker } from "./_domUtils.js";

// Re-export for external use
export { loadExcludeWords, clearExcludeWordsCache, setDefaultExcludeWords };

// ============================================================================
// CONFIGURATION DEFAULTS
// ============================================================================

const DEFAULT_KEYBOARD_KEY = "l";
const DEFAULT_STEP = 1;
const DEFAULT_EXCLUDE_FILE = "_blur-exclude-words.txt";
const LETTER_OR_NUMBER_RX = /[\p{L}\p{N}]/u;
const TOOLTIP_PLACEHOLDER_RX = /^__HINT_TOOLTIP_(\d+)__$/;
const TOKEN_SPLIT_RX = /__HINT_TOOLTIP_\d+__|\s+|(?:(?!__HINT_TOOLTIP_\d+__)[^\s])+/g;
const VALUE_SPLIT_RX = /[;\n,]/;

function getTextWithLineBreaks(element) {
  const clone = element.cloneNode(true);
  clone.querySelectorAll("br").forEach((lineBreak) => lineBreak.replaceWith("\n"));
  return clone.textContent.trim();
}

function appendTextWithLineBreaks(container, text) {
  text.split("\n").forEach((line, index) => {
    if (index > 0) container.appendChild(document.createElement("br"));
    if (line) container.appendChild(document.createTextNode(line));
  });
}

function isWordBoundaryChar(char) {
  return !char || !LETTER_OR_NUMBER_RX.test(char);
}

function hasWordBoundaries(text, start, end) {
  const previousChar = start > 0 ? text[start - 1] : "";
  const nextChar = end < text.length ? text[end] : "";
  return isWordBoundaryChar(previousChar) && isWordBoundaryChar(nextChar);
}

function rangesOverlap(start, end, ranges) {
  return ranges.some((range) => start < range.end && end > range.start);
}

function findHideRanges(text, hideTokens) {
  if (!text || hideTokens.size === 0) return [];

  const lowerText = text.toLowerCase();
  const sortedTokens = Array.from(hideTokens)
    .map((token) => token.toLowerCase())
    .sort((a, b) => b.length - a.length);
  const ranges = [];

  sortedTokens.forEach((token) => {
    if (!token) return;

    let searchIndex = 0;
    while (searchIndex < lowerText.length) {
      const matchIndex = lowerText.indexOf(token, searchIndex);
      if (matchIndex === -1) break;

      const matchEnd = matchIndex + token.length;
      if (
        hasWordBoundaries(lowerText, matchIndex, matchEnd) &&
        !rangesOverlap(matchIndex, matchEnd, ranges)
      ) {
        ranges.push({ start: matchIndex, end: matchEnd });
      }

      searchIndex = matchIndex + token.length;
    }
  });

  return ranges.sort((a, b) => a.start - b.start);
}

function findOverlappingRange(start, end, ranges, startIndex = 0) {
  let index = startIndex;

  while (index < ranges.length && ranges[index].end <= start) index += 1;

  if (index < ranges.length && ranges[index].start < end) {
    return { index, range: ranges[index] };
  }

  return { index, range: null };
}

export function buildHintRevealTokens(text, hideTokens) {
  const ranges = findHideRanges(text, hideTokens);
  const shouldBlurAll = hideTokens.size === 0;
  const tokens = [];
  const tokenRegex = new RegExp(TOKEN_SPLIT_RX);
  let match;
  let rangeIndex = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    const tokenText = match[0];
    const start = match.index;
    const end = start + tokenText.length;
    const isWhitespace = /^\s+$/.test(tokenText);
    const isTooltip = TOOLTIP_PLACEHOLDER_RX.test(tokenText);
    const hasLetters = /\p{L}/u.test(tokenText);
    const overlap = shouldBlurAll
      ? null
      : findOverlappingRange(start, end, ranges, rangeIndex);

    if (overlap) rangeIndex = overlap.index;

    tokens.push({
      text: tokenText,
      isWhitespace,
      isTooltip,
      shouldConceal:
        !isWhitespace &&
        !isTooltip &&
        hasLetters &&
        (shouldBlurAll || Boolean(overlap?.range))
    });
  }

  return tokens;
}

// ============================================================================
// KEYBOARD SHORTCUT HANDLER
// ============================================================================

const keyShortcutRegistry = new Map();
let keyboardHandlerId = 0;

function setupKeyboardShortcut(callback, key = DEFAULT_KEYBOARD_KEY) {
  if (!callback) return () => {};

  const keyLower = key.toLowerCase();

  // Clean up existing handler for this key if any
  const existingEntry = keyShortcutRegistry.get(keyLower);
  if (existingEntry) {
    existingEntry.cleanup();
  }

  const handlerId = ++keyboardHandlerId;

  let lastTriggerTime = 0;
  const DEBOUNCE_MS = 150;

  const matchesShortcutKey = (event) => {
    const eventKey = String(event.key || "").toLowerCase();
    if (eventKey === keyLower) return true;
    if (!/^\d$/.test(keyLower)) return false;

    const eventCode = String(event.code || "").toLowerCase();
    return eventCode === `digit${keyLower}` || eventCode === `numpad${keyLower}`;
  };

  function keyHandler(e) {
    const registryEntry = keyShortcutRegistry.get(keyLower);
    if (!registryEntry || registryEntry.id !== handlerId) return;

    const target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
      return;
    }

    if (matchesShortcutKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const now = Date.now();
      if (now - lastTriggerTime < DEBOUNCE_MS) return;
      lastTriggerTime = now;

      setTimeout(() => callback(), 0);
    }
  }

  document.addEventListener("keydown", keyHandler, { passive: false, capture: true });

  const cleanup = () => {
    document.removeEventListener("keydown", keyHandler, { passive: false, capture: true });
    const registryEntry = keyShortcutRegistry.get(keyLower);
    if (registryEntry && registryEntry.id === handlerId) {
      keyShortcutRegistry.delete(keyLower);
    }
  };

  keyShortcutRegistry.set(keyLower, { cleanup, id: handlerId });
  return cleanup;
}

// ============================================================================
// SHOW-ALL MODE: Instant reveal of all concealed content
// ============================================================================

function initShowAllMode(containers, hideTokens, keyboardKey) {
  // Track revealed state for sequential reveal
  const revealedContainers = new Set();

  // Always set up keyboard shortcut for instant reveal (even if no tokens)
  let keyboardCleanup = null;
  if (keyboardKey) {
    keyboardCleanup = setupKeyboardShortcut(() => {
      // Sequential reveal: reveal one container at a time
      // Find the first unrevealed container
      let containerToReveal = null;
      for (const container of containers) {
        if (!revealedContainers.has(container)) {
          containerToReveal = container;
          break;
        }
      }

      // If all revealed, reveal all (or reset and start over)
      if (!containerToReveal) {
        // Reset and start from beginning
        revealedContainers.clear();
        containerToReveal = containers[0];
      }

      if (containerToReveal) {
        revealedContainers.add(containerToReveal);
        revealContainer(containerToReveal);
      }
    }, keyboardKey);
  }

  // Helper function to reveal a single container
  function revealContainer(container) {
    // Process container itself if it has .hide_context class
    if (container.classList.contains("hide_context")) {
      container.classList.remove("noun");
      container.style.filter = "none";
      container.style.webkitFilter = "none";
    }

    // Remove CSS blur from .hide_context elements (Card 1 style)
    container.querySelectorAll(".hide_context").forEach((el) => {
      el.classList.remove("noun");
      el.style.filter = "none";
      el.style.webkitFilter = "none";
    });

    // Reveal any JavaScript-concealed chars
    container.querySelectorAll(".concealed-char").forEach((span) => {
      span.textContent = span.dataset.char;
      span.classList.add("revealed-char");
    });

    // Reveal .blurred-rest elements
    container.querySelectorAll(".blurred-rest").forEach((el) => {
      el.classList.remove("blurred-rest");
      el.classList.add("revealed-char");
    });

    // Reveal hint-reveal-render content (progressive mode containers)
    container.querySelectorAll(".hint-reveal-render").forEach((renderEl) => {
      renderEl.querySelectorAll(".concealed-char").forEach((span) => {
        span.textContent = span.dataset.char;
        span.classList.add("revealed-char");
        span.classList.remove("concealed-char");
      });
    });
  }

  // If no hide tokens, rely on CSS blur (Card 1 style) - nothing more to do
  if (hideTokens.size === 0) {
    return () => keyboardCleanup?.();
  }

  // Build regex to match hide tokens
  let wordRegex;
  try {
    wordRegex = new RegExp(
      `(?:^|\\s|[„"'])(${Array.from(hideTokens).join("|")})(?=\\s|[""'\\.,!?\\-]|$)`,
      "gi"
    );
  } catch (e) {
    console.error("hintReveal (show-all): failed to build regex:", e);
    return () => keyboardCleanup?.();
  }

  // Process containers - wrap matching words in concealed spans
  containers.forEach((container) => {
    // Save pronunciation tooltip elements before processing
    // We'll restore them after text manipulation
    const tooltipElements = [];
    container.querySelectorAll(".pronunciation-tooltip").forEach((el, idx) => {
      tooltipElements.push({
        idx: idx,
        html: el.outerHTML,
        text: el.textContent
      });
      // Replace with placeholder that we'll restore later
      el.replaceWith(`__TOOLTIP_PLACEHOLDER_${idx}__`);
    });

    const textNodes = [];
    const walker = createTextNodeWalker(container);
    let node;
    while ((node = walker.nextNode())) {
      // Skip empty text nodes
      if (node.nodeValue && node.nodeValue.trim()) {
        textNodes.push(node);
      }
    }

    textNodes.forEach((textNode) => {
      const text = textNode.nodeValue;
      if (!text || !wordRegex.test(text)) {
        wordRegex.lastIndex = 0;
        return;
      }

      wordRegex.lastIndex = 0;
      const fragment = document.createDocumentFragment();
      let lastIndex = 0;
      let match;

      while ((match = wordRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
          fragment.append(text.slice(lastIndex, match.index));
        }

        const [fullMatch, matchedWord] = match;
        if (fullMatch.length > matchedWord.length) {
          fragment.append(fullMatch[0]);
        }

        // Use blurReveal's renderRevealableText for concealment
        const concealedSpan = document.createElement("span");
        concealedSpan.classList.add("hint-reveal-concealed");
        concealedSpan.appendChild(renderRevealableText(matchedWord, 0, null));
        fragment.append(concealedSpan);

        lastIndex = match.index + fullMatch.length;
      }

      if (lastIndex < text.length) {
        fragment.append(text.slice(lastIndex));
      }

      textNode.parentNode.replaceChild(fragment, textNode);
    });

    // Restore pronunciation tooltip elements
    if (tooltipElements.length > 0) {
      tooltipElements.forEach(({ idx, html }) => {
        const placeholder = `__TOOLTIP_PLACEHOLDER_${idx}__`;
        container.innerHTML = container.innerHTML.replace(placeholder, html);
      });
    }
  });

  // Add delegated click handlers to containers (single listener per container)
  const clickCleanups = [];
  containers.forEach((container) => {
    const clickHandler = (e) => {
      const target = e.target;
      if (target && target.classList.contains("concealed-char")) {
        target.textContent = target.dataset.char;
        target.classList.add("revealed-char");
      }
    };
    container.addEventListener("click", clickHandler);
    clickCleanups.push(() => container.removeEventListener("click", clickHandler));
  });

  // Return combined cleanup function
  return function cleanup() {
    if (keyboardCleanup) keyboardCleanup();
    clickCleanups.forEach((fn) => fn());
  };
}

// ============================================================================
// PROGRESSIVE MODE: Reveal letters in ALL words on each click
// Follows blurReveal.js pattern
// ============================================================================

/**
 * Progressive mode: reveals step letters in EVERY word on each click.
 * Based on blurReveal.js initWordByWordBlur pattern.
 *
 * Example: "ich gehe heute"
 * - Initial:    i__ g___ h____
 * - Click 1:   ic_ ge__ he___
 * - Click 2:   ich geh heu
 */
function initProgressiveMode(
  containers,
  hideTokens,
  excludeSet,
  step,
  initialReveal,
  keyboardKey,
  buttonSelector
) {
  // Normalize step parameter - ensure it's at least 1
  const normalizedStep = Math.max(1, Number(step) || DEFAULT_STEP);

  // Normalize initialReveal - defaults to 0, or use "auto" to start at step
  let startRevealed = 0;
  if (initialReveal === "auto") {
    startRevealed = normalizedStep;
  } else if (typeof initialReveal === "number" && initialReveal >= 0) {
    startRevealed = Math.min(initialReveal, 999); // Cap at reasonable number
  }

  // Track all word spans across all containers
  const allWordSpans = [];

  // Process each container - preserve punctuation and match target ranges.
  containers.forEach((container) => {
    // Replace tooltip elements with inline placeholders so tokenization preserves order.
    const tooltipMap = new Map();
    container.querySelectorAll(".pronunciation-tooltip").forEach((el, index) => {
      const placeholder = `__HINT_TOOLTIP_${index}__`;
      tooltipMap.set(placeholder, el.cloneNode(true));
      el.replaceWith(document.createTextNode(placeholder));
    });

    const text = getTextWithLineBreaks(container);
    if (!text) return;

    // Store original text
    if (!container.dataset.originalText) {
      container.dataset.originalText = text;
    }

    // Create render container
    let renderContainer = container.querySelector(".hint-reveal-render");
    if (!renderContainer) {
      if (!container.dataset.originalHtml) {
        container.dataset.originalHtml = container.innerHTML;
      }

      renderContainer = document.createElement("span");
      renderContainer.className = "hint-reveal-render";
      container.innerHTML = "";
      container.appendChild(renderContainer);
    }

    const tokens = buildHintRevealTokens(text, hideTokens);

    tokens.forEach((token) => {
      if (token.isWhitespace) {
        appendTextWithLineBreaks(renderContainer, token.text);
        return;
      }

      if (token.isTooltip) {
        const tooltipNode = tooltipMap.get(token.text);
        renderContainer.appendChild(
          tooltipNode ? tooltipNode.cloneNode(true) : document.createTextNode(token.text)
        );
        return;
      }

      let shouldConceal = token.shouldConceal;
      if (shouldConceal && excludeSet.has(token.text.toLowerCase())) {
        shouldConceal = false;
      }

      const span = document.createElement("span");
      span.classList.add("exp-word");
      span.dataset.text = token.text;
      span.dataset.revealed = startRevealed.toString();
      span.dataset.shouldConceal = shouldConceal.toString();

      if (shouldConceal) {
        span.appendChild(renderRevealableText(token.text, startRevealed, excludeSet));
      } else {
        span.textContent = token.text;
      }

      renderContainer.appendChild(span);
      allWordSpans.push(span);
    });

  });

  if (allWordSpans.length === 0) return;

  // Delegated click handler - single listener on each container
  // More efficient than per-element listeners
  const clickCleanups = [];
  containers.forEach((container) => {
    const renderContainer = container.querySelector(".hint-reveal-render");
    if (renderContainer) {
      const clickHandler = (e) => {
        const target = e.target;
        if (target.classList.contains("concealed-char")) {
          target.textContent = target.dataset.char;
          target.classList.add("revealed-char");
          target.classList.remove("concealed-char");
        }
      };
      renderContainer.addEventListener("click", clickHandler);
      clickCleanups.push(() => renderContainer.removeEventListener("click", clickHandler));
    }
  });

  // Button handler - reveal step letters in EACH word
  // Cache button element once to avoid repeated DOM queries
  const cachedButton = buttonSelector ? document.querySelector(buttonSelector) : null;

  if (cachedButton) {
    const buttonHandler = () => {
      revealAllWords(normalizedStep);
    };
    cachedButton.addEventListener("click", buttonHandler);
    clickCleanups.push(() => cachedButton.removeEventListener("click", buttonHandler));
  }

  // Keyboard handler - advance one step in progressive mode
  let keyboardCleanup = null;
  if (keyboardKey) {
    keyboardCleanup = setupKeyboardShortcut(
      () => {
        // Advance by one step (same as button click)
        revealAllWords(normalizedStep);
      },
      keyboardKey
    );
  }

  // Reveal function - reveals step letters in ALL concealed words
  function revealAllWords(additionalStep) {
    let anyRemaining = false;

    allWordSpans.forEach((span) => {
      const shouldConceal = span.dataset.shouldConceal === "true";
      if (!shouldConceal) return;

      const text = span.dataset.text || "";
      const total = countRevealableLetters(text, excludeSet);
      let revealed = parseInt(span.dataset.revealed || "0", 10);

      if (revealed < total) {
        revealed = Math.min(revealed + additionalStep, total);
        span.dataset.revealed = revealed.toString();
        span.replaceChildren();
        span.appendChild(renderRevealableText(text, revealed, excludeSet));
      }

      if (revealed < total) anyRemaining = true;
    });

    // Update cached button state
    if (cachedButton) {
      cachedButton.disabled = !anyRemaining;
    }
  }

  // Return combined cleanup function
  return function cleanup() {
    if (keyboardCleanup) keyboardCleanup();
    clickCleanups.forEach((fn) => fn());
  };
}

// ============================================================================
// MAIN API: initHintReveal
// ============================================================================

export async function initHintReveal({
  content,
  hideTargets = [],
  excludeWords = null,
  mode = "show-all",
  step = DEFAULT_STEP,
  initialReveal = 0,
  keyboardKey = DEFAULT_KEYBOARD_KEY,
  button,
}) {
  if (!content) {
    console.warn("initHintReveal: content is required");
    return;
  }

  const containers = Array.isArray(content)
    ? content.flatMap((s) => Array.from(document.querySelectorAll(s))).filter(Boolean)
    : Array.from(document.querySelectorAll(content)).filter(Boolean);

  if (containers.length === 0) {
    console.warn("initHintReveal: no container elements found");
    return;
  }

  // Card templates do not await this async initializer. Queue progressive-mode
  // key presses so a slow media-file fetch cannot drop the first shortcut.
  const pendingKeyboardPresses = { count: 0 };
  const cachedButton = button ? document.querySelector(button) : null;
  const earlyKeyboardCleanup =
    mode !== "show-all" && cachedButton && keyboardKey
      ? setupKeyboardShortcut(() => {
          pendingKeyboardPresses.count += 1;
        }, keyboardKey)
      : null;

  // Get hide targets from the canonical cache, with listening's dedicated owner as fallback.
  const dataCache = document.querySelector("#gv-data-cache");
  const hideData = document.querySelector("#toHideData");
  const readValue = (key) =>
    dataCache?.querySelector(`[data-key="${key}"]`)?.textContent.trim() ||
    (key === "hide_1" ? hideData?.textContent.trim() || "" : "");

  const hideTokens = new Set();
  hideTargets.forEach(({ field, optional }) => {
    const value = readValue(field);
    if (value) {
      value.split(VALUE_SPLIT_RX).forEach((v) => {
        const trimmed = v.trim();
        if (trimmed) hideTokens.add(trimmed.toLowerCase());
      });
    } else if (!optional) {
      console.warn(`initHintReveal: required field "${field}" not found`);
    }
  });

  // Route to appropriate mode and return combined cleanup
  if (mode === "show-all") {
    return initShowAllMode(containers, hideTokens, keyboardKey);
  }

  // Load exclusion words (reuse from blurReveal.js)
  let finalExcludeWords = excludeWords;
  if (!finalExcludeWords) {
    finalExcludeWords = await loadExcludeWords(DEFAULT_EXCLUDE_FILE, true);
  } else if (finalExcludeWords.source === "file") {
    finalExcludeWords = await loadExcludeWords(
      finalExcludeWords.filePath || DEFAULT_EXCLUDE_FILE,
      true
    );
  }

  const excludeSet = finalExcludeWords
    ? new Set(
        Array.isArray(finalExcludeWords)
          ? finalExcludeWords.map((w) => w.toLowerCase())
          : Array.from(finalExcludeWords).map((w) => w.toLowerCase())
      )
    : new Set();

  // Progressive mode (default)
  const cleanup = initProgressiveMode(containers, hideTokens, excludeSet, step, initialReveal, keyboardKey, button);

  if (cachedButton) {
    for (let index = 0; index < pendingKeyboardPresses.count; index++) {
      cachedButton.click();
    }
  }
  earlyKeyboardCleanup?.();

  // Return cleanup function for external callers
  return cleanup;
}
