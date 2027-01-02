import { escapeRegExp, getTextNodes, markProcessed, isProcessed } from "./_domUtils.js";

export const normalizeMatchTerm = (value) => String(value ?? "")
  .replace(/\s+/gu, " ")
  .replace(/\s*(?:\.{3}|…)\s*$/u, "")
  .trim();

export const buildWordsList = ({ word = "", baseForm = "", variants = "" }) => {
  const words = new Set();
  const add = (value) => {
    const normalized = normalizeMatchTerm(value);
    if (normalized) words.add(normalized);
  };
  
  add(word);
  if (baseForm) add(baseForm);
  
  (variants || "")
    .split(/[\n;,/]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .forEach(add);
  
  return Array.from(words)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
};

const createWholeWordRegex = (words) => {
  if (!words.length) return null;
  const pattern = words.map(escapeRegExp).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}_])(${pattern})(?![\\p{L}\\p{N}_])`, "giu");
};

const applyBoldToNode = (node, regex) => {
  if (!node || !regex) return;
  const text = node.nodeValue;
  if (!text || !regex.test(text)) {
    regex.lastIndex = 0;
    return;
  }

  regex.lastIndex = 0;
  const fragment = document.createDocumentFragment();
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      fragment.append(text.slice(lastIndex, match.index));
    }
    const bold = document.createElement("b");
    bold.textContent = match[0];
    fragment.append(bold);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    fragment.append(text.slice(lastIndex));
  }

  node.parentNode.replaceChild(fragment, node);
};

/** Hide internal import receipts on the reviewer, not in the actual Anki note. */
export function renderReviewerTags(root = document) {
  root.querySelectorAll(".gv-tag-float").forEach((element) => {
    const tags = (element.textContent || "").trim().split(/\s+/u).filter(Boolean);
    const visible = tags.filter(tag => !/^vocab_capture::/i.test(tag));
    // Preserve existing tag markup when there is nothing to filter.
    if (visible.length !== tags.length) element.textContent = visible.join(" ");
    if (element.hidden !== (visible.length === 0)) element.hidden = visible.length === 0;
  });
}

export function boldMatchingContext(data = {}) {
  // Existing deployed vocabulary backs already call this shared reviewer decorator.
  // Formatting tags here lets a media-only update fix old cards without recreating them.
  renderReviewerTags();
  const words = buildWordsList(data);
  const regex = createWholeWordRegex(words);
  if (!regex) return;

  document.querySelectorAll(".hide_context").forEach((element) => {
    if (isProcessed(element, "processedBold")) return;
    // Vocabulary Capture's explicit manual choices (including no bold text)
    // and source-grounded bold nodes are authoritative.
    if (element.querySelector('span[data-vocab-capture-emphasis="manual"], b[data-vocab-capture="1"]')) {
      markProcessed(element, "processedBold");
      return;
    }

    getTextNodes(element).forEach((node) => {
      const parent = node.parentNode;
      if (parent && parent.tagName !== "SCRIPT" && parent.tagName !== "STYLE") {
        applyBoldToNode(node, regex);
      }
    });

    markProcessed(element, "processedBold");
  });
}

