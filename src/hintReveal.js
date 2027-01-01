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
const SINGLE_LEXICAL_WORD_RX = /^\p{L}[\p{L}\p{M}]*$/u;
// Dictionary sense suffixes such as Bitte (a) or in (1). Only recognize
// this narrow convention when a separate base/variant confirms the word.
// A real parenthesized expression (e.g. Plan (B)) stays ordinary text.
const ANNOTATED_SINGLE_WORD_RX = /^\s*(\p{L}[\p{L}\p{M}]*)[^\S\r\n]+\(([a-z]|[0-9]+)\)\s*$/u;

function annotatedSingleTarget(primary, hideTokens) {
  const match = typeof primary === "string" && ANNOTATED_SINGLE_WORD_RX.exec(primary);
  if (!match || !hideTokens.has(match[1].toLowerCase())) return null;
  return { word: match[1].toLowerCase(), marker: match[2] };
}

function senseMarkerStart(text, target) {
  // Tooltip placeholders are not lexical content. Preserve UTF-16 offsets
  // while checking whether the dedicated answer matches this exact target.
  const rendered = text.replace(/__HINT_TOOLTIP_\d+__/g, value => " ".repeat(value.length));
  const match = ANNOTATED_SINGLE_WORD_RX.exec(rendered);
  return match && match[1].toLowerCase() === target.word && match[2] === target.marker
    ? rendered.lastIndexOf("(") : -1;
}

const BLOCK_BOUNDARY_TAGS = new Set([
  "address", "article", "aside", "blockquote", "caption", "dd", "details", "dialog",
  "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1",
  "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol",
  "p", "pre", "section", "summary", "table", "tbody", "td", "tfoot", "th", "thead",
  "tr", "ul"
]);

function collectProgressiveText(container) {
  const textSegments = [];
  const tooltips = [];
  const wordBoundaryOffsets = new Set();
  const pronunciationBoundaryOffsets = new Set();
  let text = "";
  let tooltipIndex = 0;

  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue || "";
      const start = text.length;
      text += value;
      if (value) textSegments.push({ node, start, end: text.length });
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tagName = node.tagName.toLowerCase();
    if (["style", "script", "template"].includes(tagName)) {
      text += "\n";
      return;
    }
    if (node.classList.contains("pronunciation-tooltip")) {
      const token = `__HINT_TOOLTIP_${tooltipIndex++}__`;
      const start = text.length;
      text += token;
      tooltips.push({ node, start, end: text.length });
      return;
    }
    if (tagName === "br") {
      text += "\n";
      return;
    }

    const hasBlockBoundary = BLOCK_BOUNDARY_TAGS.has(tagName);
    const hasPronunciationBoundary = node.hasAttribute("data-pronunciation-field");
    if (hasBlockBoundary) wordBoundaryOffsets.add(text.length);
    if (hasPronunciationBoundary) pronunciationBoundaryOffsets.add(text.length);
    Array.from(node.childNodes).forEach(visit);
    if (hasBlockBoundary) wordBoundaryOffsets.add(text.length);
    if (hasPronunciationBoundary) pronunciationBoundaryOffsets.add(text.length);
  }

  Array.from(container.childNodes).forEach(visit);
  return { text, textSegments, wordBoundaryOffsets, pronunciationBoundaryOffsets, tooltips };
}

// Only whitespace within one flow of text can separate two masked words.
// A block boundary can fall in the middle of a whitespace token.
function hasInlineWordGap(start, separator, wordBoundaryOffsets) {
  if (!separator?.isWhitespace || /[\r\n]/.test(separator.text)) return false;
  const end = start + separator.text.length;
  for (let offset = start; offset <= end; offset++) {
    if (wordBoundaryOffsets.has(offset)) return false;
  }
  return true;
}

function isWordBoundaryChar(char) {
  return !char || !LETTER_OR_NUMBER_RX.test(char);
}

function hasWordBoundaries(text, start, end, wordBoundaryOffsets) {
  const previousChar = start > 0 ? text[start - 1] : "";
  const nextChar = end < text.length ? text[end] : "";
  return (
    (wordBoundaryOffsets.has(start) || isWordBoundaryChar(previousChar)) &&
    (wordBoundaryOffsets.has(end) || isWordBoundaryChar(nextChar))
  );
}

