import { isProcessed, markProcessed } from "./_domUtils.js";

const TOOLTIP_RX = /\[\(\s*([^)\]]+?)\s*\)\]/g;

const renderTooltip = (content) => `
  <span class="pronunciation-tooltip">
    <span class="tooltiptext">${content.trim()}</span>
  </span>
`;

export function wrapPronunciations(rootSelector = ".hide_context") {
  document.querySelectorAll(rootSelector).forEach((element) => {
    if (isProcessed(element, "processedPronunciation")) return;

    const html = element.innerHTML;
    TOOLTIP_RX.lastIndex = 0;
    if (!TOOLTIP_RX.test(html)) {
      markProcessed(element, "processedPronunciation");
      return;
    }
    TOOLTIP_RX.lastIndex = 0;
    element.innerHTML = html.replace(TOOLTIP_RX, (_, pron) => renderTooltip(pron));

    markProcessed(element, "processedPronunciation");
  });
}

