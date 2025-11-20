const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getTextNodes = (rootElement) => {
  const nodes = [];
  const walker = document.createTreeWalker(
    rootElement,
    NodeFilter.SHOW_TEXT,
    null,
    false
  );
  let node = walker.nextNode();
  while (node) {
    nodes.push(node);
    node = walker.nextNode();
  }
  return nodes;
};

const findRevealedIndices = (word, basicForm) => {
  const lowerWord = word.toLowerCase();
  const lowerBasic = basicForm.toLowerCase();
  let numberToReveal;

  if (word.length >= 15) {
    numberToReveal = 5;
  } else if (word.length >= 13) {
    numberToReveal = 4;
  } else if (word.length >= 9) {
    numberToReveal = 3;
  } else if (word.length > 3) {
    numberToReveal = 2;
  } else {
    return [];
  }

  const candidateIndices = [];
  for (let i = 0; i < word.length; i++) {
    if (lowerBasic.includes(lowerWord[i])) {
      candidateIndices.push(i);
    }
  }

  if (candidateIndices.length === 0) {
    return [];
  }

  if (candidateIndices.length <= numberToReveal) {
    return candidateIndices.slice();
  }

  const revealed = new Set();
  while (revealed.size < numberToReveal) {
    const idx =
      candidateIndices[Math.floor(Math.random() * candidateIndices.length)];
    revealed.add(idx);
  }
  return Array.from(revealed);
};

const concealWord = (word, revealedIndices) => {
  const arr = word.split("");
  for (let i = 0; i < arr.length; i++) {
    const ch = arr[i];

    if (revealedIndices.includes(i)) {
      arr[i] = `<span class="revealed-char">${ch}</span>`;
      continue;
    }

    if (
      ch === "/" ||
      ch === " " ||
      ch === "." ||
      ch === "-" ||
      ch === "," ||
      ch === "!" ||
      ch === "?" ||
      ch === ":" ||
      ch === ";"
    ) {
      continue;
    }

    arr[i] = `<span class="concealed-char" data-char="${ch}"></span>`;
  }
  return arr.join("");
};

const addRevealListeners = () => {
  document.querySelectorAll(".concealed-char").forEach((span) => {
    function handler() {
      span.textContent = span.dataset.char;
      span.classList.add("revealed-char");
      span.removeEventListener("click", handler);
    }
    span.addEventListener("click", handler);
  });
};

const concealWords = (fieldId, dataCache) => {
  const container = document.getElementById(fieldId);
  if (!container) return;

  let basicForm = dataCache.baseForm || dataCache.word || "";
  basicForm = basicForm.toLowerCase();

  const formsText = dataCache.variants || "";
  let formsArray = [];
  if (formsText !== "") {
    formsArray = formsText
      .split(/[;\n,]/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0);
  }

  const tokens = [];
  if (basicForm.length > 0) {
    tokens.push(escapeRegExp(basicForm));
  }
  formsArray.forEach((f) => {
    if (f.length > 0 && !tokens.includes(escapeRegExp(f))) {
      tokens.push(escapeRegExp(f));
    }
  });
  if (tokens.length === 0) return;

  let wordRegex;
  try {
    wordRegex = new RegExp(
      `(?:^|\\s|[„"'])(${tokens.join("|")})(?=\\s|[""'\\.,!\\?\\-]|$)`,
      "gi"
    );
  } catch (e) {
    console.error("failed to build regex for concealWords:", e);
    return;
  }

  const textNodes = getTextNodes(container);
  const concealMap = new Map();

  textNodes.forEach((node) => {
    let txt = node.nodeValue;
    txt = txt.replace(wordRegex, (fullMatch, matchedWord) => {
      const lower = matchedWord.toLowerCase();
      if (!concealMap.has(lower)) {
        const indicesToReveal = findRevealedIndices(matchedWord, basicForm);
        concealMap.set(lower, concealWord(matchedWord, indicesToReveal));
      }
      return fullMatch.replace(matchedWord, concealMap.get(lower));
    });
    const wrapper = document.createElement("span");
    wrapper.innerHTML = txt;
    node.replaceWith(wrapper);
  });
};

const revealNextHint = (buttonId = "hintButton") => {
  const nextOne = document.querySelector(
    ".concealed-char:not(.revealed-char)"
  );
  if (nextOne) {
    nextOne.textContent = nextOne.dataset.char;
    nextOne.classList.add("revealed-char");
  } else {
    const btn = document.getElementById(buttonId);
    if (btn) btn.disabled = true;
  }
};

export function initConcealWords({
  dataCache = {},
  fieldIds = [],
  hintButtonId = "hintButton",
} = {}) {
  if (!dataCache || !fieldIds.length) return;

  fieldIds.forEach((id) => {
    concealWords(id, dataCache);
  });

  addRevealListeners();

  const hintBtn = document.getElementById(hintButtonId);
  if (hintBtn) {
    hintBtn.addEventListener("click", () => revealNextHint(hintButtonId));
  }
}

