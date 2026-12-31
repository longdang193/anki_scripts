/** Exact word matches that are present in every minimum-edit alignment.
 * Ambiguous repetitions are deliberately not revealed. No confidence score,
 * fuzzy pronunciation, or transcription hypothesis is used as proof. */
export const MAX_SPEECH_WORDS = 256;
export const MAX_SPEECH_TEXT = 16384;

export function speechTokens(text) {
  if (typeof text !== "string" || text.length > MAX_SPEECH_TEXT) return null;
  const tokens = [];
  for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    if (tokens.length === MAX_SPEECH_WORDS) return null;
    tokens.push({ value: match[0].normalize("NFC").toLowerCase(),
      start: match.index, end: match.index + match[0].length });
  }
  return tokens;
}

export function exactSpeechMatches(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) ||
      a.length > MAX_SPEECH_WORDS || b.length > MAX_SPEECH_WORDS) return [];
  const n = a.length, m = b.length, width = m + 1;
  // With identical sequences, the sole zero-edit alignment is the diagonal.
  // A correct recitation needs no dynamic-programming matrix (even for repeats).
  if (!n || !m) return [];
  if (n === m) {
    let index = 0;
    while (index < n && a[index] === b[index]) index++;
    if (index === n) return Array.from({ length: n }, (_, index) => index);
  }
  const f = new Uint16Array((n + 1) * width).fill(65535);
  const r = new Uint16Array(f.length).fill(65535);
  const ix = (i, j) => i * width + j;
  f[0] = 0;
  r[ix(n, m)] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const k = ix(i, j);
    if (i < n) f[k + width] = Math.min(f[k + width], f[k] + 1);
    if (j < m) f[k + 1] = Math.min(f[k + 1], f[k] + 1);
    if (i < n && j < m) f[k + width + 1] = Math.min(f[k + width + 1], f[k] + Number(a[i] !== b[j]));
  }
  for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) {
    const k = ix(i, j);
    if (i < n) r[k] = Math.min(r[k], r[k + width] + 1);
    if (j < m) r[k] = Math.min(r[k], r[k + 1] + 1);
    if (i < n && j < m) r[k] = Math.min(r[k], r[k + width + 1] + Number(a[i] !== b[j]));
  }
  const cost = f[ix(n, m)], result = [];
  for (let i = 0; i < n; i++) {
    let bad = false, good = false;
    for (let j = 0; j <= m; j++) {
      const k = ix(i, j);
      // A deletion on any optimal path makes this occurrence uncertain.
      if (f[k] + 1 + r[k + width] === cost) bad = true;
      if (j < m && f[k] + Number(a[i] !== b[j]) + r[k + width + 1] === cost) {
        if (a[i] === b[j]) good = true;
        else bad = true;
      }
    }
    if (good && !bad) result.push(i);
  }
  return result;
}

const MASK = ".current-cloze .langcloze-word-part .blurred-rest";
const DIAGRAM = "pre > code.mermaid, pre > code.language-mermaid, .mermaid, [data-langcloze-diagram], .langcloze-diagram-status, svg";
const SKIP = "script, style, template, input, textarea, select, button, img, audio, video, math, [hidden], [inert], .langcloze-explicit-hint, .pronunciation-tooltip";

// A child cannot override an ancestor's display:none, composed zero opacity
// or hidden content-visibility. visibility:hidden, however, *is* overridable
// by descendants. A concealed Langcloze letter deliberately uses transparent
// glyph color, not these properties, so its underlying word still participates.
function suppressed(css) {
  return css.display === "none" || css.contentVisibility === "hidden" ||
    css.visibility === "collapse" || parseFloat(css.opacity) === 0;
}
const visibleText = css => css.visibility !== "hidden" && css.visibility !== "collapse";

const inFlow = css => css.position !== "absolute" && css.position !== "fixed" &&
  css.cssFloat === "none";

// Computed block-level display matters even for spans and restyled block
// tags. Inline boxes (including generated word/letter wrappers and authored
// inline-block fragments) do not by themselves create a word boundary.
function layoutBoundary(node, css) {
  return node.tagName === "BR" || (!css.display.startsWith("inline") &&
    css.display !== "contents" && !node.closest(".langcloze-word-part"));
}

function hiddenBoundary(node, css, boundary) {
  // A block breaks the line even without text; an atomic inline box only
  // separates its neighbours if it actually has width.
  return boundary || [...node.getClientRects()].some(rect => rect.width > 0);
}

