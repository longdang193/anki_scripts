(() => {
  const selector = "pre > code.mermaid, pre > code.language-mermaid";
  const rawClozeGlobalPattern = /\(\(c(\d+)::([\s\S]*?)\)\)|\|\(c(\d+)::([\s\S]*?)\|\)|INSTARTc(\d+)::([\s\S]*?)::INEND|INSTARTc(\d+)::([\s\S]*?)INEND/g;
  const mermaidLayoutMarker = "\u2060";
  const mermaidEntityMap = {
    "#": "#35;",
    "&": "#38;",
    "<": "#60;",
    ">": "#62;",
    '"': "#34;",
    "'": "#39;",
    "[": "#91;",
    "]": "#93;",
    "|": "#124;",
    ";": "#59;",
    ":": "#58;",
    "(": "#40;",
    ")": "#41;",
  };
  const darkModeSelector = [
    "html.nightMode",
    "body.nightMode",
    "html.night_mode",
    "body.night_mode",
    "html.night-mode",
    "body.night-mode",
    "html.is-dark",
    "body.is-dark",
    "html.dark",
    "body.dark",
    'html[data-theme="dark"]',
    'body[data-theme="dark"]',
    'html[data-bs-theme="dark"]',
    'body[data-bs-theme="dark"]'
  ].join(",");

  function isDarkMode() {
    return document.querySelector(darkModeSelector) !== null;
  }

  function getMermaidClozeContext() {
    const cloze = document.getElementById("cloze");
    const cardName = cloze?.getAttribute("data-card") || "";
    const cardMatch = cardName.match(/(?:^|[-_])clozeanything(\d+)$/i);

    return {
      isBack: Boolean(document.getElementById("back")),
      currentClozeNum: cardMatch ? Number.parseInt(cardMatch[1], 10) : null,
      inputMode: cloze?.getAttribute("data-cloze-input") === "true",
    };
  }

  function encodeMermaidLayoutText(text) {
    return [...text].map((character) => mermaidEntityMap[character] || character).join("");
  }

  function createBackClozeReplacement(content) {
    return {
      sourceToken: `${mermaidLayoutMarker}${encodeMermaidLayoutText(content)}${mermaidLayoutMarker}`,
      token: `${mermaidLayoutMarker}${content}${mermaidLayoutMarker}`,
      text: content,
      highlight: true,
    };
  }

  function createBackAnswerReplacement(element, answerOrder) {
    return {
      sourceToken: `ANKI_CLOZE_ANSWER_${answerOrder}_A`,
      token: `ANKI_CLOZE_ANSWER_${answerOrder}_A`,
      text: element.textContent || "",
      kind: "answer",
      inputIndex: Number(element.getAttribute("data-cloze-input-index")),
      answerOrder,
      className: element.getAttribute("class") || "cloze-anything-input-answer",
      style: element.getAttribute("style") || "",
      ariaLabel: element.getAttribute("aria-label") || "Your answer",
    };
  }

  function normalizeRawClozes(source, codeBlock) {
    const context = getMermaidClozeContext();
    const clozeReplacements = [];
    let clozeIndex = 0;
    let occurrenceIndex = 0;
    let inputOrdinal = 0;
    const inputIndexes = [...(codeBlock?.querySelectorAll?.('[data-cloze-input-index]') || [])]
      .map((element) => Number(element.getAttribute('data-cloze-input-index')))
      .filter(Number.isInteger);
    let inputMarkerIndex = 0;

    const normalizedSource = source.replace(
      rawClozeGlobalPattern,
      (_match, number1, content1, number2, content2, number3, content3, number4, content4) => {
        const clozeNum = Number.parseInt(number1 ?? number2 ?? number3 ?? number4, 10);
        const rawContent = (content1 ?? content2 ?? content3 ?? content4 ?? "").trim();
        const content = rawContent.split("::", 2)[0].trim();
        const currentOccurrenceIndex = context.inputMode && inputIndexes.length
          ? inputIndexes[inputMarkerIndex++]
          : occurrenceIndex++;
        const hasCardOwner = Number.isInteger(context.currentClozeNum);
        const isOwnedByCard = !hasCardOwner || clozeNum === context.currentClozeNum;

        if (!context.isBack) {
          if (!isOwnedByCard) return content;

          clozeIndex += 1;
          const token = `ANKI_CLOZE_${clozeIndex}_P`;
          clozeReplacements.push({
            token,
            text: "...",
            kind: context.inputMode ? "input" : "placeholder",
            inputIndex: currentOccurrenceIndex,
            inputOrdinal: ++inputOrdinal
          });
          return token;
        }
        if (!isOwnedByCard) return encodeMermaidLayoutText(content);

        const replacement = createBackClozeReplacement(content);
        clozeReplacements.push(replacement);
        return replacement.sourceToken;
      }
    );

    return { source: normalizedSource, clozeReplacements };
  }

  function normalizeProcessedClozes(codeBlock) {
    const sourceClone = codeBlock.cloneNode(true);
    const clozeReplacements = [];
    let answerOrder = 0;

    for (const element of sourceClone.querySelectorAll(".cloze-anything-hidden[data-cloze-layout-content]")) {
      if (element.textContent.trim() !== "[...]") continue;

      const content = element.getAttribute("data-cloze-layout-content")?.trim();
      if (!content) continue;

      const replacement = createBackClozeReplacement(content);
      element.textContent = replacement.sourceToken;
      clozeReplacements.push({ ...replacement, text: "...", kind: "placeholder" });
    }

    for (const element of sourceClone.querySelectorAll(".current-cloze")) {
      const content = element.textContent.trim();
      if (!content) continue;

      const replacement = createBackClozeReplacement(content);
      element.textContent = replacement.sourceToken;
      clozeReplacements.push(replacement);
    }

    for (const element of sourceClone.querySelectorAll(".cloze-anything-input-answer[data-cloze-input-index]")) {
      const replacement = createBackAnswerReplacement(element, answerOrder++);
      element.textContent = replacement.sourceToken;
      clozeReplacements.push(replacement);
    }

    return { source: sourceClone.textContent.trim(), clozeReplacements };
  }

  function getMermaidSource(codeBlock) {
    const currentClozeTexts = [...codeBlock.querySelectorAll(".current-cloze")]
      .map((element) => element.textContent.trim())
      .filter(Boolean);
    const source = codeBlock.textContent.trim();

    const hasProcessedClozes = currentClozeTexts.length > 0 ||
      codeBlock.querySelector(".cloze-anything-hidden[data-cloze-layout-content]");
    const processedClozes = hasProcessedClozes
      ? normalizeProcessedClozes(codeBlock)
      : { source, clozeReplacements: [] };
    const rawClozes = normalizeRawClozes(processedClozes.source, codeBlock);
    const clozeReplacements = [
      ...processedClozes.clozeReplacements,
      ...rawClozes.clozeReplacements,
    ];

    if (document.getElementById("back")) {
      return { source: rawClozes.source, clozeReplacements, clozeTexts: currentClozeTexts };
    }

    let placeholderIndex = clozeReplacements.length;
    const normalizedSource = rawClozes.source.replace(/\[\.\.\.\]/g, () => {
      placeholderIndex += 1;
      const token = `ANKI_CLOZE_${placeholderIndex}_P`;
      clozeReplacements.push({ token, text: "...", kind: "placeholder" });
      return token;
    });
    return { source: normalizedSource, clozeReplacements, clozeTexts: currentClozeTexts };
  }

  let mermaidRuntimePromise;

  function getMermaidRuntime() {
    return globalThis.mermaid || window.mermaid;
  }

  function loadMermaid() {
    const runtime = getMermaidRuntime();
    if (runtime) return Promise.resolve(runtime);
    if (mermaidRuntimePromise) return mermaidRuntimePromise;

    let existing = document.querySelector("script[data-anki-mermaid-runtime]");
    if (existing?.dataset.ankiMermaidRuntimeState === "failed") {
      existing.remove();
      existing = null;
    }
    const script = existing || document.createElement("script");

    mermaidRuntimePromise = new Promise((resolve, reject) => {
      const finish = () => {
        const loadedRuntime = getMermaidRuntime();
        if (loadedRuntime) {
          script.dataset.ankiMermaidRuntimeState = "loaded";
          resolve(loadedRuntime);
        } else {
          reject(new Error("Mermaid runtime did not initialize"));
        }
      };


      script.addEventListener("load", finish, { once: true });
      script.addEventListener("error", () => {
        script.dataset.ankiMermaidRuntimeState = "failed";
        reject(new Error("Unable to load _mermaid.min.js"));
      }, { once: true });

      if (!existing) {
        script.src = "_mermaid.min.js";
        script.dataset.ankiMermaidRuntime = "true";
        script.dataset.ankiMermaidRuntimeState = "loading";
        (document.head || document.documentElement).appendChild(script);
      } else if (getMermaidRuntime()) {
        finish();
      }
    }).catch((error) => {
      mermaidRuntimePromise = undefined;
      throw error;
    });

    return mermaidRuntimePromise;
  }

  function setHighlightStyle(element, darkMode) {
    const color = darkMode ? "#ff8a8a" : "#ff4500";
    const underline = darkMode ? "#ff6b6b" : "#ff4500";
    const label = element.closest(".nodeLabel, .cluster-label, .label");
    const isWholeLabel = label && label.textContent.trim() === element.textContent.trim();

    if (element.namespaceURI === "http://www.w3.org/2000/svg") {
      element.style.setProperty("fill", color, "important");
      element.style.setProperty("font-weight", "normal", "important");
      if (!isWholeLabel) element.style.setProperty("white-space", "normal", "important");
      return;
    }

    element.style.setProperty("color", color, "important");
    element.style.setProperty("font-weight", "normal", "important");
    element.style.setProperty("text-decoration", "underline", "important");
    element.style.setProperty("text-decoration-color", underline, "important");
    element.style.setProperty("text-decoration-thickness", "2px", "important");
    element.style.setProperty("text-underline-offset", "3px", "important");
    if (!isWholeLabel) element.style.setProperty("white-space", "normal", "important");
  }

  function setPlaceholderStyle(element, darkMode) {
    const color = "#b00020";

    if (element.namespaceURI === "http://www.w3.org/2000/svg") {
      element.style.setProperty("fill", color, "important");
      element.style.setProperty("font-weight", "700", "important");
      element.style.setProperty("white-space", "nowrap", "important");
      return;
    }

    element.style.setProperty("color", color, "important");
    element.style.setProperty("font-weight", "700", "important");
    element.style.setProperty("white-space", "nowrap", "important");
  }

  function cleanupMermaidArtifacts(container, renderId) {
    if (container?.isConnected) container.remove();

    const renderedSvg = renderId ? document.getElementById(renderId) : null;
    if (!renderedSvg) return;

    const wrapper = renderedSvg.parentElement;
    if (wrapper?.firstElementChild === renderedSvg && wrapper.children.length === 1) {
      wrapper.remove();
      return;
    }

    renderedSvg.remove();
  }

  function centerClozeLabel(mark) {
    const label = mark.closest(".nodeLabel, .cluster-label, .label");
    if (!label || label.textContent.trim() !== mark.textContent.trim()) return;

    const foreignObject = mark.closest("foreignObject");
    const labelContent = foreignObject?.firstElementChild;
    if (!labelContent) return;

    labelContent.style.setProperty("display", "block", "important");
    labelContent.style.setProperty("width", "100%", "important");
    labelContent.style.setProperty("max-width", "none", "important");
    labelContent.style.setProperty("text-align", "center", "important");
  }

  function highlightTextInLabel(label, text, darkMode) {
    if (!text) return false;
    const walker = document.createTreeWalker(label, 4);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    let highlighted = false;
    for (const textNode of textNodes) {
      const value = textNode.nodeValue || "";
      let cursor = 0;
      let index = value.indexOf(text, cursor);
      if (index < 0) continue;

      const fragment = document.createDocumentFragment();
      while (index >= 0) {
        if (index > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, index)));
        const tagName = textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg" ? "tspan" : "span";
        const mark = tagName === "tspan"
          ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
          : document.createElement("span");
        mark.textContent = text;
        mark.setAttribute("class", "anki-mermaid-cloze-text");
        setHighlightStyle(mark, darkMode);
        fragment.appendChild(mark);
        highlighted = true;
        cursor = index + text.length;
        index = value.indexOf(text, cursor);
      }
      if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));
      textNode.parentNode.replaceChild(fragment, textNode);
      for (const mark of label.querySelectorAll(".anki-mermaid-cloze-text")) centerClozeLabel(mark);
    }
    return highlighted;
  }

  function replaceTextTokens(container, replacements, darkMode) {
    const replacedTexts = new Set();

    for (const replacement of replacements) {
      const walker = document.createTreeWalker(container, 4);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);

      for (const textNode of textNodes) {
        const value = textNode.nodeValue || "";
        const tokens = [replacement.token, replacement.sourceToken].filter(Boolean);
        const matches = tokens
          .map((token) => ({ token, index: value.indexOf(token) }))
          .filter(({ index }) => index >= 0)
          .sort((left, right) => left.index - right.index);
        const match = matches[0];
        const index = match?.index ?? -1;
        if (index < 0) continue;

        const fragment = document.createDocumentFragment();
        if (index > 0) fragment.appendChild(document.createTextNode(value.slice(0, index)));
        const mark = replacement.kind === "input"
          ? createInputReplacement(replacement, textNode)
          : replacement.kind === "answer"
            ? createAnswerReplacement(replacement, textNode)
            : (() => {
              const tagName = textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg" ? "tspan" : "span";
              const element = tagName === "tspan"
                ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
                : document.createElement("span");
              element.textContent = replacement.text;
              return element;
            })();
        if (replacement.kind === "placeholder") {
          mark.setAttribute("class", "anki-mermaid-cloze-placeholder");
          setPlaceholderStyle(mark, darkMode);
        } else if (replacement.kind !== "input" && replacement.highlight !== false) {
          mark.setAttribute("class", "anki-mermaid-cloze-text");
          setHighlightStyle(mark, darkMode);
        }
        fragment.appendChild(mark);
        if (index + match.token.length < value.length) {
          fragment.appendChild(document.createTextNode(value.slice(index + match.token.length)));
        }
        textNode.parentNode.replaceChild(fragment, textNode);
        if (replacement.kind === "input") {
          const fit = () => mark.namespaceURI === "http://www.w3.org/2000/svg"
            ? positionSvgInput(mark, replacement)
            : fitMermaidInput(mark);
          if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(fit);
          else setTimeout(fit, 0);
        } else if (replacement.kind !== "answer") centerClozeLabel(mark);
        if (replacement.kind !== "answer") replacedTexts.add(replacement.text);
      }
    }

    return replacedTexts;
  }

  function highlightClozeText(container, clozeTexts, darkMode) {
    const uniqueTexts = [...new Set(clozeTexts)].filter(Boolean);
    if (!uniqueTexts.length) return;

    const labels = [...container.querySelectorAll(".nodeLabel, .cluster-label, .label")]
      .filter((label) => label.matches(".nodeLabel") || !label.querySelector(".nodeLabel"));

    for (const label of labels) {
      for (const text of uniqueTexts) highlightTextInLabel(label, text, darkMode);
    }
  }

  function createInputElement(replacement) {
    const input = document.createElement("input");
    input.className = "cloze-anything-input";
    input.type = "text";
    input.dataset.clozeInputIndex = String(replacement.inputIndex);
    input.setAttribute("aria-label", `Cloze answer ${replacement.inputOrdinal}`);
    input.autocomplete = "off";

    const root = document.getElementById("cloze");
    const inputKeydown = root?.__clozeAnythingInputKeydown;
    if (typeof inputKeydown === "function") input.addEventListener("keydown", inputKeydown);
    const runtime = globalThis.ClozeAnything || window.ClozeAnything;
    const storageKey = runtime?.getInputStorageKey?.(
      root,
      root?.dataset.clozeInputIdentity || ""
    );
    const values = runtime?.readInputValues?.(storageKey) || {};
    input.value = values[replacement.inputIndex] || "";
    return input;
  }

  function createInputReplacement(replacement, textNode) {
    if (textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg") {
      const mark = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      mark.textContent = "...";
      mark.setAttribute("class", "anki-mermaid-cloze-placeholder");
      mark.dataset.clozeInputAnchorIndex = String(replacement.inputIndex);
      mark.style.setProperty("visibility", "hidden", "important");
      return mark;
    }

    return createInputElement(replacement);
  }

  function createAnswerReplacement(replacement, textNode) {
    const isSvg = textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg";
    const mark = isSvg
      ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
      : document.createElement("span");
    mark.textContent = ".";
    mark.setAttribute("class", "cloze-anything-input-answer-anchor");
    mark.dataset.clozeAnswerAnchorOrder = String(replacement.answerOrder);
    mark.style.setProperty("visibility", "hidden", "important");
    return mark;
  }

  function positionSvgInput(anchor, replacement) {
    const container = anchor.closest(".mermaid");
    if (!container) return;

    container.style.position = "relative";
    let input = [...container.querySelectorAll(".cloze-anything-mermaid-input")]
      .find((candidate) => candidate.dataset.clozeInputIndex === String(replacement.inputIndex));
    if (!input) {
      input = createInputElement(replacement);
      input.classList.add("cloze-anything-mermaid-input");
      input.style.position = "absolute";
      input.style.zIndex = "2";
      input.style.boxSizing = "border-box";
      container.appendChild(input);
    }

    const anchorRect = anchor.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    if (!anchorRect.width || !anchorRect.height) return;

    input.style.left = `${anchorRect.left - containerRect.left}px`;
    input.style.top = `${anchorRect.top - containerRect.top - 2}px`;
    input.style.width = `${Math.max(anchorRect.width + 16, 80)}px`;
    input.style.height = `${Math.max(anchorRect.height + 4, 24)}px`;
    clampInputToCell(input, anchor);
  }

  function positionSvgAnswer(anchor, replacement) {
    const container = anchor.closest(".mermaid");
    if (!container) return;

    container.style.position = "relative";
    let answer = [...container.querySelectorAll(".cloze-anything-input-answer")]
      .find((candidate) => candidate.dataset.clozeAnswerOrder === String(replacement.answerOrder));
    if (!answer) {
      answer = document.createElement("span");
      answer.className = replacement.className;
      answer.textContent = replacement.text;
      answer.dataset.clozeInputIndex = String(replacement.inputIndex);
      answer.dataset.clozeAnswerOrder = String(replacement.answerOrder);
      answer.setAttribute("aria-label", replacement.ariaLabel);
      answer.style.cssText = replacement.style;
      answer.style.position = "absolute";
      answer.style.zIndex = "2";
      answer.style.boxSizing = "content-box";
      container.appendChild(answer);
    }

    const node = anchor.closest(".node");
    const label = node?.querySelector(".nodeLabel") || node?.querySelector(".label");
    if (label) {
      const labelStyle = getComputedStyle(label);
      answer.style.fontFamily = labelStyle.fontFamily;
      answer.style.fontSize = labelStyle.fontSize;
      answer.style.fontWeight = labelStyle.fontWeight;
      answer.style.fontStyle = labelStyle.fontStyle;
      answer.style.setProperty("line-height", labelStyle.lineHeight, "important");
    }

    const anchorRect = anchor.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    if (!anchorRect.width || !anchorRect.height) return;

    answer.style.left = `${anchorRect.left - containerRect.left}px`;
    answer.style.top = `${anchorRect.top - containerRect.top - 2}px`;
    clampInputToCell(answer, anchor);
  }

  function findMermaidCell(element) {
    const node = element.closest(".node");
    if (!node) return null;
    return [...node.children].find((child) => /^(rect|polygon|path)$/i.test(child.tagName)) || null;
  }

  function clampInputToCell(input, anchor = input) {
    const cell = findMermaidCell(anchor) || findMermaidCell(input);
    if (!cell) return;

    const cellRect = cell.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const maxWidth = Math.max(1, Math.min(cellRect.width - 4, cellRect.right - inputRect.left - 2));
    const maxHeight = Math.max(1, Math.min(cellRect.height - 4, cellRect.bottom - inputRect.top - 2));
    if (inputRect.width > maxWidth) {
      input.style.boxSizing = "border-box";
      input.style.minWidth = `${maxWidth}px`;
      input.style.width = `${maxWidth}px`;
      input.style.maxWidth = `${maxWidth}px`;
    }
    if (inputRect.height > maxHeight) {
      input.style.boxSizing = "border-box";
      input.style.height = `${maxHeight}px`;
      input.style.maxHeight = `${maxHeight}px`;
    }
  }

  function fitMermaidInput(input) {
    const foreignObject = input.closest("foreignObject");
    const labelContent = foreignObject?.firstElementChild;
    if (!foreignObject || !labelContent) return;

    const currentWidth = Number(foreignObject.getAttribute("width")) || foreignObject.getBoundingClientRect().width;
    const currentHeight = Number(foreignObject.getAttribute("height")) || foreignObject.getBoundingClientRect().height;
    const foreignObjectRect = foreignObject.getBoundingClientRect();
    const scaleX = currentWidth > 0 && foreignObjectRect.width > 0 ? foreignObjectRect.width / currentWidth : 1;
    const scaleY = currentHeight > 0 && foreignObjectRect.height > 0 ? foreignObjectRect.height / currentHeight : 1;
    const inputs = [...labelContent.querySelectorAll(".cloze-anything-input")];
    labelContent.style.setProperty("display", "flex", "important");
    labelContent.style.setProperty("align-items", "center", "important");
    labelContent.style.setProperty("justify-content", "center", "important");
    labelContent.style.setProperty("flex-wrap", "nowrap", "important");
    labelContent.style.setProperty("white-space", "nowrap", "important");
    labelContent.style.setProperty("width", "max-content", "important");
    labelContent.style.setProperty("height", "max-content", "important");
    labelContent.style.setProperty("max-width", "none", "important");
    labelContent.style.setProperty("overflow", "visible", "important");

    const contentRect = labelContent.getBoundingClientRect();
    const inputRects = inputs.map((candidate) => candidate.getBoundingClientRect());
    const inputWidth = inputRects.reduce((total, rect) => total + rect.width, 0);
    const inputHeight = inputRects.reduce((height, rect) => Math.max(height, rect.height), 0);
    const width = Math.ceil(Math.max(currentWidth, contentRect.width / scaleX, inputWidth / scaleX + 8) + 8);
    const height = Math.ceil(Math.max(currentHeight, contentRect.height / scaleY, inputHeight / scaleY) + 8);
    const x = Number(foreignObject.getAttribute("x"));
    const y = Number(foreignObject.getAttribute("y"));

    if (Number.isFinite(x)) foreignObject.setAttribute("x", String(x - (width - currentWidth) / 2));
    if (Number.isFinite(y)) foreignObject.setAttribute("y", String(y - (height - currentHeight) / 2));
    foreignObject.setAttribute("width", String(width));
    foreignObject.setAttribute("height", String(height));
    foreignObject.style.overflow = "visible";
    labelContent.style.setProperty("width", `${width}px`, "important");
    labelContent.style.setProperty("height", `${height}px`, "important");
    labelContent.style.setProperty("max-width", "none", "important");
    labelContent.style.setProperty("overflow", "visible", "important");
    clampInputToCell(input);
  }

  function fitMermaidInputs(container, replacements) {
    const inputReplacements = new Map(
      replacements
        .filter((replacement) => replacement.kind === "input")
        .map((replacement) => [String(replacement.inputIndex), replacement])
    );
    const answerReplacements = new Map(
      replacements
        .filter((replacement) => replacement.kind === "answer")
        .map((replacement) => [String(replacement.answerOrder), replacement])
    );

    for (const anchor of container.querySelectorAll("[data-cloze-input-anchor-index]")) {
      const replacement = inputReplacements.get(anchor.getAttribute("data-cloze-input-anchor-index"));
      if (replacement) positionSvgInput(anchor, replacement);
    }
    for (const anchor of container.querySelectorAll("[data-cloze-answer-anchor-order]")) {
      const replacement = answerReplacements.get(anchor.getAttribute("data-cloze-answer-anchor-order"));
      if (replacement) positionSvgAnswer(anchor, replacement);
    }
    for (const input of container.querySelectorAll(".cloze-anything-input:not(.cloze-anything-mermaid-input)")) {
      fitMermaidInput(input);
    }
  }

  function sizeSvgToIntrinsicWidth(svg, isNarrowViewport) {
    const viewBox = (svg.getAttribute("viewBox") || "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const intrinsicWidth = viewBox.length === 4 && Number.isFinite(viewBox[2]) && viewBox[2] > 0
      ? viewBox[2]
      : null;

    svg.style.maxWidth = isNarrowViewport ? "none" : "100%";
    svg.style.width = intrinsicWidth ? `${intrinsicWidth}px` : "auto";
    svg.style.height = "auto";
  }

  async function renderMermaidBlocks() {
    const codeBlocks = [...document.querySelectorAll(selector)];
    if (!codeBlocks.length) return;

    const darkMode = isDarkMode();
    const isNarrowViewport = typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 640px)").matches;
    const mermaid = getMermaidRuntime() || await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: darkMode ? "dark" : "base",
      flowchart: { useMaxWidth: !isNarrowViewport, htmlLabels: true }
    });

    for (const codeBlock of codeBlocks) {
      if (codeBlock.dataset.mermaidRendered === "true") continue;

      const { source, clozeReplacements, clozeTexts } = getMermaidSource(codeBlock);
      if (!source) continue;

      const container = document.createElement("div");
      container.className = "mermaid";
      container.style.maxWidth = "100%";
      container.style.overflowX = "auto";
      const renderId = `anki-mermaid-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      try {
        const result = await mermaid.render(renderId, source);
        if (!result?.svg || !result.svg.includes("<svg")) throw new Error("Mermaid returned invalid SVG");
        container.innerHTML = result.svg;
        const replacedTexts = replaceTextTokens(container, clozeReplacements, darkMode);
        const fallbackTexts = clozeTexts.filter((text) => !replacedTexts.has(text));
        if (fallbackTexts.length) highlightClozeText(container, fallbackTexts, darkMode);

        const parent = codeBlock.parentElement;
        if (!parent) continue;
        parent.replaceWith(container);
        codeBlock.dataset.mermaidRendered = "true";
      } catch (error) {
        console.error("Mermaid block rendering failed", error);
        cleanupMermaidArtifacts(container, renderId);
      }

      const svg = container.querySelector("svg");
      if (!svg) continue;
      sizeSvgToIntrinsicWidth(svg, isNarrowViewport);
      fitMermaidInputs(container, clozeReplacements);
    }
  }

  const rendererState = globalThis.__ankiMermaidRendererState || {
    pending: false,
    promise: null,
    renderTask: null,
    listener: null,
  };
  globalThis.__ankiMermaidRendererState = rendererState;
  rendererState.renderTask = renderMermaidBlocks;

  const requestRender = () => {
    if (rendererState.promise) {
      rendererState.pending = true;
      return rendererState.promise;
    }

    rendererState.promise = (async () => {
      do {
        rendererState.pending = false;
        const task = rendererState.renderTask;
        if (task) await task();
      } while (rendererState.pending);
    })()
      .catch((error) => {
        console.error("Mermaid rendering failed", error);
      })
      .finally(() => {
        rendererState.promise = null;
      });

    return rendererState.promise;
  };

  rendererState.requestRender = requestRender;
  if (!rendererState.listener) {
    rendererState.listener = () => rendererState.requestRender();
    document.addEventListener("anki:cloze-content-updated", rendererState.listener);
  }
  requestRender();
})();
