import { isProcessed, markProcessed } from "./_domUtils.js";

const TOOLTIP_RX = /\[\(\s*([^)\]]+?)\s*\)\]/g;

const renderTooltip = (content, showBullet = false) => `
  <span class="pronunciation-tooltip">
    ${showBullet ? "•" : ""}
    <span class="tooltiptext">${content.trim()}</span>
  </span>
`;

export function wrapPronunciations(rootSelector = ".hide_context", showBullet = false) {
  document.querySelectorAll(rootSelector).forEach((element) => {
    if (isProcessed(element, "processedPronunciation")) return;

    element.innerHTML = element.innerHTML.replace(TOOLTIP_RX, (_, pron) =>
      renderTooltip(pron, showBullet)
    );

    markProcessed(element, "processedPronunciation");
  });
}

