const escapeRegExp = (value = "") =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const unique = (arr = []) => [...new Set(arr.filter(Boolean))];

const normalizeList = (value = "") =>
  value
    .split(/[\n;,/]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

const buildWordsList = ({ word = "", baseForm = "", variants = "" }) => {
  const list = [];
  const pushValue = (val) => {
    if (!val) return;
    list.push(val.trim());
  };

  pushValue(word);
  if (baseForm && baseForm.toLowerCase() !== word.toLowerCase()) {
    pushValue(baseForm);
  }

  normalizeList(variants).forEach((entry) => {
    if (
      entry &&
      entry.toLowerCase() !== word.toLowerCase() &&
      entry.toLowerCase() !== baseForm.toLowerCase()
    ) {
      pushValue(entry);
    }
  });

  return unique(list).sort((a, b) => b.length - a.length);
};

const createWholeWordRegex = (words) => {
  if (!words.length) return null;
  const pattern = words.map(escapeRegExp).join("|");
  return new RegExp(`\\b(${pattern})\\b`, "gi");
};

const shouldSkipNode = (node) => {
  if (!node || !node.parentNode) return true;
  const tag = node.parentNode.tagName;
  return tag === "SCRIPT" || tag === "STYLE";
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
    const { index } = match;
    if (index > lastIndex) {
      fragment.append(text.slice(lastIndex, index));
    }
    const bold = document.createElement("b");
    bold.textContent = match[0];
    fragment.append(bold);
    lastIndex = index + match[0].length;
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
    if (element.dataset.processedBold) return;

    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null,
      false
    );

    let currentNode;
    while ((currentNode = walker.nextNode())) {
      if (shouldSkipNode(currentNode)) continue;
      applyBoldToNode(currentNode, regex);
    }

    element.dataset.processedBold = "true";
  });
}

