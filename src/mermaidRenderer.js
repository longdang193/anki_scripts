(() => {
  const selector = "pre > code.mermaid, pre > code.language-mermaid";
  const rawClozePattern = /\(\(c\d+::[\s\S]*?\)\)|\|\(c\d+::[\s\S]*?\|\)|INSTARTc\d+::[\s\S]*?::INEND|INSTARTc\d+::[\s\S]*?INEND/;
  const rawClozeGlobalPattern = /\(\(c(\d+)::([\s\S]*?)\)\)|\|\(c(\d+)::([\s\S]*?)\|\)|INSTARTc(\d+)::([\s\S]*?)::INEND|INSTARTc(\d+)::([\s\S]*?)INEND/g;
  const mermaidLayoutMarker = "\u2060";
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
    };
  }

  function normalizeRawClozes(source) {
    const context = getMermaidClozeContext();
    const clozeReplacements = [];
    let clozeIndex = 0;

    const normalizedSource = source.replace(
      rawClozeGlobalPattern,
      (_match, number1, content1, number2, content2, number3, content3, number4, content4) => {
        const clozeNum = Number.parseInt(number1 ?? number2 ?? number3 ?? number4, 10);
        const rawContent = (content1 ?? content2 ?? content3 ?? content4 ?? "").trim();
        const content = rawContent.split("::", 2)[0].trim();
        const hasCardOwner = Number.isInteger(context.currentClozeNum);
        const isOwnedByCard = !hasCardOwner || clozeNum === context.currentClozeNum;

        if (!context.isBack) {
          if (!isOwnedByCard) return content;

          clozeIndex += 1;
          const token = `ANKI_CLOZE_${clozeIndex}_P`;
          clozeReplacements.push({ token, text: "...", kind: "placeholder" });
          return token;
        }
        if (!isOwnedByCard) return content;

        const token = `${mermaidLayoutMarker}${content}${mermaidLayoutMarker}`;
        clozeReplacements.push({ token, text: content, highlight: true });
        return token;
      }
    );

    return { source: normalizedSource, clozeReplacements };
  }

  function normalizeProcessedClozes(codeBlock) {
    const sourceClone = codeBlock.cloneNode(true);
    const clozeReplacements = [];
    const isBack = Boolean(document.getElementById("back"));
    let clozeIndex = 0;

    for (const element of sourceClone.querySelectorAll(".current-cloze")) {
      const content = element.textContent.trim();
      if (!content) continue;

      clozeIndex += 1;
      const token = isBack
        ? `${mermaidLayoutMarker}${content}${mermaidLayoutMarker}`
        : `ANKI_CLOZE_${clozeIndex}_${"W".repeat(Math.max(12, content.length + 4))}`;
      element.textContent = token;
      clozeReplacements.push({ token, text: content, highlight: true });
    }

    return { source: sourceClone.textContent.trim(), clozeReplacements };
  }

  function getMermaidSource(codeBlock) {
    const currentClozeTexts = [...codeBlock.querySelectorAll(".current-cloze")]
      .map((element) => element.textContent.trim())
      .filter(Boolean);
    const source = codeBlock.textContent.trim();

    if (!rawClozePattern.test(source)) {
      const processedClozes = currentClozeTexts.length
        ? normalizeProcessedClozes(codeBlock)
        : { source, clozeReplacements: [] };
      if (document.getElementById("back")) {
        return { ...processedClozes, source: processedClozes.source };
      }

      let placeholderIndex = processedClozes.clozeReplacements.length;
      const normalizedSource = processedClozes.source.replace(/\[\.\.\.\]/g, () => {
        placeholderIndex += 1;
        const token = `ANKI_CLOZE_${placeholderIndex}_P`;
        processedClozes.clozeReplacements.push({ token, text: "...", kind: "placeholder" });
        return token;
      });
      return { ...processedClozes, source: normalizedSource, clozeTexts: [] };
    }

    return {
      ...normalizeRawClozes(source),
      clozeTexts: currentClozeTexts,
    };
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

    if (element.namespaceURI === "http://www.w3.org/2000/svg") {
      element.style.setProperty("fill", color, "important");
      element.style.setProperty("font-weight", "normal", "important");
      element.style.setProperty("white-space", "nowrap", "important");
      return;
    }

    element.style.setProperty("color", color, "important");
    element.style.setProperty("font-weight", "normal", "important");
    element.style.setProperty("text-decoration", "underline", "important");
    element.style.setProperty("text-decoration-color", underline, "important");
    element.style.setProperty("text-decoration-thickness", "2px", "important");
    element.style.setProperty("text-underline-offset", "3px", "important");
    element.style.setProperty("white-space", "nowrap", "important");
  }

  function setPlaceholderStyle(element, darkMode) {
    const color = darkMode ? "#ffab7a" : "#ff4500";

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
    const foreignObject = mark.closest("foreignObject");
    const labelContent = foreignObject?.firstElementChild;
    if (!labelContent) return;

    labelContent.style.setProperty("display", "block", "important");
    labelContent.style.setProperty("width", "100%", "important");
    labelContent.style.setProperty("max-width", "none", "important");
    labelContent.style.setProperty("text-align", "center", "important");
    if (mark.namespaceURI !== "http://www.w3.org/2000/svg") {
      mark.style.setProperty("display", "block", "important");
      mark.style.setProperty("width", "100%", "important");
      mark.style.setProperty("text-align", "center", "important");
    }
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
    for (const replacement of replacements) {
      const walker = document.createTreeWalker(container, 4);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);

      for (const textNode of textNodes) {
        const value = textNode.nodeValue || "";
        const index = value.indexOf(replacement.token);
        if (index < 0) continue;

        const fragment = document.createDocumentFragment();
        if (index > 0) fragment.appendChild(document.createTextNode(value.slice(0, index)));
        const tagName = textNode.parentElement?.namespaceURI === "http://www.w3.org/2000/svg" ? "tspan" : "span";
        const mark = tagName === "tspan"
          ? document.createElementNS("http://www.w3.org/2000/svg", "tspan")
          : document.createElement("span");
        mark.textContent = replacement.text;
        if (replacement.kind === "placeholder") {
          mark.setAttribute("class", "anki-mermaid-cloze-placeholder");
          setPlaceholderStyle(mark, darkMode);
        } else if (replacement.highlight !== false) {
          mark.setAttribute("class", "anki-mermaid-cloze-text");
          setHighlightStyle(mark, darkMode);
        }
        fragment.appendChild(mark);
        if (index + replacement.token.length < value.length) {
          fragment.appendChild(document.createTextNode(value.slice(index + replacement.token.length)));
        }
        textNode.parentNode.replaceChild(fragment, textNode);
        centerClozeLabel(mark);
      }
    }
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
      flowchart: { useMaxWidth: !isNarrowViewport }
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
        replaceTextTokens(container, clozeReplacements, darkMode);
        if (!clozeReplacements.length) highlightClozeText(container, clozeTexts, darkMode);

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