// Match coordinates are UTF-16 offsets. Check only the proposed span,
// rather than rescanning every previously accepted match on long passages.
function rangesOverlap(start, end, occupied) {
  if (!occupied) return false;
  for (let offset = start; offset < end; offset++) {
    if (occupied[offset]) return true;
  }
  return false;
}

function findHideRanges(text, hideTokens, wordBoundaryOffsets = new Set()) {
  if (!text || hideTokens.size === 0) return [];

  const lowerText = text.toLowerCase();
  const sortedTokens = Array.from(hideTokens)
    .map((token) => token.toLowerCase())
    .sort((a, b) => b.length - a.length);
  const ranges = [];
  let occupied;

  sortedTokens.forEach((token) => {
    if (!token) return;

    let searchIndex = 0;
    while (searchIndex < lowerText.length) {
      const matchIndex = lowerText.indexOf(token, searchIndex);
      if (matchIndex === -1) break;

      const matchEnd = matchIndex + token.length;
      if (
        hasWordBoundaries(lowerText, matchIndex, matchEnd, wordBoundaryOffsets) &&
        !rangesOverlap(matchIndex, matchEnd, occupied)
      ) {
        occupied ??= new Uint8Array(lowerText.length);
        occupied.fill(1, matchIndex, matchEnd);
        ranges.push({ start: matchIndex, end: matchEnd });
      }

      searchIndex = matchIndex + token.length;
    }
  });

  return ranges.sort((a, b) => a.start - b.start);
}

// Text segments and accepted match ranges are ordered and non-overlapping.
function firstEndingAfter(entries, offset) {
  let lo = 0, hi = entries.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (entries[mid].end <= offset) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function findOverlappingRange(start, end, ranges, startIndex = 0) {
  let index = startIndex;

  while (index < ranges.length && ranges[index].end <= start) index += 1;

  if (index < ranges.length && ranges[index].start < end) {
    return { index, range: ranges[index] };
  }

  return { index, range: null };
}

export function buildHintRevealTokens(text, hideTokens, wordBoundaryOffsets = new Set()) {
  const ranges = findHideRanges(text, hideTokens, wordBoundaryOffsets);
  const shouldBlurAll = hideTokens.size === 0;
  const tokens = [];
  const tokenRegex = new RegExp(TOKEN_SPLIT_RX);
  let match;
  let rangeIndex = 0;
  // Boundaries are shared by all tokens and visited monotonically.
  const sortedBoundaries = Array.from(wordBoundaryOffsets).sort((a, b) => a - b);
  let boundaryIndex = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    const tokenText = match[0];
    const start = match.index;
    const end = start + tokenText.length;
    const isWhitespace = /^\s+$/.test(tokenText);
    const isTooltip = TOOLTIP_PLACEHOLDER_RX.test(tokenText);
    while (boundaryIndex < sortedBoundaries.length && sortedBoundaries[boundaryIndex] <= start) {
      boundaryIndex += 1;
    }
    const splitOffsets = [];
    while (boundaryIndex < sortedBoundaries.length && sortedBoundaries[boundaryIndex] < end) {
      if (!isWhitespace && !isTooltip) splitOffsets.push(sortedBoundaries[boundaryIndex]);
      boundaryIndex += 1;
    }
    const boundaries = [start, ...splitOffsets, end];

    for (let index = 0; index < boundaries.length - 1; index += 1) {
      const pieceStart = boundaries[index];
      const pieceEnd = boundaries[index + 1];
      const pieceText = text.slice(pieceStart, pieceEnd);
      const overlap = shouldBlurAll
        ? null
        : findOverlappingRange(pieceStart, pieceEnd, ranges, rangeIndex);
      if (overlap) rangeIndex = overlap.index;

      tokens.push({
        text: pieceText,
        isWhitespace,
        isTooltip,
        shouldConceal:
          !isWhitespace &&
          !isTooltip &&
          /\p{L}/u.test(pieceText) &&
          (shouldBlurAll || Boolean(overlap?.range))
      });
    }
  }

  return tokens;
}

