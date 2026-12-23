// Adaptive language clozes. Existing ClozeAnything profiles and typed answers
// are deliberately not used here; share its marker grammar and WORD blur media.
import { loadExcludeWords, countRevealableLetters, renderRevealableText } from "./_blurReveal.js";
import { bindHintRevealShortcut } from "./_gv_hintReveal.js";
import { wrapPronunciations } from "./_pronunciationTooltips.js";

const WAIT_MS = 850;
const WORD = /[\p{L}][\p{L}\p{M}]*/gu;
const ANNOTATION = /\[\(\s*([^\[\]\r\n]+?)\s*\)\]/g;
const EMPTY_EXCLUSIONS = new Set();
const MERMAID_CODE = "pre > code.mermaid, pre > code.language-mermaid";
const SVG_NS = "http://www.w3.org/2000/svg";
const BLOCKS = new Set("ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TBODY TD TH THEAD TR UL".split(" "));
const SKIP = "script, style, template, input, textarea, select, button, svg, math, [hidden], [aria-hidden=true]";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const validDays = days => Number.isInteger(days) && days >= 0;
const normalized = text => text.normalize("NFC").toLowerCase();

export function langclozeStage(days) {
  return !validDays(days) || days < 14 ? "limited" : days <= 31 ? "initial" : "full";
}

async function androidDays() {
  const api = new AnkiDroidJS({
    version: "0.0.3", developer: "https://github.com/longdang193/anki_scripts"
  });
  const first = await api.ankiGetCardId();
  if (!first.success) return null;
  const [type, interval] = await Promise.all([api.ankiGetCardType(), api.ankiGetCardInterval()]);
  const last = await api.ankiGetCardId();
  return last.success && first.value === last.value && type.success && type.value === 2 &&
    interval.success && validDays(interval.value) ? interval.value : null;
}

async function desktopDays(root, deadline) {
  // Use the existing question-ticket bridge, including its late-init contract.
  while (root.isConnected && performance.now() < deadline) {
    const bridge = globalThis.gvAdaptiveWordDesktop;
    if (typeof globalThis.anki?.mutateNextCardStates === "function" && typeof bridge?.read === "function") {
      const reading = bridge.read(root);
      if (validDays(reading)) return reading;
      if (typeof reading?.then === "function") {
        const days = await reading;
        return validDays(days) ? days : null;
      }
    }
    await delay(Math.min(20, Math.max(0, deadline - performance.now())));
  }
  return null;
}

async function reviewDays(root) {
  let timer;
  try {
    return await Promise.race([
      typeof AnkiDroidJS === "function" ? androidDays() : desktopDays(root, performance.now() + WAIT_MS),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), WAIT_MS); })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function clozeParser(root) {
  const deadline = performance.now() + WAIT_MS;
  do {
    const parser = globalThis.ClozeAnything;
    if (typeof parser?.parseClozeRanges === "function" && typeof parser?.parseCardNumber === "function") return parser;
    await delay(20);
  } while (root.isConnected && performance.now() < deadline);
  throw new Error("ClozeAnything media is unavailable");
}

// Map the rendered HTML's text to offsets. Inline styling must not create
// artificial word boundaries; line breaks and block elements must.
function collectField(field) {
  let text = "";
  const segments = [];
  function visit(node) {
    if (node.nodeType === 3) {
      const start = text.length;
      text += node.nodeValue;
      if (text.length > start) segments.push({ node, start, end: text.length });
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.matches(SKIP) || node.matches(MERMAID_CODE) || node.tagName === "IMG") {
      text += "\n";
      return;
    }
    const boundary = BLOCKS.has(node.tagName) ||
      (node.namespaceURI === SVG_NS && node.localName === "tspan" && node.hasAttribute("x") && node.hasAttribute("dy"));
    if (boundary) text += "\n";
    for (const child of node.childNodes) visit(child);
    if (boundary) text += "\n";
  }
  for (const child of field.childNodes) visit(child);
  return { text, segments };
}

function overlaps(a, b) { return a.start < b.end && b.start < a.end; }

