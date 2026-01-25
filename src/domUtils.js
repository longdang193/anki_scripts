/**
 * @meta
 * name: domUtils
 * type: utility
 * domain: shared
 * responsibility:
 *   - Shared DOM manipulation utilities
 *   - Regex escaping for safe pattern matching
 *   - Text node collection and TreeWalker helpers
 *   - Idempotency markers for DOM processing
 *   - DOM ready state handling
 * inputs:
 *   - DOM elements, strings, functions
 * outputs:
 *   - Processed DOM elements, utilities for DOM manipulation
 * deploymentTarget: collection.media
 * mediaFiles:
 *   - _domUtils.js
 * tags:
 *   - dom-manipulation
 *   - anki-compatible
 *   - shared-utilities
 * lifecycle:
 *   status: active
 */

/**
 * Escapes special regex characters in a string for safe use in RegExp.
 * @param {string} str - String to escape
 * @returns {string} Escaped string safe for use in RegExp
 */
export function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Collects all text nodes within a root element using TreeWalker.
 * @param {HTMLElement} root - Root element to traverse
 * @returns {Text[]} Array of text nodes
 */
export function getTextNodes(root) {
  const nodes = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
  let node;
  while ((node = walker.nextNode())) {
    nodes.push(node);
  }
  return nodes;
}

/**
 * Creates a TreeWalker for text nodes with optional filter function.
 * @param {HTMLElement} root - Root element to traverse
 * @param {Function} [filterFn] - Optional filter function for nodes
 * @returns {TreeWalker} Configured TreeWalker instance
 */
export function createTextNodeWalker(root, filterFn = null) {
  return document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    filterFn ? {
      acceptNode: filterFn
    } : null,
    false
  );
}

/**
 * Marks an element as processed with a given key for idempotency.
 * @param {HTMLElement} element - Element to mark
 * @param {string} key - Processing key (e.g., "processedBold", "processedPronunciation")
 */
export function markProcessed(element, key) {
  if (element && key) {
    element.dataset[key] = "true";
  }
}

/**
 * Checks if an element has been processed with a given key.
 * @param {HTMLElement} element - Element to check
 * @param {string} key - Processing key to check
 * @returns {boolean} True if element has been processed
 */
export function isProcessed(element, key) {
  return element && element.dataset && element.dataset[key] === "true";
}

/**
 * Executes a function when the DOM is ready, handling both loading and loaded states.
 * @param {Function} fn - Function to execute when DOM is ready
 */
export function whenDOMReady(fn) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fn, { once: true });
  } else {
    // DOM already loaded, execute immediately
    // Use requestAnimationFrame for consistency with Anki's rendering cycle
    if (document.readyState === "complete") {
      requestAnimationFrame(fn);
    } else {
      fn();
    }
  }
}

