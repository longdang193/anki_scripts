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
 *   - #cloze[data-card]
 *   - #tf-items-raw (contains {{items}})
 * - Previously used localStorage key: tf_match:v1:<CardId> (now disabled)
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

  function normalizeText(s) {
    return String(s || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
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

  function flattenAllItems(groups) {
    var res = [];
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      for (var ii = 0; ii < (g.items || []).length; ii++) {
        var id = g.category + '::' + g.items[ii];
        res.push({ id: id, label: g.items[ii], category: g.category });
      }
    }
    return res;
  }

  function getCardIdFromCloze(clozeEl) {
    return clozeEl ? clozeEl.getAttribute('data-card') || '' : '';
  }

  // Persist placements only for the current WebView session so the back side
  // can grade, but avoid leaking progress across future sessions.
  function storageKeyFromCardId(cardId) {
    return 'tf_match:v1:' + (cardId || 'unknown');
  }

  function loadPlacement(cardId) {
    var key = storageKeyFromCardId(cardId);
    try {
      var raw = global.sessionStorage && global.sessionStorage.getItem(key);
      if (!raw) return {};
      var placed = JSON.parse(raw);
      return placed && typeof placed === 'object' ? placed : {};
    } catch (_e) {
      return {};
    }
  }

  function savePlacement(cardId, placed) {
    var key = storageKeyFromCardId(cardId);
    try {
      if (global.sessionStorage) global.sessionStorage.setItem(key, JSON.stringify(placed || {}));
    } catch (_e) {
      // If storage fails, UI still works for the current session.
    }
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
    var normalizedQ = normalizeText(htmlToText(clozeEl.innerHTML || ''));
    var qOut = document.getElementById('at-field-question');
    if (qOut) qOut.textContent = normalizedQ;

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

    var cardId = getCardIdFromCloze(clozeEl);
    var all = flattenAllItems(groups);

    var placed = loadPlacement(cardId);
    for (var ai = 0; ai < all.length; ai++) {
      if (typeof placed[all[ai].id] === 'undefined') placed[all[ai].id] = null;
    }

    function persist() {
      savePlacement(cardId, placed);
    }

    function updatePoolDisabled() {
      var chips = pool.querySelectorAll('.tf-chip');
      for (var ci = 0; ci < chips.length; ci++) {
        var id = chips[ci].getAttribute('data-id');
        chips[ci].setAttribute('data-disabled', placed[id] ? '1' : '0');
      }
    }

    function unplaceItem(id) {
      placed[id] = null;
      var chipEl = root.querySelector('.tf-chip[data-id="' + CSS.escape(id) + '"]');
      if (!chipEl) return;
      if (chipEl.parentNode) chipEl.parentNode.removeChild(chipEl);
      pool.appendChild(chipEl);
      updatePoolDisabled();
      persist();
    }

    function placeItem(id, targetCategory) {
      placed[id] = targetCategory;

      var chipEl = pool.querySelector('.tf-chip[data-id="' + CSS.escape(id) + '"]');
      if (!chipEl) chipEl = root.querySelector('.tf-col-drop .tf-chip[data-id="' + CSS.escape(id) + '"]');
      if (!chipEl) return;

      if (chipEl.parentNode) chipEl.parentNode.removeChild(chipEl);

      var drop = root.querySelector('.tf-col[data-category="' + CSS.escape(targetCategory) + '"] .tf-col-drop');
      if (!drop) return;

      drop.appendChild(chipEl);

      if (!chipEl.querySelector('.tf-x')) {
        var x = el('span', { class: 'tf-x', text: '×' });
        chipEl.appendChild(x);
        x.addEventListener('click', function (e) {
          e.stopPropagation();
          unplaceItem(id);
        });
      }

      updatePoolDisabled();
      persist();
    }

    function makeChip(label, id) {
      var chipNode = el('div', { class: 'tf-chip', 'data-id': id, draggable: 'true' }, [el('span', { text: label })]);

      chipNode.addEventListener('click', function () {
        if (chipNode.getAttribute('data-disabled') === '1') return;
        if (groups.length > 0) placeItem(id, groups[0].category);
      });

      chipNode.addEventListener('dragstart', function (ev) {
        ev.dataTransfer.setData('text/plain', id);
      });

      return chipNode;
    }

    function makeCol(category) {
      var title = el('div', { class: 'tf-col-title', text: category });
      var drop = el('div', { class: 'tf-col-drop' });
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
    for (var gi = 0; gi < groups.length; gi++) cols.appendChild(makeCol(groups[gi].category));

    var actions = el('div', { class: 'tf-actions' });
    var btnReset = el('button', { type: 'button' }, [el('span', { text: 'Reset matching' })]);
    btnReset.addEventListener('click', function () {
      for (var k in placed) {
        if (!Object.prototype.hasOwnProperty.call(placed, k)) continue;
        placed[k] = null;
      }

      var chipsInCols = root.querySelectorAll('.tf-col-drop .tf-chip');
      for (var cc = 0; cc < chipsInCols.length; cc++) pool.appendChild(chipsInCols[cc]);

      updatePoolDisabled();
      persist();
    });
    actions.appendChild(btnReset);

    root.appendChild(poolTitle);
    root.appendChild(pool);
    root.appendChild(cols);
    root.appendChild(actions);

    if (clozeEl.parentNode) clozeEl.parentNode.insertBefore(root, clozeEl.nextSibling);

    for (var pid in placed) {
      if (!Object.prototype.hasOwnProperty.call(placed, pid)) continue;
      if (placed[pid]) placeItem(pid, placed[pid]);
    }

    updatePoolDisabled();
  }

  global.Matching = global.Matching || {};
  global.Matching.front = global.Matching.front || {};
  global.Matching.front.mount = mount;

  // Auto-mount on each card (Anki may reuse the same WebView/JS context)
  (function setupAutoMountPerCard() {
    var lastCardId = null;

    function getCurrentCardId() {
      var el = document.getElementById('cloze');
      return el ? (el.getAttribute('data-card') || '') : '';
    }

    function tryMount() {
      // Only mount when the required DOM is present
      var clozeEl = document.getElementById('cloze');
      var rawItemsEl = document.getElementById('tf-items-raw');
      if (!clozeEl || !rawItemsEl) return;

      var cardId = getCurrentCardId();
      if (!cardId) return;

      // Re-mount only when card changes
      if (lastCardId === cardId) return;
      lastCardId = cardId;

      mount({ clozeEl: clozeEl, rawItemsEl: rawItemsEl });
    }

    function scheduleRetries() {
      // Anki sometimes swaps the DOM after scripts run; retry a few times.
      var attempts = 0;
      var maxAttempts = 20; // ~2s
      var interval = 100;

      var t = global.setInterval(function () {
        attempts++;
        tryMount();
        if (attempts >= maxAttempts) global.clearInterval(t);
      }, interval);
    }

    function run() {
      tryMount();
      scheduleRetries();
    }

    // Run now + whenever the document becomes visible again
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

