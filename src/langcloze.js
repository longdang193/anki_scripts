// Adaptive language clozes. Existing ClozeAnything profiles and typed answers
// are deliberately not used here; share its marker grammar and WORD blur media.
import { loadExcludeWords, countRevealableLetters, renderRevealableText } from "./_blurReveal.js";
import { bindHintRevealShortcut } from "./_gv_hintReveal.js";
import { wrapPronunciations } from "./_pronunciationTooltips.js";
import { createRotation, limitedWords, loadFrequencyRanks, rotationKey } from "./_langclozeRotation.js";
import { readReviewContext, resolveReviewStage, validReviewDays } from "./_adaptiveReview.js";
import { createWeightedRotation, desktopRatingContext, isWeightedLangcloze, mobileRatingContext, ratingWordId } from "./_langclozeWeightedRotation.js";

const WAIT_MS = 850;
const DEFAULT_THRESHOLDS = Object.freeze({ firstCharacter: 14, full: 31 });
const normalizedExclusionCache = new WeakMap();
let warnedInterval = false;
let langclozeGeneration = 0;
const WORD = /[\p{L}][\p{L}\p{M}]*/gu;
const ANNOTATION = /\[\(\s*([^\[\]\r\n]+?)\s*\)\]/g;
const EMPTY_EXCLUSIONS = new Set();
// Letter nodes already belong to a reveal group. Track the owner so both
// click and keyboard hints remove word padding exactly when that word is done.
const maskedLetterGroups = new WeakMap();
const MERMAID_CODE = "pre > code.mermaid, pre > code.language-mermaid";
const SVG_NS = "http://www.w3.org/2000/svg";
const BLOCKS = new Set("ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TBODY TD TH THEAD TR UL".split(" "));
const SKIP = "script, style, template, input, textarea, select, button, svg, math, .langcloze-diagram-status, [hidden], [aria-hidden=true]";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalized = text => text.normalize("NFC").toLowerCase();

export function langclozeStage(days, thresholds = DEFAULT_THRESHOLDS) {
  return resolveReviewStage(days, "limited", [
    [thresholds.firstCharacter, "initial"], [thresholds.full, "full"],
  ]);
}

function readThresholds(root) {
  const first = root.dataset.langclozeFirstCharacterFromDays;
  const full = root.dataset.langclozeFullFromDays;
  if (first === undefined && full === undefined) return DEFAULT_THRESHOLDS;
  // Empty, fractional or reversed limits cannot silently change the stage.
  const integer = value => /^(?:0|[1-9][0-9]*)$/.test(value ?? "") && Number.isSafeInteger(Number(value));
  if (integer(first) && integer(full) && Number(first) < Number(full)) {
    // Older unmarked templates still carry the previous default. Match
    // setup's migration so either media/template sync order uses day 31.
    if (first === "14" && full === "32" && root.dataset.langclozeThresholdVersion !== "2") {
      return DEFAULT_THRESHOLDS;
    }
    return { firstCharacter: Number(first), full: Number(full) };
  }
  console.warn("Langcloze: invalid interval thresholds; using 14 and 31 days");
  return DEFAULT_THRESHOLDS;
}

