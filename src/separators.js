import { isProcessed, markProcessed } from "./_domUtils.js";

const BLOCK_TAGS = new Set(["DIV", "LI", "P"]);

const createSeparator = (itemClass) => {
  const separator = document.createElement("div");
  separator.className = itemClass;
  return separator;
};

const replaceBreaks = (container, itemClass) => {
  Array.from(container.querySelectorAll("br")).forEach((br) => {
    br.replaceWith(createSeparator(itemClass));
  });
};

const insertBetweenBlockSiblings = (container, itemClass) => {
  const parents = [container, ...container.querySelectorAll("*")];

  parents.forEach((parent) => {
    const blockChildren = Array.from(parent.children)
      .filter(
        (child) =>
          BLOCK_TAGS.has(child.tagName) && !child.classList.contains(itemClass)
      );

    for (let index = 0; index < blockChildren.length - 1; index += 1) {
      const current = blockChildren[index];
      const next = blockChildren[index + 1];
      let sibling = current.nextElementSibling;
      let hasSeparator = false;

      while (sibling && sibling !== next) {
        if (sibling.classList.contains(itemClass)) {
          hasSeparator = true;
          break;
        }
        sibling = sibling.nextElementSibling;
      }

      if (!hasSeparator) parent.insertBefore(createSeparator(itemClass), next);
    }
  });
};

export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (isProcessed(container, "processedSeparators")) return;

    replaceBreaks(container, itemClass);
    insertBetweenBlockSiblings(container, itemClass);
    markProcessed(container, "processedSeparators");
  });
}