/** Read only the rendered A field, retaining its concealed letters and all
 * visible word anchors. Inline fragments are joined, block boundaries aren't.
 * No mask classes are changed until the normal Langcloze click path runs. */
export function collectSpeechAnswer(answer) {
  if (!answer?.isConnected || answer.querySelector(DIAGRAM)) return null;
  const answerStyle = getComputedStyle(answer);
  for (let node = answer; node; node = node.parentElement) {
    if (node.matches('[hidden], [inert], [aria-hidden="true"]') ||
        suppressed(node === answer ? answerStyle : getComputedStyle(node))) return [];
  }
  let text = "", tooLong = false;
  const masked = [];
  function append(value) {
    if (text.length + value.length > MAX_SPEECH_TEXT) { tooLong = true; return; }
    text += value;
  }
  function visit(node, letter = null, parentVisible = true, parentInFlow = true) {
    if (tooLong) return;
    if (node.nodeType === 3) {
      // visibility:hidden still occupies space. Do not join the visible text
      // on either side of an invisible run into a fabricated word.
      if (!parentVisible) { if (parentInFlow && node.nodeValue.length) append(" "); return; }
      const start = text.length;
      append(node.nodeValue);
      if (letter && start < text.length) masked.push({ letter, start, end: text.length });
      return;
    }
    if (node.nodeType !== 1) return;
    const mask = node.matches(MASK) ? node : letter;
    // Explicit hint and pronunciation annotation text is not part of A's
    // spoken phrase. Unlike a hidden letter, aria-hidden UI is just skipped.
    if (node.matches(SKIP) || (!mask && node.matches('[aria-hidden="true"]'))) return;
    const css = getComputedStyle(node);
    const flow = parentInFlow && inFlow(css);
    // display:none has no box, unlike an invisible spacer in normal flow.
    if (css.display === "none" || css.visibility === "collapse") return;
    const boundary = layoutBoundary(node, css);
    if (suppressed(css)) {
      if (flow && hiddenBoundary(node, css, boundary)) append(" ");
      return;
    }
    const visible = visibleText(css);
    // An invisible out-of-flow annotation contributes neither text nor a
    // separator. Still visit descendants: visibility can be overridden.
    const separate = visible ? boundary : flow &&
      (boundary || !node.hasChildNodes()) && hiddenBoundary(node, css, boundary);
    if (separate) append(" ");
    for (const child of node.childNodes) visit(child, mask, visible, flow);
    if (separate) append(" ");
  }
  for (const child of answer.childNodes) visit(child, null, visibleText(answerStyle));
  const tokens = tooLong ? null : speechTokens(text);
  if (!tokens) return null;
  for (const token of tokens) token.letters = new Set();
  // Require the whole concealed letter to belong to one token. A malformed
  // span covering multiple words must never grant either word.
  const ranges = new Map();
  for (const part of masked) {
    const range = ranges.get(part.letter);
    if (range) range.end = part.end;
    else ranges.set(part.letter, { start: part.start, end: part.end });
  }
  let index = 0;
  for (const [letter, range] of ranges) {
    while (index < tokens.length && tokens[index].end <= range.start) index++;
    const token = tokens[index];
    if (token && range.start >= token.start && range.end <= token.end) token.letters.add(letter);
  }
  return tokens;
}

export function revealSpokenWords(answer, original, transcript, isCurrent = () => true) {
  const tokens = collectSpeechAnswer(answer);
  const heard = speechTokens(transcript);
  if (!tokens || !heard || !Array.isArray(original) || original.length !== tokens.length ||
      original.some((word, i) => word !== tokens[i].value) || !isCurrent()) return null;

  const indexes = exactSpeechMatches(original, heard.map(token => token.value));
  let revealed = 0;
  for (const index of indexes) {
    if (!isCurrent()) break;
    const letters = [...tokens[index].letters].filter(letter => letter.isConnected &&
      answer.contains(letter) && letter.matches(MASK));
    if (!letters.length) continue;
    for (const letter of letters) {
      if (!isCurrent()) break;
      // Use the existing reveal listener, which maintains word-group remaining
      // counts, cursor/hint state and padding. Do not assign mask classes.
      letter.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
    if (letters.every(letter => !letter.classList.contains("blurred-rest"))) revealed++;
  }
  return { revealed, remaining: tokens.filter(token =>
    [...token.letters].some(letter => letter.classList.contains("blurred-rest"))).length };
}