function normalizeExclusions(raw) {
  if (!raw?.size) return EMPTY_EXCLUSIONS;
  let normalizedSet = normalizedExclusionCache.get(raw);
  if (!normalizedSet) {
    normalizedSet = new Set(Array.from(raw, normalized));
    normalizedExclusionCache.set(raw, normalizedSet);
  }
  return normalizedSet;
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

function planOccurrence(range, current, stage, excludes, back, selection, extraReveal = 0, occurrence = "") {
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

  let selected = [], keepLimited = null;
  if (active && !back) {
    const words = [...range.text.matchAll(WORD)].map(match => ({
      text: match[0], start: match.index, end: match.index + match[0].length
    })).filter(word => !excludes.has(normalized(word.text)) &&
      !annotations.some(annotation => overlaps(word, annotation)))
      .map(word => ({ ...word, total: countRevealableLetters(word.text, EMPTY_EXCLUSIONS) }));
    if (selection.idOrigins && words.length>1 && (stage === "limited" || stage === "pending")) {
      selection.hasAlternatives=true;
      for (const word of words) {
        word.ratingId=ratingWordId(occurrence,word.start,word.text);
        const origin=`${occurrence}:${word.start}`;
        if (selection.idOrigins.has(word.ratingId) && selection.idOrigins.get(word.ratingId)!==origin) selection.ratingCollision=true;
        selection.idOrigins.set(word.ratingId,origin);
      }
    }
    if (stage === "limited") keepLimited = chooseLimited(words,selection);
    selected = stage === "limited" ? words.filter(word => keepLimited.has(word)) : words;
    // A pronunciation annotation may spell out a still-hidden answer; it belongs on the back.
    omitted.push(...annotations);
  }
  const groups = selected.map(word => ({
    ...word, start: word.start + range.contentStart, end: word.end + range.contentStart,
    prefix: (stage === "initial" ? 1 : 0) + extraReveal, pending: [], cursor: 0, remaining: 0,
    keepLimited: keepLimited?.has(word) ?? false
  })).filter(group => group.total > group.prefix);
  if (stage === "pending" && groups.length) selection.batches.push(groups);
  const operations = [
    ...omitted.map(op => ({
      start: op.start + range.contentStart, end: op.end + range.contentStart, omit: true
    })),
    ...groups.map(group => ({ start: group.start, end: group.end, group }))
  ].sort((a, b) => a.start - b.start);
  return { ...range, active, groups, operations };
}

function trackMaskedLetter(group, letter) {
  letter.setAttribute("aria-hidden", "true");
  group.pending.push(letter);
  group.remaining++;
  maskedLetterGroups.set(letter, group);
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
      const offset = group.prefix && start > group.start ? countRevealableLetters(text.slice(group.start, start), EMPTY_EXCLUSIONS) : 0;
      // The exclusion decision belongs to the whole word, not to an inline fragment.
      const fragment = renderRevealableText(text.slice(start, end), Math.max(0, group.prefix - offset), EMPTY_EXCLUSIONS);
      const svg = target.namespaceURI === SVG_NS;
      const wordPart = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("span");
      wordPart.setAttribute("class", "langcloze-word-part");
      if (svg) {
        // SVG text has no HTML pseudo-elements. Keep its non-answer glyph
        // until reveal, preserving the existing diagram layout path.
        for (const child of [...fragment.childNodes]) {
          if (child.nodeType === 3) { wordPart.append(child); continue; }
          const letter = document.createElementNS(SVG_NS, "tspan");
          letter.setAttribute("class", "blurred-rest");
          letter.dataset.langclozeCharacter = child.textContent;
          letter.textContent = "\u2022";
          trackMaskedLetter(group, letter);
          wordPart.append(letter);
        }
      } else {
        // A word can cross <b>/<i>/links. Apply padding only at the two
        // actual word boundaries, not at every rendered inline fragment.
        if (start === group.start) {
          wordPart.classList.add("langcloze-mask-start");
          group.startPart = wordPart;
        }
        if (end === group.end) {
          wordPart.classList.add("langcloze-mask-end");
          group.endPart = wordPart;
        }
        for (const letter of fragment.querySelectorAll(".blurred-rest")) trackMaskedLetter(group, letter);
        wordPart.append(fragment);
      }
      target.append(wordPart);
    }
    cursor = end;
  }
  if (cursor < to) target.append(text.slice(cursor, to));
}

// A numbered tree can have several visible boundaries at the same text
// position. Paint disjoint runs, not nested mask groups. At most five tracks
// are painted (the existing five card types); deeper syntax still projects
// correctly and an active boundary takes priority on the last track.
const NESTED_TRACKS = 5;
function nestedDecorationRuns(boundaries) {
  const events = boundaries.filter(({start,end}) => start < end).flatMap(boundary => [
    { offset: boundary.start, boundary, delta: 1 }, { offset: boundary.end, boundary, delta: -1 }
  ]).sort((a,b) => a.offset - b.offset || a.delta - b.delta);
  const tracks = Array.from({length:NESTED_TRACKS}, () => ({total:0,active:0}));
  const runs = [];
  let levels = 1;
  for (let i=0; i<events.length;) {
    const offset = events[i].offset;
    while (i<events.length && events[i].offset===offset) {
      const {boundary,delta} = events[i++];
      const track = tracks[Math.min(boundary.depth,NESTED_TRACKS-1)];
      track.total += delta;
      if (boundary.active) track.active += delta;
      if (boundary.depth===0 && delta===1) levels = Math.min(boundary.levels,NESTED_TRACKS);
    }
    if (i===events.length || !tracks[0].total) continue;
    const lines = tracks.map(({total,active},depth) => total ? {depth,active:active>0} : null).filter(Boolean);
    if (lines.length) runs.push({start:offset,end:events[i].offset,levels,lines});
  }
  return runs;
}

