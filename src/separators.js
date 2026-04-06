import { isProcessed, markProcessed } from "./_domUtils.js";

const BREAK_RUN_RX = /(?:<br\s*\/?>\s*)+/gi;
const EMPTY_BLOCK_BREAK_RX = /<(div|p)\b[^>]*>\s*(?:&nbsp;|\s|<br\s*\/?>)*<\/\1>/gi;
const HAS_BREAK_RX = /<br\s*\/?>/i;
const TRAILING_BREAK_RUN_RX = /(?:<br\s*\/?>\s*)+$/i;

function buildSeparatorHtml(itemClass, trailing = false) {
  return trailing
    ? `<div class="${itemClass} ${itemClass}--trailing"></div>`
    : `<div class="${itemClass}"></div>`;
}

export function replaceBreakRunsWithSeparators(html, itemClass = "gv-separator-item") {
  if (!html) return html;

  const separatorHtml = buildSeparatorHtml(itemClass);
  const hadTrailingBreakRun = TRAILING_BREAK_RUN_RX.test(html);
  const normalizedBreakHtml = html.replace(EMPTY_BLOCK_BREAK_RX, "<br>");
  const normalizedHtml = normalizedBreakHtml.replace(BREAK_RUN_RX, separatorHtml);

  if (!hadTrailingBreakRun) {
    return normalizedHtml;
  }

  return normalizedHtml.endsWith(separatorHtml)
    ? `${normalizedHtml.slice(0, -separatorHtml.length)}${buildSeparatorHtml(itemClass, true)}`
    : normalizedHtml;
}

export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (isProcessed(container, "processedSeparators")) return;

    if (!container.innerHTML || !HAS_BREAK_RX.test(container.innerHTML)) {
      markProcessed(container, "processedSeparators");
      return;
    }

    container.innerHTML = replaceBreakRunsWithSeparators(container.innerHTML, itemClass);
    markProcessed(container, "processedSeparators");
  });
}
