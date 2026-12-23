// Display annotations only; the original field value is never edited.
const TOOLTIP_RX = /\[\(\s*([^\[\]\r\n]+?)\s*\)\]/g;
const SKIP = [
  "script", "style", "template", "textarea", "input", "select", "button",
  "pre", "code", "svg", "math", "[hidden]:not([data-gv-adaptive-word])", "[aria-hidden=true]",
  "[contenteditable=true]", "[inert]", ".pronunciation-tooltip", ".gv-hidden",
  ".tf-matching-hidden", "#gv-data-cache", "#at-fields", "#tf-items-raw",
  "#tf-items-solution-raw", ".cloze-anything-unit--hidden",
  ".mermaid", "[data-pronunciation-skip]",
].join(",");
const BLOCKS = new Set("ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P SECTION TABLE TBODY TD TH THEAD TR UL".split(" "));
const boundDocuments = new WeakSet();

export function stripPronunciationAnnotations(text) {
  return String(text ?? "").replace(TOOLTIP_RX, (marker, content) =>
    content.trim() ? "" : marker);
}

function bindInteraction(doc) {
  if (boundDocuments.has(doc)) return;
  boundDocuments.add(doc);
  // Delegation also supports tooltips inserted dynamically on later cards.
  const tooltipFrom = event => event.target?.closest?.(".pronunciation-tooltip");
  doc.addEventListener("click", event => {
    const tooltip = tooltipFrom(event);
    if (!tooltip) return;
    event.preventDefault();
    event.stopPropagation();
    tooltip.focus({ preventScroll: true });
  }, true);
  doc.addEventListener("keydown", event => {
    if (!tooltipFrom(event) || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

function createTooltip(doc, marker, content, showBullet) {
  const wrapper = doc.createElement("span");
  wrapper.className = "pronunciation-tooltip";
  wrapper.dataset.pronunciationSource = marker;
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "button");
  wrapper.setAttribute("aria-label", "Pronunciation: " + content.trim());

  if (showBullet) wrapper.append("•");
  const tooltip = doc.createElement("span");
  tooltip.className = "tooltiptext";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = content.trim();
  wrapper.append(tooltip);
  return wrapper;
}

function isSkipped(element) {
  return element.matches(SKIP) || element.style?.display === "none" ||
    element.style?.visibility === "hidden";
}

// Never match across block/field boundaries, skipped content or line breaks.
// Inline formatting inside a single marker is supported.
function textRuns(root) {
  const runs = [];
  let nodes = [];
  const flush = () => {
    if (nodes.length) runs.push(nodes);
    nodes = [];
  };
  function visit(node) {
    if (node.nodeType === 3) {
      if (node.nodeValue) nodes.push(node);
      return;
    }
    if (node.nodeType !== 1) return;
    if (isSkipped(node)) {
      flush();
      return;
    }
    const boundary = node !== root &&
      (BLOCKS.has(node.tagName) || node.hasAttribute("data-pronunciation-field"));
    if (boundary) flush();
    for (const child of node.childNodes) visit(child);
    if (boundary) flush();
  }
  visit(root);
  flush();
  return runs;
}

function findPosition(nodes, offset, end) {
  let cursor = 0;
  for (const node of nodes) {
    const next = cursor + node.nodeValue.length;
    if (offset < next || (end && offset === next)) {
      return { node, offset: offset - cursor };
    }
    cursor = next;
  }
  const node = nodes[nodes.length - 1];
  return { node, offset: node.nodeValue.length };
}

function replaceRun(doc, nodes, showBullet) {
  const text = nodes.map(node => node.nodeValue).join("");
  const matches = [...text.matchAll(TOOLTIP_RX)]
    .filter(match => match[1].trim())
    .map(match => ({
      marker: match[0],
      content: match[1],
      start: findPosition(nodes, match.index, false),
      end: findPosition(nodes, match.index + match[0].length, true),
    }));
  for (const match of matches.reverse()) {
    const range = doc.createRange();
    range.setStart(match.start.node, match.start.offset);
    range.setEnd(match.end.node, match.end.offset);
    range.deleteContents();
    range.insertNode(createTooltip(doc, match.marker, match.content, showBullet));
  }
  return matches.length;
}

export function wrapPronunciations(rootSelector = ".hide_context", showBullet = false) {
  const roots = typeof rootSelector === "string" ? document.querySelectorAll(rootSelector) :
    rootSelector?.nodeType === 1 ? [rootSelector] : rootSelector ?? [];
  for (const root of roots) {
    if (!root?.isConnected || root.nodeType !== 1 || root.closest(SKIP)) continue;
    // Native textContent is a cheap necessary condition for a marker, even
    // when its opening characters span inline nodes. Avoid walking all those
    // nodes on ordinary fields and already-rendered annotation-free cards.
    if (!root.textContent.includes("[(")) continue;
    // Hidden inline-style ancestors should not be touched either.
    let hidden = false;
    for (let ancestor = root; ancestor; ancestor = ancestor.parentElement) {
      if (isSkipped(ancestor)) { hidden = true; break; }
    }
    if (hidden) continue;
    // Existing tooltip spans are boundaries, so rerendered/new content can
    // be processed without marking an entire field permanently processed.
    const doc = root.ownerDocument;
    let count = 0;
    for (const nodes of textRuns(root)) count += replaceRun(doc, nodes, showBullet);
    if (count) bindInteraction(doc);
  }
}
