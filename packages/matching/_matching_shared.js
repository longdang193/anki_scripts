/* packages/matching/_matching_shared.js
 * Shared helpers for TF matching (front + back)
 *
 * Design goals:
 * - Compatible with AnkiDesktop / AnkiDroid / AnkiMobile (no ES modules)
 * - Safe to include multiple times in reused WebViews
 */

(function (global) {
  'use strict';

  global.Matching = global.Matching || {};
  global.Matching.shared = global.Matching.shared || {};

  // Guard: avoid redefining if the WebView reuses JS context and the script is loaded again
  if (typeof global.Matching.shared.parseItemsField === 'function') return;

  var BR_RX = /<br\s*\/?>/gi;
  var TAG_RX = /<[^>]*>/g;
  var CRLF_RX = /\r\n?/g;
  var VARIANT_SEP_RX = /;;/;
  var ITEM_SEP = ',,';
  var ENTITY_MAP = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'"
  };
  var ENTITY_RX = /&(nbsp|amp|lt|gt|quot|#39);/gi;

  function htmlToText(html) {
    var noTags = String(html || '').replace(TAG_RX, ' ');
    return noTags
      .replace(ENTITY_RX, function (match) {
        return ENTITY_MAP[match.toLowerCase()] || match;
      });
  }

  function parseItemsField(rawItemsHtml) {
    var text = String(rawItemsHtml || '')
      .replace(BR_RX, '\n')
      .replace(CRLF_RX, '\n');

    text = htmlToText(text);

    var lines = text.split('\n');
    var groups = [];

    for (var i = 0; i < lines.length; i++) {
      var line = String(lines[i] || '').trim();
      if (!line) continue;

      // Support both "::" (legacy) and ";;" as category separators
      var hasNewSeparator = VARIANT_SEP_RX.test(line);
      var sep = hasNewSeparator ? ';;' : '::';
      var parts = line.split(sep);
      var category = String(parts[0] || '').trim();
      if (!category) continue;

      var itemsPart = String(parts.slice(1).join(sep) || '').trim();
      var items = [];

      if (itemsPart) {
        var rawItems = itemsPart.split(ITEM_SEP);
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

  function setupAutoMountPerCard(options) {
    options = options || {};
    var getElements = options.getElements;
    var mount = options.mount;
    var lastCardId = null;
    var retryTimer = null;

    function tryMount() {
      var elements = getElements && getElements();
      if (!elements || !elements.clozeEl || !elements.rawItemsEl) return;
      if (options.requiresRoot && !elements.rootEl) return;

      var cardId = getCardIdFromCloze(elements.clozeEl);
      if (!cardId || lastCardId === cardId) return;

      lastCardId = cardId;
      mount(elements);
    }

    function scheduleRetries() {
      if (retryTimer) global.clearInterval(retryTimer);

      var attempts = 0;
      retryTimer = global.setInterval(function () {
        attempts += 1;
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
  }

  global.Matching.shared.htmlToText = htmlToText;
  global.Matching.shared.parseItemsField = parseItemsField;
  global.Matching.shared.getCardIdFromCloze = getCardIdFromCloze;
  global.Matching.shared.storageKeyFromCardId = storageKeyFromCardId;
  global.Matching.shared.el = el;
  global.Matching.shared.setupAutoMountPerCard = setupAutoMountPerCard;
})(window);
