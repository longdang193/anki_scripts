const TOOLTIP_RX = /\[\(\s*([^)\]]+?)\s*\)\]/g;

const createTooltipElement = (content, showBullet = false) => {
  const tooltip = document.createElement("span");
  tooltip.className = "pronunciation-tooltip";
  if (showBullet) tooltip.textContent = "•";
  
  const tooltipText = document.createElement("span");
  tooltipText.className = "tooltiptext";
  tooltipText.textContent = content.trim();
  tooltip.append(tooltipText);
  
  return tooltip;
};

export function wrapPronunciations(rootSelector = ".hide_context", showBullet = false) {
  document.querySelectorAll(rootSelector).forEach((element) => {
    if (element.dataset.processedPronunciation) return;

    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null,
      false
    );

    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue;
      if (!text || !TOOLTIP_RX.test(text)) {
        TOOLTIP_RX.lastIndex = 0;
        continue;
      }

      TOOLTIP_RX.lastIndex = 0;
      const fragment = document.createDocumentFragment();
      let lastIndex = 0;
      let match;

      while ((match = TOOLTIP_RX.exec(text)) !== null) {
        if (match.index > lastIndex) {
          fragment.append(text.slice(lastIndex, match.index));
        }
        fragment.append(createTooltipElement(match[1], showBullet));
        lastIndex = match.index + match[0].length;
      }

      if (lastIndex < text.length) {
        fragment.append(text.slice(lastIndex));
      }

      node.parentNode.replaceChild(fragment, node);
    }

    element.dataset.processedPronunciation = "true";
  });
}

