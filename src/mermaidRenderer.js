(() => {
  const selector = "pre > code.mermaid, pre > code.language-mermaid";
  const rawClozePattern = /\(\(c\d+::[\s\S]*?\)\)|\|\(c\d+::[\s\S]*?\|\)/;
  const rawClozeGlobalPattern = /\(\(c(\d+)::([\s\S]*?)\)\)|\|\(c(\d+)::([\s\S]*?)\|\)/g;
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

  function normalizeRawClozes(source) {
    const isBack = Boolean(document.getElementById("back"));
    const clozeReplacements = [];
    let clozeIndex = 0;

    const normalizedSource = source.replace(
      rawClozeGlobalPattern,
      (_match, number1, content1, number2, content2) => {
        const content = (content1 || content2 || "").trim();
        if (!isBack) return "...";

        clozeIndex += 1;
        const token = `ANKI_CLOZE_${clozeIndex}_${"X".repeat(Math.max(0, content.length - 12))}`;
        clozeReplacements.push({ token, text: content });
        return token;
      }
    );

    return { source: normalizedSource, clozeReplacements };
  }

  function getMermaidSource(codeBlock) {
    const currentClozeTexts = [...codeBlock.querySelectorAll(".current-cloze")]
      .map((element) => element.textContent.trim())
      .filter(Boolean);
    const source = codeBlock.textContent.trim();

    if (!rawClozePattern.test(source)) {
      const normalizedSource = document.getElementById("back")
        ? source
        : source.replace(/\[\.\.\.\]/g, "...");
      return { source: normalizedSource, clozeReplacements: [], clozeTexts: currentClozeTexts };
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
    const color = darkMode ? "#ff8a8a" : "#b00020";
    const underline = darkMode ? "#ff6b6b" : "#b00020";

    if (element.namespaceURI === "http://www.w3.org/2000/svg") {
      element.style.setProperty("fill", color, "important");
      element.style.setProperty("font-weight", "700", "important");
      return;
    }

    element.style.setProperty("color", color, "important");
    element.style.setProperty("font-weight", "700", "important");
    element.style.setProperty("text-decoration", "underline", "important");
    element.style.setProperty("text-decoration-color", underline, "important");
    element.style.setProperty("text-decoration-thickness", "2px", "important");
    element.style.setProperty("text-underline-offset", "3px", "important");
  }

  function cleanupMermaidArtifacts() {
    for (const element of document.querySelectorAll('[id^="danki-mermaid-"]')) {
      element.remove();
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
        mark.setAttribute("class", "anki-mermaid-cloze-text");
        setHighlightStyle(mark, darkMode);
        fragment.appendChild(mark);
        if (index + replacement.token.length < value.length) {
          fragment.appendChild(document.createTextNode(value.slice(index + replacement.token.length)));
        }
        textNode.parentNode.replaceChild(fragment, textNode);
      }
    }
  }

  function highlightClozeText(container, clozeTexts, darkMode) {
    const uniqueTexts = [...new Set(clozeTexts)].filter(Boolean);
    if (!uniqueTexts.length) return;

    for (const node of container.querySelectorAll(".node")) {
      const label = node.querySelector(".nodeLabel") || node.querySelector(".label");
      if (!label) continue;
      for (const text of uniqueTexts) highlightTextInLabel(label, text, darkMode);
    }
  }

  async function renderMermaidBlocks() {
    cleanupMermaidArtifacts();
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

      try {
        const renderId = `anki-mermaid-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
        cleanupMermaidArtifacts();
      }

      const svg = container.querySelector("svg");
      if (!svg) continue;
      svg.style.maxWidth = isNarrowViewport ? "none" : "100%";
      svg.style.width = isNarrowViewport ? "auto" : "100%";
      svg.style.height = "auto";
    }
  }

  renderMermaidBlocks().catch((error) => {
    console.error("Mermaid rendering failed", error);
  });
})();
