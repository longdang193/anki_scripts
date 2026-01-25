import { isProcessed, markProcessed } from "./_domUtils.js";

export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (isProcessed(container, "processedSeparators")) return;

    // Find all <br> elements and replace each with a separator div
    // This approach works directly with the DOM, preserving all content and formatting
    const brElements = container.querySelectorAll("br");
    
    if (brElements.length === 0) {
      markProcessed(container, "processedSeparators");
      return;
    }
    
    // Convert NodeList to Array to avoid live collection issues
    Array.from(brElements).forEach((br) => {
      const separator = document.createElement("div");
      separator.className = itemClass;
      br.replaceWith(separator);
    });
    
    markProcessed(container, "processedSeparators");
  });
}

