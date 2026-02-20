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
 *   - Process cloze patterns with blur/reveal instead of dots
 *   - Display hints for patterns with hint format
 *   - Support progressive letter reveal via button
 * inputs:
 *   - DOM element with id="cloze" containing cloze patterns
 *   - Patterns: ((c1::content::hint)) or |(c1::content::hint|)
 * outputs:
 *   - Modified DOM with blurred content and hint display
 * ankiFields:
 *   - Uses data-card attribute to determine current cloze
 * deploymentTarget: collection.media
 * mediaFiles:
 *   - _cloze_anything_blur_0.1.js
 *   - _blurReveal.js (for renderRevealableText)
 * tags:
 *   - cloze
 *   - blur-reveal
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

    // Consolidate all settings into a single config object, reading from data attributes once.
    const config = {
        card: clozeEl.getAttribute("data-card"),
        showBefore: clozeEl.getAttribute("data-cloze-show-before") || defaults.showBefore,
        showAfter: clozeEl.getAttribute("data-cloze-show-after") || defaults.showAfter,
        replaceChar: clozeEl.getAttribute("data-cloze-replace-char") || defaults.replaceChar,
        replaceSameLength: (clozeEl.getAttribute("data-cloze-replace-same-length") || defaults.replaceSameLength) === "true",
        alwaysShowBlanks: (clozeEl.getAttribute("data-cloze-always-show-blanks") || defaults.alwaysShowBlanks) === "true",
        blanksFormat: clozeEl.getAttribute("data-cloze-blanks-format") || defaults.blanksFormat,
        hintFormat: clozeEl.getAttribute("data-cloze-hint-format") || defaults.hintFormat,
        blanksAndHintFormat: clozeEl.getAttribute("data-cloze-blanks-and-hint-format") || defaults.blanksAndHintFormat,
        keepRegex: clozeEl.hasAttribute("data-cloze-keep-regex")
            ? new RegExp(clozeEl.getAttribute("data-cloze-keep-regex"))
            : defaults.keepRegex,
        hintDisplay: clozeEl.getAttribute("data-cloze-blur-hint-display") || defaults.hintDisplay,
        buttonSelector: clozeEl.getAttribute("data-cloze-reveal-button") || defaults.buttonSelector,
        step: parseInt(clozeEl.getAttribute("data-cloze-reveal-step") || defaults.step, 10),
    };

    // --- REGEX CONSTANTS (defined once) ---
    const charKeepRegex = /(`[\s\S]+?`)/;
    const charKeepGlobalRegex = /(`[\s\S]+?`)/g;
    const spaceSplitRegex = /\s+/;
    const combiningDiacriticMarksRegex = /[\u0300-\u036f]/g;
    const spaceAndKeepCombinedRegex = new RegExp(`(${spaceSplitRegex.source}|${config.keepRegex.source})`);
    // Match both ((c1::content)) and |(c1::content|) formats
    // Use two separate patterns to ensure start/end markers match correctly
    const clozeExtractionRegex1 = /\(\(c(\d+)::([\s\S]+?)\)\)/g;
    const clozeExtractionRegex2 = /\|\(c(\d+)::([\s\S]+?)\|\)/g;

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
     * Parses text into words with their character positions.
     * @param {string} text - Text to parse
     * @param {Set<string>} excludeWords - Words to exclude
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
        
        // Normalize excludeWords to a Set
        const excludeSet = excludeWords || defaultExcludeWords;
        
        // Parse words with positions
        const wordInfo = parseWordsWithPositions(fullText, excludeSet);
        
        // Create a map of character positions to word exclusion status
        const charExclusionMap = new Map();
        wordInfo.forEach(({ start, end, isExcluded }) => {
            for (let i = start; i < end; i++) {
                charExclusionMap.set(i, isExcluded);
            }
        });
        
        let letterIndex = 0; // Only counts non-excluded letters
        let charIndex = 0;
        
        for (const char of fullText) {
            if (letterRegex.test(char)) {
                // It's a letter
                const isInExcludedWord = charExclusionMap.get(charIndex) === true;
                
                if (isInExcludedWord) {
                    // Always reveal excluded words (never blurred)
                    fragment.appendChild(document.createTextNode(char));
                    // Don't increment letterIndex for excluded words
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

    // --- HELPER FUNCTIONS ---

    /** Wraps content in a span with given classes. */
    const wrapSpan = (content, classes) => `<span class="${classes}">${content}</span>`;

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
        return wrapSpan(replacementContent, classes);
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
        let html = `<span class="cloze-blur-item ${classes}" data-hint="${hint.replace(/"/g, '&quot;')}" data-revealed="0">`;
        
        // Add hint display if configured
        if (config.hintDisplay === 'inline') {
            html += `<span class="cloze-hint">${hint}</span> `;
        } else if (config.hintDisplay === 'tooltip') {
            html += `<span class="cloze-hint" title="${hint.replace(/"/g, '&quot;')}">💡</span> `;
        }
        
        // Wrap each word in .exp-word span
        words.forEach((word, i) => {
            html += `<span class="exp-word" data-text="${word.replace(/"/g, '&quot;')}" data-revealed="0"></span>`;
            if (i < words.length - 1) {
                html += ' ';
            }
        });
        
        html += '</span>';
        return html;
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
        if (!button) {
            // Button not found, but that's okay - might be added later or not needed
            return;
        }

        // Check if handler already attached
        if (button.dataset.clozeBlurHandlerAttached === 'true') {
            return;
        }
        button.dataset.clozeBlurHandlerAttached = 'true';

        // Load exclusion words: try to use global function from blurReveal.js if available,
        // otherwise load from file using our own function, or fall back to defaults
        // We'll load asynchronously and use the loaded words when available
        let excludeWordsPromise = loadExcludeWords('_blur-exclude-words.txt', true);
        let currentExcludeWords = defaultExcludeWords;
        
        // Update currentExcludeWords when promise resolves (non-blocking)
        excludeWordsPromise.then(words => {
            currentExcludeWords = words;
        }).catch(() => {
            // Already handled in loadExcludeWords, just use defaults
            currentExcludeWords = defaultExcludeWords;
        });

        // Button click handler
        button.addEventListener('click', async () => {
            // Use loaded words if available, otherwise use defaults
            const excludeWords = await excludeWordsPromise.catch(() => defaultExcludeWords);
            
            document.querySelectorAll('.cloze-blur-item .exp-word').forEach(span => {
                const fullText = span.getAttribute('data-text') || '';
                let revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
                const totalLetters = (fullText.match(/\p{L}/gu) || []).length;
                
                if (revealed >= totalLetters) return;
                
                revealed = Math.min(revealed + config.step, totalLetters);
                span.setAttribute('data-revealed', revealed.toString());
                span.innerHTML = '';
                span.appendChild(renderRevealableText(fullText, revealed, excludeWords));
            });

            // Update button state
            const allRevealed = Array.from(document.querySelectorAll('.cloze-blur-item .exp-word')).every(span => {
                const fullText = span.getAttribute('data-text') || '';
                const revealed = parseInt(span.getAttribute('data-revealed') || '0', 10);
                const totalLetters = (fullText.match(/\p{L}/gu) || []).length;
                return revealed >= totalLetters;
            });

            if (allRevealed) {
                button.disabled = true;
                button.textContent = button.dataset.completeText || 'Complete';
            }
        });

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
                
                // Trigger button click if button is not disabled
                // Use setTimeout to ensure it happens after current event processing
                if (!button.disabled) {
                    setTimeout(() => {
                        if (!button.disabled) {
                            button.click();
                        }
                    }, 0);
                }
            }
        };

        // Use capture phase to ensure our handler runs before other handlers (like player)
        document.addEventListener('keydown', keyHandler, { passive: false, capture: true });
    };

    // --- MAIN RENDER LOGIC ---

    const render = () => {
        const cardMatch = config.card ? config.card.match(/[^\d]+(\d+)$/) : null;
        if (!cardMatch) return;

        const currentClozeNum = parseInt(cardMatch[1], 10);
        const isBack = !!document.getElementById("back");
        let processedHTML = clozeEl.innerHTML;

        // Helper function to process a cloze match
        const processClozeMatch = (match, clozeNumStr, rawContent) => {
            const clozeNum = parseInt(clozeNumStr, 10);
            const parts = rawContent.split("::", 2);
            const content = parts[0];
            const hint = parts[1] || null; // Hint is optional

            // On the back of the card, reveal all clozes. Highlight the current one.
            if (isBack) {
                const strippedContent = stripKeepChars(content);
                return (clozeNum === currentClozeNum) ? wrapSpan(strippedContent, "current-cloze") : strippedContent;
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

        // Process both ((c1::content)) and |(c1::content|) formats
        processedHTML = processedHTML.replace(clozeExtractionRegex1, processClozeMatch);
        processedHTML = processedHTML.replace(clozeExtractionRegex2, processClozeMatch);

        clozeEl.innerHTML = processedHTML;
        clozeEl.classList.add("show"); // Make the processed content visible

        // Initialize blur/reveal rendering for all .exp-word spans
        // This needs to happen after innerHTML is set
        setTimeout(async () => {
            // Load exclusion words for initial render
            const excludeWords = await loadExcludeWords('_blur-exclude-words.txt', true).catch(() => defaultExcludeWords);
            
            document.querySelectorAll('.cloze-blur-item .exp-word').forEach(span => {
                const fullText = span.getAttribute('data-text') || '';
                span.appendChild(renderRevealableText(fullText, 0, excludeWords));
            });

            // Set up button handler after DOM is updated
            setupBlurReveal();
        }, 0);
    };

    render();

})();

