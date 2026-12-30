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

  function isAnswerSide(cloze = document.getElementById("cloze")) {
    return Boolean(document.getElementById("back") || cloze?.dataset.clozePhase === "answer");
  }

  function getMermaidClozeContext() {
    const cloze = document.getElementById("cloze");
    const cardName = cloze?.getAttribute("data-card") || "";
    const cardMatch = cardName.match(/(?:^|[-_])clozeanything(\d+)$/i);

    return {
      isBack: isAnswerSide(cloze),
      currentClozeNum: cardMatch ? Number.parseInt(cardMatch[1], 10) : null,
      inputMode: cloze?.getAttribute("data-cloze-input") === "true",
      langcloze: cloze?.getAttribute("data-cloze-profile") === "langcloze",
    };
  }

  function encodeMermaidLayoutText(text) {
    return [...text].map((character) => mermaidEntityMap[character] || character).join("");
  }

  function encodeMermaidVisibleText(text) {
    return String(text)
      .split(/(<br\s*\/?\s*>)/gi)
      .map((part) => /^<br\s*\/?\s*>$/i.test(part) ? "<br/>" : encodeMermaidLayoutText(part))
      .join("");
  }

  function encodeLangclozeLabel(text) {
    // Preserve safe inline formatting in rendered Mermaid labels; encode
    // punctuation in their text rather than injecting label syntax.
    const tag = /(<(?:\/?(?:b|strong|i|em|u|s|sub|sup)\s*|br\s*\/?)>)/gi;
    return String(text).split(tag).map(part =>
      /^<(?:\/?(?:b|strong|i|em|u|s|sub|sup)\s*|br\s*\/?)>$/i.test(part)
        ? part
        : encodeMermaidLayoutText(part).replace(/"/g, "#34;")
    ).join("");
  }

  function appendMermaidVisibleText(element, text, anchor = null) {
    const parts = String(text).split(/(<br\s*\/?\s*>)/gi);
    const isSvg = element.namespaceURI === "http://www.w3.org/2000/svg";
    const hasBreak = parts.some((part) => /^<br\s*\/?\s*>$/i.test(part));
    if (isSvg && hasBreak) {
      const x = element.getAttribute("x") || anchor?.getAttribute("x") || anchor?.parentElement?.getAttribute("x") || element.parentElement?.getAttribute("x") || element.closest("text")?.getAttribute("x");
      let lineIndex = 0;
      for (const part of parts) {
        if (/^<br\s*\/?\s*>$/i.test(part)) continue;
        if (!part) continue;
        const line = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
        if (x) line.setAttribute("x", x);
        if (lineIndex > 0) line.setAttribute("dy", "1.2em");
        line.textContent = part;
        element.appendChild(line);
        lineIndex += 1;
      }
      return;
    }
    for (const part of parts) {
      if (/^<br\s*\/?\s*>$/i.test(part)) {
        if (!isSvg) element.appendChild(document.createElement("br"));
      } else if (part) {
        element.appendChild(document.createTextNode(part));
      }
    }
  }

  function createLayoutMarkerFactory(source) {
    let next = 0;
    return () => {
      // Keep the real label in the layout input. These format characters
      // distinguish occurrences without adding visible glyphs or width.
      let marker;
      do {
        const bits = (++next).toString(2).replace(/[01]/g, bit => bit === "0" ? "\u2061" : "\u2062");
        marker = mermaidLayoutMarker + bits + mermaidLayoutMarker;
      } while (source.includes(marker));
      return marker;
    };
  }

  function createBackClozeReplacement(content, marker, current = true) {
    return {
      marker,
      sourceToken: marker + encodeMermaidVisibleText(content) + marker,
      token: marker + content + marker,
      text: content,
      kind: current ? "current" : "other",
    };
  }

  function createBackAnswerReplacement(element, answerOrder, marker) {
    const text = element.textContent || "";
    return {
      marker,
      sourceToken: marker + encodeMermaidLayoutText(text) + marker,
      token: marker + text + marker,
      text,
      kind: "answer",
      inputIndex: Number(element.getAttribute("data-cloze-input-index")),
      answerOrder,
      className: element.getAttribute("class") || "cloze-anything-input-answer",
      ariaLabel: element.getAttribute("aria-label") || "Your answer",
    };
  }

  function normalizeRawClozes(source, codeBlock, nextMarker) {
    const context = getMermaidClozeContext();
    const clozeReplacements = [];
    let clozeIndex = 0;
    let occurrenceIndex = 0;
    let inputOrdinal = 0;
    const inputIndexes = [...(codeBlock?.querySelectorAll?.('[data-cloze-input-index]') || [])]
      .map((element) => Number(element.getAttribute('data-cloze-input-index')))
      .filter(Number.isInteger);
    let inputMarkerIndex = 0;

    const replace = ({ number: clozeNum, text, hint }) => {
        const content = text.trim();
        const currentOccurrenceIndex = context.inputMode && inputIndexes.length
          ? inputIndexes[inputMarkerIndex++]
          : occurrenceIndex++;
        const hasCardOwner = Number.isInteger(context.currentClozeNum);
        const isOwnedByCard = !hasCardOwner || clozeNum === context.currentClozeNum;

        if (context.langcloze && codeBlock?.hasAttribute("data-langcloze-diagram")) {
          const marker = nextMarker();
          const sourceToken = marker + encodeLangclozeLabel(content) + marker;
          hint = hint.trim();
          clozeReplacements.push({
            marker, sourceToken, kind: "langcloze", current: isOwnedByCard, back: context.isBack
          });
          return sourceToken + (!context.isBack && isOwnedByCard && hint ? " " + encodeLangclozeLabel(hint) : "");
        }

        if (!context.isBack) {
          if (!isOwnedByCard) return encodeMermaidVisibleText(content);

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
        const replacement = createBackClozeReplacement(content, nextMarker(), isOwnedByCard);
        clozeReplacements.push(replacement);
        return replacement.sourceToken;
    };

    // The shared grammar owns numbered nesting. Legacy diagram rendering
    // remains independent when the ClozeAnything script isn't present.
    const normalizedSource = source.includes("INSTART-c") && globalThis.ClozeAnything?.replaceClozeRanges
      ? globalThis.ClozeAnything.replaceClozeRanges(source, context.currentClozeNum, replace)
      : source.replace(rawClozeGlobalPattern,
        (_match, number1, content1, number2, content2, number3, content3, number4, content4) => {
          const number = Number.parseInt(number1 ?? number2 ?? number3 ?? number4, 10);
          const raw = (content1 ?? content2 ?? content3 ?? content4 ?? "").trim();
          const separator = raw.indexOf("::");
          return replace({ number, text: separator < 0 ? raw : raw.slice(0, separator),
            hint: separator < 0 ? "" : raw.slice(separator + 2) });
        });

    return { source: normalizedSource, clozeReplacements };
  }

  function normalizeProcessedClozes(codeBlock, nextMarker) {
    const sourceClone = codeBlock.cloneNode(true);
    const clozeReplacements = [];
    let answerOrder = 0;

    for (const element of sourceClone.querySelectorAll(
      ".cloze-anything-hidden[data-cloze-layout-content], .current-cloze, .cloze-anything-other, .cloze-anything-input-answer[data-cloze-input-index]"
    )) {
      if (element.matches(".cloze-anything-hidden[data-cloze-layout-content]")) {
        if (element.textContent.trim() !== "[...]") continue;

        const content = element.getAttribute("data-cloze-layout-content")?.trim();
        if (!content) continue;

        const replacement = createBackClozeReplacement(content, nextMarker());
        element.textContent = replacement.sourceToken;
        clozeReplacements.push({ ...replacement, text: "...", kind: "placeholder" });
        continue;
      }

      if (element.matches(".current-cloze, .cloze-anything-other")) {
        const content = element.textContent.trim();
        if (!content) continue;

        const replacement = createBackClozeReplacement(content, nextMarker(), element.matches(".current-cloze"));
        element.textContent = replacement.sourceToken;
        clozeReplacements.push(replacement);
        continue;
      }

      const replacement = createBackAnswerReplacement(element, answerOrder++, nextMarker());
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
    const nextMarker = createLayoutMarkerFactory(source);

    const hasProcessedClozes = currentClozeTexts.length > 0 ||
      codeBlock.querySelector(".cloze-anything-other, .cloze-anything-hidden[data-cloze-layout-content]");
    const processedClozes = hasProcessedClozes
      ? normalizeProcessedClozes(codeBlock, nextMarker)
      : { source, clozeReplacements: [] };
    const rawClozes = normalizeRawClozes(processedClozes.source, codeBlock, nextMarker);
    const clozeReplacements = [
      ...processedClozes.clozeReplacements,
      ...rawClozes.clozeReplacements,
    ];

    if (isAnswerSide()) {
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
          script.dataset.ankiMermaidRuntimeState = "failed";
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
    const underline = darkMode ? "rgba(255, 204, 0, 0.6)" : "rgba(255, 204, 0, 0.8)";
    const label = element.closest(".nodeLabel, .cluster-label, .label");
    const isWholeLabel = label && label.textContent.trim() === element.textContent.trim();

    const isSvg = element.namespaceURI === "http://www.w3.org/2000/svg";
    element.style.setProperty(isSvg ? "fill" : "color", color, "important");
    const isAnswer = isAnswerSide();
    if (isAnswer) element.style.setProperty("opacity", "1", "important");
    element.style.setProperty("font-weight", "normal", "important");
    if (!isWholeLabel) element.style.setProperty("white-space", "normal", "important");
    if (isSvg && !isAnswer) return;
    element.style.setProperty("text-decoration", "underline", "important");
    element.style.setProperty("text-decoration-color", underline, "important");
    element.style.setProperty("text-decoration-thickness", "2px", "important");
    element.style.setProperty("text-underline-offset", "5px", "important");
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

  function setAnswerStyle(element) {
    const isCorrect = element.classList.contains("cloze-anything-input-answer--correct");
    const isIncorrect = element.classList.contains("cloze-anything-input-answer--incorrect");
    if (!isCorrect && !isIncorrect) return;

    const color = isCorrect ? "#16a34a" : "#dc2626";
    element.style.setProperty("color", color, "important");
    element.style.setProperty("fill", color, "important");
    element.style.setProperty(
      "text-decoration",
      isIncorrect ? "line-through" : "none",
      "important"
    );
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
      if (textNode.parentElement?.closest(".cloze-anything-other")) continue;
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

  function styleClozeReplacement(mark, kind, darkMode) {
    switch (kind) {
      case "answer":
        setAnswerStyle(mark);
        break;
      case "placeholder":
        mark.setAttribute("class", "anki-mermaid-cloze-placeholder");
        setPlaceholderStyle(mark, darkMode);
        break;
      case "current":
        mark.setAttribute("class", "anki-mermaid-cloze-text");
        setHighlightStyle(mark, darkMode);
        break;
      case "other":
        mark.setAttribute("class", "cloze-anything-other");
        mark.style.setProperty("text-decoration", "underline solid var(--cloze-other-underline-color,rgba(255,204,0,.4))");
        mark.style.setProperty("text-decoration-thickness", "2px");
        mark.style.setProperty("text-underline-offset", "5px");
        break;
    }
  }

  function markedTextBounds(textNodes, marker) {
    if (!marker) return null;
    const joined = textNodes.map(node => node.nodeValue).join("");
    const start = joined.indexOf(marker);
    if (start < 0) return null;
    const closing = joined.indexOf(marker, start + marker.length);
    if (closing < 0) return null;
    const end = closing + marker.length;

    let startPoint;
    let offset = 0;
    for (const node of textNodes) {
      const next = offset + node.length;
      if (!startPoint && start < next) startPoint = { node, offset: start - offset };
      if (startPoint && end <= next) return { start: startPoint, end: { node, offset: end - offset } };
      offset = next;
    }
    return null;
  }

  function createTokenReplacement(replacement, textNode, darkMode, inputValues) {
    const mark = replacement.kind === "input"
      ? createInputReplacement(replacement, textNode, inputValues)
      : replacement.kind === "answer"
        ? createAnswerReplacement(replacement, textNode)
        : (() => {
          const tagName = textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg" ? "tspan" : "span";
          const element = tagName === "tspan"
            ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
            : document.createElement("span");
          appendMermaidVisibleText(element, replacement.text, textNode.parentElement);
          return element;
        })();
    styleClozeReplacement(mark, replacement.kind, darkMode);
    return mark;
  }

  // Most rendered cloze occurrences are complete in a single text node,
  // even when a label contains multiple clozes. Index their distinct
  // occurrence markers once, and validate the entire edit plan before
  // changing any node. Split/ambiguous markers keep the existing range path.
  function planTokenReplacements(container, replacements) {
    const markerPattern = /ANKI_CLOZE_\d+_P|\u2060[\u2061\u2062]+\u2060/g;
    const byMarker = new Map();
    for (const replacement of replacements) {
      const identity = replacement.marker || replacement.token;
      if (!identity || byMarker.has(identity) || !replacement.text ||
          replacement.text.includes("ANKI_CLOZE_") || replacement.text.includes(mermaidLayoutMarker)) return null;
      byMarker.set(identity, replacement);
    }

    const seen = new Set(), plans = [];
    const walker = document.createTreeWalker(container, 4);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const value = node.nodeValue || "";
      if (!value.includes("ANKI_CLOZE_") && !value.includes(mermaidLayoutMarker)) continue;
      const occurrences = new Map();
      for (const match of value.matchAll(markerPattern)) {
        if (byMarker.has(match[0])) occurrences.set(match[0], (occurrences.get(match[0]) || 0) + 1);
      }
      const edits = [];
      for (const [identity, count] of occurrences) {
        const replacement = byMarker.get(identity);
        if (seen.has(identity) || count !== (replacement.marker ? 2 : 1)) return null;
        const tokens = [replacement.token, replacement.sourceToken].filter(Boolean);
        let token, index = -1;
        for (const candidate of tokens) {
          const position = value.indexOf(candidate);
          if (position >= 0 && (index < 0 || position < index)) {
            index = position;
            token = candidate;
          }
        }
        if (index < 0) return null;
        edits.push({ replacement, start: index, end: index + token.length });
        seen.add(identity);
      }
      if (!edits.length) continue;
      edits.sort((a,b) => a.start - b.start);
      if (edits.some((edit,index) => index > 0 && edit.start < edits[index-1].end)) return null;
      plans.push({ node, value, edits });
    }
    return seen.size === replacements.length ? plans : null;
  }

  function applyTokenPlans(plans, darkMode, inputValues) {
    const replacedTexts = new Set();
    for (const { node, value, edits } of plans) {
      const fragment = document.createDocumentFragment(), marks = [];
      let cursor = 0;
      for (const { replacement, start, end } of edits) {
        if (start > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, start)));
        const mark = createTokenReplacement(replacement, node, darkMode, inputValues);
        fragment.appendChild(mark);
        if (replacement.kind !== "input" && replacement.kind !== "answer") marks.push(mark);
        if (replacement.kind === "current") replacedTexts.add(replacement.text);
        cursor = end;
      }
      if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));
      node.parentNode.replaceChild(fragment, node);
      marks.forEach(centerClozeLabel);
    }
    return replacedTexts;
  }

  function replaceTextTokens(container, replacements, darkMode, inputValues) {
    if (replacements.length > 1) {
      const plans = planTokenReplacements(container, replacements);
      if (plans) return applyTokenPlans(plans, darkMode, inputValues);
    }
    const replacedTexts = new Set();

    for (const replacement of replacements) {
      const walker = document.createTreeWalker(container, 4);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);

      let replaced = false;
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
        const mark = createTokenReplacement(replacement, textNode, darkMode, inputValues);
        fragment.appendChild(mark);
        if (index + match.token.length < value.length) {
          fragment.appendChild(document.createTextNode(value.slice(index + match.token.length)));
        }
        textNode.parentNode.replaceChild(fragment, textNode);
        if (replacement.kind !== "input" && replacement.kind !== "answer") centerClozeLabel(mark);
        if (replacement.kind === "current") replacedTexts.add(replacement.text);
        replaced = true;
        break;
      }
      if (replaced) continue;

      // Mermaid may put multiline content in separate text nodes. Only
      // replace the range carrying this occurrence's own start/end markers.
      const bounds = markedTextBounds(textNodes, replacement.marker);
      if (!bounds) continue;

      const range = document.createRange();
      range.setStart(bounds.start.node, bounds.start.offset);
      range.setEnd(bounds.end.node, bounds.end.offset);
      const anchor = bounds.start.node.parentElement;
      const tagName = anchor?.namespaceURI === "http://www.w3.org/2000/svg" ? "tspan" : "span";
      const mark = tagName === "tspan"
        ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
        : document.createElement("span");
      appendMermaidVisibleText(mark, replacement.text, anchor);
      styleClozeReplacement(mark, replacement.kind, darkMode);
      range.deleteContents();
      range.insertNode(mark);
      if (replacement.kind !== "input" && replacement.kind !== "answer") centerClozeLabel(mark);
      if (replacement.kind === "current") replacedTexts.add(replacement.text);
      for (const textElement of container.querySelectorAll("text.messageText")) {
        if (!textElement.textContent.trim()) textElement.remove();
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

  function createInputElement(replacement, inputValues) {
    const input = document.createElement("input");
    input.className = "cloze-anything-input";
    input.type = "text";
    input.dataset.clozeInputIndex = String(replacement.inputIndex);
    input.setAttribute("aria-label", `Cloze answer ${replacement.inputOrdinal}`);
    input.autocomplete = "off";

    const root = document.getElementById("cloze");
    const inputKeydown = root?.__clozeAnythingInputKeydown;
    if (typeof inputKeydown === "function") input.addEventListener("keydown", inputKeydown);
    input.value = inputValues?.[replacement.inputIndex] || "";
    return input;
  }

  function createInputReplacement(replacement, textNode, inputValues) {
    if (textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg") {
      const mark = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      mark.textContent = "...";
      mark.setAttribute("class", "anki-mermaid-cloze-placeholder");
      mark.dataset.clozeInputAnchorIndex = String(replacement.inputIndex);
      mark.style.setProperty("visibility", "hidden", "important");
      return mark;
    }

    return createInputElement(replacement, inputValues);
  }

  function createAnswerReplacement(replacement, textNode) {
    const isSvg = textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg";
    const mark = isSvg
      ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
      : document.createElement("span");
    mark.textContent = replacement.text;
    mark.setAttribute("class", replacement.className);
    mark.dataset.clozeInputIndex = String(replacement.inputIndex);
    mark.dataset.clozeAnswerOrder = String(replacement.answerOrder);
    mark.setAttribute("aria-label", replacement.ariaLabel);
    return mark;
  }

  function positionSvgInput(anchor, replacement, inputValues) {
    const container = anchor.closest(".mermaid");
    if (!container) return;

    container.style.position = "relative";
    let input = [...container.querySelectorAll(".cloze-anything-mermaid-input")]
      .find((candidate) => candidate.dataset.clozeInputIndex === String(replacement.inputIndex));
    if (!input) {
      input = createInputElement(replacement, inputValues);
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

  function findMermaidCell(element) {
    const node = element.closest(".node");
    if (!node) return null;
    return [...node.children].find((child) => /^(rect|polygon|path)$/i.test(child.tagName)) || null;
  }

  function clampInputToCell(input, anchor = input) {
    const cell = findMermaidCell(anchor) || findMermaidCell(input) || input.closest(".mermaid");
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

  function fitMermaidLabelContent(element) {
    const foreignObject = element.closest("foreignObject");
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
    const width = Math.ceil(Math.max(currentWidth, contentRect.width / scaleX + 8, inputWidth / scaleX + 8));
    const height = Math.ceil(Math.max(currentHeight, contentRect.height / scaleY + 8, inputHeight / scaleY + 8));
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
  }

  function fitMermaidInputs(container, replacements, inputValues) {
    const inputReplacements = new Map(
      replacements
        .filter((replacement) => replacement.kind === "input")
        .map((replacement) => [String(replacement.inputIndex), replacement])
    );

    for (const anchor of container.querySelectorAll("[data-cloze-input-anchor-index]")) {
      const replacement = inputReplacements.get(anchor.getAttribute("data-cloze-input-anchor-index"));
      if (replacement) positionSvgInput(anchor, replacement, inputValues);
    }
    // All inputs in a foreignObject share the same layout. Fit the label
    // once, then clamp individual controls against the settled geometry.
    const labelInputs = new Map();
    for (const input of container.querySelectorAll(".cloze-anything-input:not(.cloze-anything-mermaid-input)")) {
      const label = input.closest("foreignObject");
      if (!label) continue;
      if (!labelInputs.has(label)) labelInputs.set(label, []);
      labelInputs.get(label).push(input);
    }
    for (const inputs of labelInputs.values()) {
      fitMermaidLabelContent(inputs[0]);
      inputs.forEach(input => clampInputToCell(input));
    }
    const answerForeignObjects = new Set(
      [...container.querySelectorAll(".cloze-anything-input-answer")]
        .map((answer) => answer.closest("foreignObject"))
        .filter(Boolean)
    );
    for (const foreignObject of answerForeignObjects) {
      fitMermaidLabelContent(foreignObject.querySelector(".cloze-anything-input-answer"));
    }
  }

  function readInputValuesSnapshot() {
    const root = document.getElementById("cloze");
    if (!root || root.dataset.clozeInput !== "true") return {};
    const runtime = globalThis.ClozeAnything || window.ClozeAnything;
    const storageKey = runtime?.getInputStorageKey?.(
      root,
      root?.dataset.clozeInputIdentity || ""
    );
    return runtime?.readInputValues?.(storageKey) || {};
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

  function isAndroidReviewer() {
    return /Android/i.test(globalThis.navigator?.userAgent || "") ||
      Boolean(document.querySelector("html.android, body.android"));
  }

  // Keep the *same* rendered and masked SVG inside the card root. In
  // particular, never reconstruct a diagram from its raw answer-bearing
  // source or clone the input/hint nodes. The browser's modal top layer
  // separates diagram navigation from the review surface.
  function installMobileDiagramViewer(container, svg, number, total) {
    const dialog = document.createElement("dialog");
    dialog.className = "anki-mermaid-viewer-dialog";
    if (typeof dialog.showModal !== "function") return;
    const rect = svg.getBoundingClientRect();
    const width = Math.ceil(rect.width), height = Math.ceil(rect.height);
    if (!width || !height) return;
    const wrapper = document.createElement("div");
    wrapper.className = "anki-mermaid-viewer";
    function button(label, title = label) {
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = label;
      element.setAttribute("aria-label", title);
      element.style.cssText = "font-family:system-ui,sans-serif;font-size:14px;line-height:1.15;letter-spacing:normal;color:inherit;background:transparent;border:1px solid currentColor;border-radius:6px;box-sizing:border-box;margin:0;padding:4px 8px;min-height:44px;min-width:44px;max-width:100%;flex:none;cursor:pointer";
      return element;
    }
    const open = button(total > 1 ? "View diagram " + number : "View diagram", "View diagram " + number);
    open.setAttribute("aria-haspopup", "dialog");
    open.setAttribute("aria-expanded", "false");
    open.style.webkitTapHighlightColor = "transparent";
    const title = "Diagram " + number;
    dialog.setAttribute("aria-label", title);
    dialog.style.cssText = "position:fixed;inset:0;margin:auto;box-sizing:border-box;width:96vw;height:92vh;max-width:none;max-height:none;padding:0;border:1px solid currentColor;border-radius:.5em;overflow:hidden;font:inherit;color:" +
      (isDarkMode() ? "#eee;background:#222" : "#222;background:#fff");
    const toolbar = document.createElement("div");
    toolbar.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:4px;border-bottom:1px solid currentColor;flex:none;font-family:system-ui,sans-serif;font-size:14px;line-height:1.15";
    const close = button("Close");
    close.style.marginInlineStart = "auto";
    const smaller = button("−", "Zoom out");
    const larger = button("+", "Zoom in");
    const fit = button("Fit", "Fit diagram to window");
    const zoomLabel = document.createElement("output");
    zoomLabel.setAttribute("aria-live", "polite");
    zoomLabel.style.cssText = "font-size:14px;line-height:1.15;min-width:3ch;text-align:center;margin:0;flex:none";
    const rootHint = container.closest("[data-langcloze-front]")?.querySelector("[data-langcloze-hint]");
    const hint = rootHint ? button("Hint", "Show hint") : null;
    if (hint) toolbar.append(hint);
    toolbar.append(smaller, zoomLabel, larger, fit, close);
    const viewport = document.createElement("div");
    viewport.className = "anki-mermaid-viewport";
    viewport.tabIndex = 0;
    viewport.setAttribute("aria-label", "Diagram canvas");
    viewport.style.cssText = "display:flex;flex-direction:column;overflow:auto;overscroll-behavior:contain;touch-action:pan-x pan-y;flex:1;min-height:0;min-width:0;text-align:left";
    const stage = document.createElement("div");
    stage.style.cssText = "position:relative;overflow:hidden;flex:none;margin:auto";
    // Transform the full diagram, including any absolute-positioned
    // SVG input overlays, so their geometry stays registered at every scale.
    Object.assign(container.style, {
      position: "absolute", left: "0", top: "0", width: width + "px",
      maxWidth: "none", overflow: "visible", transformOrigin: "0 0", margin: "0"
    });
    let zoom = 1;
    function resize(scale) {
      zoom = Math.min(4, Math.max(.02, scale));
      container.style.transform = "scale(" + zoom + ")";
      stage.style.width = Math.ceil(width * zoom) + "px";
      stage.style.height = Math.ceil(height * zoom) + "px";
      zoomLabel.textContent = Math.round(zoom * 100) + "%";
      smaller.disabled = zoom <= .02;
      larger.disabled = zoom >= 4;
    }
    function fitWindow() {
      resize(Math.min(1, viewport.clientWidth / width, viewport.clientHeight / height));
      viewport.scrollLeft = viewport.scrollTop = 0;
    }
    function syncHint() {
      if (hint) hint.disabled = rootHint.disabled;
    }
    // CSS display:flex is only applied while open; otherwise it would
    // override the browser's built-in dialog concealment.
    const panel = document.createElement("div");
    panel.style.cssText = "display:flex;flex-direction:column;height:100%;min-height:0";
    container.before(wrapper);
    wrapper.append(open, dialog);
    dialog.append(panel);
    panel.append(toolbar, viewport);
    viewport.append(stage);
    stage.append(container);
    resize(1);
    let hintObserver, visibilityObserver;
    function openViewer() {
      if (!dialog.isConnected || dialog.open) return;
      dialog.showModal();
      open.setAttribute("aria-expanded", "true");
      fitWindow();
      syncHint();
      if (hint) {
        hintObserver = new MutationObserver(syncHint);
        hintObserver.observe(rootHint, { attributes: true, attributeFilter: ["disabled"] });
      }
      // Some review templates hide the existing question instead of
      // replacing it. Close a now-inaccessible modal so it cannot leave the
      // next review surface inert.
      visibilityObserver = new MutationObserver(() => {
        if (!open.isConnected || !open.getClientRects().length ||
            getComputedStyle(open).visibility === "hidden" ||
            wrapper.closest('[aria-hidden="true"]')) {
          dialog.close();
          closed();
        }
      });
      for (let ancestor = wrapper; ancestor; ancestor = ancestor.parentElement) {
        visibilityObserver.observe(ancestor, {
          attributes: true, attributeFilter: ["hidden", "class", "style", "aria-hidden"],
          childList: true
        });
      }
      close.focus();
    }
    function closed() {
      if (dialog.open) return;
      visibilityObserver?.disconnect();
      visibilityObserver = undefined;
      hintObserver?.disconnect();
      hintObserver = undefined;
      open.setAttribute("aria-expanded", "false");
      if (open.isConnected && open.getClientRects().length) open.focus();
    }
    open.addEventListener("click", event => { event.stopPropagation(); openViewer(); });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", closed);
    smaller.addEventListener("click", () => resize(zoom / 1.25));
    larger.addEventListener("click", () => resize(zoom * 1.25));
    fit.addEventListener("click", fitWindow);
    hint?.addEventListener("click", () => { rootHint.click(); syncHint(); });
    // Do not bubble swipes/panning or toolbar gestures to card controls.
    // Label clicks still reach the card's delegated letter-hint handler.
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel", "pointerdown", "pointerup", "pointermove", "wheel"]) {
      dialog.addEventListener(type, event => event.stopPropagation());
    }
    dialog.addEventListener("click", event => {
      if (!event.target?.closest?.(".blurred-rest, .cloze-anything-input")) event.stopPropagation();
    });
    dialog.addEventListener("keydown", event => {
      // Text-entry card types retain their normal delegated input handlers.
      if (!event.target?.closest?.(".cloze-anything-input") || event.key === "Escape") event.stopPropagation();
    });
  }

  async function renderMermaidBlocks() {
    const codeBlocks = [...document.querySelectorAll(selector)].filter(code =>
      !code.closest('[data-cloze-profile="langcloze"]:not([data-langcloze-prepared]):not([data-langcloze-ready])') &&
      !code.hasAttribute('data-langcloze-diagram-failed'));
    if (!codeBlocks.length) return;

    const darkMode = isDarkMode();
    const mobileViewer = isAndroidReviewer();
    const isNarrowViewport = mobileViewer || (typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 640px)").matches);
    let mermaid;
    try {
      mermaid = getMermaidRuntime() || await loadMermaid();
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: darkMode ? "dark" : "base",
        flowchart: { useMaxWidth: !isNarrowViewport, htmlLabels: true }
      });
    } catch (error) {
      for (const code of codeBlocks) {
        if (code.hasAttribute("data-langcloze-diagram")) code.closest("#cloze")?.__langclozeDiagram?.fail(code);
      }
      throw error;
    }
    const inputValues = readInputValuesSnapshot();

    for (const [diagramIndex, codeBlock] of codeBlocks.entries()) {
      // Another card can replace this snapshot while a diagram is rendering.
      // Don't queue more work for a card that is already gone.
      if (!codeBlock.isConnected || codeBlock.dataset.mermaidRendered === "true") continue;

      const adaptive = codeBlock.hasAttribute("data-langcloze-diagram")
        ? codeBlock.closest("#cloze")?.__langclozeDiagram : null;
      const { source, clozeReplacements, clozeTexts } = getMermaidSource(codeBlock);
      if (!source) {
        adaptive?.fail(codeBlock);
        continue;
      }

      const parent = codeBlock.parentElement;

      const container = document.createElement("div");
      container.className = "mermaid";
      container.style.maxWidth = "100%";
      container.style.overflowX = "auto";
      const renderId = `anki-mermaid-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      let staging;
      try {
        // Mermaid may put its measurement SVG in the live document before
        // returning it. For adaptive diagrams keep real labels off-screen
        // until every exact occurrence has been concealed.
        if (adaptive) {
          staging = document.createElement("div");
          staging.className = "langcloze-mermaid-staging";
          staging.setAttribute("aria-hidden", "true");
          document.body.append(staging);
        }
        const result = staging
          ? await mermaid.render(renderId, source, staging)
          : await mermaid.render(renderId, source);
        if (!result?.svg || !result.svg.includes("<svg")) throw new Error("Mermaid returned invalid SVG");
        if (!parent?.isConnected || !codeBlock.isConnected || codeBlock.parentElement !== parent || codeBlock.hasAttribute("data-langcloze-diagram-failed")) {
          cleanupMermaidArtifacts(container, renderId);
          continue;
        }
        container.innerHTML = result.svg;
        const langReplacements = clozeReplacements.filter(replacement => replacement.kind === "langcloze");
        const diagramGroups = [];
        if (adaptive) {
          if (!langReplacements.length) throw new Error("No valid Langcloze diagram markers");
          if (typeof adaptive.applyAll === "function") {
            diagramGroups.push(...adaptive.applyAll(container, langReplacements, codeBlock));
          } else {
            // Partial media sync: an older Langcloze runtime can still mask
            // individual occurrences safely.
            for (const [index, replacement] of langReplacements.entries()) {
              diagramGroups.push(...adaptive.apply(container, replacement, codeBlock, index));
            }
          }
          // Do not publish a label with lost/duplicate markers, or a marker
          // that survived as a tooltip or attribute outside the labels.
          const labelText = container.textContent;
          const attributeValues = [...container.querySelectorAll("*")]
            .flatMap(element => [...element.attributes].map(attribute => attribute.value)).join("\n");
          if (langReplacements.some(replacement =>
              labelText.includes(replacement.marker) || attributeValues.includes(replacement.marker))) {
            throw new Error("Unmapped Langcloze diagram occurrence");
          }
        } else if (langReplacements.length) {
          throw new Error("Langcloze diagram renderer unavailable");
        }
        const replacedTexts = replaceTextTokens(container, clozeReplacements.filter(replacement => replacement.kind !== "langcloze"), darkMode, inputValues);
        const fallbackTexts = clozeTexts.filter((text) => !replacedTexts.has(text));
        // On the answer side, never infer ownership from repeated label text
        // if Mermaid dropped an occurrence's marker.
        if (!isAnswerSide() && fallbackTexts.length) highlightClozeText(container, fallbackTexts, darkMode);

        if (!parent) continue;
        parent.replaceWith(container);
        adaptive?.finish(codeBlock, diagramGroups);
        codeBlock.dataset.mermaidRendered = "true";
      } catch (error) {
        console.error("Mermaid block rendering failed", error);
        cleanupMermaidArtifacts(container, renderId);
        if (adaptive) { adaptive.fail(codeBlock); continue; }
      } finally {
        staging?.remove();
      }

      const svg = container.querySelector("svg");
      if (!svg) continue;
      sizeSvgToIntrinsicWidth(svg, isNarrowViewport);
      fitMermaidInputs(container, clozeReplacements, inputValues);
      if (mobileViewer) installMobileDiagramViewer(container, svg, diagramIndex + 1, codeBlocks.length);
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
