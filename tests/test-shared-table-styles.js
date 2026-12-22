import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const { note_types: models } = JSON.parse(await read("tools/note-type-config.json"));
const deploy = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({
  ...deploy.sharedStyles,
  ...Object.assign({}, ...Object.values(deploy.packages).map(pkg => pkg.styles ?? {})),
}).map(([source, destination]) => ["/" + destination, source]));

// Use the styles actually referenced by all configured front/back templates,
// not copies of the rules. Equivalent stylesheet sets need only one render.
const layouts = new Map();
let sides = 0;
for (const model of Object.values(models)) {
  const pkg = "note_types/" + model.package + "/";
  const style = model.styling_file ? await read(pkg + model.styling_file) : "";
  for (const card of model.templates) {
    for (const side of ["front_template", "back_template"]) {
      if (!card[side]) continue;
      const template = await read(pkg + card[side]);
      const links = [...template.matchAll(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/g)]
        .map(match => match[0]);
      const key = JSON.stringify([style, links]);
      if (!layouts.has(key)) layouts.set(key, { name: pkg + card[side], style, links });
      sides++;
    }
  }
}

const table = `<table><thead><tr><th>Sentence</th><th>Subject</th></tr></thead>
  <tbody><tr><td>Man muss mit einer erhöhten Ozonbelastung rechnen.</td><td>man</td></tr>
  <tr><td>Es ist mit einer erhöhten Ozonbelastung zu rechnen.</td><td>No real subject; it is a placeholder</td></tr>
  <tr><td>Anfang nächster Woche ist mit einer erhöhten Ozonbelastung zu rechnen.</td><td>No subject</td></tr>
  <tr><td>Ozonbelastungsvorhersageüberprüfung</td><td>Long compound</td></tr></tbody></table>`;

// The reported table is rendered within the existing Think field.
const back = await read("note_types/german_vocab/german_vocab_card_1_02_back.html");
const think = back.match(/<section class="gv-section gv-think">[\s\S]*?<\/section>/)[0]
  .replace("{{edit:think}}", table);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  let documentHtml = "";
  await page.route("https://table-test.invalid/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") {
      return route.fulfill({ contentType: "text/html", body: documentHtml });
    }
    if (assets.has(path)) {
      return route.fulfill({ contentType: "text/css", body: await read(assets.get(path)) });
    }
    return route.fulfill({ status: 404 });
  });
  for (const viewport of [{ width: 1200, height: 900 }, { width: 360, height: 760 }]) {
    await page.setViewportSize(viewport);
    for (const { name, style, links } of layouts.values()) {
      for (const [mode, ancestor] of [["", false], ["nightMode", false], ["night_mode", false], ["nightMode", true], ["night_mode", true]]) {
        const content = name.includes("german_vocab") ? '<section class="gv-card">' + think + "</section>" : table;
        documentHtml = '<!doctype html><html class="' + (ancestor ? mode : '') + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
          + "<style>" + style + "</style>" + links.join("")
          + '<body class="card ' + (ancestor ? '' : mode) + '">' + content + "</body></html>";
        await page.goto("https://table-test.invalid/");
        const result = await page.locator("table").evaluate(el => {
          const cell = el.querySelector("td"), header = el.querySelector("th");
          const s = getComputedStyle(cell), h = getComputedStyle(header), t = getComputedStyle(el);
          return {
            collapse: t.borderCollapse,
            border: s.borderTopStyle,
            width: s.borderTopWidth,
            color: s.borderTopColor,
            padding: s.paddingLeft,
            background: h.backgroundColor,
            headerWeight: h.fontWeight,
            right: el.getBoundingClientRect().right,
            left: el.getBoundingClientRect().left,
            text: cell.textContent,
            wrap: s.overflowWrap,
          };
        });
        const context = name + " " + (mode || "light") + " " + viewport.width + (ancestor ? " ancestor" : " body");
        assert.equal(result.collapse, "collapse", context);
        assert.equal(result.border, "solid", context);
        assert.equal(result.width, "1px", context);
        assert.equal(result.color, mode ? "rgb(115, 115, 115)" : "rgb(174, 180, 185)", context);
        assert.equal(result.padding, "8px", context);
        assert.equal(result.background, mode ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.05)", context);
        assert.ok(Number(result.headerWeight) >= 600, context);
        assert.ok(result.left >= 0 && result.right <= viewport.width + 1, context + " table must fit the viewport");
        assert.equal(result.wrap, "anywhere", context);
        assert.equal(result.text, "Man muss mit einer erhöhten Ozonbelastung rechnen.");
      }
    }
  }
} finally {
  await browser.close();
}
console.log("Shared table grid validated for " + sides + " configured sides, " + layouts.size + " distinct style sets, both night-mode aliases and desktop/mobile widths");