function planOccurrence(range, current, stage, excludes, back, extraReveal = 0) {
  const active = range.number === current;
  const omitted = [];
  const annotations = [...range.text.matchAll(ANNOTATION)]
    .filter(match => match[1].trim())
    .map(match => ({ start: match.index, end: match.index + match[0].length }));
  // The old parser removes backtick keep delimiters from the displayed answer.
  for (const match of range.text.matchAll(/[\x60]([^\x60]+?)[\x60]/g)) {
    omitted.push({ start: match.index, end: match.index + 1 });
    omitted.push({ start: match.index + match[0].length - 1, end: match.index + match[0].length });
  }

  let selected = [];
  if (active && !back) {
    const words = [...range.text.matchAll(WORD)].map(match => ({
      text: match[0], start: match.index, end: match.index + match[0].length,
      total: countRevealableLetters(match[0], EMPTY_EXCLUSIONS)
    })).filter(word => !excludes.has(normalized(word.text)) &&
      !annotations.some(annotation => overlaps(word, annotation)));
    if (stage === "limited") {
      // The approved prototype uses one eligible word up through 3, then two.
      // Stable longest-first selection also treats duplicate words as separate occurrences.
      selected = words.sort((a, b) => b.total - a.total || a.start - b.start)
        .slice(0, words.length > 3 ? 2 : 1);
    } else {
      selected = words;
    }
    // A pronunciation annotation may spell out a still-hidden answer; it belongs on the back.
    omitted.push(...annotations);
  }
  const groups = selected.map(word => ({
    ...word, start: word.start + range.contentStart, end: word.end + range.contentStart,
    prefix: (stage === "initial" ? 1 : 0) + extraReveal, pending: [], cursor: 0
  })).filter(group => group.total > group.prefix);
  const operations = [
    ...omitted.map(op => ({
      start: op.start + range.contentStart, end: op.end + range.contentStart, omit: true
    })),
    ...groups.map(group => ({ start: group.start, end: group.end, group }))
  ].sort((a, b) => a.start - b.start);
  return { ...range, active, groups, operations };
}

function appendContent(target, text, from, to, plan) {
  let cursor = from;
  let index = plan.operationIndex ?? 0;
  while (index < plan.operations.length && plan.operations[index].end <= from) index++;
  plan.operationIndex = index;
  for (; index < plan.operations.length && plan.operations[index].start < to; index++) {
    const op = plan.operations[index];
    if (op.end <= cursor) continue;
    const start = Math.max(cursor, op.start), end = Math.min(to, op.end);
    if (start > cursor) target.append(text.slice(cursor, start));
    if (!op.omit) {
      const group = op.group;
      const offset = countRevealableLetters(text.slice(group.start, start), EMPTY_EXCLUSIONS);
      // The exclusion decision belongs to the whole word, not to an inline fragment.
      const fragment = renderRevealableText(text.slice(start, end), Math.max(0, group.prefix - offset), EMPTY_EXCLUSIONS);
      const svg = target.namespaceURI === SVG_NS;
      const wordPart = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("span");
      wordPart.setAttribute("class", "langcloze-word-part");
      if (svg) {
        // CSS blur on individual SVG text runs is not reliable in every WebView.
        // Use a non-answer glyph until reveal; the graph retains its measured layout.
        for (const child of [...fragment.childNodes]) {
          if (child.nodeType === 3) { wordPart.append(child); continue; }
          const letter = document.createElementNS(SVG_NS, "tspan");
          letter.setAttribute("class", "blurred-rest");
          letter.setAttribute("aria-hidden", "true");
          letter.dataset.langclozeCharacter = child.textContent;
          letter.textContent = "\u2022";
          group.pending.push(letter);
          wordPart.append(letter);
        }
      } else {
        for (const letter of fragment.querySelectorAll(".blurred-rest")) {
          letter.setAttribute("aria-hidden", "true");
          group.pending.push(letter);
        }
        wordPart.append(fragment);
      }
      target.append(wordPart);
    }
    cursor = end;
  }
  if (cursor < to) target.append(text.slice(cursor, to));
}

function renderPlans(text, segments, plans, back) {
  let planIndex = 0;
  for (const { node, start, end } of segments) {
    while (planIndex < plans.length && plans[planIndex].end <= start) planIndex++;
    if (planIndex === plans.length || plans[planIndex].start >= end) continue;
    const fragment = document.createDocumentFragment();
    let cursor = start;
    for (let i = planIndex; i < plans.length && plans[i].start < end; i++) {
      const plan = plans[i];
      if (plan.start > cursor) fragment.append(text.slice(cursor, plan.start));
      const lo = Math.max(start, plan.contentStart), hi = Math.min(end, plan.contentEnd);
      if (lo < hi) {
        const svg = node.parentElement?.namespaceURI === SVG_NS;
        const piece = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("span");
        piece.setAttribute("class", plan.active ? "current-cloze" : "cloze-anything-other");
        appendContent(piece, text, lo, hi, plan);
        fragment.append(piece);
      }
      if (!back && plan.active && plan.hint && plan.end > start && plan.end <= end) {
        const hint = document.createElement("span");
        hint.className = "langcloze-explicit-hint";
        hint.textContent = " " + plan.hint;
        fragment.append(hint);
      }
      cursor = Math.min(end, plan.end);
    }
    if (cursor < end) fragment.append(text.slice(cursor, end));
    node.replaceWith(fragment);
  }
  return plans.flatMap(plan => plan.groups);
}

