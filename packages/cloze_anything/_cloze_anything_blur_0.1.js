/*
Copyright 2019-2021 Matthew Hayes (original cloze_anything_0.4.js)
Modified 2025-01-27 for blur/reveal functionality

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

/**
 * @meta
 * name: cloze_anything_blur
 * type: utility
 * domain: cloze
 * responsibility:
 *   - Process cloze patterns with blur/reveal for hint-based clozes
 *   - Render inline/tooltip hint chips for hinted clozes
 *   - Support per-pair reveal via direct tap/click on hint or blurred text
 *   - Preserve global reveal-all behavior via configurable reveal button
 * inputs:
 *   - DOM element with id="cloze" containing cloze patterns
 *   - Patterns: ((c1::content)) / ((c1::content::hint)) / |(c1::content::hint|)
 * outputs:
 *   - Modified DOM with cloze replacements and reveal interaction handlers
 * ankiFields:
 *   - Uses data-card attribute to determine current cloze number
 * config:
 *   - data-cloze-blur-hint-display: inline | tooltip | none
 *   - data-cloze-reveal-button: selector for global reveal-all button
 *   - data-cloze-reveal-step: reveal step per interaction
 * deploymentTarget: collection.media
 * mediaFiles:
 *   - _cloze_anything_blur_0.1.js
 *   - _blur-exclude-words.txt
 * tags:
 *   - cloze
 *   - blur-reveal
 *   - progressive-reveal
 *   - mobile-friendly
 *   - anki-compatible
 * lifecycle:
 *   status: active
 */

