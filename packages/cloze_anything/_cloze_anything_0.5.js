(() => {
  'use strict';

  const CLOZE_PATTERN = /(?:\(\(c(\d+)::([\s\S]*?)\)\)|\|\(c(\d+)::([\s\S]*?)\|\)|INSTARTc(\d+)::([\s\S]*?)::INEND|INSTARTc(\d+)::([\s\S]*?)INEND)/g;
  const KEEP_PATTERN = /`([\s\S]+?)`/g;
  const BLOCK_CONTENT_PATTERN = /<\s*(?:address|article|aside|blockquote|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|ul)(?:\s|>)/i;

  const PROFILE_REGISTRY = Object.freeze({
    basic: Object.freeze({ id: 'basic', strategy: 'occurrence', renderer: 'plain' }),
    speaking: Object.freeze({ id: 'speaking', strategy: 'blur-item', renderer: 'blur' }),
    tf: Object.freeze({ id: 'tf', strategy: 'occurrence', renderer: 'plain' }),
    langcloze: Object.freeze({ id: 'langcloze', strategy: 'none', renderer: 'adaptive-blur' }),
    legacy: Object.freeze({ id: 'legacy', strategy: 'none', renderer: 'legacy' })
  });

  // Numbered pairs have an unambiguous closer. A stack parses them once,
  // independent of the legacy, intentionally flat grammar. Only completed
  // top-level trees are projected; malformed groups remain literal.
  function scanNumberedClozes(source, current) {
    const roots = [];
    const malformed = [];
    if (!source.includes('INSTART-c')) return { roots, malformed };
    const tokens = /INSTART-c([1-9]\d*)::|::c([1-9]\d*)-INEND/g;
    const stack = [];
    let crossed = null;
    for (const match of source.matchAll(tokens)) {
      if (crossed) {
        const { open } = crossed;
        const id = match[1] || match[2];
        if (match[1]) open.set(id, (open.get(id) || 0) + 1);
        else if (open.get(id) > 1) open.set(id, open.get(id) - 1);
        else open.delete(id);
        if (!open.size) {
          malformed.push({ start: crossed.start, end: match.index + match[0].length });
          crossed = null;
        }
        continue;
      }
      if (match[1]) {
        stack.push({
          id: match[1], number: Number(match[1]), start: match.index,
          contentStart: match.index + match[0].length, children: [],
          hasCurrent: Number(match[1]) === current
        });
      } else {
        const node = stack.pop();
        if (!node || node.id !== match[2]) {
          if (node) {
            const start = stack[0]?.start ?? node.start;
            if (stack.some(item => item.id === match[2])) {
              // A closer crossed its parent. The remaining open groups still
              // delimit the malformed region, not independent legacy clozes.
              const open = new Map();
              for (const item of [...stack, node]) open.set(item.id, (open.get(item.id) || 0) + 1);
              if (open.get(match[2]) > 1) open.set(match[2], open.get(match[2]) - 1);
              else open.delete(match[2]);
              crossed = { start, open };
            } else malformed.push({ start, end: match.index + match[0].length });
          }
          stack.length = 0;
          continue;
        }
        node.contentEnd = match.index;
        node.end = match.index + match[0].length;
        if (stack.length) {
          const parent = stack[stack.length - 1];
          parent.children.push(node);
          parent.hasCurrent ||= node.hasCurrent;
        } else {
          roots.push(node);
        }
      }
    }
    if (crossed) malformed.push({ start: crossed.start, end: source.length });
    if (stack.length) malformed.push({ start: stack[0].start, end: source.length });
    return { roots, malformed };
  }

  function scanLegacyRanges(source) {
    const ranges = [];
    CLOZE_PATTERN.lastIndex = 0;
    for (const match of source.matchAll(CLOZE_PATTERN)) {
      const number = Number(match[1] || match[3] || match[5] || match[7]);
      const raw = match[2] || match[4] || match[6] || match[8] || '';
      const separator = raw.indexOf('::');
      const text = separator < 0 ? raw : raw.slice(0, separator);
      const contentStart = match.index + match[0].indexOf('::') + 2;
      ranges.push({ number, text, hint: separator < 0 ? '' : raw.slice(separator + 2),
        start: match.index, end: match.index + match[0].length,
        contentStart, contentEnd: contentStart + text.length });
    }
    return ranges;
  }

  // A numbered tree and an old-style cloze may coexist but may not cross or
  // contain one another. Keep mixed-grammar overlaps literal instead of
  // silently dropping text as a legacy hint.
  function independentClozes(source, current) {
    const legacy = scanLegacyRanges(source);
    if (!source.includes('INSTART-c')) return { legacy, roots: [] };
    const { roots, malformed } = scanNumberedClozes(source, current);
    // Unfinished or crossed numbered groups must stay literal, including
    // otherwise valid old-style markers inside them.
    let badIndex = 0;
    const outsideMalformed = range => {
      while (badIndex < malformed.length && malformed[badIndex].end <= range.start) badIndex++;
      return badIndex === malformed.length || malformed[badIndex].start >= range.end;
    };
    const cleanLegacy = legacy.filter(outsideMalformed);
    const conflicts = new Set();
    const cleanRoots = [];
    let i = 0;
    for (const root of roots) {
      while (i < legacy.length && legacy[i].end <= root.start) i++;
      let conflict = false;
      for (let j = i; j < legacy.length && legacy[j].start < root.end; j++) {
        conflicts.add(legacy[j]);
        conflict = true;
      }
      if (!conflict) cleanRoots.push(root);
    }
    return { legacy: cleanLegacy.filter(range => !conflicts.has(range)), roots: cleanRoots };
  }

  function markerRanges(node) {
    return [{ start: node.start, end: node.contentStart },
      { start: node.contentEnd, end: node.end }];
  }

  // Keep the outermost active occurrence on this card; inner words are part
  // of its answer. If only a descendant is active, omit the ancestor markers
  // so its surrounding words remain ordinary text. Inactive standalone
  // groups retain the usual "other cloze" styling. Removal-only projection
  // lets Langcloze retain original markup even when tokens cross DOM nodes.
  function numberedRemovals(roots, current, stripAll) {
    const pending = roots.map(node => ({ node, strip: stripAll }));
    const removals = [];
    while (pending.length) {
      const { node, strip } = pending.pop();
      const transparent = !strip && node.number !== current && node.hasCurrent;
      if (strip || transparent) removals.push(...markerRanges(node));
      for (const child of node.children) {
        pending.push({ node: child, strip: strip || !transparent });
      }
    }
    return removals.sort((a, b) => a.start - b.start);
  }

  function numberedMarkerRemovals(source, current, stripAll = false) {
    source = String(source);
    if (!source.includes('INSTART-c')) return [];
    return numberedRemovals(independentClozes(source, current).roots, current, stripAll);
  }

  // Keep the visual tree separate from the projected (non-overlapping) study
  // ranges. The renderer must never create a second masked occurrence just
  // to draw a parent's or child's boundary. Coordinates use projected text.
  function numberedClozeLayout(source, current) {
    source = String(source);
    if (!source.includes('INSTART-c')) return { removals: [], boundaries: [] };
    const { roots } = independentClozes(source, current);
    const removals = numberedRemovals(roots, current, false);
    const prefix = [0];
    for (const {start, end} of removals) prefix.push(prefix.at(-1) + end - start);
    const projectOffset = offset => {
      let lo = 0, hi = removals.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (removals[mid].end <= offset) lo = mid + 1;
        else hi = mid;
      }
      return offset - prefix[lo] - Math.max(0, offset - (removals[lo]?.start ?? offset));
    };
    const boundaries = [];
    for (const root of roots) {
      if (!root.children.length) continue;
      const pending = [{ node: root, depth: 0, activeAncestor: false }];
      const first = boundaries.length;
      let levels = 1;
      while (pending.length) {
        const { node, depth, activeAncestor } = pending.pop();
        const active = !activeAncestor && node.number === current;
        levels = Math.max(levels, depth + 1);
        boundaries.push({ start: projectOffset(node.contentStart), end: projectOffset(node.contentEnd),
          number: node.number, depth, active });
        for (let i = node.children.length - 1; i >= 0; i--) {
          pending.push({ node: node.children[i], depth: depth + 1, activeAncestor: activeAncestor || active });
        }
      }
      for (let i = first; i < boundaries.length; i++) boundaries[i].levels = levels;
    }
    return { removals, boundaries };
  }

  function projectNumberedClozes(source, current) {
    source = String(source);
    const removals = numberedMarkerRemovals(source, current);
    if (!removals.length) return source;
    const parts = [];
    let cursor = 0;
    for (const { start, end } of removals) {
      parts.push(source.slice(cursor, start));
      cursor = end;
    }
    parts.push(source.slice(cursor));
    return parts.join('');
  }

  // Renderers project numbered trees before consuming ranges. Numbered
  // content is literal (including "::"); legacy hint semantics are unchanged.
  function parseClozeRanges(source) {
    source = String(source);
    const { legacy, roots } = independentClozes(source);
    const ranges = [...legacy, ...roots.map(node => ({
      number: node.number, text: source.slice(node.contentStart, node.contentEnd),
      hint: '', start: node.start, end: node.end,
      contentStart: node.contentStart, contentEnd: node.contentEnd
    }))];
    if (roots.length) ranges.sort((a, b) => a.start - b.start);
    return ranges.map((range, index) => ({ ...range, index }));
  }

  function parseClozeOccurrences(source, withRanges = false) {
    const ranges = parseClozeRanges(source);
    return withRanges ? ranges : ranges.map(({ number, text, hint, index }) => ({ number, text, hint, index }));
  }

  function replaceClozeRanges(source, current, replace) {
    source = projectNumberedClozes(source, current);
    let cursor = 0;
    const parts = [];
    for (const range of parseClozeRanges(source)) {
      parts.push(source.slice(cursor, range.start), replace(range));
      cursor = range.end;
    }
    parts.push(source.slice(cursor));
    return parts.join('');
  }

  function getProfile(profileId) {
    return PROFILE_REGISTRY[profileId] || PROFILE_REGISTRY.legacy;
  }

  function deriveRevealUnits(occurrences, currentClozeNum, profileId) {
    const profile = getProfile(profileId);
    if (profile.strategy === 'none') return [];
    const current = occurrences.filter(item => item.number === currentClozeNum);
    if (profile.strategy === 'group') {
      return current.length ? [{ index: 0, occurrences: current }] : [];
    }
    return current.map((item, index) => ({ index, occurrences: [item] }));
  }

  function advanceState(state, total) {
    const revealedIndex = Math.max(0, Math.min(total, Number(state.revealedIndex) || 0));
    if (state.phase === 'answer') return { phase: 'answer', revealedIndex };
    return revealedIndex < total
      ? { phase: 'question', revealedIndex: revealedIndex + 1 }
      : { phase: 'answer', revealedIndex: total };
  }

  function parseCardNumber(value) {
    const match = String(value || '').match(/(\d+)\s*$/);
    return match ? Number(match[1]) : 1;
  }

  function stripKeepChars(value) {
    return String(value).replace(KEEP_PATTERN, '$1');
  }

  function wrapClozeContent(content, classes, attributes = '') {
    const tagName = BLOCK_CONTENT_PATTERN.test(String(content)) ? 'div' : 'span';
    return `<${tagName} class="${classes}"${attributes}>${content}</${tagName}>`;
  }

  function escapeAttribute(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function hashString(value) {
    let hash = 2166136261;
    for (const char of String(value)) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function getInputStorageKey(root, fallbackIdentity = '') {
    const explicitIdentity = String(root.getAttribute('data-cloze-input-id') || '').trim();
    const identity = explicitIdentity || normalizeInputIdentity(fallbackIdentity);
    if (!identity) return null;
    return [
      'cloze-anything-input-v1',
      hashString(identity),
      hashString(root.getAttribute('data-card') || '')
    ].join(':');
  }

  function normalizeInputValues(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([index, answer]) =>
      /^\d+$/.test(index) && typeof answer === 'string'
    ));
  }

  function getAnswerOccurrenceIndexes(expectedSource, answerSource, currentClozeNum) {
    const expectedIndexes = parseClozeOccurrences(projectNumberedClozes(expectedSource, currentClozeNum))
      .filter(item => item.number === currentClozeNum)
      .map(item => item.index);
    const answerCount = parseClozeOccurrences(projectNumberedClozes(answerSource, currentClozeNum))
      .filter(item => item.number === currentClozeNum)
      .length;
    // shortcut: same-number clozes must stay in field order because markers carry no shared identity
    return expectedIndexes.length === answerCount ? expectedIndexes : [];
  }

  // A processed numbered cloze may contain a literal "::" or "INEND".
  // Don't reintroduce the legacy hint/terminator ambiguity in a temporary
  // marker used by typed-answer review or Mermaid.
  function temporaryCloze(number, content) {
    return content.includes('::') || content.includes('INEND')
      ? `INSTART-c${number}::${content}::c${number}-INEND`
      : `INSTARTc${number}::${content}::INEND`;
  }

  function normalizeProcessedClozeSource(source, currentClozeNum) {
    if (typeof document === 'undefined') return source;
    if (!String(source).includes('current-cloze')) return source;

    const container = document.createElement('div');
    container.innerHTML = source;
    const currentClozes = [...container.querySelectorAll('.current-cloze')];
    if (!currentClozes.length) return source;

    const replacements = [];
    let tokenIndex = 0;
    for (const element of currentClozes) {
      let token;
      do {
        token = `\uE000cloze-anything-${currentClozeNum}-${tokenIndex++}\uE001`;
      } while (String(source).includes(token));
      replacements.push({ token, content: element.innerHTML });
      element.replaceWith(document.createTextNode(token));
    }

    let normalizedSource = container.innerHTML;
    for (const { token, content } of replacements) {
      normalizedSource = normalizedSource.replaceAll(
        token,
        temporaryCloze(currentClozeNum, content)
      );
    }
    return normalizedSource;
  }

  function normalizeInputIdentity(value) {
    const source = String(value || '');
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return source.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    const container = document.createElement('div');
    container.innerHTML = source;
    return (container.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function getInputStorages() {
    if (typeof window === 'undefined') return [];
    const storageNames = isMobile()
      ? ['localStorage', 'sessionStorage']
      : ['sessionStorage', 'localStorage'];
    const storages = [];
    for (const name of storageNames) {
      try {
        if (window[name]) storages.push(window[name]);
      } catch (_error) {
        continue;
      }
    }
    return storages;
  }

  function getInputStorage() {
    return getInputStorages()[0] || null;
  }

  function readInputValues(storageKey) {
    if (!storageKey) return {};
    let values = {};
    for (const storage of getInputStorages()) {
      try {
        values = {
          ...normalizeInputValues(JSON.parse(storage.getItem(storageKey) || '{}')),
          ...values
        };
      } catch (_error) {
        continue;
      }
    }
    return values;
  }

  function writeInputValues(storageKey, values) {
    if (!storageKey) return false;
    const serialized = JSON.stringify(normalizeInputValues(values));
    for (const storage of getInputStorages()) {
      try {
        storage.setItem(storageKey, serialized);
        return true;
      } catch (_error) {
        continue;
      }
    }
    return false;
  }

  function clearInputValues(storageKey) {
    if (!storageKey) return;
    for (const storage of getInputStorages()) {
      try {
        storage.removeItem(storageKey);
      } catch (_error) {
        continue;
      }
    }
  }

  function isMobile() {
    return typeof window.matchMedia === 'function' && (
      window.matchMedia('(max-width: 768px)').matches ||
      window.matchMedia('(pointer: coarse)').matches
    );
  }

  function isTextEntry(target) {
    return target && (
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
      target.isContentEditable
    );
  }

  function installStyles() {
    if (document.getElementById('cloze-anything-0-5-styles')) return;
    const style = document.createElement('style');
    style.id = 'cloze-anything-0-5-styles';
    style.textContent = [
      '.cloze-anything-unit { cursor: pointer; }',
      '.cloze-anything-unit:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }',
      '.cloze-anything-hidden { color: var(--shared-color-accent); }',
      '.cloze-anything-unit--blur .cloze-anything-hidden { filter: blur(.45em); user-select: none; }',
      '.cloze-anything-unit--revealed .cloze-anything-hidden { filter: none; }',
      '.cloze-anything-hint { opacity: .75; font-size: .85em; }',
      '.cloze-anything-controls { display: flex; align-items: center; gap: .5em; margin-top: .75em; }',
      '.cloze-anything-controls progress { min-width: 5em; max-width: 10em; }',
      '.cloze-anything-live { font-size: .85em; opacity: .75; white-space: nowrap; }',
      '.cloze-anything-input { min-width: 5em; max-width: 16em; padding: .15em .35em; font: inherit; text-align: center; }',
      '.cloze-anything-input-review { margin-top: .75em; }',
      '.cloze-anything-input-answer { display: inline; margin-inline-start: .25em; padding: 0; border: 0; font: inherit; text-align: inherit; white-space: normal; vertical-align: baseline; }',
      '.cloze-anything-input-answer--correct { color: #16a34a; }',
      '.cloze-anything-input-answer--incorrect { color: #dc2626; text-decoration: line-through; }',
      '.cloze-anything-input-answer--neutral { color: inherit; text-decoration: none; }',
      'svg .cloze-anything-input-answer--correct { fill: #16a34a; }',
      'svg .cloze-anything-input-answer--incorrect { fill: #dc2626; text-decoration: line-through; }',
      '@media (max-width: 768px), (pointer: coarse) { .cloze-anything-controls { gap: .75em; } .cloze-anything-controls > button { min-height: 48px; padding: .75em 1.25em; font-size: 1.05em; } }'
    ].join('');
    document.head.appendChild(style);
  }

  function refreshMermaid() {
    document.dispatchEvent(new CustomEvent('anki:cloze-content-updated'));
  }

  function findActionButton(root) {
    const selector = root.getAttribute('data-cloze-reveal-button');
    try {
      return document.querySelector(selector || '#cloze-action, #hint-button');
    } catch (_error) {
      return document.querySelector('#cloze-action, #hint-button');
    }
  }

  function ensureControls(root, total, button) {
    if (!total) return { button: button || null, progress: null, live: null };
    let actionButton = button;
    if (!actionButton) {
      actionButton = document.createElement('button');
      actionButton.id = 'cloze-action';
      actionButton.type = 'button';
      root.insertAdjacentElement('afterend', actionButton);
    }
    let controls = actionButton.closest('.cloze-anything-controls');
    if (!controls) {
      controls = document.createElement('div');
      controls.className = 'cloze-anything-controls';
      actionButton.parentNode.insertBefore(controls, actionButton);
      controls.appendChild(actionButton);
    }
    let progress = controls.querySelector('progress');
    if (!progress) {
      progress = document.createElement('progress');
      progress.max = total;
      progress.value = 0;
      progress.setAttribute('aria-label', 'Cloze reveal progress');
      controls.appendChild(progress);
    }
    let live = controls.querySelector('[aria-live]');
    if (!live) {
      live = document.createElement('span');
      live.setAttribute('aria-live', 'polite');
      live.className = 'cloze-anything-live';
      controls.appendChild(live);
    }
    return { button: actionButton, progress, live };
  }

  function renderLegacy(source, currentClozeNum, showBefore, showAfter) {
    const shouldShow = number => {
      if (number < currentClozeNum) return showBefore !== 'none';
      if (number > currentClozeNum) return showAfter !== 'none';
      return false;
    };
    return replaceClozeRanges(source, currentClozeNum, ({ number, text }) => {
      return shouldShow(number) ? stripKeepChars(text) : '[...]';
    });
  }

  function renderQuestion(source, occurrences, currentClozeNum, profile, units, state, config) {
    const unitByOccurrence = new Map();
    units.forEach(unit => unit.occurrences.forEach(item => unitByOccurrence.set(item.index, unit.index)));
    return replaceClozeRanges(source, currentClozeNum, ({ number, text, hint, index }) => {
      const item = occurrences[index];
      const unitIndex = unitByOccurrence.get(item.index);
      if (number !== currentClozeNum || unitIndex === undefined) {
        return number < currentClozeNum && config.showBefore === 'none' ||
          number > currentClozeNum && config.showAfter === 'none'
          ? '[...]'
          : stripKeepChars(text);
      }
      const revealed = unitIndex < state.revealedIndex;
      const classes = [
        'cloze-anything-unit',
        profile.renderer === 'blur' ? 'cloze-anything-unit--blur' : '',
        revealed ? 'cloze-anything-unit--revealed' : 'cloze-anything-unit--hidden'
      ].filter(Boolean).join(' ');
      const visible = revealed
        ? wrapClozeContent(stripKeepChars(text), 'current-cloze')
        : wrapClozeContent(
            profile.renderer === 'blur' ? stripKeepChars(text) : '[...]',
            'cloze-anything-hidden',
            ` data-cloze-layout-content="${escapeAttribute(stripKeepChars(text))}"`
          );
      const hintHTML = !revealed && hint ? ` <span class="cloze-anything-hint">${hint}</span>` : '';
      const unitTag = BLOCK_CONTENT_PATTERN.test(String(text)) ? 'div' : 'span';
      return `<${unitTag} class="${classes}" data-cloze-unit="${unitIndex}" data-cloze-index="${item.index}" role="button" tabindex="0" aria-label="${escapeAttribute(revealed ? 'Revealed cloze' : 'Reveal cloze')}">${visible}${hintHTML}</${unitTag}>`;
    });
  }

  function renderAnswer(source, currentClozeNum, values, visibleOccurrenceIndexes, stripPronunciation = false) {
    let currentOccurrenceOrdinal = 0;
    const hasVisibleOccurrenceIndexes = Array.isArray(visibleOccurrenceIndexes);
    return replaceClozeRanges(source, currentClozeNum, ({ number, text, index: occurrenceIndex }) => {
      const answerIndex = number === currentClozeNum
        ? hasVisibleOccurrenceIndexes
          ? visibleOccurrenceIndexes[currentOccurrenceOrdinal]
          : occurrenceIndex
        : null;
      const answer = values && Number.isInteger(answerIndex) && typeof values[answerIndex] === 'string'
        ? values[answerIndex]
        : '';
      const answerHTML = values && Number.isInteger(answerIndex) && answer
        ? (() => {
            const expectedText = normalizeInputIdentity(stripKeepChars(text));
            // TF annotations are display-only and not part of an expected typed answer.
            const expected = stripPronunciation
              ? expectedText.replace(/\[\(\s*([^\[\]\r\n]+?)\s*\)\]/g,
                (marker, pronunciation) => pronunciation.trim() ? '' : marker).replace(/\s+/g, ' ').trim()
              : expectedText;
            const status = answer
              ? answer === expected ? 'correct' : 'incorrect'
              : 'neutral';
            const feedbackText = status === 'correct' ? `✓ ${answer}` : answer;
            const feedbackLabel = `${status === 'correct' ? 'Correct' : 'Incorrect'} answer ${currentOccurrenceOrdinal + 1}: ${feedbackText}`;
            return `<span class="cloze-anything-input-answer cloze-anything-input-answer--${status}" data-cloze-input-index="${answerIndex}" aria-label="${escapeAttribute(feedbackLabel)}">${escapeAttribute(feedbackText)}</span>`;
          })()
        : '';
      if (number === currentClozeNum) currentOccurrenceOrdinal += 1;
      return number === currentClozeNum
        ? `${wrapClozeContent(stripKeepChars(text), 'current-cloze', ' style="opacity:1;text-decoration-line:underline"')}${answerHTML}`
        : wrapClozeContent(stripKeepChars(text), 'cloze-anything-other', ' style="text-decoration:underline solid var(--cloze-other-underline-color,rgba(255,204,0,.4));text-decoration-thickness:2px;text-underline-offset:5px"');
    });
  }

  function renderPlainClozeText(source) {
    return replaceClozeRanges(source, null, ({ text }) => stripKeepChars(text));
  }

  function sanitizeQuestionSource(container) {
    if (!container || typeof document.createTreeWalker !== 'function') return;
    const walker = document.createTreeWalker(container, 4);
    const textNodes = [];
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (parent && parent.closest && parent.closest('#cloze')) continue;
      if (parent && parent.closest && parent.closest('pre > code.mermaid, pre > code.language-mermaid')) continue;
      textNodes.push(walker.currentNode);
    }
    const source = textNodes.map(node => node.nodeValue || '').join('');
    const { legacy } = independentClozes(source);
    const removals = numberedMarkerRemovals(source, null, true);
    for (const range of legacy) removals.push(...markerRanges(range));
    const removeRange = (start, end) => {
      let offset = 0;
      for (const node of textNodes) {
        const nodeStart = offset;
        const nodeEnd = offset + (node.nodeValue || '').length;
        const overlapStart = Math.max(start, nodeStart);
        const overlapEnd = Math.min(end, nodeEnd);
        if (overlapStart < overlapEnd) {
          const value = node.nodeValue || '';
          node.nodeValue = value.slice(0, overlapStart - nodeStart) + value.slice(overlapEnd - nodeStart);
        }
        offset = nodeEnd;
      }
    };

    for (const { start, end } of removals.sort((a, b) => b.start - a.start)) {
      removeRange(start, end);
    }
  }

  function sanitizeVisibleClozeMarkers() {
    if (typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll('.clozed-content').forEach(sanitizeQuestionSource);
  }

  function renderInputQuestion(source, occurrences, currentClozeNum, config, values) {
    let activeIndex = 0;
    return replaceClozeRanges(source, currentClozeNum, ({ number, text, hint, index }) => {
      const item = occurrences[index];
      if (!item || number !== currentClozeNum) {
        return number < currentClozeNum && config.showBefore === 'none' ||
          number > currentClozeNum && config.showAfter === 'none'
          ? '[...]'
          : stripKeepChars(text);
      }
      const inputIndex = item.index;
      const label = `Cloze answer ${++activeIndex}`;
      const hintAttribute = hint ? ` placeholder="${escapeAttribute(stripKeepChars(hint))}"` : '';
      return `<span class="cloze-anything-input-slot"><input class="cloze-anything-input" type="text" data-cloze-input-index="${inputIndex}" aria-label="${label}" autocomplete="off" value="${escapeAttribute(values[inputIndex] || '')}"${hintAttribute}></span>`;
    });
  }

  function restoreMermaidInputMarkers(root, occurrences) {
    for (const codeBlock of root.querySelectorAll('pre > code.mermaid, pre > code.language-mermaid')) {
      for (const input of codeBlock.querySelectorAll('.cloze-anything-input')) {
        const occurrence = occurrences[Number(input.dataset.clozeInputIndex)];
        if (!occurrence) continue;
        const marker = document.createElement('span');
        marker.className = 'cloze-anything-mermaid-input-marker';
        marker.dataset.clozeInputIndex = String(input.dataset.clozeInputIndex);
        marker.textContent = temporaryCloze(occurrence.number, occurrence.text);
        input.replaceWith(marker);
      }
    }
  }

  // The string renderer needs contiguous markers, even when pasted rich text
  // splits a marker into several inline elements. DOM Ranges remove only the
  // token (including any intervening marker-only formatting); split boundary
  // elements retain the formatting of all text outside the token.
  function normalizedNumberedHtml(root) {
    if (!root.textContent.includes('INSTART-c')) return root.innerHTML;
    const clone = root.cloneNode(true);
    const segments = [];
    let text = '';
    function visit(node) {
      if (node.nodeType === 3) {
        const start = text.length;
        text += node.nodeValue;
        if (start < text.length) segments.push({ node, start, end: text.length });
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.matches('script,style,template,input,textarea,select,button,svg,math,img,[hidden],[aria-hidden=true]')) {
        text += '\n';
        return;
      }
      const boundary = BLOCK_CONTENT_PATTERN.test('<' + node.localName + '>') || node.localName === 'br' || /^(?:dd|dt|tbody|td|th|thead|tr)$/.test(node.localName);
      if (boundary) text += '\n';
      for (const child of node.childNodes) visit(child);
      if (boundary) text += '\n';
    }
    for (const child of clone.childNodes) visit(child);
    const edits = [];
    let i = 0;
    for (const match of text.matchAll(/INSTART-c[1-9]\d*::|::c[1-9]\d*-INEND/g)) {
      const start = match.index, end = start + match[0].length;
      while (i < segments.length && segments[i].end <= start) i++;
      const first = segments[i];
      if (!first || first.start > start || first.end >= end) continue;
      let j = i + 1;
      while (j < segments.length && segments[j].end < end) j++;
      const last = segments[j];
      if (!last || last.start >= end) continue;
      const range = document.createRange();
      range.setStart(first.node, start - first.start);
      range.setEnd(last.node, end - last.start);
      edits.push({ range, marker: match[0] });
    }
    if (!edits.length) return root.innerHTML;
    for (const {range, marker} of edits.reverse()) {
      range.deleteContents();
      range.insertNode(document.createTextNode(marker));
    }
    return clone.innerHTML;
  }

  function init(root) {
    if (root.dataset.clozeAnythingInitialized === 'true') return;
    root.dataset.clozeAnythingInitialized = 'true';
    installStyles();

    const rawSource = normalizedNumberedHtml(root);
    const currentClozeNum = parseCardNumber(root.getAttribute('data-card'));
    const source = projectNumberedClozes(rawSource, currentClozeNum);
    const occurrences = parseClozeOccurrences(source);
    const profileId = root.getAttribute('data-cloze-profile') || 'legacy';
    const profile = getProfile(profileId);
    const inputMode = root.getAttribute('data-cloze-input') === 'true';
    const expectedSourceSelector = root.getAttribute('data-cloze-input-source');
    const expectedSourceElement = expectedSourceSelector && document.querySelector(expectedSourceSelector);
    const expectedSource = expectedSourceElement ? normalizedNumberedHtml(expectedSourceElement) : rawSource;
    const answerExpectedSource = projectNumberedClozes(normalizeProcessedClozeSource(expectedSource, currentClozeNum), currentClozeNum);
    const inputIdentity = inputMode ? (expectedSource || rawSource) : '';
    if (inputMode) root.dataset.clozeInputIdentity = inputIdentity;
    const storageKey = inputMode ? getInputStorageKey(root, inputIdentity) : null;
    const inputValues = inputMode ? readInputValues(storageKey) : {};
    const visibleInputOccurrenceIndexes = inputMode
      ? parseClozeOccurrences(answerExpectedSource)
        .filter(item => item.number === currentClozeNum)
        .map(item => item.index)
      : null;
    const isBack = !!document.getElementById('back');
    const reviewTargetSelector = root.getAttribute('data-cloze-input-review');
    const reviewTarget = reviewTargetSelector ? document.querySelector(reviewTargetSelector) : null;
    const reviewQuestionSource = isBack && inputMode && reviewTarget && reviewTarget === expectedSourceElement;
    const sourceHasClozes = parseClozeOccurrences(source).length > 0;
    const expectedSourceHasClozes = parseClozeOccurrences(answerExpectedSource).length > 0;
    const answerSource = reviewQuestionSource
      ? source
      : sourceHasClozes || !expectedSourceHasClozes ? source : answerExpectedSource;
    const answerOccurrenceIndexes = inputMode
      ? getAnswerOccurrenceIndexes(answerExpectedSource, answerSource, currentClozeNum)
      : null;
    const config = {
      showBefore: root.getAttribute('data-cloze-show-before') || 'all',
      showAfter: root.getAttribute('data-cloze-show-after') || 'all'
    };
    const units = deriveRevealUnits(occurrences, currentClozeNum, profile.id);
    sanitizeVisibleClozeMarkers();
    const controls = isBack || inputMode ? { button: null, progress: null, live: null } : ensureControls(root, units.length, findActionButton(root));
    let state = { phase: 'question', revealedIndex: 0 };
    let transitionRequested = false;

    const updateControls = () => {
      if (!controls.button) return;
      const complete = state.revealedIndex >= units.length;
      controls.button.textContent = state.phase === 'answer'
        ? 'Answer shown'
        : complete ? 'Show Answer' : `Reveal next${isMobile() ? '' : ' (L)'}`;
      controls.button.disabled = state.phase === 'answer';
      if (controls.progress) controls.progress.value = Math.min(state.revealedIndex, units.length);
      if (controls.live) controls.live.textContent = state.phase === 'answer'
        ? `${units.length}/${units.length}`
        : `${Math.min(state.revealedIndex, units.length)}/${units.length}`;
    };

    const requestHostAnswer = () => {
      const bridges = [
        () => {
          if (typeof window.pycmd !== 'function') return false;
          window.pycmd('ans');
          return true;
        },
        () => {
          if (typeof window.showAnswer !== 'function') return false;
          window.showAnswer();
          return true;
        },
        () => {
          if (!isMobile() || !window.anki || typeof window.sendMessage2 !== 'function') return false;
          window.sendMessage2('ankitap', 'midCenter');
          return true;
        }
      ];
      for (const bridge of bridges) {
        try {
          if (bridge()) return true;
        } catch (_error) {
          continue;
        }
      }
      return false;
    };

    const showAnswer = () => {
      if (transitionRequested) return;
      state = { phase: 'answer', revealedIndex: units.length };
      if (inputMode) writeInputValues(storageKey, inputValues);
      transitionRequested = true;
      if (requestHostAnswer()) return;
      if (inputMode) {
        root.innerHTML = renderAnswer(source, currentClozeNum, inputValues, answerOccurrenceIndexes, profile.id === 'tf');
        root.dataset.clozePhase = 'answer';
        if (reviewTarget) reviewTarget.innerHTML = '';
        clearInputValues(storageKey);
        refreshMermaid();
        return;
      }
      root.innerHTML = renderAnswer(source, currentClozeNum);
      root.dataset.clozePhase = 'answer';
      updateControls();
      refreshMermaid();
    };

    const revealNext = () => {
      if (state.phase === 'answer') return;
      const nextState = advanceState(state, units.length);
      if (nextState.phase === 'answer') {
        showAnswer();
        return;
      }
      state = nextState;
      root.innerHTML = renderQuestion(source, occurrences, currentClozeNum, profile, units, state, config);
      updateControls();
      refreshMermaid();
    };

    const revealUnit = unitIndex => {
      if (state.phase === 'answer' || unitIndex < state.revealedIndex) return;
      state = { phase: 'question', revealedIndex: Math.min(units.length, unitIndex + 1) };
      root.innerHTML = renderQuestion(source, occurrences, currentClozeNum, profile, units, state, config);
      updateControls();
      refreshMermaid();
    };

    root.addEventListener('click', event => {
      if (inputMode) return;
      const unit = event.target.closest && event.target.closest('.cloze-anything-unit');
      if (unit && root.contains(unit)) {
        event.preventDefault();
        revealUnit(Number(unit.dataset.clozeUnit));
      }
    });
    const handleInputKeydown = event => {
      if (!inputMode || !event.target.classList || !event.target.classList.contains('cloze-anything-input')) return;
      const isEnter = event.key === 'Enter' || event.key === 'Return' || event.code === 'Enter' || event.code === 'NumpadEnter';
      if (!isEnter || event.isComposing) return;
      event.preventDefault();
      if (event.shiftKey) {
        showAnswer();
        return;
      }
      const inputs = [...root.querySelectorAll('.cloze-anything-input')];
      const index = inputs.indexOf(event.target);
      if (index >= 0 && index < inputs.length - 1) {
        inputs[index + 1].focus();
      } else {
        showAnswer();
      }
    };
    root.__clozeAnythingInputKeydown = handleInputKeydown;
    root.addEventListener('keydown', event => {
      if (inputMode) {
        handleInputKeydown(event);
        return;
      }
      if ((event.key === 'Enter' || event.key === ' ') && event.target.closest && event.target.closest('.cloze-anything-unit')) {
        event.preventDefault();
        revealUnit(Number(event.target.closest('.cloze-anything-unit').dataset.clozeUnit));
      }
    });
    if (inputMode) {
      root.addEventListener('input', event => {
        if (!event.target.classList || !event.target.classList.contains('cloze-anything-input')) return;
        inputValues[event.target.dataset.clozeInputIndex] = event.target.value;
        writeInputValues(storageKey, inputValues);
      });
    }
    if (controls.button) controls.button.addEventListener('click', revealNext);
    if (typeof document.addEventListener === 'function' && document.documentElement.dataset.clozeAnythingKeyHandler !== 'true') {
      document.documentElement.dataset.clozeAnythingKeyHandler = 'true';
      document.addEventListener('keydown', event => {
        if (isMobile() || isTextEntry(event.target) || event.key.toLowerCase() !== 'l') return;
        const activeRoot = document.querySelector('[data-cloze-anything-initialized="true"]');
        if (!activeRoot || activeRoot.dataset.clozePhase === 'answer') return;
        event.preventDefault();
        const button = findActionButton(activeRoot) || activeRoot.nextElementSibling;
        if (button && !button.disabled) button.click();
      }, true);
    }

    if (isBack) {
      root.innerHTML = renderAnswer(
        answerSource,
        currentClozeNum,
        reviewQuestionSource ? undefined : inputMode ? inputValues : undefined,
        reviewQuestionSource ? null : answerOccurrenceIndexes,
        profile.id === 'tf'
      );
      root.dataset.clozePhase = 'answer';
      if (inputMode) {
        if (reviewQuestionSource) {
          reviewTarget.innerHTML = renderAnswer(
            answerExpectedSource,
            currentClozeNum,
            inputValues,
            visibleInputOccurrenceIndexes,
            profile.id === 'tf'
          );
        } else if (reviewTarget) {
          reviewTarget.innerHTML = '';
        }
        clearInputValues(storageKey);
      }
    } else if (profile.id === 'legacy') {
      root.innerHTML = renderLegacy(source, currentClozeNum, config.showBefore, config.showAfter);
    } else if (inputMode) {
      root.innerHTML = renderInputQuestion(source, occurrences, currentClozeNum, config, inputValues);
      restoreMermaidInputMarkers(root, occurrences);
    } else {
      root.innerHTML = renderQuestion(source, occurrences, currentClozeNum, profile, units, state, config);
    }
    updateControls();
    if (profile.id === 'tf') refreshMermaid();
  }

  const api = {
    PROFILE_REGISTRY,
    parseClozeOccurrences,
    parseClozeRanges,
    projectNumberedClozes,
    numberedMarkerRemovals,
    numberedClozeLayout,
    replaceClozeRanges,
    parseCardNumber,
    deriveRevealUnits,
    getProfile,
    advanceState,
    hashString,
    getInputStorageKey,
    normalizeInputIdentity,
    normalizeInputValues,
    getAnswerOccurrenceIndexes,
    readInputValues,
    writeInputValues,
    clearInputValues,
    renderInputQuestion,
    renderAnswer,
    renderPlainClozeText,
    sanitizeQuestionSource,
    sanitizeVisibleClozeMarkers
  };
  if (typeof window !== 'undefined') window.ClozeAnything = api;
  if (typeof document === 'undefined') return;
  const root = document.getElementById('cloze');
  // Langcloze owns a separate DOM-based renderer without type-in state.
  if (root && root.getAttribute('data-cloze-profile') !== 'langcloze') init(root);
})();
