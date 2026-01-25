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
 * Renders text with progressive reveal, showing revealedCount letters.
 * Uses Unicode letter detection to count only letters (not spaces/punctuation).
 * @param {string} fullText - The complete text to render
 * @param {number} revealedCount - Number of letters to reveal
 * @returns {DocumentFragment} Fragment containing rendered text
 */
export function renderRevealableText(fullText, revealedCount) {
  const fragment = document.createDocumentFragment();
  const letterRegex = /\p{L}/u;
  let letterIndex = 0;
  
  for (const char of fullText) {
    if (letterRegex.test(char)) {
      // It's a letter
      if (letterIndex < revealedCount) {
        // Revealed letter - append as text node
        fragment.appendChild(document.createTextNode(char));
      } else {
        // Blurred letter - wrap in span with blur class
        const span = document.createElement('span');
        span.classList.add('blurred-rest');
        span.textContent = char;
        fragment.appendChild(span);
      }
      letterIndex++;
    } else {
      // Not a letter (space, punctuation, etc.) - append as-is
      fragment.appendChild(document.createTextNode(char));
    }
  }
  
  return fragment;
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
 */
export function initBlurReveal({ container, button, step = 1 } = {}) {
  if (!container || !button) {
    console.warn('initBlurReveal: container and button are required');
    return;
  }
  
  const containerEl = typeof container === 'string' 
    ? document.querySelector(container) 
    : container;
  const buttonEl = typeof button === 'string' 
    ? document.querySelector(button) 
    : button;
  
  if (!containerEl || !buttonEl) {
    console.warn('initBlurReveal: container or button element not found');
    return;
  }
  
  // Store original text in data attribute (preserves {{edit:}} structure)
  // This allows Anki to still edit the field even after DOM manipulation
  if (!containerEl.dataset.originalText) {
    // Get text content while preserving {{edit:}} structure
    const textContent = containerEl.textContent.trim();
    containerEl.dataset.originalText = textContent;
  }
  
  const originalText = containerEl.dataset.originalText;
  // Count only letters (matching renderRevealableText logic)
  const totalLetters = (originalText.match(/\p{L}/gu) || []).length;
  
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
    const fragment = renderRevealableText(originalText, revealedCount);
    renderContainer.innerHTML = '';
    renderContainer.appendChild(fragment);
    
    // Disable button if all letters are revealed
    if (revealedCount >= totalLetters) {
      buttonEl.disabled = true;
      buttonEl.textContent = buttonEl.dataset.completeText || 'Complete';
    } else {
      buttonEl.disabled = false;
    }
  }
  
  // Button click handler
  buttonEl.addEventListener('click', () => {
    revealedCount = Math.min(revealedCount + step, totalLetters);
    render();
  });
  
  // Initial render
  render();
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
 */
export function initWordByWordBlur({ container, button, step = 1 } = {}) {
  if (!container || !button) {
    console.warn('initWordByWordBlur: container and button are required');
    return;
  }
  
  const containerEl = typeof container === 'string' 
    ? document.querySelector(container) 
    : container;
  const buttonEl = typeof button === 'string' 
    ? document.querySelector(button) 
    : button;
  
  if (!containerEl || !buttonEl) {
    console.warn('initWordByWordBlur: container or button element not found');
    return;
  }
  
  // Check if phrase hiding has already been applied (preserve hidden-phrase spans)
  if (containerEl.querySelectorAll('.hidden-phrase').length > 0) {
    return; // Phrase hiding has already processed this container
  }
  
  // Get original text
  const rawExpr = containerEl.textContent.trim();
  const exprWords = rawExpr.length ? rawExpr.split(/\s+/) : [];
  
  if (exprWords.length === 0) {
    console.warn('initWordByWordBlur: no words found in text');
    return;
  }
  
  // Clear container and wrap each word
  containerEl.innerHTML = '';
  
  exprWords.forEach((word, i) => {
    const span = document.createElement('span');
    span.classList.add('exp-word');
    span.setAttribute('data-text', word);
    span.setAttribute('data-revealed', '0');
    span.appendChild(renderRevealableText(word, 0));
    containerEl.appendChild(span);
    if (i < exprWords.length - 1) {
      containerEl.appendChild(document.createTextNode(' '));
    }
  });
  
  // Button click handler - reveals one letter per word
  buttonEl.addEventListener('click', () => {
    document.querySelectorAll('.exp-word').forEach(span => {
      const fullText = span.getAttribute('data-text') || '';
      let revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
      const totalLetters = (fullText.match(/\p{L}/gu) || []).length;
      
      if (revealed >= totalLetters) return;
      
      revealed = Math.min(revealed + step, totalLetters);
      span.setAttribute('data-revealed', revealed.toString());
      span.innerHTML = '';
      span.appendChild(renderRevealableText(fullText, revealed));
    });
  });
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
 */
export function initPhraseHiding({ 
  hideFieldSelector, 
  expressionSelector, 
  exampleSelectors, 
  button, 
  step = 1 
} = {}) {
  if (!hideFieldSelector || !exampleSelectors || !Array.isArray(exampleSelectors) || exampleSelectors.length === 0) {
    console.warn('initPhraseHiding: hideFieldSelector and exampleSelectors are required');
    return;
  }
  
  const hideFieldEl = document.querySelector(hideFieldSelector);
  const expressionEl = expressionSelector ? document.querySelector(expressionSelector) : null;
  const buttonEl = typeof button === 'string' ? document.querySelector(button) : button;
  
  if (!hideFieldEl) {
    console.warn('initPhraseHiding: hideField element not found');
    return;
  }
  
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
  
  // Wrap phrases in example containers
  exampleSelectors.forEach(selector => {
    const container = document.querySelector(selector);
    if (!container) return;
    
    // Store original HTML if not already stored
    if (!container.dataset.originalHtml) {
      container.dataset.originalHtml = container.innerHTML;
    }
    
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
    
    // Initialize each hidden phrase with blur/reveal rendering
    container.querySelectorAll('.hidden-phrase').forEach(span => {
      const fullText = span.getAttribute('data-text') || '';
      span.appendChild(renderRevealableText(fullText, 0));
    });
  });
  
  // Add click handler to button if provided
  // Works together with initWordByWordBlur's handler - both fire on same button click
  if (buttonEl) {
    buttonEl.addEventListener('click', () => {
      document.querySelectorAll('.hidden-phrase').forEach(span => {
        const fullText = span.getAttribute('data-text') || '';
        let revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
        const totalLetters = (fullText.match(/\p{L}/gu) || []).length;
        
        if (revealed >= totalLetters) return;
        
        revealed = Math.min(revealed + step, totalLetters);
        span.setAttribute('data-revealed', revealed.toString());
        span.innerHTML = '';
        span.appendChild(renderRevealableText(fullText, revealed));
      });
    });
  }
}

