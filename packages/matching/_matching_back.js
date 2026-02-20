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

(function (global) {
  'use strict';

  function htmlToText(html) {
    var withNewlines = String(html || '').replace(/<br\s*\/?>/gi, '\n');
    var noTags = withNewlines.replace(/<[^>]*>/g, ' ');
    return noTags
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  function parseItemsField(rawItemsHtml) {
    var text = String(rawItemsHtml || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/\r\n?/g, '\n');

    text = htmlToText(text);

    var lines = text.split('\n');
    var groups = [];

    for (var i = 0; i < lines.length; i++) {
      var line = String(lines[i] || '').trim();
      if (!line) continue;

      var parts = line.split('::');
      var category = String(parts[0] || '').trim();
      if (!category) continue;

      var itemsPart = String(parts.slice(1).join('::') || '').trim();
      var items = [];

      if (itemsPart) {
        var rawItems = itemsPart.split(',,');
        for (var j = 0; j < rawItems.length; j++) {
          var it = String(rawItems[j] || '').trim();
          if (it) items.push(it);
        }
      }

      groups.push({ category: category, items: items });
    }

    return groups;
  }

  function getCardIdFromCloze(clozeEl) {
    return clozeEl ? clozeEl.getAttribute('data-card') || '' : '';
  }

  function storageKeyFromCardId(cardId) {
    return 'tf_match:v1:' + (cardId || 'unknown');
  }

  function loadPlacement(cardId) {
    var key = storageKeyFromCardId(cardId);
    try {
      var raw = global.sessionStorage && global.sessionStorage.getItem(key);
      if (!raw) return {};
      var placed = JSON.parse(raw);

      // One-shot: clear after reading so it won't affect later cards
      if (global.sessionStorage) global.sessionStorage.removeItem(key);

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

    // Build solution
    var categories = [];
    var solution = {}; // id -> expected category
    var idToLabel = {}; // id -> label
    var total = 0;

    for (var g = 0; g < groups.length; g++) {
      categories.push(groups[g].category);
      var cat = groups[g].category;
      var items = groups[g].items || [];

      for (var k = 0; k < items.length; k++) {
        var id = cat + '::' + items[k];
        solution[id] = cat;
        idToLabel[id] = items[k];
        total++;
      }
    }

    var cardId = getCardIdFromCloze(clozeEl);
    var placed = loadPlacement(cardId);

    // Evaluate
    var perCat = {};
    for (var ci = 0; ci < categories.length; ci++) perCat[categories[ci]] = [];

    var correctCount = 0;

    for (var id2 in solution) {
      if (!Object.prototype.hasOwnProperty.call(solution, id2)) continue;

      var expected = solution[id2];
      var got = placed[id2] || null;
      var label = idToLabel[id2] || id2;

      if (!got) {
        perCat[expected].push({ label: label, cls: 'missed' });
      } else if (got === expected) {
        correctCount++;
        perCat[expected].push({ label: label, cls: 'ok' });
      } else {
        if (!perCat[got]) perCat[got] = [];
        perCat[got].push({ label: label + ' (→ ' + expected + ')', cls: 'wrong' });
      }
    }

    // Render
    root.innerHTML = '';

    function chip(label1, cls) {
      return el('div', { class: 'tf-chip ' + cls, text: label1 });
    }

    var okAll = correctCount === total && total > 0;
    var sum = el('div', { class: 'tf-sum' });
    sum.innerHTML = '<b>Matching result:</b> ' +
      '<span class="' + (okAll ? 'ok' : 'bad') + '">' + correctCount + ' / ' + total + ' correct</span>';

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

    function getCurrentCardId() {
      var el = document.getElementById('cloze');
      return el ? (el.getAttribute('data-card') || '') : '';
    }

    function tryMount(reason) {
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
      var attempts = 0;
      var maxAttempts = 20; // ~2s
      var interval = 100;

      var t = global.setInterval(function () {
        attempts++;
        tryMount('interval');
        if (attempts >= maxAttempts) global.clearInterval(t);
      }, interval);
    }

    function run() {
      tryMount('run');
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

