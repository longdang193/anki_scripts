import { getTextNodes, isProcessed, markProcessed } from "./_domUtils.js";

const TOOLTIP_RX = /\[\(\s*([^)\]]+?)\s*\)\]/g;

const createTooltip = (content, showBullet = false) => {
  const wrapper = document.createElement("span");
  wrapper.className = "pronunciation-tooltip";

  if (showBullet) wrapper.append("•");

  const tooltip = document.createElement("span");
  tooltip.className = "tooltiptext";
  tooltip.textContent = content.trim();
  wrapper.append(tooltip);

  return wrapper;
};

const isProcessableTextNode = (node) => {
  const parent = node.parentNode;
  return parent && parent.tagName !== "SCRIPT" && parent.tagName !== "STYLE";
};

const findTextPosition = (textNodes, offset) => {
  let cursor = 0;

  for (const node of textNodes) {
    const length = node.nodeValue.length;
    if (offset <= cursor + length) {
      return { node, offset: offset - cursor };
    }
    cursor += length;
  }

  const node = textNodes[textNodes.length - 1];
  return { node, offset: node.nodeValue.length };
};

const replacePronunciationRanges = (element, showBullet) => {
  const textNodes = getTextNodes(element).filter(isProcessableTextNode);
  if (!textNodes.length) return false;

  const text = textNodes.map((node) => node.nodeValue).join("");
  TOOLTIP_RX.lastIndex = 0;
  const matches = [];
  let match;

  while ((match = TOOLTIP_RX.exec(text)) !== null) {
    matches.push(match);
  }

  for (const match of matches.reverse()) {
    const start = findTextPosition(textNodes, match.index);
    const end = findTextPosition(textNodes, match.index + match[0].length);
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    range.deleteContents();
    range.insertNode(createTooltip(match[1], showBullet));
  }

  return matches.length > 0;
};

export function wrapPronunciations(rootSelector = ".hide_context", showBullet = false) {
  document.querySelectorAll(rootSelector).forEach((element) => {
    if (isProcessed(element, "processedPronunciation")) return;

    replacePronunciationRanges(element, showBullet);

    markProcessed(element, "processedPronunciation");
  });
}