function paintNestedBoundary(piece, decoration) {
  piece.classList.add("langcloze-nested-piece");
  const {levels,lines} = decoration;
  piece.dataset.langclozeTracks = lines.map(line => `${line.depth+1}${line.active?"a":"m"}`).join(" ");
  piece.style.setProperty("--langcloze-nested-image",lines.map(({active})=> {
    const color=active?"var(--langcloze-nested-active)":"var(--langcloze-nested-muted)";
    return `linear-gradient(${color},${color})`;
  }).join(","));
  piece.style.setProperty("--langcloze-nested-size",lines.map(({active})=>`100% ${active?2:1.5}px`).join(","));
  piece.style.setProperty("--langcloze-nested-position",lines.map(({depth})=>`left bottom ${depth*.18}em`).join(","));
  piece.style.setProperty("--langcloze-nested-padding",`${.10+(levels-1)*.18}em`);
}

function renderPlans(text, segments, plans, back, decorations = []) {
  let planIndex = 0, decorationIndex = 0;
  for (const { node, start, end } of segments) {
    while (planIndex < plans.length && plans[planIndex].end <= start) planIndex++;
    while (decorationIndex < decorations.length && decorations[decorationIndex].end <= start) decorationIndex++;
    if ((planIndex === plans.length || plans[planIndex].start >= end) &&
        (decorationIndex === decorations.length || decorations[decorationIndex].start >= end)) continue;
    const fragment = document.createDocumentFragment();
    const svg = node.parentElement?.namespaceURI === SVG_NS;
    const appendPiece = (from,to,plan,decoration) => {
      if (from>=to) return;
      if (!plan && !decoration) { fragment.append(text.slice(from,to)); return; }
      const piece = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("span");
      piece.setAttribute("class", plan?.active ? "current-cloze" : "cloze-anything-other");
      if (decoration && !svg) paintNestedBoundary(piece,decoration);
      if (plan) appendContent(piece,text,from,to,plan);
      else piece.append(text.slice(from,to));
      fragment.append(piece);
    };
    const append = (from,to,plan) => {
      let cursor=from;
      while (decorationIndex<decorations.length && decorations[decorationIndex].end<=from) decorationIndex++;
      for (let i=decorationIndex; i<decorations.length && decorations[i].start<to; i++) {
        const decoration=decorations[i];
        const lo=Math.max(from,decoration.start), hi=Math.min(to,decoration.end);
        appendPiece(cursor,lo,plan);
        appendPiece(lo,hi,plan,decoration);
        cursor=hi;
      }
      appendPiece(cursor,to,plan);
    };
    let cursor = start;
    for (let i = planIndex; i < plans.length && plans[i].start < end; i++) {
      const plan = plans[i];
      if (plan.start > cursor) append(cursor,plan.start);
      const lo = Math.max(start, plan.contentStart), hi = Math.min(end, plan.contentEnd);
      if (lo < hi) append(lo,hi,plan);
      if (!back && plan.active && plan.hint && plan.end > start && plan.end <= end) {
        const hint = document.createElement("span");
        hint.className = "langcloze-explicit-hint";
        hint.textContent = " " + plan.hint;
        fragment.append(hint);
      }
      cursor = Math.min(end, plan.end);
    }
    if (cursor < end) append(cursor,end);
    node.replaceWith(fragment);
  }
}

function chooseLimited(words,selection) {
  return selection.weighted && !selection.ratingCollision ? selection.weighted.choose(words,selection.ranks) : limitedWords(words,selection.round,selection.ranks);
}

