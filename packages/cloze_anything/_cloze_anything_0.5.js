(() => {
  'use strict';

  const CLOZE_PATTERN = /(?:\(\(c(\d+)::([\s\S]*?)\)\)|\|\(c(\d+)::([\s\S]*?)\|\)|INSTARTc(\d+)::([\s\S]*?)::INEND|INSTARTc(\d+)::([\s\S]*?)INEND)/g;
  const KEEP_PATTERN = /`([\s\S]+?)`/g;

  const PROFILE_REGISTRY = Object.freeze({
    basic: Object.freeze({ id: 'basic', strategy: 'occurrence', renderer: 'plain' }),
    speaking: Object.freeze({ id: 'speaking', strategy: 'blur-item', renderer: 'blur' }),
    tf: Object.freeze({ id: 'tf', strategy: 'occurrence', renderer: 'plain' }),
    legacy: Object.freeze({ id: 'legacy', strategy: 'none', renderer: 'legacy' })
  });

  function parseClozeOccurrences(source) {
    const occurrences = [];
    let match;
    CLOZE_PATTERN.lastIndex = 0;
    while ((match = CLOZE_PATTERN.exec(String(source))) !== null) {
      const number = Number(match[1] || match[3] || match[5] || match[7]);
      const raw = match[2] || match[4] || match[6] || match[8] || '';
      const separator = raw.indexOf('::');
      occurrences.push({
        number,
        text: separator < 0 ? raw : raw.slice(0, separator),
        hint: separator < 0 ? '' : raw.slice(separator + 2),
        index: occurrences.length
      });
    }
    return occurrences;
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

  function escapeAttribute(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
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
    CLOZE_PATTERN.lastIndex = 0;
    return String(source).replace(CLOZE_PATTERN, (_match, n1, c1, n2, c2, n3, c3) => {
      const number = Number(n1 || n2 || n3);
      const raw = c1 || c2 || c3 || '';
      const text = raw.split('::', 1)[0];
      return shouldShow(number) ? stripKeepChars(text) : '[...]';
    });
  }

  function renderQuestion(source, occurrences, currentClozeNum, profile, units, state, config) {
    const unitByOccurrence = new Map();
    units.forEach(unit => unit.occurrences.forEach(item => unitByOccurrence.set(item.index, unit.index)));
    CLOZE_PATTERN.lastIndex = 0;
    let occurrenceIndex = 0;
    return String(source).replace(CLOZE_PATTERN, (_match, n1, c1, n2, c2, n3, c3) => {
      const number = Number(n1 || n2 || n3);
      const raw = c1 || c2 || c3 || '';
      const separator = raw.indexOf('::');
      const text = separator < 0 ? raw : raw.slice(0, separator);
      const hint = separator < 0 ? '' : raw.slice(separator + 2);
      const item = occurrences[occurrenceIndex++];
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
        ? `<span class="current-cloze">${stripKeepChars(text)}</span>`
        : `<span class="cloze-anything-hidden" data-cloze-layout-content="${escapeAttribute(stripKeepChars(text))}">${profile.renderer === 'blur' ? stripKeepChars(text) : '[...]'}</span>`;
      const hintHTML = !revealed && hint ? ` <span class="cloze-anything-hint">${hint}</span>` : '';
      return `<span class="${classes}" data-cloze-unit="${unitIndex}" data-cloze-index="${item.index}" role="button" tabindex="0" aria-label="${escapeAttribute(revealed ? 'Revealed cloze' : 'Reveal cloze')}">${visible}${hintHTML}</span>`;
    });
  }

  function renderAnswer(source, currentClozeNum) {
    CLOZE_PATTERN.lastIndex = 0;
    let occurrenceIndex = 0;
    return String(source).replace(CLOZE_PATTERN, (_match, n1, c1, n2, c2, n3, c3) => {
      const number = Number(n1 || n2 || n3);
      const raw = c1 || c2 || c3 || '';
      occurrenceIndex += 1;
      const text = raw.split('::', 1)[0];
      return number === currentClozeNum
        ? `<span class="current-cloze">${stripKeepChars(text)}</span>`
        : stripKeepChars(text);
    });
  }

  function init(root) {
    if (root.dataset.clozeAnythingInitialized === 'true') return;
    root.dataset.clozeAnythingInitialized = 'true';
    installStyles();

    const source = root.innerHTML;
    const occurrences = parseClozeOccurrences(source);
    const currentClozeNum = parseCardNumber(root.getAttribute('data-card'));
    const profileId = root.getAttribute('data-cloze-profile') || 'legacy';
    const profile = getProfile(profileId);
    const config = {
      showBefore: root.getAttribute('data-cloze-show-before') || 'all',
      showAfter: root.getAttribute('data-cloze-show-after') || 'all'
    };
    const units = deriveRevealUnits(occurrences, currentClozeNum, profile.id);
    const isBack = !!document.getElementById('back');
    const controls = isBack ? { button: null, progress: null, live: null } : ensureControls(root, units.length, findActionButton(root));
    let state = { phase: 'question', revealedIndex: 0 };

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
      const bridges = isMobile()
        ? [
            () => {
              if (typeof window.showAnswer !== 'function') return false;
              window.showAnswer();
              return true;
            },
            () => {
              if (typeof window.pycmd !== 'function') return false;
              window.pycmd('ans');
              return true;
            },
            () => {
              if (!window.anki || typeof window.sendMessage2 !== 'function') return false;
              window.sendMessage2('ankitap', 'midCenter');
              return true;
            }
          ]
        : [
            () => {
              if (typeof window.pycmd !== 'function') return false;
              window.pycmd('ans');
              return true;
            },
            () => {
              if (typeof window.showAnswer !== 'function') return false;
              window.showAnswer();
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
      state = { phase: 'answer', revealedIndex: units.length };
      if (requestHostAnswer()) return;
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
      const unit = event.target.closest && event.target.closest('.cloze-anything-unit');
      if (unit && root.contains(unit)) {
        event.preventDefault();
        revealUnit(Number(unit.dataset.clozeUnit));
      }
    });
    root.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.closest && event.target.closest('.cloze-anything-unit')) {
        event.preventDefault();
        revealUnit(Number(event.target.closest('.cloze-anything-unit').dataset.clozeUnit));
      }
    });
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
      root.innerHTML = renderAnswer(source, currentClozeNum);
      root.dataset.clozePhase = 'answer';
    } else if (profile.id === 'legacy') {
      root.innerHTML = renderLegacy(source, currentClozeNum, config.showBefore, config.showAfter);
    } else {
      root.innerHTML = renderQuestion(source, occurrences, currentClozeNum, profile, units, state, config);
    }
    updateControls();
  }

  const api = { PROFILE_REGISTRY, parseClozeOccurrences, deriveRevealUnits, getProfile, advanceState };
  if (typeof window !== 'undefined') window.ClozeAnything = api;
  if (typeof document === 'undefined') return;
  const root = document.getElementById('cloze');
  if (root) init(root);
})();
