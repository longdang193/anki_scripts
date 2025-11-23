export function applySeparators({
  selector = "[data-separators]",
  itemClass = "gv-separator-item",
} = {}) {
  document.querySelectorAll(selector).forEach((container) => {
    if (container.dataset.processedSeparators) return;

    // Work with the final HTML after all other scripts have processed it
    // Split content by <br> tags and insert separator divs between segments
    const html = container.innerHTML;
    
    // Split by <br> tags, preserving the content
    const segments = html.split(/<br\s*\/?>/gi);
    
    // Filter out empty segments and build new HTML with separators
    const nonEmptySegments = segments
      .map(segment => segment.trim())
      .filter(segment => segment !== '');
    
    if (nonEmptySegments.length === 0) {
      container.dataset.processedSeparators = "true";
      return;
    }
    
    // Build HTML: first segment, then separator + segment for each subsequent one
    const newHTML = nonEmptySegments
      .map((segment, index) => {
        // Add separator div before each segment except the first
        return index > 0 
          ? `<div class="${itemClass}"></div>${segment}`
          : segment;
      })
      .join('');
    
    container.innerHTML = newHTML;
    container.dataset.processedSeparators = "true";
  });
}