// ============================================================================
// PRONUNCIATION VISIBILITY
// ============================================================================

const PRONUNCIATION_READY = "data-gv-pronunciation-ready";
const MASKED_PRONUNCIATION_SOURCE = ".blurred-rest, .blurred, .concealed-char:not(.revealed-char)";
const HIDDEN_PRONUNCIATION_SOURCE = "[hidden], [aria-hidden=true], [inert], .gv-hidden, .tf-matching-hidden, .cloze-anything-unit--hidden";
const PRONUNCIATION_WORD = /^[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*$/u;
const PRONUNCIATION_WORD_CHAR = /^[\p{L}\p{M}\p{N}]/u;

// The annotation syntax describes the word immediately before it. If that
// word ends a matched multi-word hide target, all words of that occurrence
// must be visible. Never guess across markup blocks, punctuation, or a marker
// embedded in a word. An ambiguous annotation keeps the field-wide CSS guard.
function pronunciationScope(tooltip, { text, wordBoundaryOffsets, pronunciationBoundaryOffsets }, ranges) {
  const isBoundary = offset => wordBoundaryOffsets.has(offset) || pronunciationBoundaryOffsets.has(offset);
  let end = tooltip.start;
  while (end > 0 && /[^\S\r\n]/u.test(text[end - 1])) end--;
  let wordStart = end;
  while (wordStart > 0 && !isBoundary(wordStart) && !/\s/u.test(text[wordStart - 1])) wordStart--;
  // Match just the nearest token, not an unbounded suffix regex over the field.
  if (!PRONUNCIATION_WORD.test(text.slice(wordStart, end)) ||
      PRONUNCIATION_WORD_CHAR.test(text.slice(tooltip.end))) return null;

  const candidateRange = ranges[firstEndingAfter(ranges, wordStart)];
  const matchedRange = candidateRange?.start < end ? candidateRange : undefined;
  if (matchedRange && (matchedRange.start > wordStart || matchedRange.end !== end)) return null;
  const start = matchedRange?.start ?? wordStart;
  for (let offset = start + 1; offset <= tooltip.start; offset++) {
    if (isBoundary(offset)) return null;
  }
  if (/[\r\n]/.test(text.slice(start, tooltip.start))) return null;

  const pronunciation = tooltip.node.querySelector(".tooltiptext")?.textContent.trim();
  if (!pronunciation) return null;
  const pronunciationWords = pronunciation.split(/\s+/).length;
  // Multi-word phonetics without a complete, matching hide phrase are
  // ambiguous; do not expose them just because the nearest word is visible.
  if (pronunciationWords > 1 && (!matchedRange ||
      text.slice(start, end).split(/\s+/).length !== pronunciationWords)) return null;
  return { start, end };
}

// A hidden source is not proof of a visibly revealed word. Check this only
// inside the field so a temporarily staged adaptive reviewer root can still
// initialize without a delayed second pass. No geometry measurement is needed.
function hasHiddenPronunciationSource(piece, container, hiddenStyles) {
  const element = piece.nodeType === Node.TEXT_NODE ? piece.parentElement : piece;
  for (let node = element; node && container.contains(node); node = node.parentElement) {
    let hidden = hiddenStyles.get(node);
    if (hidden === undefined) {
      hidden = node.matches(HIDDEN_PRONUNCIATION_SOURCE);
      if (!hidden) {
        const style = node.ownerDocument.defaultView.getComputedStyle(node);
        hidden = style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" ||
          Number.parseFloat(style.opacity) === 0 || style.contentVisibility === "hidden";
      }
      hiddenStyles.set(node, hidden);
    }
    if (hidden) return true;
  }
  return false;
}

// Build associations only for fields with pronunciation markup. The renderer
// leaves each word/phrase wrapper in place when replacing its letters, so
// later hints need only inspect those associated wrappers, not the field.
function initPronunciationScope(container, hideTokens) {
  if (!container.matches("[data-gv-pronunciation-conceal]") ||
      !container.querySelector(".pronunciation-tooltip")) return null;
  const collected = collectProgressiveText(container);
  const { text, textSegments, tooltips } = collected;
  for (const { node } of tooltips) node.removeAttribute(PRONUNCIATION_READY);
  // Target matching uses lowercase offsets. Avoid granting an exemption if
  // Unicode case expansion prevents those offsets from mapping to the DOM.
  if (text.toLowerCase().length !== text.length) return null;
  const ranges = findHideRanges(text, hideTokens, collected.wordBoundaryOffsets);
  const associations = [];
  for (const tooltip of tooltips) {
    const scope = pronunciationScope(tooltip, collected, ranges);
    if (!scope) continue;
    const pieces = new Set();
    for (let index = firstEndingAfter(textSegments, scope.start); index < textSegments.length; index++) {
      const segment = textSegments[index];
      if (segment.start >= scope.end) break;
      const wrapper = segment.node.parentElement?.closest(".exp-word, .hint-reveal-concealed");
      pieces.add(wrapper && container.contains(wrapper) ? wrapper : segment.node);
    }
    if (pieces.size) associations.push({ node: tooltip.node, pieces: Array.from(pieces) });
  }
  if (!associations.length) return null;

  function update() {
    // Read a common ancestor's visibility once in this pass. Commit tooltip
    // attributes only after the reads, avoiding repeated style invalidation.
    // Never retain visibility across hints: themes and authored CSS can change.
    const hiddenStyles = new WeakMap();
    const visibility = associations.map(({ node, pieces }) =>
      container.contains(node) && pieces.every(piece => {
        if (!container.contains(piece)) return false;
        const masked = piece.nodeType === Node.TEXT_NODE
          ? piece.parentElement?.closest(MASKED_PRONUNCIATION_SOURCE)
          : piece.closest(MASKED_PRONUNCIATION_SOURCE) || piece.querySelector(MASKED_PRONUNCIATION_SOURCE);
        // Only associated, already-unmasked source pieces need a style check.
        return !masked && !hasHiddenPronunciationSource(piece, container, hiddenStyles);
      }));
    associations.forEach(({ node }, index) => node.toggleAttribute(PRONUNCIATION_READY, visibility[index]));
  }
  update();
  return {
    update,
    clear() {
      for (const { node } of associations) node.removeAttribute(PRONUNCIATION_READY);
    }
  };
}

// ============================================================================
// KEYBOARD SHORTCUT HANDLER
// ============================================================================

const keyShortcutRegistry = new Map();
// Weak ownership prevents an earlier async initializer from re-wrapping a live
// field after another initialization has already installed its renderer.
const initializationOwners = new WeakMap();
let keyboardHandlerId = 0;

function setupKeyboardShortcut(callback, key = DEFAULT_KEYBOARD_KEY, isActive = () => true) {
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
    if (!registryEntry || registryEntry.id !== handlerId || !isActive(e)) return;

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

      setTimeout(() => {
        // The owner can change or be cleaned up before this queued event runs.
        if (keyShortcutRegistry.get(keyLower)?.id === handlerId && isActive(e)) callback();
      }, 0);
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

// Opt-in for another progressive renderer sharing the WORD shortcut. It takes
// ownership from the preceding card and only consumes keys while its button is live.
export function bindHintRevealShortcut(callback, key, isActive) {
  return setupKeyboardShortcut(callback, key, isActive);
}

// ============================================================================
// SHOW-ALL MODE: Instant reveal of all concealed content
// ============================================================================

function initShowAllMode(containers, hideTokens, keyboardKey, isCurrent) {
  // Track revealed state for sequential reveal
  const revealedContainers = new Set();
  const pronunciationScopes = new Map();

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
    }, keyboardKey, isCurrent);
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
    pronunciationScopes.get(container)?.update();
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
    // Treat pronunciation tooltips as atomic, leaving their existing elements,
    // input state and event listeners intact. Never serialize the whole field.
    const textNodes = [];
    const walker = createTextNodeWalker(container, (node) =>
      node.parentElement?.closest(".pronunciation-tooltip")
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    );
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
        // Separators inside a multi-word target belong to the renderer;
        // mark the outer wrapper only when actual following text is separated.
        if (/^[^\S\r\n]+\S/u.test(text.slice(match.index + fullMatch.length))) {
          concealedSpan.dataset.dotGapAfter = "";
        }
        concealedSpan.appendChild(renderRevealableText(matchedWord, 0, null, true));
        fragment.append(concealedSpan);

        lastIndex = match.index + fullMatch.length;
      }

      if (lastIndex < text.length) {
        fragment.append(text.slice(lastIndex));
      }

      textNode.parentNode.replaceChild(fragment, textNode);
    });
    const scope = initPronunciationScope(container, hideTokens);
    if (scope) pronunciationScopes.set(container, scope);
  });

  // Add delegated click handlers to containers (single listener per container)
  const clickCleanups = [];
  containers.forEach((container) => {
    const clickHandler = (e) => {
      const target = e.target;
      if (target && target.classList.contains("concealed-char")) {
        target.textContent = target.dataset.char;
        target.classList.add("revealed-char");
        pronunciationScopes.get(container)?.update();
      }
    };
    container.addEventListener("click", clickHandler);
    clickCleanups.push(() => container.removeEventListener("click", clickHandler));
  });

  // Return combined cleanup function
  return function cleanup() {
    if (keyboardCleanup) keyboardCleanup();
    clickCleanups.forEach((fn) => fn());
    pronunciationScopes.forEach(scope => scope.clear());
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
  cachedButton,
  singleWordOverrides,
  annotatedTarget,
  isCurrent
) {
  const noExclusions = new Set();
  const namedWordExclusions = singleWordOverrides.size ? new Set(excludeSet) : excludeSet;
  for (const word of singleWordOverrides) namedWordExclusions.delete(word);
  const normalizedStep = Math.max(1, Number(step) || DEFAULT_STEP);
  let startRevealed = 0;
  if (initialReveal === 'auto') {
    startRevealed = normalizedStep;
  } else if (typeof initialReveal === 'number' && initialReveal >= 0) {
    startRevealed = Math.min(initialReveal, 999);
  }

  const allWordGroups = [];
  const pronunciationScopes = new Map();
  let nextGroupId = 0;

  containers.forEach((container) => {
    const { text, textSegments, wordBoundaryOffsets } = collectProgressiveText(container);
    if (!text) return;

    if (!container.dataset.originalText) container.dataset.originalText = text;
    // Every lexical word in a dedicated answer field is a target, but
    // phrase-internal exclusions still apply. A single explicit answer must
    // remain testable even if excluded. Count rendered words, not HTML or
    // pronunciation annotations, so formatting does not change this policy.
    const concealAll = container.hasAttribute("data-hint-conceal-all");
    const tokens = buildHintRevealTokens(text, concealAll ? noExclusions : hideTokens, wordBoundaryOffsets);
    const markerStart = concealAll && annotatedTarget ? senseMarkerStart(text, annotatedTarget) : -1;
    const singleAnswerWord = concealAll && (markerStart >= 0 || tokens.reduce((count, token) =>
      count + (token.shouldConceal ? (token.text.match(/\p{L}[\p{L}\p{M}]*/gu) || []).length : 0), 0) === 1);
    const editsByTextNode = new Map();
    let streamOffset = 0;
    let segmentIndex = 0;

    tokens.forEach((token, tokenIndex) => {
      const tokenStart = streamOffset;
      const tokenEnd = tokenStart + token.text.length;
      streamOffset = tokenEnd;
      if (token.isWhitespace || token.isTooltip) return;

      // A rich-text split can turn a named single word (e.g. dass) into
      // an independently excluded fragment (das). Count and render that
      // same logical word without exclusions, not the surrounding context.
      const lexicalParts = token.shouldConceal && singleWordOverrides.size
        ? token.text.match(/\p{L}[\p{L}\p{M}]*/gu) : null;
      const namedWord = lexicalParts?.some(part => singleWordOverrides.has(part.toLowerCase()));
      const groupExcludeSet = concealAll ? (singleAnswerWord ? noExclusions : excludeSet) : namedWord
        ? lexicalParts.length === 1 ? noExclusions : namedWordExclusions
        : excludeSet;
      const group = {
        id: ++nextGroupId,
        text: token.text,
        revealed: startRevealed,
        shouldConceal: token.shouldConceal && (markerStart < 0 || tokenStart < markerStart) &&
          !groupExcludeSet.has(token.text.toLowerCase()),
        excludeSet: groupExcludeSet,
        // A formatting split is not a word boundary. Real whitespace and
        // subsequent content must follow this token in the same text run.
        dotGapAfter: Boolean(tokens[tokenIndex + 2] && !tokens[tokenIndex + 2].isTooltip &&
          hasInlineWordGap(tokenEnd, tokens[tokenIndex + 1], wordBoundaryOffsets)),
        pieces: []
      };
      let hasTextPiece = false;

      while (segmentIndex < textSegments.length && textSegments[segmentIndex].end <= tokenStart) {
        segmentIndex += 1;
      }

      for (let index = segmentIndex; index < textSegments.length; index += 1) {
        const textSegment = textSegments[index];
        if (textSegment.start >= tokenEnd) break;

        const overlapStart = Math.max(tokenStart, textSegment.start);
        const overlapEnd = Math.min(tokenEnd, textSegment.end);
        if (overlapStart >= overlapEnd) continue;

        const localStart = overlapStart - textSegment.start;
        const localEnd = overlapEnd - textSegment.start;
        const pieceText = textSegment.node.nodeValue.slice(localStart, localEnd);
        const revealOffset = countRevealableLetters(
          token.text.slice(0, overlapStart - tokenStart),
          groupExcludeSet
        );
        const edit = {
          start: localStart,
          end: localEnd,
          text: pieceText,
          revealOffset,
          group,
          dotGapAfter: group.dotGapAfter && overlapEnd === tokenEnd
        };
        const nodeEdits = editsByTextNode.get(textSegment.node) || [];
        nodeEdits.push(edit);
        editsByTextNode.set(textSegment.node, nodeEdits);
        hasTextPiece = true;
      }

      if (hasTextPiece) {
        group.total = group.shouldConceal ? countRevealableLetters(group.text, group.excludeSet) : 0;
        allWordGroups.push(group);
      }
    });

    editsByTextNode.forEach((edits, textNode) => {
      edits.sort((a, b) => a.start - b.start);
      const sourceText = textNode.nodeValue || '';
      const fragment = document.createDocumentFragment();
      let cursor = 0;

      edits.forEach((edit) => {
        if (edit.start > cursor) {
          fragment.appendChild(document.createTextNode(sourceText.slice(cursor, edit.start)));
        }

        const span = document.createElement('span');
        span.classList.add('exp-word');
        span.dataset.text = edit.group.text;
        span.dataset.hintToken = String(edit.group.id);
        span.dataset.segmentText = edit.text;
        span.dataset.revealed = String(startRevealed);
        span.dataset.shouldConceal = String(edit.group.shouldConceal);
        if (edit.group.shouldConceal && edit.dotGapAfter) {
          span.dataset.dotGapAfter = "";
        }

        let total = 0;
        if (edit.group.shouldConceal) {
          const wholeGroup = edit.text === edit.group.text && edit.revealOffset === 0;
          total = wholeGroup ? edit.group.total : countRevealableLetters(edit.text, edit.group.excludeSet);
        }
        const rendered = Math.min(total, Math.max(0, startRevealed - edit.revealOffset));
        if (edit.group.shouldConceal) {
          span.appendChild(renderRevealableText(edit.text, rendered, edit.group.excludeSet));
        } else {
          span.textContent = edit.text;
        }

        edit.group.pieces.push({ span, text: edit.text, revealOffset: edit.revealOffset, total, rendered });
        fragment.appendChild(span);
        cursor = edit.end;
      });

      if (cursor < sourceText.length) {
        fragment.appendChild(document.createTextNode(sourceText.slice(cursor)));
      }

      textNode.parentNode.replaceChild(fragment, textNode);
    });
    if (concealAll) container.setAttribute("data-hint-ready", "");
  });

  if (allWordGroups.length === 0) return;

  containers.forEach(container => {
    const scope = initPronunciationScope(container, hideTokens);
    if (scope) pronunciationScopes.set(container, scope);
  });

  // Preserve the established behavior of resetting a manually revealed
  // character on a later global step, even if its piece's prefix is unchanged.
  const dirtyPieces = new WeakSet();
  const clickCleanups = [];
  containers.forEach((container) => {
    const clickHandler = (event) => {
      const target = event.target;
      const concealedChar = target?.closest?.('.concealed-char, .blurred-rest');
      if (!concealedChar || !container.contains(concealedChar)) return;

      const containingLink = concealedChar.closest('a');
      if (containingLink) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (concealedChar.classList.contains('concealed-char')) {
        concealedChar.textContent = concealedChar.dataset.char;
        concealedChar.classList.remove('concealed-char');
      } else {
        concealedChar.classList.remove('blurred-rest');
      }
      concealedChar.classList.add('revealed-char');
      const piece = concealedChar.closest('.exp-word');
      if (piece) dirtyPieces.add(piece);
      pronunciationScopes.get(container)?.update();
    };
    container.addEventListener('click', clickHandler);
    clickCleanups.push(() => container.removeEventListener('click', clickHandler));
  });

  if (cachedButton) {
    const buttonHandler = () => revealAllWords(normalizedStep);
    cachedButton.addEventListener("click", buttonHandler);
    clickCleanups.push(() => cachedButton.removeEventListener("click", buttonHandler));
  }

  let keyboardCleanup = null;
  if (keyboardKey) {
    keyboardCleanup = setupKeyboardShortcut(
      () => revealAllWords(normalizedStep),
      keyboardKey,
      isCurrent
    );
  }

  function revealAllWords(additionalStep) {
    if (!isCurrent()) return;
    let anyRemaining = false;

    allWordGroups.forEach((group) => {
      if (!group.shouldConceal) return;

      const previous = group.revealed;
      group.revealed = Math.min(previous + additionalStep, group.total);
      group.pieces.forEach((piece) => {
        const revealForPiece = Math.min(piece.total, Math.max(0, group.revealed - piece.revealOffset));
        if (previous !== group.revealed) piece.span.dataset.revealed = String(group.revealed);
        // Completed words and inline pieces whose visible prefix has not
        // advanced need no new child nodes or renderer work.
        if (piece.rendered === revealForPiece && !dirtyPieces.has(piece.span)) return;
        piece.span.replaceChildren(renderRevealableText(piece.text, revealForPiece, group.excludeSet));
        piece.rendered = revealForPiece;
        dirtyPieces.delete(piece.span);
      });

      if (group.revealed < group.total) anyRemaining = true;
    });

    if (cachedButton) cachedButton.disabled = !anyRemaining;
    pronunciationScopes.forEach(scope => scope.update());
  }

  return function cleanup() {
    keyboardCleanup?.();
    clickCleanups.forEach((cleanup) => cleanup());
    pronunciationScopes.forEach(scope => scope.clear());
  };
}

