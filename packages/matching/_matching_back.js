/* packages/matching/_matching_back.js
 * TF Matching (back)
 *
 * Responsibilities:
 * - Parse TF `items` field (Category::ItemA,,ItemB)
 * - Load placement state from sessionStorage (front persists only for current session)
 * - Render grading view (correct / wrong / missed) + summary
 *
 * Contract:
 * - Expects DOM:
 *   - #cloze[data-card] (template discriminator used in the session key)
 *   - #tf-items-solution-raw (contains {{items}})
 *   - #tf-match-back (render target)
 * - Uses sessionStorage key: tf_match:v2:<session-id>
 */

/* packages/matching/_matching_back.js
 * TF Matching (back) — optimized, behavior unchanged
 */

(function (global) {
  'use strict';

  var shared = global.Matching && global.Matching.shared;
  var parseItemsField = shared && shared.parseItemsField;

  if (typeof parseItemsField !== 'function') {
    // Shared helpers must be loaded before this script.
    return;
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

  function getCardSessionId(clozeEl, rawItemsEl) {
    var templateId = getTemplateId(clozeEl);
    var signature = getPayloadSignature(clozeEl, rawItemsEl);
    try {
      var ss = global.sessionStorage;
      if (ss) {
        var current = JSON.parse(ss.getItem(getSessionIndexKey(templateId)) || 'null');
        if (current && current.signature === signature && current.id) return current.id;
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

  function loadPlacementOnce(sessionId, clozeEl, rawItemsEl) {
    var key = storageKeyFromSessionId(sessionId);
    try {
      var ss = global.sessionStorage;
      var indexKey = getSessionIndexKey(getTemplateId(clozeEl));
      var current = ss && JSON.parse(ss.getItem(indexKey) || 'null');
      var clearSessionIndex = function () {
        if (ss && current && current.id === sessionId && current.signature === getPayloadSignature(clozeEl, rawItemsEl)) {
          ss.removeItem(indexKey);
        }
      };
      var raw = ss && ss.getItem(key);
      if (!raw) {
        clearSessionIndex();
        return {};
      }
      var placed = JSON.parse(raw);

      // One-shot: clear after reading so it won't affect later cards
      if (ss) ss.removeItem(key);
      clearSessionIndex();

      return placed && typeof placed === 'object' ? placed : {};
    } catch (_e) {
      return {};
    }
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

    var clozeEl = opts.clozeEl || document.getElementById('cloze');
    var rawItemsEl = opts.rawItemsEl || document.getElementById('tf-items-solution-raw');
    var root = opts.rootEl || document.getElementById('tf-match-back');
    if (!clozeEl || !rawItemsEl || !root) return;

    var groups = parseItemsField(rawItemsEl.innerHTML || '');

    // Build solution maps
    var categories = [];
    var solution = Object.create(null);  // id -> expected category
    var idToLabel = Object.create(null); // id -> label
    var total = 0;

    for (var g = 0; g < groups.length; g++) {
      var cat = groups[g].category;
      categories.push(cat);

      var items = groups[g].items || [];
      for (var k = 0; k < items.length; k++) {
        var label = items[k];
        var id = cat + '::' + label;
        solution[id] = cat;
        idToLabel[id] = label;
        total++;
      }
    }

    var sessionId = getCardSessionId(clozeEl, rawItemsEl);
    var placed = loadPlacementOnce(sessionId, clozeEl, rawItemsEl);

    // Evaluate
    var perCat = Object.create(null);
    for (var ci = 0; ci < categories.length; ci++) perCat[categories[ci]] = [];

    var correctCount = 0;

    for (var id2 in solution) {
      if (!Object.prototype.hasOwnProperty.call(solution, id2)) continue;

      var expected = solution[id2];
      var got = placed[id2] || null;
      var label2 = idToLabel[id2] || id2;

      if (!got) {
        perCat[expected].push({ label: label2, cls: 'missed' });
      } else if (got === expected) {
        correctCount++;
        perCat[expected].push({ label: label2, cls: 'ok' });
      } else {
        if (!perCat[got]) perCat[got] = [];
        perCat[got].push({ label: label2 + ' (→ ' + expected + ')', cls: 'wrong' });
      }
    }

    // Render (build nodes, then attach once)
    root.innerHTML = '';

    function chip(label3, cls) {
      return el('div', { class: 'tf-chip ' + cls }, [el('span', { text: label3, 'data-tf-pronunciation': '' })]);
    }

    var okAll = correctCount === total && total > 0;

    var sum = el('div', { class: 'tf-sum' });
    // Keep exact output text/markup behavior
    sum.innerHTML =
      '<b>Matching result:</b> ' +
      '<span class="' + (okAll ? 'ok' : 'bad') + '">' +
      correctCount + ' / ' + total + ' correct</span>';

    var cols = el('div', { class: 'tf-cols' });

    for (var c = 0; c < categories.length; c++) {
      var catName = categories[c];
      var col = el('div', { class: 'tf-col' });
      col.appendChild(el('div', { class: 'tf-col-title', text: catName }));

      var drop = el('div', { class: 'tf-col-drop' });
      var arr = perCat[catName] || [];

      for (var t = 0; t < arr.length; t++) {
        drop.appendChild(chip(arr[t].label, arr[t].cls));
      }

      col.appendChild(drop);
      cols.appendChild(col);
    }

    var legend = el('div', { class: 'tf-legend' }, [
      el('div', { class: 'pill ok', text: 'Correct' }),
      el('div', { class: 'pill wrong', text: 'Wrong' }),
      el('div', { class: 'pill missed', text: 'Missed' }),
    ]);

    // Attach in one go
    root.appendChild(sum);
    root.appendChild(cols);
    root.appendChild(legend);
    if (typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('anki:tf-matching-updated'));
  }

  global.Matching = global.Matching || {};
  global.Matching.back = global.Matching.back || {};
  global.Matching.back.mount = mount;

  // Auto-mount on each card (Anki may reuse the same WebView/JS context)
  (function setupAutoMountPerCard() {
    var previous = global.Matching.back.autoMountController;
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
      var rawItemsEl = document.getElementById('tf-items-solution-raw');
      var root = document.getElementById('tf-match-back');
      if (!clozeEl || !rawItemsEl || !root) return false;

      var cardId = clozeEl.getAttribute('data-card') || '';
      if (!cardId) return false;
      var mountSignature = getMountSignature(clozeEl, rawItemsEl);

      if (
        lastCardId === cardId &&
        lastMountSignature === mountSignature &&
        lastClozeEl === clozeEl &&
        lastRawItemsEl === rawItemsEl &&
        lastRootEl === root
      ) return true;

      mount({ clozeEl: clozeEl, rawItemsEl: rawItemsEl, rootEl: root });
      lastCardId = cardId;
      lastMountSignature = mountSignature;
      lastClozeEl = clozeEl;
      lastRawItemsEl = rawItemsEl;
      lastRootEl = root;
      return true;
    }

    function scheduleRetries() {
      stopRetries();

      var attempts = 0;
      retryTimer = global.setInterval(function () {
        attempts++;
        if (tryMount() || attempts >= 20) stopRetries();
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

    global.Matching.back.autoMountController = {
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
