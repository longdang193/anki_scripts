import { escapeRegExp, getTextNodes } from "./_domUtils.js";

const findRevealedIndices = (word, basicForm) => {
  const length = word.length;
  const numberToReveal = length >= 15 ? 5 : length >= 13 ? 4 : length >= 9 ? 3 : length > 3 ? 2 : 0;
  if (numberToReveal === 0) return [];

  const lowerWord = word.toLowerCase();
  const lowerBasic = basicForm.toLowerCase();
  const candidates = Array.from({ length }, (_, i) => i)
    .filter(i => lowerBasic.includes(lowerWord[i]));

  if (candidates.length === 0) return [];
  if (candidates.length <= numberToReveal) return candidates;

  const revealed = new Set();
  while (revealed.size < numberToReveal) {
    revealed.add(candidates[Math.floor(Math.random() * candidates.length)]);
  }
  return Array.from(revealed);
};

const concealWord = (word, revealedIndices) => {
  const fragment = document.createDocumentFragment();
  const punct = new Set(["/", " ", ".", "-", ",", "!", "?", ":", ";"]);
  
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];

    if (revealedIndices.includes(i)) {
      const span = document.createElement("span");
      span.className = "revealed-char";
      span.textContent = ch;
      fragment.append(span);
    } else if (punct.has(ch)) {
      fragment.append(ch);
    } else {
    const span = document.createElement("span");
    span.className = "concealed-char";
    span.dataset.char = ch;
      fragment.append(span);
    }
  }
  
  return fragment;
};

const addRevealListeners = () => {
  const cleanups = [];
  document.querySelectorAll(".concealed-char").forEach((span) => {
    const handler = () => {
      span.textContent = span.dataset.char;
      span.classList.add("revealed-char");
      span.removeEventListener("click", handler);
    };
    span.addEventListener("click", handler);
    cleanups.push(() => span.removeEventListener("click", handler));
  });
  return () => cleanups.forEach((cleanup) => cleanup());
};

const revealClickRegistry = new WeakMap();

const concealWords = (fieldId, dataCache) => {
  const container = document.getElementById(fieldId);
  if (!container) return;

  const basicForm = (dataCache.baseForm || dataCache.word || "").toLowerCase();
  const formsArray = (dataCache.variants || "")
      .split(/[;\n,]/)
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

  const tokens = new Set();
  if (basicForm) tokens.add(escapeRegExp(basicForm));
  formsArray.forEach(f => f && tokens.add(escapeRegExp(f)));
  
  if (tokens.size === 0) return;

  let wordRegex;
  try {
    wordRegex = new RegExp(
      `(?:^|\\s|[„"'])(${Array.from(tokens).join("|")})(?=\\s|[""'\\.,!\\?\\-]|$)`,
      "gi"
    );
  } catch (e) {
    console.error("failed to build regex for concealWords:", e);
    return;
  }

  const textNodes = getTextNodes(container);
  const concealMap = new Map();

  textNodes.forEach((node) => {
    const text = node.nodeValue;
    if (!text || !wordRegex.test(text)) {
      wordRegex.lastIndex = 0;
      return;
    }

    wordRegex.lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    let match;

    while ((match = wordRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        fragment.append(text.slice(lastIndex, match.index));
      }

      const [fullMatch, matchedWord] = match;
      if (fullMatch.length > matchedWord.length) {
        fragment.append(fullMatch[0]);
      }

      const lower = matchedWord.toLowerCase();
      if (!concealMap.has(lower)) {
        concealMap.set(lower, concealWord(matchedWord, findRevealedIndices(matchedWord, basicForm)));
      }

      Array.from(concealMap.get(lower).childNodes).forEach(child => {
        fragment.append(child.cloneNode(true));
      });

      lastIndex = match.index + fullMatch.length;
    }

    if (lastIndex < text.length) {
      fragment.append(text.slice(lastIndex));
    }

    node.parentNode.replaceChild(fragment, node);
  });
};

const revealNextHint = (buttonId = "hintButton") => {
  const next = document.querySelector(".concealed-char:not(.revealed-char)");
  if (next) {
    next.textContent = next.dataset.char;
    next.classList.add("revealed-char");
  } else {
    const btn = document.getElementById(buttonId);
    if (btn) btn.disabled = true;
  }
};

const setupKeyboardShortcut = (buttonEl, key = "l") => {
  if (!buttonEl || !key) return null;

  const keyLower = key.toLowerCase();
  let lastTriggerTime = 0;
  const DEBOUNCE_MS = 150;

  const keyHandler = (e) => {
    const target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
      return;
    }

    if ((e.key || "").toLowerCase() === keyLower) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const now = Date.now();
      if (now - lastTriggerTime < DEBOUNCE_MS) return;
      lastTriggerTime = now;

      if (!buttonEl.disabled) {
        setTimeout(() => {
          if (!buttonEl.disabled) {
            buttonEl.click();
          }
        }, 0);
      }
    }
  };

  document.addEventListener("keydown", keyHandler, { passive: false });

  return () => {
    document.removeEventListener("keydown", keyHandler);
  };
};

export function initConcealWords({
  dataCache = {},
  fieldIds = [],
  hintButtonId = "hintButton",
  keyboardKey = "l",
} = {}) {
  if (!dataCache || !fieldIds.length) return;

  fieldIds.forEach(id => concealWords(id, dataCache));
  const revealCleanup = addRevealListeners();

  const hintBtn = document.getElementById(hintButtonId);
  let clickCleanup = null;
  let keyboardCleanup = null;
  if (hintBtn) {
    revealClickRegistry.get(hintBtn)?.();
    const clickHandler = () => revealNextHint(hintButtonId);
    hintBtn.addEventListener("click", clickHandler);
    clickCleanup = () => hintBtn.removeEventListener("click", clickHandler);
    revealClickRegistry.set(hintBtn, clickCleanup);
    if (keyboardKey) keyboardCleanup = setupKeyboardShortcut(hintBtn, keyboardKey);
  }

  return () => {
    revealCleanup();
    clickCleanup?.();
    keyboardCleanup?.();
    if (hintBtn && revealClickRegistry.get(hintBtn) === clickCleanup) {
      revealClickRegistry.delete(hintBtn);
    }
  };
}

