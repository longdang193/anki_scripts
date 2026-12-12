const NOTE_LINK_PATTERN = /\[((?:[^\[]|\\\[)*)\|nid(\d{13})\]/g;
const NON_PROSE_SELECTOR = "a, style, script, template, #gv-data-cache";

function getNoteLinkHref(nid) {
  if (
    document.documentElement.classList.contains("iphone") ||
    document.documentElement.classList.contains("ipad")
  ) {
    return `anki://x-callback-url/search?query=nid%3a${nid}`;
  }

  if (window.AnkiDroidJS) {
    try {
      window.jsAPI ||= new AnkiDroidJS({
        version: "0.0.3",
        developer: "github.com/gugutu"
      });
      return `javascript:window.jsAPI.ankiSearchCard('nid:${nid}')`;
    } catch (error) {
      console.warn("AnkiDroidJS unavailable", error);
    }
  }

  return `https://ankiuser.net/edit/${nid}`;
}

function replaceTextNodeLinks(textNode) {
  const source = textNode.nodeValue || "";
  const pattern = new RegExp(NOTE_LINK_PATTERN.source, "g");
  const matches = [...source.matchAll(pattern)];
  if (matches.length === 0) return 0;

  const fragment = document.createDocumentFragment();
  let cursor = 0;

  matches.forEach((match) => {
    if (match.index > cursor) {
      fragment.appendChild(document.createTextNode(source.slice(cursor, match.index)));
    }

    const anchor = document.createElement("a");
    anchor.className = "noteLink";
    anchor.setAttribute("href", getNoteLinkHref(match[2]));
    anchor.textContent = match[1].replace(/\\\[/g, "[");
    fragment.appendChild(anchor);
    cursor = match.index + match[0].length;
  });

  if (cursor < source.length) {
    fragment.appendChild(document.createTextNode(source.slice(cursor)));
  }

  textNode.parentNode.replaceChild(fragment, textNode);
  return matches.length;
}

/**
 * Converts note-link markers in selected card fields without reparsing their HTML.
 * Text inside existing anchors, hidden hint caches, and non-prose elements is ignored.
 * @param {ParentNode} root - Card root or document containing the fields.
 * @param {string[]} selectors - Selectors for eligible displayed fields.
 * @returns {number} Number of note links created.
 */
export function renderNoteLinks(root = document, selectors = [".linkRender"]) {
  if (window.AnkiNoteLinkerIsActive || !root?.querySelectorAll) return 0;

  const fields = new Set();
  selectors.forEach((selector) => {
    root.querySelectorAll(selector).forEach((field) => fields.add(field));
    if (root.matches?.(selector)) fields.add(root);
  });

  let linkCount = 0;
  fields.forEach((field) => {
    if (field.closest?.("#gv-data-cache")) return;

    const walker = document.createTreeWalker(
      field,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue || !node.parentElement) return NodeFilter.FILTER_REJECT;
          return node.parentElement.closest(NON_PROSE_SELECTOR)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) textNodes.push(node);
    textNodes.forEach((textNode) => {
      linkCount += replaceTextNodeLinks(textNode);
    });
  });

  return linkCount;
}