// ============================================================================
// MAIN API: initHintReveal
// ============================================================================

export async function initHintReveal({
  content,
  hideTargets = [],
  hideTargetValues = null,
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

  const containers = [...new Set(Array.isArray(content)
    ? content.flatMap((s) => Array.from(document.querySelectorAll(s)))
    : Array.from(document.querySelectorAll(content)))];

  if (containers.length === 0) {
    console.warn("initHintReveal: no container elements found");
    return;
  }
  const owner = {};
  for (const container of containers) initializationOwners.set(container, owner);
  // Reinitialization may switch reveal modes or wait for media. Remove any
  // previous opt-ins before the new renderer can establish associations.
  for (const container of containers) {
    if (container.matches("[data-gv-pronunciation-conceal]")) {
      container.querySelectorAll(`[${PRONUNCIATION_READY}]`).forEach(node => node.removeAttribute(PRONUNCIATION_READY));
    }
  }

  // Card templates do not await this async initializer. Queue progressive-mode
  // key presses so a slow media-file fetch cannot drop the first shortcut.
  const pendingKeyboardPresses = { count: 0 };
  const cachedButton = button ? document.querySelector(button) : null;
  const isCurrent = () => containers.every(node => node.isConnected && initializationOwners.get(node) === owner) &&
    (!cachedButton || (cachedButton.isConnected && document.querySelector(button) === cachedButton));
  const earlyKeyboardCleanup =
    mode !== "show-all" && cachedButton && keyboardKey
      ? setupKeyboardShortcut(() => {
          pendingKeyboardPresses.count += 1;
        }, keyboardKey, isCurrent)
      : null;

  // Get hide targets from the canonical cache, with listening's dedicated owner as fallback.
  const dataCache = document.querySelector("#gv-data-cache");
  const hideData = document.querySelector("#toHideData");
  const readValue = (key) =>
    dataCache?.querySelector(`[data-key="${key}"]`)?.textContent.trim() ||
    (key === "hide_1" ? hideData?.textContent.trim() || "" : "");

  const hideTokens = new Set();
  const addHideTargetValue = (value) => {
    if (typeof value !== "string") return;
    value.split(VALUE_SPLIT_RX).forEach((part) => {
      const trimmed = part.trim();
      if (trimmed) hideTokens.add(trimmed.toLowerCase());
    });
  };

  const hasExplicitTargets = Array.isArray(hideTargetValues);
  if (hasExplicitTargets) {
    hideTargetValues.forEach(addHideTargetValue);
  } else {
    hideTargets.forEach(({ field, optional }) => {
      const value = readValue(field);
      if (value) {
        addHideTargetValue(value);
      } else if (!optional) {
        console.warn(`initHintReveal: required field "${field}" not found`);
      }
    });
  }

  // Route to appropriate mode and return combined cleanup
  if (mode === "show-all") {
    return initShowAllMode(containers, hideTokens, keyboardKey, isCurrent);
  }

  // An explicit reverse-card target list only conceals named vocabulary.
  // A blank legacy hide field still opts into the original progressive blur.
  if (hasExplicitTargets && hideTokens.size === 0) {
    earlyKeyboardCleanup?.();
    if (cachedButton) cachedButton.disabled = true;
    return;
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

  // The reviewer may replace the question while its media request is pending.
  if (!isCurrent()) {
    earlyKeyboardCleanup?.();
    return;
  }

  const excludeSet = finalExcludeWords
    ? new Set(
        Array.isArray(finalExcludeWords)
          ? finalExcludeWords.map((w) => w.toLowerCase())
          : Array.from(finalExcludeWords).map((w) => w.toLowerCase())
      )
    : new Set();

  // The vocabulary reverse template supplies [word, base, variants];
  // IMAGE_Q uses the equivalent ordered cache fields. An explicitly tested
  // single word (or standalone hide_1) must not disappear from the exercise
  // merely because it is excluded from automatic context concealment.
  const primaryTarget = hasExplicitTargets ? hideTargetValues[0]
    : hideTargets[0]?.field === "word" ? readValue("word")
    : hideTargets.length === 1 && hideTargets[0]?.field === "hide_1" ? readValue("hide_1") : "";
  const annotatedTarget = annotatedSingleTarget(primaryTarget, hideTokens);
  const singleWordOverrides = new Set();
  if (annotatedTarget) {
    // The bare, corroborated word is already present in hideTokens. Do not
    // match its sense label as part of a phrase in contextual text.
    hideTokens.delete(primaryTarget.trim().toLowerCase());
  }
  if (annotatedTarget || (typeof primaryTarget === "string" && SINGLE_LEXICAL_WORD_RX.test(primaryTarget.trim()))) {
    // Only named single-word candidates can override exclusions, and only
    // in the renderer's matching groups. Phrase-internal stopwords,
    // unrelated context and automatic masking keep their existing rules.
    for (const token of hideTokens) if (SINGLE_LEXICAL_WORD_RX.test(token)) singleWordOverrides.add(token);
  }

  // Progressive mode (default)
  const cleanup = initProgressiveMode(containers, hideTokens, excludeSet, step, initialReveal, keyboardKey, cachedButton, singleWordOverrides, annotatedTarget, isCurrent);

  if (cachedButton) {
    for (let index = 0; index < pendingKeyboardPresses.count; index++) {
      cachedButton.click();
    }
  }
  earlyKeyboardCleanup?.();

  // Return cleanup function for external callers
  return cleanup;
}
