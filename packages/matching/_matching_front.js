/* packages/matching/_matching_front.js
 * TF Matching (front)
 *
 * Responsibilities:
 * - Parse TF `items` field (Category::ItemA,,ItemB)
 * - Render interactive chip + category columns UI
 * - Persist placements only for the current WebView session so the back side (each review starts fresh)
 *
 * Contract:
 * - Expects DOM:
 *   - #cloze[data-card] (template discriminator used in the session key)
 *   - #tf-items-raw (contains {{items}})
 * - Session key is derived symmetrically from the template discriminator and matching payload.
 */

/* packages/matching/_matching_front.js
 * TF Matching (front)
 * Optimized: fewer DOM queries, less scanning, same behavior.
 */

(function (global) {
  'use strict';

  var shared = global.Matching && global.Matching.shared;
  var htmlToText = shared && shared.htmlToText;
  var parseItemsField = shared && shared.parseItemsField;

  if (typeof htmlToText !== 'function' || typeof parseItemsField !== 'function') {
    // Shared helpers must be loaded before this script.
    return;
  }

  function normalizeText(s) {
    return String(s || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }


  function shuffleInPlace(arr) {
    // Fisher–Yates shuffle
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function flattenAllItems(groups) {
    var res = [];
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      var arr = g.items || [];
      for (var ii = 0; ii < arr.length; ii++) {
        var id = g.category + '::' + arr[ii];
        res.push({ id: id, label: arr[ii], category: g.category });
      }
    }
    // Randomize initial positions so users can't rely on memory of fixed ordering.
    shuffleInPlace(res);
    return res;
  }

  function hashString(value) {
    var hash = 2166136261;
    for (var i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  function getTemplateId(clozeEl) {
    return clozeEl ? clozeEl.getAttribute('data-card') || '' : '';
  }

  function getPayloadSignature(clozeEl, rawItemsEl) {
    var templateId = getTemplateId(clozeEl);
    var matchingPayload = rawItemsEl ? rawItemsEl.innerHTML || '' : '';
    return hashString(templateId + '\u001f' + matchingPayload);
  }

  function getSessionIndexKey(templateId) {
    return 'tf_match:index:v2:' + (templateId || 'unknown');
  }

  function createSessionId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }

  function storeSessionId(templateId, signature) {
    var sessionId = createSessionId();
    try {
      var ss = global.sessionStorage;
      if (ss) {
        var indexKey = getSessionIndexKey(templateId);
        var previous;
        try { previous = JSON.parse(ss.getItem(indexKey) || 'null'); } catch (_e) {}
        ss.setItem(indexKey, JSON.stringify({ id: sessionId, signature: signature }));
        // Only this template's current session can be graded by its back.
        // Once the index is replaced, its old placement is unreachable.
        if (previous && typeof previous.id === 'string' && previous.id !== sessionId) {
          ss.removeItem(storageKeyFromSessionId(previous.id));
        }
      }
    } catch (_e) {}
    return sessionId;
  }

  function startNewCardSession(clozeEl, rawItemsEl) {
    return storeSessionId(getTemplateId(clozeEl), getPayloadSignature(clozeEl, rawItemsEl));
  }

  function getCardSessionId(clozeEl, rawItemsEl) {
    var templateId = getTemplateId(clozeEl);
    var signature = getPayloadSignature(clozeEl, rawItemsEl);
    try {
      var ss = global.sessionStorage;
      if (ss) {
        var current;
        try { current = JSON.parse(ss.getItem(getSessionIndexKey(templateId)) || 'null'); } catch (_e) {}
        if (current && current.signature === signature && current.id) return current.id;
        return storeSessionId(templateId, signature);
      }
    } catch (_e) {}
    return 'fallback-' + signature;
  }

  function getMountSignature(clozeEl, rawItemsEl) {
    return getPayloadSignature(clozeEl, rawItemsEl);
  }

  function storageKeyFromSessionId(sessionId) {
    return 'tf_match:v2:' + (sessionId || 'unknown');
  }

  function loadPlacement(sessionId) {
    var key = storageKeyFromSessionId(sessionId);
    try {
      var raw = global.sessionStorage && global.sessionStorage.getItem(key);
      if (!raw) return {};
      var placed = JSON.parse(raw);
      return placed && typeof placed === 'object' ? placed : {};
    } catch (_e) {
      return {};
    }
  }

  function savePlacement(sessionId, placed) {
    var key = storageKeyFromSessionId(sessionId);
    try {
      if (global.sessionStorage) global.sessionStorage.setItem(key, JSON.stringify(placed || {}));
    } catch (_e) {}
  }

  function ensureCssEscape() {
    if (typeof global.CSS !== 'undefined' && typeof global.CSS.escape === 'function') return;
    global.CSS = global.CSS || {};
    global.CSS.escape = function (value) {
      return String(value || '').replace(/[^a-zA-Z0-9_\-]/g, function (ch) {
        return '\\' + ch;
      });
    };
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      }
    }
    if (children && children.length) {
      for (var i = 0; i < children.length; i++) node.appendChild(children[i]);
    }
    return node;
  }

  function mount(opts) {
    opts = opts || {};
    ensureCssEscape();

    var clozeEl = opts.clozeEl || document.getElementById('cloze');
    var rawItemsEl = opts.rawItemsEl || document.getElementById('tf-items-raw');
    if (!clozeEl || !rawItemsEl) return;

    // Optional hidden fields used by existing TF template
    var qOut = document.getElementById('at-field-question');
    if (qOut) qOut.textContent = normalizeText(htmlToText(clozeEl.innerHTML || ''));

    var groups = parseItemsField(rawItemsEl.innerHTML || '');
    var itemsOut = document.getElementById('at-field-items');
    if (itemsOut) itemsOut.textContent = JSON.stringify(groups);

    // Replace UI root
    var oldRoot = document.getElementById('tf-match-root');
    if (oldRoot && oldRoot.parentNode) oldRoot.parentNode.removeChild(oldRoot);

    var root = el('div', { id: 'tf-match-root', class: 'tf-match' });
    var poolTitle = el('div', { class: 'tf-small', text: 'Options (click or drag into a category):' });
    var pool = el('div', { class: 'tf-pool', id: 'tf-pool' });
    var cols = el('div', { class: 'tf-cols', id: 'tf-cols' });

    var sessionId = getCardSessionId(clozeEl, rawItemsEl);
    var all = flattenAllItems(groups);

    // Keep only placed items; a missing key and null both mean unplaced.
    // The back already treats both identically. Legacy snapshots may contain
    // all unplaced items or stale labels/categories; ignore those entries.
    var categoryIndex = Object.create(null);
    var counts = [];
    for (var gi = 0; gi < groups.length; gi++) {
      var category = groups[gi].category;
      if (typeof categoryIndex[category] === 'undefined') categoryIndex[category] = gi;
      counts.push(0);
    }
    var knownIds = Object.create(null);
    for (var ai = 0; ai < all.length; ai++) {
      var itemId = all[ai].id;
      knownIds[itemId] = (knownIds[itemId] || 0) + 1;
    }
    var saved = loadPlacement(sessionId);
    var placed = Object.create(null);
    var repairSavedPlacement = false;
    for (var id in saved) {
      if (!Object.prototype.hasOwnProperty.call(saved, id) || !knownIds[id]) continue;
      var target = saved[id];
      if (typeof target === 'string' && typeof categoryIndex[target] !== 'undefined') {
        placed[id] = target;
        counts[categoryIndex[target]] += knownIds[id];
      } else if (target) {
        // A category which no longer exists must not grade a visible pool
        // item as placed. A legacy null is already equivalent to absent.
        repairSavedPlacement = true;
      }
    }

    function persist() {
      savePlacement(sessionId, placed);
    }

    function updatePlacement(id, category) {
      var previous = placed[id];
      if ((previous || null) === (category || null)) return false;
      if (previous) counts[categoryIndex[previous]] -= knownIds[id];
      if (category) {
        placed[id] = category;
        counts[categoryIndex[category]] += knownIds[id];
      } else {
        delete placed[id];
      }
      return true;
    }

    // Cache lookups: id -> chip, category -> drop
    var chipById = Object.create(null);
    var dropByCategory = Object.create(null);

    function setDisabledForChip(id) {
      var chip = chipById[id];
      if (!chip) return;
      chip.setAttribute('data-disabled', placed[id] ? '1' : '0');
    }

    function updateAllPoolDisabled() {
      for (var id in chipById) {
        if (!Object.prototype.hasOwnProperty.call(chipById, id)) continue;
        setDisabledForChip(id);
      }
    }

    function unplaceItem(id) {
      var chipEl = chipById[id];
      if (!chipEl) return;
      var changed = updatePlacement(id, null);

      pool.appendChild(chipEl); // auto-removes from old parent
      setDisabledForChip(id);
      if (changed) persist();
    }

    function placeItem(id, targetCategory) {
      var chipEl = chipById[id];
      if (!chipEl) return;

      var drop = dropByCategory[targetCategory];
      if (!drop) return;

      var changed = updatePlacement(id, targetCategory);
      drop.appendChild(chipEl);

      // Ensure “×” exists once
      if (!chipEl._tfHasX) {
        chipEl._tfHasX = true;
        var x = el('span', { class: 'tf-x', text: '×' });
        chipEl.appendChild(x);
        x.addEventListener('click', function (e) {
          e.stopPropagation();
          unplaceItem(id);
        });
      }

      setDisabledForChip(id);
      // Restoring an existing layout must not repeatedly serialize it.
      if (changed) persist();
    }

    function chooseClickCategory() {
      if (!groups.length) return '';

      // Counts are maintained when a chip moves, including duplicate item
      // IDs (the old scan counted each occurrence). Choosing a target now
      // only scans categories, preserving the original-order tie break.
      for (var ei = 0; ei < counts.length; ei++) {
        if (counts[ei] === 0) return groups[ei].category;
      }

      var smallestIndex = 0;
      for (var si = 1; si < counts.length; si++) {
        if (counts[si] < counts[smallestIndex]) smallestIndex = si;
      }
      return groups[smallestIndex].category;
    }

    function makeChip(label, id) {
      var chipNode = el('div', { class: 'tf-chip', 'data-id': id, draggable: 'true' }, [
        el('span', { text: label, 'data-tf-pronunciation': '' }),
      ]);

      chipNode.addEventListener('click', function () {
        if (chipNode.getAttribute('data-disabled') === '1') return;
        var targetCategory = chooseClickCategory();
        if (targetCategory) placeItem(id, targetCategory);
      });

      chipNode.addEventListener('dragstart', function (ev) {
        ev.dataTransfer.setData('text/plain', id);
      });

      chipById[id] = chipNode;
      return chipNode;
    }

    function makeCol(category) {
      var title = el('div', { class: 'tf-col-title', text: category });
      var drop = el('div', { class: 'tf-col-drop' });
      dropByCategory[category] = drop;

      var col = el('div', { class: 'tf-col', 'data-category': category }, [title, drop]);

      col.addEventListener('dragover', function (ev) {
        ev.preventDefault();
        col.classList.add('tf-over');
      });
      col.addEventListener('dragleave', function () {
        col.classList.remove('tf-over');
      });
      col.addEventListener('drop', function (ev) {
        ev.preventDefault();
        col.classList.remove('tf-over');
        var id = ev.dataTransfer.getData('text/plain');
        if (!id) return;
        placeItem(id, category);
      });

      return col;
    }

    for (var i2 = 0; i2 < all.length; i2++) pool.appendChild(makeChip(all[i2].label, all[i2].id));
    for (var gi2 = 0; gi2 < groups.length; gi2++) cols.appendChild(makeCol(groups[gi2].category));

    var actions = el('div', { class: 'tf-actions' });
    var btnReset = el('button', { type: 'button' }, [el('span', { text: 'Reset matching' })]);
    btnReset.addEventListener('click', function () {
      var changed = false;
      for (var k in placed) {
        if (!Object.prototype.hasOwnProperty.call(placed, k)) continue;
        changed = updatePlacement(k, null) || changed;
      }
      // Move everything back to pool (preserve existing elements)
      for (var id in chipById) {
        if (!Object.prototype.hasOwnProperty.call(chipById, id)) continue;
        pool.appendChild(chipById[id]);
      }
      updateAllPoolDisabled();
      if (changed) persist();
    });
    actions.appendChild(btnReset);

    root.appendChild(poolTitle);
    root.appendChild(pool);
    root.appendChild(cols);
    root.appendChild(actions);

    if (clozeEl.parentNode) clozeEl.parentNode.insertBefore(root, clozeEl.nextSibling);
    if (typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('anki:tf-matching-updated'));

    // Re-apply saved placement
    for (var pid in placed) {
      if (!Object.prototype.hasOwnProperty.call(placed, pid)) continue;
      if (placed[pid]) placeItem(pid, placed[pid]);
    }

    updateAllPoolDisabled();
    if (repairSavedPlacement) persist();
  }

  global.Matching = global.Matching || {};
  global.Matching.front = global.Matching.front || {};
  global.Matching.front.mount = mount;

  // Auto-mount on each card (Anki may reuse the same WebView/JS context)
  (function setupAutoMountPerCard() {
    var previous = global.Matching.front.autoMountController;
    if (previous && typeof previous.dispose === 'function') previous.dispose();
    var previousState = previous && previous.state ? previous.state : {};

    var lastCardId = previousState.lastCardId || null;
    var lastMountSignature = previousState.lastMountSignature || null;
    var lastClozeEl = previousState.lastClozeEl || null;
    var lastRawItemsEl = previousState.lastRawItemsEl || null;
    var lastRootEl = previousState.lastRootEl || null;
    var retryTimer = null;
    var disposed = false;
    var readyListener = null;
    var visibilityListener = null;

    function stopRetries() {
      if (retryTimer) global.clearInterval(retryTimer);
      retryTimer = null;
    }

    function tryMount() {
      if (disposed) return true;

      var clozeEl = document.getElementById('cloze');
      var rawItemsEl = document.getElementById('tf-items-raw');
      if (!clozeEl || !rawItemsEl) return false;

      var cardId = clozeEl.getAttribute('data-card') || '';
      if (!cardId) return false;
      var mountSignature = getMountSignature(clozeEl, rawItemsEl);

      var rootEl = document.getElementById('tf-match-root');
      if (
        lastCardId === cardId &&
        lastMountSignature === mountSignature &&
        lastClozeEl === clozeEl &&
        lastRawItemsEl === rawItemsEl &&
        lastRootEl === rootEl
      ) return true;

      if (lastMountSignature !== null) startNewCardSession(clozeEl, rawItemsEl);
      mount({ clozeEl: clozeEl, rawItemsEl: rawItemsEl });
      lastCardId = cardId;
      lastMountSignature = mountSignature;
      lastClozeEl = clozeEl;
      lastRawItemsEl = rawItemsEl;
      lastRootEl = document.getElementById('tf-match-root');
      return true;
    }

    function scheduleRetries() {
      stopRetries();

      var attempts = 0;
      var maxAttempts = 20; // ~2s
      retryTimer = global.setInterval(function () {
        attempts++;
        if (tryMount() || attempts >= maxAttempts) stopRetries();
      }, 100);
    }

    function run() {
      if (tryMount()) stopRetries();
      else scheduleRetries();
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      stopRetries();
      if (readyListener) document.removeEventListener('DOMContentLoaded', readyListener);
      if (visibilityListener) document.removeEventListener('visibilitychange', visibilityListener);
    }

    if (document.readyState === 'loading') {
      readyListener = run;
      document.addEventListener('DOMContentLoaded', readyListener);
    } else {
      run();
    }

    visibilityListener = function () {
      if (!document.hidden) run();
    };
    document.addEventListener('visibilitychange', visibilityListener);

    global.Matching.front.autoMountController = {
      dispose: dispose,
      state: {
        get lastCardId() { return lastCardId; },
        get lastMountSignature() { return lastMountSignature; },
        get lastClozeEl() { return lastClozeEl; },
        get lastRawItemsEl() { return lastRawItemsEl; },
        get lastRootEl() { return lastRootEl; }
      }
    };
  })();
})(window);
