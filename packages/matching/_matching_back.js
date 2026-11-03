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
 *   - #cloze[data-card]
 *   - #tf-items-solution-raw (contains {{items}})
 *   - #tf-match-back (render target)
 * - Uses sessionStorage key: tf_match:v1:<CardId>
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

  function getCardIdFromCloze(clozeEl) {
    return clozeEl ? clozeEl.getAttribute('data-card') || '' : '';
  }

  function storageKeyFromCardId(cardId) {
    return 'tf_match:v1:' + (cardId || 'unknown');
  }

  function loadPlacementOnce(cardId) {
    var key = storageKeyFromCardId(cardId);
    try {
      var ss = global.sessionStorage;
      var raw = ss && ss.getItem(key);
      if (!raw) return {};
      var placed = JSON.parse(raw);

      // One-shot: clear after reading so it won't affect later cards
      if (ss) ss.removeItem(key);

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

    var cardId = getCardIdFromCloze(clozeEl);
    var placed = loadPlacementOnce(cardId);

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
      return el('div', { class: 'tf-chip ' + cls, text: label3 });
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
  }

  global.Matching = global.Matching || {};
  global.Matching.back = global.Matching.back || {};
  global.Matching.back.mount = mount;

  // Auto-mount on each card (Anki may reuse the same WebView/JS context)
  (function setupAutoMountPerCard() {
    var lastCardId = null;
    var retryTimer = null;

    function getCurrentCardId() {
      var el = document.getElementById('cloze');
      return el ? el.getAttribute('data-card') || '' : '';
    }

    function tryMount() {
      var clozeEl = document.getElementById('cloze');
      var rawItemsEl = document.getElementById('tf-items-solution-raw');
      var root = document.getElementById('tf-match-back');
      if (!clozeEl || !rawItemsEl || !root) return;

      var cardId = getCurrentCardId();
      if (!cardId) return;

      if (lastCardId === cardId) return;
      lastCardId = cardId;

      mount({ clozeEl: clozeEl, rawItemsEl: rawItemsEl, rootEl: root });
    }

    function scheduleRetries() {
      if (retryTimer) global.clearInterval(retryTimer);

      var attempts = 0;
      retryTimer = global.setInterval(function () {
        attempts++;
        tryMount();
        if (attempts >= 20) {
          global.clearInterval(retryTimer);
          retryTimer = null;
        }
      }, 100);
    }

    function run() {
      tryMount();
      scheduleRetries();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', run);
    } else {
      run();
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) run();
    });
  })();
})(window);
