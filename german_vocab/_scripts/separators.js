export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
  splitPattern = /<br\s*\/?>/i,
  trim = true,
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (container.dataset.processedSeparators) return;

    const fragments = container.innerHTML
      .split(splitPattern)
      .map((segment) => (trim ? segment.trim() : segment))
      .filter((segment) => segment && segment.length > 0);

    if (fragments.length === 0) return;

    container.innerHTML = "";

    fragments.forEach((segment) => {
      const item = document.createElement("div");
      item.className = itemClass;
      item.innerHTML = segment;
      container.appendChild(item);
    });

    container.dataset.processedSeparators = "true";
  });
}

