export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (container.dataset.processedSeparators) return;

    // Find all <br> elements and replace each with a separator div
    // This approach works directly with the DOM, preserving all content and formatting
    const brElements = container.querySelectorAll("br");
    
    if (brElements.length === 0) {
      container.dataset.processedSeparators = "true";
      return;
    }
    
    // Convert NodeList to Array to avoid live collection issues
    Array.from(brElements).forEach((br) => {
      const separator = document.createElement("div");
      separator.className = itemClass;
      br.replaceWith(separator);
    });
    
    container.dataset.processedSeparators = "true";
  });
}