function renderField(field, parser, current, stage, excludes, back) {
  const { text, segments } = collectField(field);
  const plans = parser.parseClozeRanges(text).map(range => planOccurrence(range, current, stage, excludes, back));
  return renderPlans(text, segments, plans, back);
}

// Mermaid owns its syntax and layout. Never count diagram commands/HTML tags as
// words; apply the same masking plan to the actual rendered label text.
function renderDiagramOccurrence(container, replacement, stage, excludes, steps) {
  let text = "";
  const segments = [];
  for (const label of container.querySelectorAll("foreignObject, svg text")) {
    if (label.localName === "text" && label.namespaceURI !== SVG_NS) continue;
    if (label.localName === "text" && label.closest("foreignObject")) continue;
    const run = collectField(label);
    const offset = text.length;
    for (const segment of run.segments) segments.push({
      node: segment.node, start: segment.start + offset, end: segment.end + offset
    });
    text += run.text + "\n";
  }
  const marker = replacement.marker;
  const start = text.indexOf(marker);
  const contentStart = start + marker.length;
  const contentEnd = text.indexOf(marker, contentStart);
  if (start < 0 || contentEnd < 0 || text.indexOf(marker, contentEnd + marker.length) >= 0) {
    throw new Error("Mermaid did not preserve the cloze occurrence markers");
  }
  const plan = planOccurrence({
    number: replacement.current ? 1 : 2, start, end: contentEnd + marker.length,
    contentStart, contentEnd, text: text.slice(contentStart, contentEnd), hint: ""
  }, 1, stage, excludes, replacement.back, steps);
  return renderPlans(text, segments, [plan], replacement.back);
}