// Strip only the projected numbered markers, preserving text-node formatting
// and word boundaries across inline elements. Existing flat cards take the
// original path without an extra DOM traversal.
function projectNumberedField(field, parser, current) {
  const collected = collectField(field);
  if (!/INSTART-c[1-9]\d*::/.test(collected.text)) return collected;
  // An older numbered parser still supplies safe projection and masking.
  // Only the optional stacked-decoration metadata is absent during sync.
  const layout = parser.numberedClozeLayout?.(collected.text,current);
  const removals = layout?.removals ?? parser.numberedMarkerRemovals(collected.text,current);
  const decorations = nestedDecorationRuns(layout?.boundaries ?? []);
  if (!removals.length) return {...collected, decorations};
  let index = 0;
  for (const { node, start, end } of collected.segments) {
    while (index < removals.length && removals[index].end <= start) index++;
    if (index >= removals.length || removals[index].start >= end) continue;
    const parts = [];
    let cursor = start;
    for (let i = index; i < removals.length && removals[i].start < end; i++) {
      const op = removals[i];
      if (op.start > cursor) parts.push(collected.text.slice(cursor, op.start));
      cursor = Math.min(end, op.end);
    }
    parts.push(collected.text.slice(cursor, end));
    node.nodeValue = parts.join("");
  }
  return {...collectField(field), decorations};
}

function renderField(field, parser, current, stage, excludes, back, selection, fieldIndex) {
  const { text, segments, decorations } = projectNumberedField(field, parser, current);
  if (decorations?.length) {
    const levels = decorations.reduce((max,run)=>Math.max(max,run.levels),1);
    field.classList.add("langcloze-nested-field");
    field.style.setProperty("--langcloze-nested-spacing",`${(levels-1)*.18}em`);
  }
  const plans = parser.parseClozeRanges(text).map(range => planOccurrence(range, current, stage, excludes, back, selection, 0, `t${fieldIndex}:${range.start}`));
  renderPlans(text, segments, plans, back, decorations);
  return plans.flatMap(plan => plan.groups);
}

// Mermaid owns its syntax and layout. Never count diagram commands/HTML tags as
// words; apply the same masking plan to the actual rendered label text.
function renderDiagramOccurrences(container, replacements, stage, excludes, selection, steps, diagramIndex, firstIndex = 0) {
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
  // Prepare every occurrence against the same immutable label snapshot. A
  // diagram can contain multiple clozes in one text node or render labels in a
  // different order from the source. Keep selection/hint order in source order,
  // but apply all edits in DOM order in one pass.
  const plans = replacements.map((replacement, index) => {
    const marker = replacement.marker;
    const start = text.indexOf(marker);
    const contentStart = start + marker.length;
    const contentEnd = text.indexOf(marker, contentStart);
    if (start < 0 || contentEnd < 0 || text.indexOf(marker, contentEnd + marker.length) >= 0) {
      throw new Error("Mermaid did not preserve the cloze occurrence markers");
    }
    return planOccurrence({
      number: replacement.current ? 1 : 2, start, end: contentEnd + marker.length,
      contentStart, contentEnd, text: text.slice(contentStart, contentEnd), hint: ""
    }, 1, stage, excludes, replacement.back, selection, steps, `m${diagramIndex}:${firstIndex + index}`);
  });
  const ordered = [...plans].sort((a, b) => a.start - b.start);
  if (ordered.some((plan, index) => index > 0 && ordered[index - 1].end > plan.start)) {
    throw new Error("Mermaid returned overlapping cloze occurrence markers");
  }
  renderPlans(text, segments, ordered, replacements[0]?.back);
  return plans.flatMap(plan => plan.groups);
}

