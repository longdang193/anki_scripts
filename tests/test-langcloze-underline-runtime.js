import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

// Render the real assembled reversed template and deployed media. A DOM or
// computed-style-only check cannot detect paint gaps across inline-blocks.
const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const deploy = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({
  ...deploy.sharedScripts, ...deploy.sharedStyles, ...deploy.sharedData,
  ...Object.assign({}, ...Object.values(deploy.packages).map(pkg => ({ ...pkg.scripts, ...pkg.styles })))
}).map(([source, destination]) => ["/" + destination, source]));
const { note_types: models } = JSON.parse(await read("tools/note-type-config.json"));
const styling = await read("note_types/TF/" + models.tf_obsidian_v2.styling_file);
const template = execFileSync(process.env.PYTHON || "python", [
  "tools/setup_note_types.py", "langcloze", "--print-front", "langcloze_reversed_clozeanything1"
], { encoding: "utf8" });
function substitute(fields) {
  const conditional = /{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  let html = template;
  while (html.includes("{{/")) {
    const next = html.replace(conditional, (_, mode, name, content) =>
      ((mode === "#") === Boolean(fields[name])) ? content : "");
    assert.notEqual(next, html);
    html = next;
  }
  return html.replace(/{{(?:edit:|text:|type:)?(\w+)}}/g, (_, name) => fields[name] ?? "");
}
const sample = active => "Also, ich finde ((c1::" + active +
  ")). Man ((c2::sollte sie aber nach und nach einf\u00fchren)). Wichtig ist auch, dass ((c3::alle Sch\u00fclerinnen und Sch\u00fcler Zugang dazu haben)).";
const plain = "digitale Unterrichtsmaterialien grunds\u00e4tzlich sinnvoll";
const rich = "<b>digitale</b> Unterrichts<i>materialien</i> grunds\u00e4tzlich sinnvoll";
const browser = await chromium.launch();
const base = "https://langcloze-underline.test";
async function geometry(page) {
  return page.evaluate(() => {
    const rects = selector => [...document.querySelectorAll(selector)].map(e => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    });
    return {
      words: rects("#cloze span.langcloze-word-part"),
      other: rects("#cloze .cloze-anything-other"),
      field: rects("#cloze"),
      button: rects("[data-langcloze-hint]")
    };
  });
}
async function paintedCoverage(page, boxes) {
  const shot = await page.screenshot({ scale: "css", fullPage: true });
  return page.evaluate(async ({ image, boxes }) => {
    const img = new Image();
    img.src = "data:image/png;base64," + image;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const context = canvas.getContext("2d");
    context.drawImage(img, 0, 0);
    const pixels = context.getImageData(0, 0, img.width, img.height).data;
    const gold = (x, y) => {
      const i = 4 * (y * img.width + x);
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      return r > 180 && g > 140 && r - g > 15 && g - b > 70;
    };
    return boxes.map(([x, y, width, height]) => {
      const left = Math.max(0, Math.ceil(x) + 2);
      const right = Math.min(img.width, Math.floor(x + width) - 2);
      let best = 0;
      for (let row = Math.max(0, Math.floor(y + height) - 5);
        row < Math.min(img.height, Math.ceil(y + height) + 9); row++) {
        let count = 0;
        for (let col = left; col < right; col++) if (gold(col, row)) count++;
        best = Math.max(best, count / Math.max(1, right - left));
      }
      return best;
    });
  }, { image: shot.toString("base64"), boxes });
}
async function boxes(page, selector, allFragments = false) {
  return page.locator(selector).evaluateAll((nodes, all) => nodes.flatMap(node =>
    [...(all ? node.getClientRects() : [node.getBoundingClientRect()])]
      .filter(r => r.width > 16 && r.height > 0)
      .map(r => [r.x, r.y, r.width, r.height])), allFragments);
}
const maskedWords = "#cloze span.langcloze-word-part:has(.blurred-rest)";
const measurements = [];
try {
  for (const [label, opts] of [
    ["desktop", { viewport: { width: 1400, height: 600 }, deviceScaleFactor: 1 }],
    ["mobile", { ...devices["Pixel 7"], deviceScaleFactor: 1 }]
  ]) {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    let html;
    let night;
    await context.route(base + "/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body:
        '<!doctype html><html' + (night ? ' class="nightMode"' : '') + '><meta name="viewport" content="width=device-width, initial-scale=1"><style>' + styling +
        '</style><body class="card' + (night ? ' nightMode' : '') + '" style="font-family:Arial,sans-serif">' + html });
      // Length fallback is deterministic for this fixture; rotation itself
      // has dedicated coverage in test-langcloze-rotation-runtime.js.
      if (path === "/_langclozeFrequencyDe.js" || !assets.has(path)) return route.fulfill({ status: 404 });
      return route.fulfill({ contentType: path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/plain",
        body: await read(assets.get(path)) });
    });
    async function render(days, answer, dark) {
      night = dark;
      html = `<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:${days}}} async ankiGetCardReps(){return {success:true,value:0}}};</script>` +
        substitute({Card:"langcloze_reversed_clozeanything1",Q:"Translate:",A:answer,reversed:"1"});
      await page.goto(base);
      await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({ state: "visible" });
      if (dark) assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), "rgb(18, 18, 18)", "real shared night mode background");
    }
    for (const [days, content, dark] of [[13, plain, true], [14, rich, false], [32, rich, true]]) {
      await render(days, sample(content), dark);
      const words = await boxes(page, maskedWords);
      assert.ok(words.length, `${label} ${days}: masked words found`);
      const retained = await geometry(page);
      // The legacy underline is intentionally restored briefly to quantify the
      // prior defect and to prove the new paint-only style doesn't shift layout.
      const legacy = await page.addStyleTag({ content: `[data-langcloze-front] span.current-cloze {
        text-decoration: underline solid rgba(255,204,0,.8) !important;
        text-decoration-thickness:2px; text-underline-offset:5px;
        padding-bottom:0 !important; background-image:none !important;
      }` });
      const before = await paintedCoverage(page, words);
      assert.deepEqual(await geometry(page), retained, `${label} ${days}: no layout changes from painted underline`);
      await legacy.evaluate(el => el.remove());
      const after = await paintedCoverage(page, words);
      const activeLines = await boxes(page, "#cloze span.current-cloze", true);
      const lineCoverage = await paintedCoverage(page, activeLines);
      assert.ok(Math.min(...before) < .3, `${label} ${days}: legacy gaps reproduced (${before})`);
      assert.ok(after.every(n => n >= .95), `${label} ${days}: continuous underline across concealed words (${after})`);
      assert.ok(lineCoverage.every(n => n >= .95), `${label} ${days}: continuous underline across wrapped cloze fragments (${lineCoverage})`);
      assert.ok(await page.locator("#cloze .blurred-rest").evaluateAll(nodes => nodes.every(node =>
        getComputedStyle(node).filter === "none" && getComputedStyle(node).color === "rgba(0, 0, 0, 0)" &&
        getComputedStyle(node).display === "inline-block" &&
        getComputedStyle(node, "::after").borderRadius === "50%" && node.getAttribute("aria-hidden") === "true")));
      if (content === rich) {
        assert.equal(await page.locator("#cloze b").count(), 1);
        assert.equal(await page.locator("#cloze i").count(), 1);
      }
      measurements.push({label, days, minBefore: Math.min(...before), minAfter: Math.min(...after), lines:activeLines.length});
      if (days === 32) {
        const initial = await page.locator("#cloze .blurred-rest").count();
        await page.locator("[data-langcloze-hint]").click();
        assert.ok(await page.locator("#cloze .blurred-rest").count() < initial);
        const remaining = await boxes(page, maskedWords);
        assert.ok((await paintedCoverage(page, remaining)).every(n => n >= .95), `${label}: hint keeps underline continuous`);
      }
    }
    // Approved visual: equal letter cells despite dramatically different
    // underlying glyph widths, and larger gaps only at whole-word boundaries.
    await render(32, "((c1::iiiiiii WWWWWWW iiii<b>iii</b>))", true);
    const dotSpacing = await page.locator("#cloze span.blurred-rest").evaluateAll(nodes => nodes.map(node => {
      const r=node.getBoundingClientRect(), style=getComputedStyle(node), dot=getComputedStyle(node,"::after");
      return { x:r.x+r.width/2, y:r.y, width:r.width, font:parseFloat(style.fontSize),
        color:dot.backgroundColor, diameter:parseFloat(dot.width) };
    }));
    assert.equal(dotSpacing.length,21);
    for(const dot of dotSpacing) {
      assert.ok(Math.abs(dot.width-dot.font*.50)<.15, label+" equal slot width");
      assert.ok(Math.abs(dot.diameter-dot.font*.16)<.15, label+" dot diameter");
      assert.equal(dot.color,"rgb(169, 173, 181)");
    }
    let comparedGaps=0;
    for(let i=1;i<dotSpacing.length;i++){
      const a=dotSpacing[i-1], b=dotSpacing[i];
      if(Math.abs(a.y-b.y)>1) continue; // normal wrapping on narrow layouts
      if(i===7 || i===14) {
        assert.ok(b.x-a.x>2*b.width,label+" wider actual word boundary");
        comparedGaps++;
      } else {
        assert.ok(Math.abs(b.x-a.x-b.width)<.2,label+" uniformly pitched letters, including across bold fragments");
      }
    }
    assert.ok(comparedGaps>0,label+" exercised adjacent word gap");
    assert.equal(await page.locator(".langcloze-mask-start").count(),3);
    assert.equal(await page.locator(".langcloze-mask-end").count(),3);
    const splitPart=page.locator("#cloze b .langcloze-word-part");
    assert.equal(await splitPart.count(),1);
    assert.ok(await splitPart.evaluate(node=>!node.classList.contains("langcloze-mask-start") && node.classList.contains("langcloze-mask-end")));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    if(process.env.LANGCLOZE_DOT_SCREENSHOTS) await page.screenshot({path:process.env.LANGCLOZE_DOT_SCREENSHOTS+"/"+label+"-dot-full.png",fullPage:true});
    // Individual-letter clicks, then group hint, then reset spacing exactly
    // when the entire group is revealed (including split-format words).
    for(let i=0;i<7;i++) await page.locator("#cloze span.blurred-rest").first().click();
    assert.equal(await page.locator(".langcloze-mask-start").count(),2);
    assert.equal(await page.locator(".langcloze-mask-end").count(),2);
    await page.locator("[data-langcloze-hint]").click();
    assert.equal(await page.locator("#cloze span.blurred-rest").count(),12);
    while(await page.locator("#cloze span.blurred-rest").count()) await page.locator("[data-langcloze-hint]").click();
    assert.equal(await page.locator(".langcloze-mask-start,.langcloze-mask-end").count(),0);
    assert.equal(await page.locator("#cloze").innerText().then(x=>x.replace(/\s+/g," ").trim()),"Translate: iiiiiii WWWWWWW iiiiiii");
    await render(14, "((c1::Garten gemeinsam grillen))", false);
    assert.equal(await page.locator("#cloze span.blurred-rest").count(),19);
    assert.ok(await page.locator("#cloze span.blurred-rest").evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node,"::after").backgroundColor==="rgb(115, 119, 129)")));
    if(process.env.LANGCLOZE_DOT_SCREENSHOTS) await page.screenshot({path:process.env.LANGCLOZE_DOT_SCREENSHOTS+"/"+label+"-dot-initial.png",fullPage:true});
    // Real Mermaid flowchart labels use HTML spans inside foreignObject;
    // SVG-only labels should keep their native decoration and safe glyphs.
    const escape = value => value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    await render(14, '<pre><code class="language-mermaid">' + escape('flowchart TD\n A["((c1::digitale <b>Unterrichtsmaterialien</b>))"] --> B["((c2::Andere Worte))"]') + '</code></pre>', true);
    await page.locator("#cloze .mermaid svg").waitFor({ state: "visible" });
    const flowWords = await boxes(page, maskedWords);
    assert.ok(flowWords.length);
    const diagramGeometry = await geometry(page);
    const diagramLegacy = await page.addStyleTag({ content: `[data-langcloze-front] span.current-cloze {text-decoration:underline;background-image:none;padding-bottom:0}` });
    assert.deepEqual(await geometry(page), diagramGeometry, `${label}: diagram geometry retained`);
    await diagramLegacy.evaluate(el => el.remove());
    assert.ok((await paintedCoverage(page, flowWords)).every(n => n >= .95), `${label}: rendered HTML diagram cloze underline`);
    // Shared vocabulary word spacing must never affect the measured
    // Mermaid label geometry. Include visible context on both sides.
    await render(32, '<pre><code class="language-mermaid">' + escape(
      'flowchart TD\n A["Kontext ((c1::digitale Unterrichtsmaterialien sinnvoll nutzen)) bleibt"] --> B["Andere Worte"]'
    ) + '</code></pre>', true);
    await page.locator("#cloze .mermaid svg").waitFor({state:"visible"});
    const diagramSpacing = await page.locator("#cloze").evaluate(node=>getComputedStyle(node).wordSpacing);
    assert.ok(diagramSpacing==="normal" || parseFloat(diagramSpacing)===0, label+" shared word spacing must not reach Langcloze");
    const labelBounds = await page.locator("#cloze .mermaid foreignObject").evaluateAll(nodes=>nodes.flatMap(node=>{
      const bounds=node.getBoundingClientRect();
      return [...node.querySelectorAll("span.blurred-rest")].map(el=>{
        const r=el.getBoundingClientRect();
        const cx=r.x+r.width/2, cy=r.y+r.height/2;
        return cx>=bounds.left-1 && cx<=bounds.right+1 && cy>=bounds.top-1 && cy<=bounds.bottom+1;
      });
    }));
    assert.ok(labelBounds.length>30 && labelBounds.every(Boolean),label+" all long-label dots remain inside measured foreignObject bounds");
    const contextBounds=await page.locator("#cloze .mermaid foreignObject").evaluateAll(nodes=>nodes.flatMap(node=>{
      const bounds=node.getBoundingClientRect();
      const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      const results=[];
      while(walker.nextNode()){
        const text=walker.currentNode;
        for(const word of ["Kontext","bleibt"]){
          const start=text.textContent.indexOf(word);
          if(start===-1) continue;
          const range=document.createRange();
          range.setStart(text,start);range.setEnd(text,start+word.length);
          const r=range.getBoundingClientRect();
          results.push(r.left>=bounds.left-1 && r.right<=bounds.right+1 && r.top>=bounds.top-1 && r.bottom<=bounds.bottom+1);
        }
      }
      return results;
    }));
    assert.equal(contextBounds.length,2,label+" both visible context words found");
    assert.ok(contextBounds.every(Boolean),label+" both visible context words fit the label");
    await render(14, '<pre><code class="language-mermaid">' + escape('sequenceDiagram\n Alice->>Bob: ((c1::Ich lerne Deutsch))') + '</code></pre>', false);
    await page.locator("#cloze .mermaid svg").waitFor({ state: "visible" });
    const svgLabels = page.locator("#cloze tspan.current-cloze");
    assert.ok(await svgLabels.count());
    assert.ok(await svgLabels.evaluateAll(nodes => nodes.every(node => getComputedStyle(node).backgroundImage === "none" && getComputedStyle(node).textDecorationLine.includes("underline"))));
    assert.ok(await page.locator("#cloze tspan.blurred-rest").evaluateAll(nodes => nodes.length > 0 && nodes.every(node =>
      node.textContent === "\u2022" && node.dataset.langclozeCharacter && getComputedStyle(node).filter === "none")));
    await context.close();
  }
  console.log("Langcloze underline pixel coverage and stable geometry:", JSON.stringify(measurements));
} finally { await browser.close(); }