(() => {
    'use strict';

    // --- SETUP & CONFIGURATION ---

    const clozeEl = document.getElementById("cloze");
    if (!clozeEl) return; // Exit if the main element doesn't exist

    const defaults = {
        showBefore: "all",
        showAfter: "all",
        replaceChar: ".",
        replaceSameLength: "false",
        alwaysShowBlanks: "false",
        blanksFormat: "[{blanks}]",
        hintFormat: "[{hint}]",
        blanksAndHintFormat: "[{blanks}|{hint}]",
        keepRegex: /[!,.:;?—–…]/,
        hintDisplay: "inline", // 'inline', 'tooltip', or 'none'
        buttonSelector: "#hint-button", // Selector for reveal button
        step: 1, // Letters to reveal per click
    };

    const attr = (el, name, fallback = null) => {
        const value = el.getAttribute(name);
        return (value === null || value === "") ? fallback : value;
    };

    const boolAttr = (el, name, fallback = false) => (attr(el, name, String(fallback)) === "true");

    const intAttr = (el, name, fallback = 0) => {
        const parsed = parseInt(attr(el, name, String(fallback)), 10);
        return Number.isFinite(parsed) ? parsed : fallback;
    };

    // Consolidate all settings into a single config object, reading from data attributes once.
    const config = {
        card: attr(clozeEl, "data-card"),
        showBefore: attr(clozeEl, "data-cloze-show-before", defaults.showBefore),
        showAfter: attr(clozeEl, "data-cloze-show-after", defaults.showAfter),
        replaceChar: attr(clozeEl, "data-cloze-replace-char", defaults.replaceChar),
        replaceSameLength: boolAttr(clozeEl, "data-cloze-replace-same-length", defaults.replaceSameLength === "true"),
        alwaysShowBlanks: boolAttr(clozeEl, "data-cloze-always-show-blanks", defaults.alwaysShowBlanks === "true"),
        blanksFormat: attr(clozeEl, "data-cloze-blanks-format", defaults.blanksFormat),
        hintFormat: attr(clozeEl, "data-cloze-hint-format", defaults.hintFormat),
        blanksAndHintFormat: attr(clozeEl, "data-cloze-blanks-and-hint-format", defaults.blanksAndHintFormat),
        keepRegex: clozeEl.hasAttribute("data-cloze-keep-regex")
            ? new RegExp(attr(clozeEl, "data-cloze-keep-regex"))
            : defaults.keepRegex,
        hintDisplay: attr(clozeEl, "data-cloze-blur-hint-display", defaults.hintDisplay),
        buttonSelector: attr(clozeEl, "data-cloze-reveal-button", defaults.buttonSelector),
        step: intAttr(clozeEl, "data-cloze-reveal-step", defaults.step),
    };

    // --- REGEX CONSTANTS (defined once) ---
    const charKeepRegex = /(`[\s\S]+?`)/;
    const charKeepGlobalRegex = /(`[\s\S]+?`)/g;
    const spaceSplitRegex = /\s+/;
    const combiningDiacriticMarksRegex = /[\u0300-\u036f]/g;
    const spaceAndKeepCombinedRegex = new RegExp(`(${spaceSplitRegex.source}|${config.keepRegex.source})`);
    // Match the canonical INSTARTc1::content::INEND format and retain legacy aliases.
    const clozeExtractionRegex = /(?:\(\(c(\d+)::([\s\S]+?)\)\)|\|\(c(\d+)::([\s\S]+?)\|\)|INSTARTc(\d+)::([\s\S]+?)::INEND|INSTARTc(\d+)::([\s\S]+?)INEND)/g;

    // --- BLUR/REVEAL UTILITIES (simplified from blurReveal.js) ---

    /**
     * Default exclusion list of words that should never be concealed.
     * @type {Set<string>}
     */
    const defaultExcludeWords = new Set(['ich', 'er', 'sie']);

    /**
     * Cached exclusion words loaded from file (to avoid repeated fetches).
     * @type {Promise<Set<string>>|null}
     */
    let cachedExcludeWordsPromise = null;

    /**
     * Loads exclusion words from a text file (one word per line).
     * Falls back to default list if file cannot be loaded.
     * Results are cached to avoid repeated file loads.
     * @param {string} filePath - Path to exclusion words file (default: '_blur-exclude-words.txt' in Anki media folder)
     * @param {boolean} [useCache=true] - Whether to use cached result if available
     * @returns {Promise<Set<string>>} Set of excluded words (lowercase)
     */
    async function loadExcludeWords(filePath = '_blur-exclude-words.txt', useCache = true) {
        // Return cached promise if available and caching is enabled
        if (useCache && cachedExcludeWordsPromise) {
            return cachedExcludeWordsPromise;
        }
        
        const loadPromise = (async () => {
            try {
                const response = await fetch(filePath);
                if (!response.ok) {
                    console.warn(`cloze_anything_blur: Could not load exclude words from ${filePath}, using defaults`);
                    return defaultExcludeWords;
                }
                const text = await response.text();
                const words = text
                    .split('\n')
                    .map(line => line.trim().toLowerCase())
                    .filter(word => word.length > 0);
                const wordSet = new Set(words);
                console.log(`cloze_anything_blur: Loaded ${wordSet.size} exclusion words from ${filePath}`);
                return wordSet;
            } catch (error) {
                console.warn(`cloze_anything_blur: Error loading exclude words from ${filePath}, using defaults:`, error);
                return defaultExcludeWords;
            }
        })();
        
        // Cache the promise if caching is enabled
        if (useCache) {
            cachedExcludeWordsPromise = loadPromise;
        }
        
        return loadPromise;
    }

    /**
     * Builds ranges for excluded words (never concealed).
     * @param {string} text - Text to parse
     * @param {Set<string>} excludeWords - Words to exclude
     * @returns {Array<{start: number, end: number}>} Excluded ranges
     */
    function buildExcludedRanges(text, excludeWords) {
        const ranges = [];
        const wordRegex = /\p{L}+/gu;
        let match;
        
        while ((match = wordRegex.exec(text)) !== null) {
            const lowercaseWord = match[0].toLowerCase();
            if (excludeWords.has(lowercaseWord)) {
                ranges.push({ start: match.index, end: match.index + match[0].length });
            }
        }
        
        return ranges;
    }

    /**
     * Renders text with progressive reveal, showing revealedCount letters.
     * Uses Unicode letter detection to count only letters (not spaces/punctuation).
     * Words in the exclusion list are never concealed.
     * All punctuation is never concealed.
     * 
     * @param {string} fullText - The complete text to render
     * @param {number} revealedCount - Number of letters to reveal
     * @param {Set<string>} [excludeWords] - Set of words to never conceal (case-insensitive)
     * @returns {DocumentFragment} Fragment containing rendered text
     */
    function renderRevealableText(fullText, revealedCount, excludeWords = null) {
        const fragment = document.createDocumentFragment();
        const letterRegex = /\p{L}/u;
        const excludeSet = excludeWords || defaultExcludeWords;
        
        const excludedRanges = buildExcludedRanges(fullText, excludeSet);
        let rangeIdx = 0;
        let currentRange = excludedRanges[0] || null;
        
        let letterIndex = 0; // Only counts non-excluded letters
        let charIndex = 0;
        
        for (const char of fullText) {
            while (currentRange && charIndex >= currentRange.end) {
                currentRange = excludedRanges[++rangeIdx] || null;
            }

            if (letterRegex.test(char)) {
                const isExcludedLetter = !!(
                    currentRange
                    && charIndex >= currentRange.start
                    && charIndex < currentRange.end
                );
                
                if (isExcludedLetter) {
                    fragment.appendChild(document.createTextNode(char));
                } else if (letterIndex < revealedCount) {
                    fragment.appendChild(document.createTextNode(char));
                    letterIndex++;
                } else {
                    const span = document.createElement('span');
                    span.className = 'blurred-rest';
                    span.textContent = char;
                    fragment.appendChild(span);
                    letterIndex++;
                }
            } else {
                fragment.appendChild(document.createTextNode(char));
            }

            charIndex++;
        }
        
        return fragment;
    }

    // --- HELPER FUNCTIONS ---

    const blockContentRegex = /<\s*(?:address|article|aside|blockquote|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|ul)(?:\s|>)/i;

    /** Wraps content without placing block elements inside an inline span. */
    const wrapClozeContent = (content, classes, attributes = "") => {
        const tagName = blockContentRegex.test(content) ? "div" : "span";
        return `<${tagName} class="${classes}"${attributes}>${content}</${tagName}>`;
    };

    /** Escapes text for safe use in HTML attributes. */
    const escAttr = (value) => String(value)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;');

    /** Counts Unicode letters in a string. */
    const countLetters = (value) => (value.match(/\p{L}/gu) || []).length;

    /** Performs string replacement of {token} format. */
    const stringFormat = (format, replacements) => format.replace(/\{([a-z]+)\}/g, (match, key) => replacements[key] || match);

    /** Removes backticks from content intended to be kept. */
    const stripKeepChars = (content) => content.replace(charKeepGlobalRegex, (match) => match.slice(1, -1));

    /** Replaces characters with blanks, preserving spaces and specified punctuation. */
    const replaceCharsWithBlanks = (content) => {
        let text = content;
        // If content might have HTML, extract only the text content.
        if (text.includes("<")) {
            text = new DOMParser().parseFromString(text, "text/html").documentElement.textContent;
        }

        // Normalize string to separate diacritics and remove them for accurate length calculation.
        const normalizedText = text.normalize("NFD").replace(combiningDiacriticMarksRegex, "");

        // Split by spaces/kept chars, map the parts to blanks or themselves, and rejoin.
        return normalizedText.split(spaceAndKeepCombinedRegex)
            .map((part, i) => (i % 2 === 0) ? config.replaceChar.repeat(part.length) : part)
            .join("");
    };

    /** Generates the blank placeholders for given content. */
    const formatBlanks = (content) => {
        // Test if there are any `backticked` sections to keep.
        const hasKeptChars = charKeepRegex.test(content);

        if (!hasKeptChars) {
            return config.replaceSameLength ? replaceCharsWithBlanks(content) : config.replaceChar.repeat(3);
        }

        // Split by `backticked` sections, replacing text in between with blanks.
        return content.split(charKeepRegex)
            .map((part, i) => {
                if (i % 2 === 0) { // Text to be replaced (outside backticks)
                    if (!part) return "";
                    // Use fixed-length blanks if not preserving length, otherwise calculate them.
                    return config.replaceSameLength ? replaceCharsWithBlanks(part) : config.replaceChar.repeat(2);
                } else { // Kept text (inside backticks)
                    return part.slice(1, -1);
                }
            })
            .join('');
    };
    
    /** Generates the final replacement string (blanks and/or hint) - original version for non-hint patterns. */
    const createClozeReplacement = (content, hint, classes) => {
        const replacements = {
            blanks: formatBlanks(content),
            hint: hint
        };

        const showBlanks = config.alwaysShowBlanks || charKeepRegex.test(content);
        let formatString;

        if (showBlanks && hint) {
            formatString = config.blanksAndHintFormat;
        } else if (hint) {
            formatString = config.hintFormat;
        } else {
            formatString = config.blanksFormat;
        }

        const replacementContent = stringFormat(formatString, replacements);
        return wrapClozeContent(replacementContent, classes);
    };

    /**
     * Creates blur/reveal structure for patterns with hints.
     * Wraps content in .exp-word spans and applies initial blur.
     * 
     * @param {string} content - Content to blur
     * @param {string} hint - Hint text to display
     * @param {string} classes - CSS classes for wrapper
     * @returns {string} HTML string with blur/reveal structure
     */
    const createBlurRevealReplacement = (content, hint, classes) => {
        const strippedContent = stripKeepChars(content);
        
        // Split content into words
        const words = strippedContent.split(/\s+/).filter(w => w.length > 0);
        
        // Build HTML structure
        let html = `<span class="cloze-blur-item ${classes}" data-hint="${escAttr(hint)}" data-revealed="0">`;
        
        // Add hint display if configured
        if (config.hintDisplay === 'inline') {
            html += `<span class="cloze-hint">${hint}</span> `;
        } else if (config.hintDisplay === 'tooltip') {
            html += `<span class="cloze-hint" title="${escAttr(hint)}">💡</span> `;
        }
        
        // Wrap each word in .exp-word span
        words.forEach((word, i) => {
            const dotGapAfter = i < words.length - 1 ? ' data-dot-gap-after=""' : '';
            html += `<span class="exp-word" data-text="${escAttr(word)}" data-revealed="0" data-total="${countLetters(word)}"${dotGapAfter}></span>`;
            if (i < words.length - 1) {
                html += ' ';
            }
        });
        
        html += '</span>';
        return html;
    };

    /** Reveals letters for all exp-word spans inside a specific blur item container. */
    const revealWordsInBlurItem = (blurItemEl, excludeWords, step = config.step) => {
        if (!blurItemEl) return;

        blurItemEl.querySelectorAll('.exp-word').forEach(span => {
            const fullText = span.getAttribute('data-text') || '';
            let revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
            const totalLetters = parseInt(span.getAttribute('data-total') || '0', 10);

            if (revealed >= totalLetters) return;

            revealed = Math.min(revealed + step, totalLetters);
            span.setAttribute('data-revealed', revealed.toString());
            span.innerHTML = '';
            span.appendChild(renderRevealableText(fullText, revealed, excludeWords));
        });
    };

    /** Determines if a non-current cloze should be revealed or blanked. */
    const shouldShowCloze = (clozeNum, currentClozeNum) => {
        if (clozeNum < currentClozeNum) {
            if (config.showBefore === "all") return true;
            if (config.showBefore === "none") return false;
            // Check if the cloze is within the numeric range to show before.
            return (currentClozeNum - clozeNum) <= parseInt(config.showBefore, 10);
        }
        if (clozeNum > currentClozeNum) {
            if (config.showAfter === "all") return true;
            if (config.showAfter === "none") return false;
            // Check if the cloze is within the numeric range to show after.
            return (clozeNum - currentClozeNum) <= parseInt(config.showAfter, 10);
        }
        return false; // Should not be reached for current cloze
    };

    /**
     * Sets up progressive reveal handler for blurred cloze items.
     * Attaches click handler to button and keyboard shortcut.
     */
    const setupBlurReveal = () => {
        const button = document.querySelector(config.buttonSelector);

        // Button is optional; local hint-click reveal should still work without it.
        const isButtonHandlerAlreadyAttached = !!(button && button.dataset.clozeBlurHandlerAttached === 'true');
        if (button && !isButtonHandlerAlreadyAttached) {
        button.dataset.clozeBlurHandlerAttached = 'true';
        }

        // Load exclusion words once and reuse in handlers
        const excludeWordsPromise = loadExcludeWords('_blur-exclude-words.txt', true);

        // Local per-pair hint click handler (delegated so it survives DOM rewrites)
        if (clozeEl.dataset.clozePairHandlerAttached !== 'true') {
            clozeEl.dataset.clozePairHandlerAttached = 'true';

            const handlePairReveal = async (e) => {
                const targetNode = e.target;
                const targetEl = targetNode && targetNode.nodeType === Node.TEXT_NODE
                    ? targetNode.parentElement
                    : targetNode;

                const interactiveEl = targetEl && targetEl.closest
                    ? targetEl.closest('.cloze-hint, .exp-word, .blurred-rest, .cloze-blur-item')
                    : null;
                if (!interactiveEl || !clozeEl.contains(interactiveEl)) return;

                e.preventDefault();
                e.stopPropagation();

                const blurItem = interactiveEl.classList && interactiveEl.classList.contains('cloze-blur-item')
                    ? interactiveEl
                    : interactiveEl.closest('.cloze-blur-item');
                if (!blurItem) return;

                // Use loaded words if available, otherwise use defaults
                const excludeWords = await excludeWordsPromise.catch(() => defaultExcludeWords);
                revealWordsInBlurItem(blurItem, excludeWords, config.step);
            };

            clozeEl.addEventListener('click', handlePairReveal, { passive: false });
            clozeEl.addEventListener('touchend', handlePairReveal, { passive: false });
        }

        // Button click handler (global reveal all)
        if (button && !isButtonHandlerAlreadyAttached) {
        button.addEventListener('click', async () => {
            // Use loaded words if available, otherwise use defaults
            const excludeWords = await excludeWordsPromise.catch(() => defaultExcludeWords);
            
                document.querySelectorAll('.cloze-blur-item').forEach(blurItem => {
                    revealWordsInBlurItem(blurItem, excludeWords, config.step);
            });

            // Update button state
            const allRevealed = Array.from(document.querySelectorAll('.cloze-blur-item .exp-word')).every(span => {
                const revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
                    const totalLetters = parseInt(span.getAttribute('data-total') || '0', 10);
                return revealed >= totalLetters;
            });

            if (allRevealed) {
                button.disabled = true;
                button.textContent = button.dataset.completeText || 'Complete';
            }
        });
        }

        // Keyboard shortcut (default 'l' key)
        // Use debounce to prevent rapid repeated triggers
        let lastTriggerTime = 0;
        const DEBOUNCE_MS = 150;
        
        const keyHandler = (e) => {
            const target = e.target;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
                return;
            }
            
            if ((e.key || '').toLowerCase() === 'l') {
                // Only handle if there are blurred cloze items to reveal
                const hasBlurredItems = document.querySelectorAll('.cloze-blur-item .exp-word').length > 0;
                if (!hasBlurredItems) {
                    // No blurred items, let other handlers (like player) process the key
                    return;
                }
                
                e.preventDefault();
                e.stopPropagation(); // Prevent event from bubbling to other handlers
                e.stopImmediatePropagation(); // Prevent other handlers on the same element
                
                // Debounce: prevent rapid repeated triggers
                const now = Date.now();
                if (now - lastTriggerTime < DEBOUNCE_MS) {
                    return;
                }
                lastTriggerTime = now;
                
                // Trigger button click if available and not disabled
                // Use setTimeout to ensure it happens after current event processing
                if (button && !button.disabled) {
                    setTimeout(() => {
                        if (button && !button.disabled) {
                            button.click();
                        }
                    }, 0);
                }
            }
        };

        // Use capture phase to ensure our handler runs before other handlers (like player)
        if (document.documentElement.dataset.clozeKeyHandlerAttached !== 'true') {
            document.documentElement.dataset.clozeKeyHandlerAttached = 'true';
        document.addEventListener('keydown', keyHandler, { passive: false, capture: true });
        }
    };

    // --- MAIN RENDER LOGIC ---

    const render = () => {
        const cardMatch = config.card ? config.card.match(/[^\d]+(\d+)$/) : null;
        if (!cardMatch) return;

        const currentClozeNum = parseInt(cardMatch[1], 10);
        const isBack = !!document.getElementById("back");
        let processedHTML = clozeEl.innerHTML;

        // Helper function to process a cloze match
        const processClozeMatch = (_match, n1, c1, n2, c2, n3, c3, n4, c4) => {
            const clozeNumStr = n1 || n2 || n3 || n4;
            const rawContent = c1 || c2 || c3 || c4;
            const clozeNum = parseInt(clozeNumStr, 10);
            const parts = rawContent.split("::", 2);
            const content = parts[0];
            const hint = parts[1] || null; // Hint is optional

            // Reveal all answer content; emphasize only this card’s cloze number.
            if (isBack) {
                const strippedContent = stripKeepChars(content);
                return clozeNum === currentClozeNum
                    ? wrapClozeContent(strippedContent, "current-cloze", ' style="opacity:1;text-decoration-line:underline"')
                    : wrapClozeContent(strippedContent, "cloze-anything-other", ' style="text-decoration:underline solid var(--cloze-other-underline-color,rgba(255,204,0,.4));text-decoration-thickness:2px;text-underline-offset:5px"');
            }

            // On the front of the card, decide what to do with each cloze.
            if (clozeNum === currentClozeNum) {
                // Current cloze: use blur/reveal if hint exists, otherwise use dots/blanks
                if (hint) {
                    return createBlurRevealReplacement(content, hint, "current-cloze");
                } else {
                    return createClozeReplacement(content, null, "current-cloze");
                }
            } else if (shouldShowCloze(clozeNum, currentClozeNum)) {
                return stripKeepChars(content);
            } else {
                // Other cloze: use blur/reveal if hint exists, otherwise use dots/blanks
                if (hint) {
                    return createBlurRevealReplacement(content, hint, "other-cloze");
                } else {
                    return createClozeReplacement(content, hint, "other-cloze");
                }
            }
        };

        // Process all supported cloze formats in one pass
        processedHTML = processedHTML.replace(clozeExtractionRegex, processClozeMatch);

        clozeEl.innerHTML = processedHTML;
        clozeEl.classList.add("show"); // Make the processed content visible

        // Initialize blur/reveal rendering for all .exp-word spans
        // This needs to happen after innerHTML is set
        const afterDOMUpdate = (fn) => {
            const scheduleMicrotask = (typeof queueMicrotask === 'function')
                ? queueMicrotask
                : (cb) => Promise.resolve().then(cb);
            scheduleMicrotask(() => {
                requestAnimationFrame(fn);
            });
        };

        afterDOMUpdate(async () => {
            // Load exclusion words for initial render
            const excludeWords = await loadExcludeWords('_blur-exclude-words.txt', true).catch(() => defaultExcludeWords);
            
            document.querySelectorAll('.cloze-blur-item .exp-word').forEach(span => {
                const fullText = span.getAttribute('data-text') || '';
                span.innerHTML = '';
                span.appendChild(renderRevealableText(fullText, 0, excludeWords));
            });

            // Set up button handler after DOM is updated
            setupBlurReveal();
        });
    };

    render();

})();

