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

      // Support both "::" (legacy) and ";;" as category separators
      var parts = line.indexOf(';;') !== -1 ? line.split(';;') : line.split('::');
      var category = String(parts[0] || '').trim();
      if (!category) continue;

      var sep = line.indexOf(';;') !== -1 ? ';;' : '::';
      var itemsPart = String(parts.slice(1).join(sep) || '').trim();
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

  global.Matching.shared.htmlToText = htmlToText;
  global.Matching.shared.parseItemsField = parseItemsField;
})(window);

