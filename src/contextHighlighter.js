import { escapeRegExp, markProcessed, isProcessed } from "./_domUtils.js";

const VARIANT_SPLIT_RX = /[\n;,/]+/;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE"]);

const buildWordsList = ({ word = "", baseForm = "", variants = "" }) => {
  const words = new Set();
  const add = (value) => {
    const trimmed = value?.trim();
    if (trimmed) {
      words.add(trimmed);
    }
  };

  add(word);
  add(baseForm);

  for (const variant of (variants || "").split(VARIANT_SPLIT_RX)) {
    add(variant);
  }

  return Array.from(words)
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
  if (!text) {
    return;
  }

  regex.lastIndex = 0;
  const firstMatch = regex.exec(text);
  if (!firstMatch) {
    regex.lastIndex = 0;
    return;
  }

  const fragment = document.createDocumentFragment();
  let lastIndex = 0;
  let match = firstMatch;

  do {
    if (match.index > lastIndex) {
      fragment.append(text.slice(lastIndex, match.index));
    }
    const bold = document.createElement("b");
    bold.textContent = match[0];
    fragment.append(bold);
    lastIndex = match.index + match[0].length;
  } while ((match = regex.exec(text)) !== null);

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
      if (parent && !SKIP_TAGS.has(parent.tagName)) {
        applyBoldToNode(node, regex);
      }
    }

    markProcessed(element, "processedBold");
  });
}
