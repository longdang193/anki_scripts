import { escapeRegExp, markProcessed, isProcessed } from "./_domUtils.js";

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

export function boldMatchingContext(data = {}) {
  const words = buildWordsList(data);
  const regex = createWholeWordRegex(words);
  if (!regex) return;

  document.querySelectorAll(".hide_context").forEach((element) => {
    if (isProcessed(element, "processedBold")) return;

    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null,
      false
    );

    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentNode;
      if (parent && parent.tagName !== "SCRIPT" && parent.tagName !== "STYLE") {
        applyBoldToNode(node, regex);
      }
    }

    markProcessed(element, "processedBold");
  });
}

