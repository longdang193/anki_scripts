export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (container.dataset.processedSeparators) return;

    // Replace <br> tags with separator divs (preserves original structure)
    container.innerHTML = container.innerHTML.replace(
      /<br\s*\/?>/gi,
      `<div class="${itemClass}"></div>`
    );

    container.dataset.processedSeparators = "true";
  });
}