function prepareDiagrams(cloze, parser) {
  const pending = new Map();
  for (const code of cloze.querySelectorAll(MERMAID_CODE)) {
    if (!parser.parseClozeRanges(code.textContent).length &&
        !/(?:\(\(c|\|\(c|INSTART-?c)\d+::/.test(code.textContent)) continue;
    // The raw diagram source contains the answer. It must not be visible while
    // Mermaid renders or if the unique occurrence markers cannot be recovered.
    code.dataset.langclozeDiagram = "true";
    code.dataset.langclozeDiagramIndex = String(pending.size);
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
  if (!letter.classList.contains("blurred-rest")) return;
  if (letter.dataset.langclozeCharacter) {
    letter.textContent = letter.dataset.langclozeCharacter;
    delete letter.dataset.langclozeCharacter;
  }
  letter.classList.remove("blurred-rest");
  letter.classList.add("revealed-char");
  letter.removeAttribute("aria-hidden");
  const group = maskedLetterGroups.get(letter);
  maskedLetterGroups.delete(letter);
  if (group && --group.remaining === 0) {
    group.startPart?.classList.remove("langcloze-mask-start");
    group.endPart?.classList.remove("langcloze-mask-end");
  }
}

function nextLetter(group) {
  while (group.cursor < group.pending.length && !group.pending[group.cursor].classList.contains("blurred-rest")) {
    group.cursor++;
  }
  return group.pending[group.cursor];
}

// Only the pending path creates a full mask before the interval is known.
// Apply the settled stage by revealing existing letter nodes; do not rebuild
// the prompt or restart Mermaid or the waveform. Normal text may reflow as
// the uniform dot slots give way to natural revealed-letter widths.
function settlePreparedGroups(groups, stage, selection) {
  if (stage === "limited") {
    for (const batch of selection.batches) {
      const chosen = chooseLimited(batch,selection);
      for (const group of batch) group.keepLimited = chosen.has(group);
    }
  }
  selection.batches.length = 0;
  let retained = 0;
  for (const group of groups) {
    if (stage === "limited" && !group.keepLimited) {
      for (const letter of group.pending) reveal(letter);
      group.cursor = group.pending.length;
    } else if (stage === "initial") {
      const first = nextLetter(group);
      if (first) { reveal(first); group.cursor++; }
    }
    if (nextLetter(group)) groups[retained++] = group;
  }
  groups.length = retained;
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
      const style = getComputedStyle(marker);
      // A stale but working legacy stylesheet still conceals text; missing
      // or partially applied media must not display the real answer.
      if (style.filter === "blur(8px)") return;
      const transparent = "rgba(0, 0, 0, 0)";
      if (style.color === transparent && (style.webkitTextFillColor || style.color) === transparent) {
        const dot = getComputedStyle(marker, "::after");
        if (dot.content !== "none" && dot.content !== "normal" &&
            parseFloat(dot.width) > 0 && dot.backgroundColor !== transparent) return;
      }
      await delay(20);
    } while (performance.now() < deadline);
    throw new Error("Langcloze concealment stylesheet is unavailable");
  } finally {
    probe?.remove();
  }
}

function bindHints(root, groups, enabled = () => true) {
  const button = root.querySelector("[data-langcloze-hint]");
  if (!button) return null;
  let steps = 0;
  const update = () => { button.disabled = !enabled() || !groups.some(group => nextLetter(group)); };
  button.addEventListener("click", () => {
    if (!root.isConnected || !enabled()) return;
    steps++;
    for (const group of groups) {
      const letter = nextLetter(group);
      if (letter) { reveal(letter); group.cursor++; }
    }
    update();
  });
  root.addEventListener("click", event => {
    const letter = event.target?.closest?.(".blurred-rest");
    if (!enabled() || !letter || !root.contains(letter)) return;
    if (letter.closest("a")) { event.preventDefault(); event.stopPropagation(); }
    reveal(letter);
    update();
  });
  update();
  bindHintRevealShortcut(() => button.click(), "8", event =>
    enabled() && root.isConnected && !root.hidden && !button.disabled &&
    !event?.repeat && !event?.ctrlKey && !event?.altKey && !event?.metaKey);
  return { update, steps: () => steps };
}

export async function initLangcloze(root) {
  if (!root?.isConnected || root.dataset.langclozeStarted) return;
  root.dataset.langclozeStarted = "true";
  const generation = ++langclozeGeneration;
  const isCurrent = () => root.isConnected && generation === langclozeGeneration;
  const back = root.hasAttribute("data-langcloze-back");
  if (!back) root.dataset.langclozeMask = "dots";
  const cloze = back ? root : root.querySelector("#cloze");
  const status = back ? null : root.parentElement?.querySelector("[data-langcloze-status]");
  try {
    const thresholds = back ? DEFAULT_THRESHOLDS : readThresholds(root);
    let days = null, reps = null, intervalSettled = back, ranksSettled = back;
    const ratingEnabled=!back && isWeightedLangcloze(root);
    let ratingContext=ratingEnabled ? desktopRatingContext(root) : null;
    let ratingSettled=true, ratingTask;
    const selection = { round: 0, ranks: new Map(), batches: [], weighted:null, idOrigins:ratingEnabled?new Map():null, ratingCollision:false, hasAlternatives:false };
    let ranking;
    const startRanking = () => {
      if (!ranking && isCurrent()) {
        ranking = loadFrequencyRanks().then(ranks => {
          selection.ranks = ranks;
          ranksSettled = true;
        });
      }
      return ranking;
    };
    const interval = back ? Promise.resolve(null) : readReviewContext(root, {
      repetitionsFor: candidateDays => langclozeStage(candidateDays, thresholds) === "limited",
      onIntervalCandidate: candidateDays => {
        if (langclozeStage(candidateDays, thresholds) === "limited") startRanking();
      },
    }).then(info => {
      days = info?.days ?? null;
      reps = info?.reps ?? null;
      intervalSettled = true;
      if (langclozeStage(days, thresholds) === "limited") {
        startRanking();
        if (ratingEnabled && validReviewDays(days) && info?.source === "android" && info.cardId) {
          ratingSettled=false;
          ratingTask=mobileRatingContext(root,info.cardId).then(context=>{
            ratingContext=context;ratingSettled=true;
          });
        }
      }
      if (!validReviewDays(days)) ratingContext=null;
    });
    const stageReady = () => intervalSettled && (langclozeStage(days, thresholds) !== "limited" || (ranksSettled && ratingSettled));
    const [parser, rawExcludes] = await Promise.all([
      clozeParser(root), back ? null : loadExcludeWords("_blur-exclude-words.txt")
    ]);
    if (!isCurrent() || !cloze?.isConnected || root.dataset.langclozeReady) return;
    let stage = back || stageReady() ? langclozeStage(days, thresholds) : "pending";
    const preparedPending = stage === "pending";
    const excludes = normalizeExclusions(rawExcludes);
    const current = parser.parseCardNumber(cloze.dataset.card);
    const fields = [...cloze.querySelectorAll("[data-langcloze-field]")];
    // A previous parser does not understand numbered marker trees. Do not
    // expose unmasked text or diagrams during a partial media deployment.
    if (typeof parser.numberedMarkerRemovals !== "function" &&
        fields.some(field => /INSTART-c[1-9]\d*::/.test(field.textContent))) {
      if (!back) root.hidden = true;
      if (status) { status.hidden = false; status.textContent = "Langcloze update required. Refresh the deployed ClozeAnything media."; }
      return;
    }
    // Capture raw fields only when a local fallback or opted-in feedback may
    // need them; hash lazily. Advanced stages never use the rating model.
    const cardName = cloze.dataset.card || "";
    let rotationFields = !back && (reps === null || ratingEnabled) && (stage === "limited" || stage === "pending")
      ? fields.map(field => field.textContent) : null;
    let rotation;
    const prepareRotation = () => {
      if (!rotation) {
        const key = reps === null || ratingContext ? rotationKey(cardName, rotationFields) : null;
        rotation = createRotation(key, reps);
        if (ratingContext) selection.weighted=createWeightedRotation(ratingContext.prior,key,rotation.round,ratingContext.budget);
        rotationFields = null;
        selection.round = selection.weighted?.round ?? rotation.round;
      }
    };
    if (!back && stage === "limited") prepareRotation();
    const pending = prepareDiagrams(cloze, parser);
    let hints;
    const groups = fields.flatMap((field,index) => renderField(field, parser, current, stage, excludes, back, selection,index));
    let publishedRating=false, diagramFailed=false;
    const publishRating=()=>{
      if(publishedRating || !isCurrent() || root.hidden || root.dataset.langclozeReady!=="true") return;
      if(stage!=="limited" || !selection.weighted || selection.ratingCollision || diagramFailed) {
        root.__langclozeRatingBridge?.cancel?.();
        return;
      }
      if(pending.size) return;
      if(!selection.hasAlternatives){root.__langclozeRatingBridge?.cancel?.();return;}
      const candidates=selection.weighted.candidates(groups.map(group=>group.ratingId).filter(Boolean));
      if(!candidates){ root.__langclozeRatingBridge?.cancel?.();return; }
      publishedRating=true;
      try{ ratingContext.submit(candidates); }catch{ /* no rating data is better than guessed data */ }
    };
    if (!back) {
      await ensureConcealment(root);
      if (!isCurrent()) return;
      // Claim the shortcut only once, even if the interval is still pending.
      // Settling a previous question cannot take ownership back from its successor.
      hints = bindHints(root, groups, () => isCurrent() && root.dataset.langclozeReady === "true");
    } else {
      // Match the inherited TF answer presentation after removing its cloze markers.
      const bool = cloze.querySelector("#boolContainer");
      if (bool) {
        const value = bool.textContent.trim().toUpperCase();
        bool.style.color = value === "TRUE" ? "green" : value === "FALSE" ? "red" : "";
        bool.style.fontWeight = "normal";
      }
    }
    const finishStage = () => {
      stage = langclozeStage(days, thresholds);
      if (stage === "limited") {
        prepareRotation();
        root.dataset.langclozeRotation = selection.weighted ? "weighted" : rotation.source;
        root.dataset.langclozeRound = String(selection.round);
        if (!selection.weighted) rotation.commit();
      }
      rotationFields = null;
      if (preparedPending) settlePreparedGroups(groups, stage, selection);
      root.dataset.langclozeStage = stage;
      root.dataset.langclozeInterval = validReviewDays(days) ? String(days) : "unavailable";
      if (!validReviewDays(days)) {
        const button = root.querySelector("[data-langcloze-hint]");
        if (button) button.title = "Review interval unavailable; using the earliest stage.";
        if (!warnedInterval) {
          warnedInterval = true;
          console.warn("Langcloze: review interval unavailable; check the Desktop custom scheduling hook or mobile API.");
        }
      }
      cloze.dataset.langclozeReady = "true";
      root.dataset.langclozeReady = "true";
      hints?.update();
      publishRating();
      // Do not defer Android native answer buttons for a slowly rendered diagram.
      if (pending.size && root.__langclozeRatingBridge) setTimeout(()=>root.__langclozeRatingBridge?.cancel?.(),250);
    };
    let diagramTimeout;
    const finishPending = code => {
      pending.delete(code);
      if (!pending.size) clearTimeout(diagramTimeout);
    };
    cloze.__langclozeDiagram = {
      // Retain the single-replacement entry point for older synchronized
      // Mermaid media; updated media submits the whole diagram at once.
      apply(container, replacement, code, index) {
        return renderDiagramOccurrences(container, [replacement], stage, excludes, selection, hints?.steps() ?? 0, code?.dataset.langclozeDiagramIndex, index);
      },
      applyAll(container, replacements, code) {
        return renderDiagramOccurrences(container, replacements, stage, excludes, selection, hints?.steps() ?? 0, code?.dataset.langclozeDiagramIndex);
      },
      finish(code, diagramGroups) {
        if (!isCurrent()) return;
        pending.get(code)?.remove();
        finishPending(code);
        groups.push(...diagramGroups);
        hints?.update();
        publishRating();
      },
      fail(code) {
        if (!isCurrent() || !code.isConnected) return;
        diagramFailed=true;
        const message = pending.get(code);
        if (back) {
          code.parentElement.hidden = false;
          message?.remove();
        } else if (message) {
          message.textContent = "Cloze diagram could not be displayed safely. Show the answer.";
        }
        finishPending(code);
        code.dataset.langclozeDiagramFailed = "true";
        publishRating();
      }
    };
    cloze.dataset.clozePhase = back ? "answer" : "question";
    if (back) {
      cloze.dataset.langclozeReady = "true";
      root.dataset.langclozeReady = "true";
    } else if (stageReady()) {
      finishStage();
    } else {
      const button = root.querySelector("[data-langcloze-hint]");
      if (button) button.disabled = true;
    }
    // Mermaid may start as soon as the masks are safely prepared, even if
    // the scheduling interval is still pending. Its pending groups settle
    // along with text groups; late diagrams use the final stage directly.
    cloze.dataset.langclozePrepared = "true";
    root.hidden = false;
    root.dataset.langclozeVisible = "true";
    publishRating();
    if (status) status.hidden = true;
    wrapPronunciations(fields);
    document.dispatchEvent(new CustomEvent("anki:cloze-content-updated"));
    if (pending.size) {
      // A stale or missing Mermaid media module must not leave the answer
      // permanently hidden (front remains fail-closed; back exposes source).
      diagramTimeout = setTimeout(() => {
        if (!isCurrent()) return;
        for (const code of pending.keys()) cloze.__langclozeDiagram.fail(code);
      }, 10000);
    }
    if (!back && root.dataset.langclozeReady !== "true") {
      await interval;
      if (!isCurrent()) return;
      if (langclozeStage(days, thresholds) === "limited") await Promise.all([ranking,ratingTask]);
      if (!isCurrent()) return;
      finishStage();
    }
  } catch (error) {
    if (!isCurrent()) return;
    // Never show a question that cannot complete its concealment rules.
    if (!back) root.hidden = true;
    if (status) { status.hidden = false; status.textContent = "Langcloze could not load. Check the deployed media or show the answer."; }
    console.error("Langcloze initialization failed", error);
  }
}
