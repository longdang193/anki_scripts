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

const replacePronunciationText = (node, showBullet) => {
  const text = node.nodeValue;
  if (!text) return false;

  TOOLTIP_RX.lastIndex = 0;
  const fragment = document.createDocumentFragment();
  let lastIndex = 0;
  let matched = false;
  let match;

  while ((match = TOOLTIP_RX.exec(text)) !== null) {
    matched = true;
    if (match.index > lastIndex) fragment.append(text.slice(lastIndex, match.index));
    fragment.append(createTooltip(match[1], showBullet));
    lastIndex = TOOLTIP_RX.lastIndex;
  }

  if (!matched) return false;
  if (lastIndex < text.length) fragment.append(text.slice(lastIndex));
  node.parentNode.replaceChild(fragment, node);
  return true;
};

export function wrapPronunciations(rootSelector = ".hide_context", showBullet = false) {
  document.querySelectorAll(rootSelector).forEach((element) => {
    if (isProcessed(element, "processedPronunciation")) return;

    getTextNodes(element).forEach((node) => {
      const parent = node.parentNode;
      if (parent && parent.tagName !== "SCRIPT" && parent.tagName !== "STYLE") {
        replacePronunciationText(node, showBullet);
      }
    });

    markProcessed(element, "processedPronunciation");
  });
}

