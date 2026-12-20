/*
Copyright 2019-2021 Matthew Hayes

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
    };

    const rawKeepRegex = clozeEl.hasAttribute("data-cloze-keep-regex")
        ? clozeEl.getAttribute("data-cloze-keep-regex")
        : null;
    let keepRegex = defaults.keepRegex;
    if (rawKeepRegex !== null) {
        try {
            keepRegex = new RegExp(rawKeepRegex);
        } catch {
            console.warn("[cloze-anything] Invalid data-cloze-keep-regex; using the default matcher.");
        }
    }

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
        keepRegex,
    };

    // --- REGEX CONSTANTS (defined once) ---
    const charKeepRegex = /(`[\s\S]+?`)/;
    const charKeepGlobalRegex = /(`[\s\S]+?`)/g;
    const spaceSplitRegex = /\s+/;
    const combiningDiacriticMarksRegex = /[\u0300-\u036f]/g;
    const spaceAndKeepCombinedRegex = new RegExp(`(${spaceSplitRegex.source}|${config.keepRegex.source})`);
    // Match the canonical INSTARTc1::content::INEND format and retain legacy aliases.
    // Use two separate patterns to ensure start/end markers match correctly
    const clozeExtractionRegex1 = /\(\(c(\d+)::([\s\S]+?)\)\)/g;
    const clozeExtractionRegex2 = /\|\(c(\d+)::([\s\S]+?)\|\)/g;
    const clozeExtractionRegex3 = /INSTARTc(\d+)::([\s\S]+?)::INEND/g;
    const legacyClozeExtractionRegex3 = /INSTARTc(\d+)::([\s\S]+?)INEND/g;

    // --- HELPER FUNCTIONS ---

    const blockContentRegex = /<\s*(?:address|article|aside|blockquote|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|ul)(?:\s|>)/i;

    /** Wraps content without placing block elements inside an inline span. */
    const wrapClozeContent = (content, classes, attributes = "") => {
        const tagName = blockContentRegex.test(content) ? "div" : "span";
        return `<${tagName} class="${classes}"${attributes}>${content}</${tagName}>`;
    };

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
    
    /** Generates the final replacement string (blanks and/or hint). */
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
            const [content, hint] = rawContent.split("::", 2);

            // Reveal all answer content; emphasize only this card’s cloze number.
            if (isBack) {
                const strippedContent = stripKeepChars(content);
                return clozeNum === currentClozeNum
                    ? wrapClozeContent(strippedContent, "current-cloze", ' style="opacity:1;text-decoration-line:underline"')
                    : wrapClozeContent(strippedContent, "cloze-anything-other", ' style="text-decoration:underline solid var(--cloze-other-underline-color,rgba(255,204,0,.4));text-decoration-thickness:2px;text-underline-offset:5px"');
            }

            // On the front of the card, decide what to do with each cloze.
            if (clozeNum === currentClozeNum) {
                return createClozeReplacement(content, hint, "current-cloze");
            } else if (shouldShowCloze(clozeNum, currentClozeNum)) {
                return stripKeepChars(content);
            } else {
                return createClozeReplacement(content, hint, "other-cloze");
            }
        };

        // Process all supported cloze formats
        processedHTML = processedHTML.replace(clozeExtractionRegex1, processClozeMatch);
        processedHTML = processedHTML.replace(clozeExtractionRegex2, processClozeMatch);
        processedHTML = processedHTML.replace(clozeExtractionRegex3, processClozeMatch);
        processedHTML = processedHTML.replace(legacyClozeExtractionRegex3, processClozeMatch);

        clozeEl.innerHTML = processedHTML;
        clozeEl.classList.add("show"); // Make the processed content visible
    };

    render();

})();