function prepareDiagrams(cloze, parser) {
  const pending = new Map();
  for (const code of cloze.querySelectorAll(MERMAID_CODE)) {
    if (!parser.parseClozeRanges(code.textContent).length &&
        !/(?:\(\(c|\|\(c|INSTARTc)\d+::/.test(code.textContent)) continue;
    // The raw diagram source contains the answer. It must not be visible while
    // Mermaid renders or if the unique occurrence markers cannot be recovered.
    code.dataset.langclozeDiagram = "true";
    const status = document.createElement("div");
    status.className = "langcloze-diagram-status";
    status.setAttribute("role", "status");
    status.textContent = "Rendering cloze diagram\u2026";
    code.parentElement.before(status);
    code.parentElement.hidden = true;
    pending.set(code, status);
  }
  return pending;
}

function reveal(letter) {
  if (letter.dataset.langclozeCharacter) {
    letter.textContent = letter.dataset.langclozeCharacter;
    delete letter.dataset.langclozeCharacter;
  }
  letter.classList.remove("blurred-rest");
  letter.classList.add("revealed-char");
  letter.removeAttribute("aria-hidden");
}

function nextLetter(group) {
  while (group.cursor < group.pending.length && !group.pending[group.cursor].classList.contains("blurred-rest")) {
    group.cursor++;
  }
  return group.pending[group.cursor];
}

// Do not expose a question when a partial media sync omitted its CSS.
async function ensureConcealment(root) {
  let marker = root.querySelector(".blurred-rest");
  let probe;
  if (!marker && root.querySelector("[data-langcloze-diagram]")) {
    probe = document.createElement("span");
    probe.className = "blurred-rest";
    probe.textContent = "x";
    root.append(probe);
    marker = probe;
  }
  if (!marker) return;
  const deadline = performance.now() + 350;
  try {
    do {
      if (!root.isConnected) return;
      if (getComputedStyle(marker).filter === "blur(8px)") return;
      await delay(20);
    } while (performance.now() < deadline);
    throw new Error("Langcloze blur stylesheet is unavailable");
  } finally {
    probe?.remove();
  }
}

function bindHints(root, groups) {
  const button = root.querySelector("[data-langcloze-hint]");
  if (!button) return null;
  let steps = 0;
  const update = () => { button.disabled = !groups.some(group => nextLetter(group)); };
  button.addEventListener("click", () => {
    if (!root.isConnected) return;
    steps++;
    for (const group of groups) {
      const letter = nextLetter(group);
      if (letter) { reveal(letter); group.cursor++; }
    }
    update();
  });
  root.addEventListener("click", event => {
    const letter = event.target?.closest?.(".blurred-rest");
    if (!letter || !root.contains(letter)) return;
    if (letter.closest("a")) { event.preventDefault(); event.stopPropagation(); }
    reveal(letter);
    update();
  });
  update();
  bindHintRevealShortcut(() => button.click(), "8", event =>
    root.isConnected && !root.hidden && !button.disabled &&
    !event?.repeat && !event?.ctrlKey && !event?.altKey && !event?.metaKey);
  return { update, steps: () => steps };
}

export async function initLangcloze(root) {
  if (!root?.isConnected || root.dataset.langclozeStarted) return;
  root.dataset.langclozeStarted = "true";
  const back = root.hasAttribute("data-langcloze-back");
  const cloze = back ? root : root.querySelector("#cloze");
  const status = back ? null : root.parentElement?.querySelector("[data-langcloze-status]");
  try {
    const [parser, days, rawExcludes] = await Promise.all([
      clozeParser(root), back ? null : reviewDays(root),
      back ? [] : loadExcludeWords("_blur-exclude-words.txt")
    ]);
    if (!root.isConnected || !cloze?.isConnected || root.dataset.langclozeReady) return;
    const stage = langclozeStage(days);
    const excludes = new Set(Array.from(rawExcludes, normalized));
    const current = parser.parseCardNumber(cloze.dataset.card);
    const fields = [...cloze.querySelectorAll("[data-langcloze-field]")];
    const pending = prepareDiagrams(cloze, parser);
    let hints;
    const groups = fields.flatMap(field => renderField(field, parser, current, stage, excludes, back));
    if (!back) {
      await ensureConcealment(root);
      if (!root.isConnected) return;
      hints = bindHints(root, groups);
    } else {
      // Match the inherited TF answer presentation after removing its cloze markers.
      const bool = cloze.querySelector("#boolContainer");
      if (bool) {
        const value = bool.textContent.trim().toUpperCase();
        bool.style.color = value === "TRUE" ? "green" : value === "FALSE" ? "red" : "";
        bool.style.fontWeight = "normal";
      }
    }
    let diagramTimeout;
    const finishPending = code => {
      pending.delete(code);
      if (!pending.size) clearTimeout(diagramTimeout);
    };
    cloze.__langclozeDiagram = {
      apply(container, replacement) {
        return renderDiagramOccurrence(container, replacement, stage, excludes, hints?.steps() ?? 0);
      },
      finish(code, diagramGroups) {
        if (!root.isConnected) return;
        pending.get(code)?.remove();
        finishPending(code);
        groups.push(...diagramGroups);
        hints?.update();
      },
      fail(code) {
        if (!root.isConnected || !code.isConnected) return;
        const message = pending.get(code);
        if (back) {
          code.parentElement.hidden = false;
          message?.remove();
        } else if (message) {
          message.textContent = "Cloze diagram could not be displayed safely. Show the answer.";
        }
        finishPending(code);
        code.dataset.langclozeDiagramFailed = "true";
      }
    };
    cloze.dataset.clozePhase = back ? "answer" : "question";
    cloze.dataset.langclozeReady = "true";
    root.dataset.langclozeReady = "true";
    if (!back) root.dataset.langclozeStage = stage;
    root.hidden = false;
    if (status) status.hidden = true;
    wrapPronunciations(fields);
    document.dispatchEvent(new CustomEvent("anki:cloze-content-updated"));
    if (pending.size) {
      // A stale or missing Mermaid media module must not leave the answer
      // permanently hidden (front remains fail-closed; back exposes source).
      diagramTimeout = setTimeout(() => {
        if (!root.isConnected) return;
        for (const code of pending.keys()) cloze.__langclozeDiagram.fail(code);
      }, 10000);
    }
  } catch (error) {
    if (!root.isConnected) return;
    // Never unhide an incompletely prepared question.
    if (status) status.textContent = "Langcloze could not load. Check the deployed media or show the answer.";
    console.error("Langcloze initialization failed", error);
  }
}
