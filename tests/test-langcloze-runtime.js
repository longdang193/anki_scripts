import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const { note_types: models } = JSON.parse(await read("tools/note-type-config.json"));
const tf = models.tf_obsidian_v2;
const lang = models.langcloze;
assert.equal(lang.name, "langcloze");
assert.deepEqual(lang.fields, tf.fields, "no field addition, reordering or renaming");
assert.equal(lang.templates.length, tf.templates.length);
assert.equal(await read("note_types/langcloze/" + lang.styling_file), await read("note_types/TF/" + tf.styling_file));
const reverse = [];
for (const t of lang.templates) {
  const match = t.template_name.match(/^langcloze_reversed_clozeanything([1-5])$/);
  if (!match) {
    assert.equal(t.template_name, t.legacy_template_name.replace(/^TF_/, "langcloze_"));
    const original = tf.templates.find(item => item.template_name === t.legacy_template_name);
    assert.ok(original, t.template_name);
    for (const side of ["front_template", "back_template"]) {
      assert.equal(await read("note_types/langcloze/" + t[side]), await read("note_types/TF/" + original[side]));
    }
    continue;
  }
  reverse.push(t);
  const original = tf.templates.find(item => new RegExp("reversed[-_]clozeanything" + match[1] + "$").test(item.template_name));
  const html = execFileSync(process.env.PYTHON || "python", ["tools/setup_note_types.py","langcloze","--print-front",t.template_name], {encoding:"utf8"});
  const legacyHTML = await read("note_types/TF/" + original.front_template);
  assert.doesNotMatch(html, /data-cloze-input|{{type:/);
  assert.match(html, /data-gv-adaptive-word data-langcloze-front hidden/);
  const refs = source => [...new Set([...source.matchAll(/{{(?:[#^/]|edit:|text:|type:)?(\w+)}}/g)].map(m => m[1]))].sort();
  // nodeid was only needed for typed-answer identity. Preserve every other
  // source reference, and give cards 4/5 the same existing audio fields as 1–3.
  const expectedRefs = new Set(refs(legacyHTML).filter(name => name !== "nodeid"));
  if (Number(match[1]) >= 4) for (const field of ["AUDIO","Q_AUDIO"]) expectedRefs.add(field);
  assert.deepEqual(refs(html), [...expectedRefs].sort());
  for(const [id,field] of [["q-audio","Q_AUDIO"],["audiomoney","AUDIO"]]) {
    assert.ok(html.includes(`{{#${field}}}`));
    assert.equal(html.split(`id="${id}"`).length,2,"one native audio container");
    assert.ok(html.includes(`>{{${field}}}</span>`));
  }
  assert.match(html,/initAudioReplay\(\{ selector: "#audiomoney", key: "9" \}\)/);
}
assert.deepEqual(reverse.map(t => t.template_name.slice(-1)).sort(), ["1","2","3","4","5"]);
const back = await read("note_types/langcloze/" + reverse[0].back_template);
assert.doesNotMatch(back, /data-cloze-input|{{type:/);
assert.ok(reverse.every(t => t.back_template === reverse[0].back_template));

const deploy = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({
  ...deploy.sharedScripts, ...deploy.sharedStyles, ...deploy.sharedData,
  ...Object.assign({}, ...Object.values(deploy.packages).map(pkg => ({ ...pkg.scripts, ...pkg.styles })))
}).map(([source, destination]) => ["/" + destination, source]));
const scheduler = await read("packages/adaptive_review/desktop-scheduling.js");
const style = await read("note_types/TF/" + tf.styling_file);
const fronts = new Map(reverse.map(t => [
  t.template_name, execFileSync(process.env.PYTHON || "python",
    ["tools/setup_note_types.py","langcloze","--print-front",t.template_name], {encoding:"utf8"})
]));
const name = n => "langcloze_reversed_clozeanything" + n;
function substitute(source, fields) {
  const conditional = /{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while (source.includes("{{/")) {
    const next = source.replace(conditional, (_, mode, field, content) =>
      ((mode === "#") === Boolean(fields[field])) ? content : "");
    assert.notEqual(next, source);
    source = next;
  }
  return source.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => fields[field] ?? "");
}
function card(n=1, active="Ich muss mich <b>gründlich</b> auf die <i>wichtige Prüfung</i> vor<b>bereiten</b>", side="front", extraFields={}) {
  const fields = { Card: name(n), Q: "Translate this sentence.", A: "((c" + n + "::" + active + "))! ((c" + (n===5?1:n+1) + "::Other cloze remains visible))", E: "Extra explanation", Obsidian_Link: "https://example.invalid",
    reversed: n===1?"1":"", reversed_2:n===2?"1":"", reversed_3:n===3?"1":"", reversed_4:n===4?"1":"", reversed_5:n===5?"1":"" };
  return substitute(side==="back"?back:fronts.get(name(n)), {...fields,...extraFields});
}

const base = "https://langcloze.test";
const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext(devices["Pixel 7"]);
  // Existing masking assertions use the length-based first-round fallback;
  // the frequency and multi-review rotation are exercised separately.
  await context.addInitScript(() => { try { localStorage.clear(); } catch {} });
  let legacyCss = false, incompleteDotsCss = false, legacyRenderer = false;
  const previousRenderer = process.env.LANGCLOZE_PREVIOUS_RENDERER
    ? await fs.readFile(process.env.LANGCLOZE_PREVIOUS_RENDERER, "utf8") : null;
  const previousCss = process.env.LANGCLOZE_PREVIOUS_CSS
    ? await fs.readFile(process.env.LANGCLOZE_PREVIOUS_CSS, "utf8")
    : '[data-langcloze-front] .blurred-rest { display:inline-block;filter:blur(8px); }';
  let html = "";
  let holdAsset = false;
  let missingModule = false, missingReview = false;
  let missingCss = false, previousParser = false, previousLayout = false, previousNestedCss = false;
  // Simulate the prior parser's capability surface without requiring Git
  // history (CI may use a shallow checkout). It cannot parse numbered ranges.
  const oldParser = await read("packages/cloze_anything/_cloze_anything_0.5.js") + `
    delete window.ClozeAnything.numberedMarkerRemovals;
    delete window.ClozeAnything.projectNumberedClozes;
    const parseLegacyRanges = window.ClozeAnything.parseClozeRanges;
    window.ClozeAnything.parseClozeRanges = source => parseLegacyRanges(source)
      .filter(range => !String(source).slice(range.start, range.end).startsWith("INSTART-c"));
  `;
  const oldLayoutParser=await read("packages/cloze_anything/_cloze_anything_0.5.js")+"\ndelete window.ClozeAnything.numberedClozeLayout;";
  const oldNestedCss=(await read("src/styles/langcloze.css")).replace(/\/\* Nested text keeps[\s\S]*?(?=\[data-langcloze-front\] \.langcloze-word-part)/,"");
  await context.route(base+"/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if(path === "/_langcloze.css" && legacyCss) return route.fulfill({contentType:"text/css",
      body:previousCss});
    if(path === "/_langcloze.js" && legacyRenderer) return route.fulfill({contentType:"text/javascript",body:previousRenderer});
    if(path === "/_langcloze.css" && incompleteDotsCss) return route.fulfill({contentType:"text/css",
      body:'[data-langcloze-front] .blurred-rest { display:inline-block;color:transparent;-webkit-text-fill-color:transparent; }'});
    if(path === "/") {
      return route.fulfill({ contentType:"text/html; charset=utf-8", body:"<!doctype html><meta name='viewport' content='width=device-width, initial-scale=1'><style>"+style+"</style><body class='card nightMode'>"+html });
    }
    if(path === "/_blur-exclude-words.txt" && holdAsset) {
      await new Promise(resolve => setTimeout(resolve,300));
    }
    if(path === "/_langclozeFrequencyDe.js") return route.fulfill({status:404});
    if(path === "/_langcloze.js" && missingModule || path === "/_adaptiveReview.js" && missingReview || path === "/_langcloze.css" && missingCss) return route.fulfill({status:404});
    if(previousParser && path === "/_cloze_anything_0.5.js") return route.fulfill({contentType:"text/javascript",body:oldParser});
    if(previousLayout && path === "/_cloze_anything_0.5.js") return route.fulfill({contentType:"text/javascript",body:oldLayoutParser});
    if(previousNestedCss && path === "/_langcloze.css") return route.fulfill({contentType:"text/css",body:oldNestedCss});
    if(!assets.has(path)) return route.fulfill({status:404});
    return route.fulfill({contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain", body:await read(assets.get(path))});
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  async function mobile(n, d, input, failure="", cardType=2, fields={}) {
    await page.goto("about:blank");
    html=card(n,input,"front",fields);
    const config={ d, failure, cardType };
    // Install each simulated mobile API before any card script executes.
    const wire = JSON.stringify(config);
    html="<script>const cfg="+wire+"; let calls=0; globalThis.AnkiDroidJS=class { async ankiGetCardId(){return {success:true,value:cfg.failure==='changed'?++calls:1}} async ankiGetCardType(){return {success:true,value:cfg.cardType}} async ankiGetCardReps(){return {success:true,value:0}} async ankiGetCardInterval(){if(cfg.failure==='error')return {success:false}; if(cfg.failure==='slow')await new Promise(r=>setTimeout(r,3500));return {success:true,value:cfg.d}} };</script>"+html;
    await page.goto(base);
    await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
  }
  const blurred = () => page.locator("#cloze .blurred-rest");
  const actual = async () => (await blurred().allTextContents()).join("");
  const stage = () => page.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage");
  for (const [d, expected, letters] of [
    [0,"limited","gründlichwichtigevorbereiten"],[13,"limited","gründlichwichtigevorbereiten"],
    [14,"initial","ichründlichufieichtigerüfungorbereiten"],[30,"initial","ichründlichufieichtigerüfungorbereiten"],
    [31,"full","michgründlichaufdiewichtigePrüfungvorbereiten"],
    [32,"full","michgründlichaufdiewichtigePrüfungvorbereiten"]
  ]) {
    await mobile(1,d);
    assert.equal(await stage(),expected);
    assert.equal(await actual(),letters);
    assert.equal(await page.locator("#cloze input").count(),0);
    assert.ok(await page.locator("#cloze").innerText().then(x=>x.includes("Other cloze remains visible")));
    assert.equal(await page.locator("#cloze .cloze-anything-other .blurred-rest").count(),0);
    assert.equal(await page.locator("#cloze b").count(),2);
    assert.equal(await page.locator("#cloze i").count(),1);
    assert.ok(await blurred().first().evaluate(el => {
      const style = getComputedStyle(el), dot = getComputedStyle(el, "::after");
      return style.filter === "none" && style.color === "rgba(0, 0, 0, 0)" &&
        Math.abs(parseFloat(style.width) - parseFloat(style.fontSize) * .5) < .15 &&
        dot.borderRadius === "50%" && parseFloat(dot.width) > 0;
    }));
  }
  for(const [text, expected] of [
    ["Ich und sie",""],["Ich <b>lerne</b>","lerne"],["Ich lerne <i>Deutsch</i>","Deutsch"],
    ["Ich lerne <b>Deutsch</b> gern","lerneDeutsch"],["Ich lerne <b>Deutsch</b> gern weiter","Deutschweiter"],
    ["I<b>ch</b> und auf<b>heben</b> <i>gern</i>","aufheben"],
    ["lernen lernen lerne lern","lernenlernen"],["Ich und für",""]
  ]) {
    await mobile(1,8,text);
    assert.equal(await actual(),expected,text);
  }
  await mobile(1,2,"Teilzeitarbeit auch für <i>Männer</i> sinnvoll ist");
  assert.equal(await actual(),"Teilzeitarbeitsinnvoll");
  // Anki inserts native replay anchors for populated sound fields. All five
  // fronts must keep them visible outside the rewritten cloze, including 4/5.
  const questionAudio=`<a class="replaybutton" onclick="window.audioClicks.push('question')">Q audio</a>`;
  const answerAudio=`<a class="soundLink" onclick="window.audioClicks.push('answer')">A audio</a>`;
  for(let n=1;n<=5;n++) {
    const init='<script>window.audioClicks=[];globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:2}} async ankiGetCardReps(){return {success:true,value:0}}};</script>';
    html=init+card(n,"Ich lerne Deutsch","front",{Q_AUDIO:questionAudio,AUDIO:answerAudio});
    await page.goto(base);
    await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
    assert.equal(await page.locator("#cloze .replaybutton,#cloze .soundLink").count(),0);
    await page.locator("#q-audio .replaybutton").click();
    await page.locator("#audiomoney .soundLink").click();
    await page.keyboard.press("9");
    await page.waitForFunction(()=>audioClicks.length===3);
    assert.deepEqual(await page.evaluate(()=>audioClicks),["question","answer","answer"]);
    html=init+card(n,"Ich lerne Deutsch");
    await page.goto(base);
    await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
    assert.equal(await page.locator("#q-audio,#audiomoney").count(),0,"empty audio fields must add no controls");
  }
  // Same-number clozes are counted independently (not one combined word pool).
  await mobile(1,8,"Ich lerne Deutsch)) und ((c1::Wir lesen Bücher");
  assert.equal(await actual(),"DeutschBücher");
  await mobile(1,8,"Ich lerne ::German hint");
  assert.equal(await actual(),"lerne");
  assert.equal((await page.locator(".langcloze-explicit-hint").innerText()).trim(),"German hint");
  // Numbered pairs project by active card, keeping outer words ordinary on
  // a child card and counting the outer phrase as one limited-stage occurrence.
  const nested = "INSTART-c1::avoid INSTART-c2::duration-<b>based</b>::c2-INEND timers::c1-INEND";
  for (const [n, d, expected] of [[1,32,"avoiddurationbasedtimers"],[2,32,"durationbased"],[1,14,"voidurationasedimers"],[2,14,"urationased"]]) {
    await mobile(n,d,"unused","",2,{A:"Begin "+nested+" end."});
    assert.equal(await actual(),expected,"numbered stage "+n+"/"+d);
    assert.equal(await page.locator("#cloze b").innerText(),"based");
    assert.equal((await page.locator("#cloze").innerText()).replace(/\s+/g," ").trim(),"Translate this sentence. Begin avoid duration-based timers end.");
    assert.doesNotMatch(await page.locator("#cloze").innerText(),/INSTART|-INEND/);
  }
  for(const n of [1,2]) {
    await mobile(n,2,"unused","",2,{A:nested});
    const groups=await page.locator("#cloze .langcloze-word-part:has(.blurred-rest)").count();
    assert.equal(groups,n===1?2:1,"same adaptive budget on numbered occurrence");
    html=card(n,"unused","back",{A:nested});
    await page.goto(base);
    await page.locator("[data-langcloze-back][data-langcloze-ready]").waitFor({state:"visible"});
    assert.equal(await blurred().count(),0);
    assert.equal((await page.locator("#cloze .current-cloze").allTextContents()).join(""),n===1?"avoid duration-based timers":"duration-based");
    assert.doesNotMatch(await page.locator("#cloze").innerText(),/INSTART|-INEND/);
    assert.equal((await page.locator(`[data-langcloze-tracks="${n===1?"1a 2m":"1m 2a"}"]`).allTextContents()).join(""),"duration-based");
  }
  const five="INSTART-c1::outer INSTART-c2::second INSTART-c3::third INSTART-c4::fourth INSTART-c5::fifth::c5-INEND::c4-INEND::c3-INEND::c2-INEND::c1-INEND";
  for(let n=1;n<=5;n++){
    await mobile(n,32,"unused","",2,{A:five});
    assert.equal(await actual(),["outersecondthirdfourthfifth","secondthirdfourthfifth","thirdfourthfifth","fourthfifth","fifth"][n-1]);
  }
  await mobile(2,32,"unused","",2,{A:"INSTART-<i>c1</i>::avoid INSTART-c2::<b>duration</b>-based::c2-INEND timers::c1-INEND"});
  assert.equal(await actual(),"durationbased");
  assert.doesNotMatch(await page.locator("#cloze").innerText(),/INSTART|-INEND/);
  console.log("Numbered nested Langcloze: five card types, stages, markup and backs passed");

  // Partial sync in either order must preserve the safe existing mask. A
  // previous numbered parser can still project correctly without paint info.
  previousLayout=true;
  await mobile(2,32,"unused","",2,{A:nested});
  assert.equal(await actual(),"durationbased");
  assert.equal(await page.locator(".langcloze-nested-piece").count(),0);
  previousLayout=false;
  previousNestedCss=true;
  await mobile(2,32,"unused","",2,{A:nested});
  assert.equal(await actual(),"durationbased");
  assert.ok(await blurred().evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).color==="rgba(0, 0, 0, 0)" || getComputedStyle(node).filter.includes("blur"))));
  previousNestedCss=false;
  previousParser=true;
  for (const A of ["INSTART-<i>c1</i>::secret::c1-INEND", '<pre><code class="language-mermaid">flowchart TD; A[INSTART-c1::secret::c1-INEND]</code></pre>']) {
    html=card(1,"unused","front",{A});
    await page.goto(base);
    await page.waitForFunction(()=>document.querySelector('[data-langcloze-front]').dataset.langclozeReady || /update required/i.test(document.querySelector('[data-langcloze-status]').textContent),{},{timeout:4000});
    assert.match(await page.locator("[data-langcloze-status]").innerText(), /update required/i);
    assert.equal(await page.locator("[data-langcloze-front]").isVisible(),false);
  }
  await mobile(1,32,"plain legacy answer");
  assert.ok((await actual()).length > 0);
  previousParser=false;
  // Real vendored Mermaid: render the graph and mask exact label occurrences.
  const diagram = 'flowchart TD\n A["((c1::Ich lerne <b>Deutsch</b>))"] --> B["((c2::Ich lerne Deutsch))"]\n B -->|"((c1::Wir lesen Bücher))"| C["Plain"]';
  const escapeHtml = text => text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  async function openDiagram(svg) {
    await svg.waitFor({state:"attached"});
    const control = svg.locator("xpath=ancestor::div[contains(@class, 'anki-mermaid-viewer')]/button");
    if (await control.count()) await control.click();
    await svg.waitFor({state:"visible"});
  }
  function diagramCard(d, source, side="front", n=1) {
    const rendered=card(n,"unused",side).replace("((c"+n+"::unused))",'<pre><code class="language-mermaid">'+escapeHtml(source)+'</code></pre>');
    return "<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:"+d+"}}};</script>"+rendered;
  }
  const numberedDiagram='flowchart TD\n A["INSTART-c1::avoid INSTART-c2::duration-based::c2-INEND timers::c1-INEND"] --> B["Plain"]';
  for(const n of [1,2]){
    html=diagramCard(32,numberedDiagram,"front",n);
    await page.goto(base);
    await openDiagram(page.locator("#cloze .mermaid svg"));
    const chars=await page.locator("#cloze .mermaid .blurred-rest").evaluateAll(nodes=>nodes.map(node=>node.dataset.langclozeCharacter||node.textContent).join(""));
    assert.equal(chars,n===1?"avoiddurationbasedtimers":"durationbased");
    assert.doesNotMatch(await page.locator("#cloze .mermaid svg").textContent(),/INSTART|-INEND/);
  }
  // The three-word boundary also applies to the actual rendered Mermaid label.
  html=diagramCard(2,'flowchart TD\n A["((c1::Teilzeitarbeit auch für <i>Männer</i> sinnvoll ist))"]');
  await page.goto(base);
  await openDiagram(page.locator("#cloze .mermaid svg"));
  assert.deepEqual(await page.locator("#cloze .mermaid .langcloze-word-part:has(.blurred-rest)").allTextContents(),["Teilzeitarbeit","sinnvoll"]);
  const sixDiagram='flowchart TD\n A["((c1::Ich digitale Unterrichtsmaterialien und nutzen Schüler lernen sprechen))"]';
  html=diagramCard(2,sixDiagram);
  await page.goto(base);
  await openDiagram(page.locator("#cloze .mermaid svg"));
  const sixMask=await page.locator("#cloze .mermaid .langcloze-word-part:has(.blurred-rest)").allTextContents();
  assert.equal(sixMask.length,3);
  assert.ok(sixMask.every(word=>["digitale","Unterrichtsmaterialien","nutzen","Schüler","lernen","sprechen"].includes(word)));
  // Check all three stages, duplicate labels, formatted text and edge labels.
  const diagramMasks = () => page.locator("#cloze .mermaid .blurred-rest");
  const maskedDiagramLetters = async () => diagramMasks().evaluateAll(nodes =>
    nodes.map(node => node.dataset.langclozeCharacter || node.textContent).sort().join(""));
  let viewBox;
  for (const [d, hidden] of [[13,"DeutschBücher"], [14,"erneeutschesenücher"], [30,"erneeutschesenücher"],[31,"lerneDeutschlesenBücher"], [32,"lerneDeutschlesenBücher"]]) {
    html=diagramCard(d,diagram);
    await page.goto(base);
    const svg=page.locator("#cloze .mermaid svg");
    await openDiagram(svg);
    assert.equal(await svg.count(),1);
    assert.equal(await maskedDiagramLetters(),Array.from(hidden).sort().join(""),"diagram interval "+d);
    assert.equal(await page.locator("#cloze .mermaid .cloze-anything-other .blurred-rest").count(),0);
    assert.equal(await page.locator("#cloze .mermaid .nodeLabel").filter({hasText:"Ich lerne Deutsch"}).count(),2);
    assert.equal(await page.locator("#cloze .langcloze-diagram-status").count(),0);
    assert.equal(await page.locator(".langcloze-mermaid-staging").count(),0);
    assert.equal(await page.locator("#cloze .mermaid b").count(),1,"bold label survived Mermaid rendering");
    const box = await svg.getAttribute("viewBox");
    if (viewBox) assert.equal(box,viewBox,"retained diagram geometry across intervals");
    viewBox=box;
  }
  const svg=page.locator("#cloze .mermaid svg");
  const concealed = await maskedDiagramLetters();
  await page.getByRole("button",{name:"Close",exact:true}).click();
  assert.ok(await svg.isHidden());
  assert.equal(await maskedDiagramLetters(),concealed);
  await page.locator("[data-langcloze-hint]").click();
  assert.ok((await maskedDiagramLetters()).length<concealed.length);
  await openDiagram(svg);
  await svg.evaluate(node=>window.retainedDiagram=node);
  const beforeDiagramHint=await diagramMasks().count();
  await page.getByRole("button",{name:"Show hint",exact:true}).click();
  assert.equal(await diagramMasks().count(),beforeDiagramHint-4);
  const remaining=await diagramMasks().count();
  await diagramMasks().first().click();
  assert.equal(await diagramMasks().count(),remaining-1);
  assert.ok(await svg.evaluate(node=>node===window.retainedDiagram));
  assert.equal(await svg.getAttribute("viewBox"),viewBox);

  // Stress a single real rendered diagram with many independent occurrences.
  // Count complete label traversals, not wall-clock rendering time alone.
  await context.addInitScript(() => {
    const query = Element.prototype.querySelectorAll;
    window.labelScans=0; window.maskMs=0;
    Element.prototype.querySelectorAll=function(selector) {
      if(selector==="foreignObject, svg text") window.labelScans++;
      return query.call(this,selector);
    };
    Object.defineProperty(Element.prototype,"__langclozeDiagram",{
      configurable:true,
      set(value) {
        if(window.forceLegacyDiagramApi) delete value.applyAll;
        for(const name of ["apply","applyAll"]) {
          if(typeof value[name]!=="function") continue;
          const original=value[name];
          value[name]=function(...args) {
            const started=performance.now();
            try{return original.apply(this,args);} finally {window.maskMs+=performance.now()-started;}
          };
        }
        Object.defineProperty(this,"__langclozeDiagram",{value,configurable:true,writable:true});
      }
    });
  });
  const denseDiagram='flowchart TD\n'+Array.from({length:16},(_,i)=>
    ` N${i}["((c${i%2?2:1}::Ich lerne <b>Deutsch</b>)) ((c1::Wir lesen Bücher))"]`).join('\n');
  const samples=[];
  for(let trial=0;trial<(process.env.LANGCLOZE_PROFILE ? 3 : 1);trial++) {
    html=diagramCard(32,denseDiagram);
    await page.goto(base);
    await openDiagram(page.locator("#cloze .mermaid svg"));
    assert.equal(await diagramMasks().count(),8*"lerneDeutsch".length+16*"lesenBücher".length);
    assert.equal(await page.locator("#cloze .mermaid .cloze-anything-other .blurred-rest").count(),0);
    assert.equal(await page.locator("#cloze .mermaid b").count(),16);
    samples.push(await page.evaluate(()=>({scans:labelScans,maskMs})));
  }
  console.log("Dense diagram masking samples:",JSON.stringify(samples));
  assert.ok(samples.every(sample=>sample.scans===1));
  // The compatibility path is still safe with an earlier media API. Both
  // occurrences within a label and clozes in other labels keep their masks.
  html='<script>window.forceLegacyDiagramApi=true;</script>'+diagramCard(32,denseDiagram);
  await page.goto(base);
  await openDiagram(page.locator("#cloze .mermaid svg"));
  assert.equal(await diagramMasks().count(),8*"lerneDeutsch".length+16*"lesenBücher".length);
  assert.equal(await page.evaluate(()=>labelScans),32);

  // Simulate overlapping marker ranges from a malformed SVG. All markers are
  // present twice, but overlap; never publish the partially masked result.
  const overlappingMarkers='<script>globalThis.mermaid={initialize(){},async render(id,source){const markers=[...source.matchAll(/\\u2060[\\u2061\\u2062]+\\u2060/g)].map(m=>m[0]);return {svg:`<svg xmlns="http://www.w3.org/2000/svg"><text>${markers[0]}Deutsch ${markers[2]}Bücher${markers[0]} ${markers[2]}</text></svg>`}}};</script>';
  html=overlappingMarkers+diagramCard(32,'flowchart TD\n A["((c1::Deutsch))"] --> B["((c1::Bücher))"]');
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector(".langcloze-diagram-status")?.textContent.includes("could not"));
  assert.equal(await page.locator("#cloze .mermaid svg").count(),0);
  assert.ok(await page.locator("#cloze pre").isHidden());
  assert.equal(await page.locator(".langcloze-mermaid-staging").count(),0);

  // Sequence diagrams render in SVG text instead of HTML labels. Their
  // hidden glyphs must not expose the real letter even without SVG filter support.
  const sequence='sequenceDiagram\\n Alice->>Bob: ((c1::Ich lerne Deutsch))\\n Bob-->>Alice: ((c2::Ich lerne Deutsch))'.replaceAll("\\n","\n");
  html=diagramCard(14,sequence);
  await page.goto(base);
  await openDiagram(page.locator("#cloze .mermaid svg"));
  assert.equal(await maskedDiagramLetters(),Array.from("erneeutsch").sort().join(""));
  assert.ok(await page.locator("#cloze .mermaid tspan.blurred-rest").count()>0);
  assert.ok(await page.locator("#cloze .mermaid tspan.blurred-rest").evaluateAll(nodes=>nodes.every(node=>node.textContent==="\u2022"&&node.dataset.langclozeCharacter)));
  await page.getByRole("button",{name:"Show hint",exact:true}).click();
  assert.equal(await maskedDiagramLetters(),Array.from("rneutsch").sort().join(""));

  // The actual label, not the HTML markup or diagram commands, determines
  // word counts. Multiline aliases preserve boundaries on both label types.
  const multilineFlow='flowchart TD\\n A["INSTARTc1::Ich <b>lerne</b><br/><i>Deutsch</i> gern::INEND"] --> B["Plain"]'.replaceAll("\\n","\n");
  const multilineSequence='sequenceDiagram\\n Alice->>Bob: INSTARTc1::Ich lerne<br/>Deutsch::INEND'.replaceAll("\\n","\n");
  for (const [source,hidden] of [[multilineFlow,"erneeutschern"],[multilineSequence,"erneeutsch"]]) {
    html=diagramCard(14,source);
    await page.goto(base);
    await openDiagram(page.locator("#cloze .mermaid svg"));
    assert.equal(await maskedDiagramLetters(),Array.from(hidden).sort().join(""));
    if(source===multilineFlow) assert.equal(await page.locator("#cloze .mermaid i").count(),1);
  }
  // On the back all answer labels are visible and current-vs-other ownership remains.
  for(const source of [diagram,sequence]){
    html=diagramCard(32,source,"back");
    await page.goto(base);
    await openDiagram(page.locator("#cloze .mermaid svg"));
    assert.equal(await diagramMasks().count(),0);
    assert.match(await page.locator("#cloze .mermaid svg").textContent(),/Ich lerne Deutsch/);
    assert.ok(await page.locator("#cloze .mermaid .current-cloze").count()>0);
    assert.ok(await page.locator("#cloze .mermaid .cloze-anything-other").count()>0);
  }
  // Explanations outside the changed Q/A cloze root keep the inherited
  // Mermaid behavior rather than requiring the new adaptive owner.
  html=diagramCard(32,diagram,"back").replace("Extra explanation",'<pre><code class="language-mermaid">'+escapeHtml('flowchart TD\\n X["((c1::Explanation label))"] --> Y["Plain"]'.replaceAll("\\n","\n"))+'</code></pre>');
  await page.goto(base);
  await openDiagram(page.locator("#back .mermaid svg").nth(1));
  assert.equal(await page.locator("#back .mermaid svg").count(),2);
  assert.match(await page.locator("#back .mermaid svg").nth(1).textContent(),/Explanation label/);
  // Simulate a Mermaid runtime that strips occurrence identity. Do not publish
  // an unmasked diagram, and do not render the raw source on the question.
  const missingMarker='<script>globalThis.mermaid={initialize(){},async render(){return {svg:"<svg xmlns=\\\"http://www.w3.org/2000/svg\\\"><text>Ich lerne Deutsch</text></svg>"}}};</script>';
  html=missingMarker+diagramCard(32,diagram);
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector(".langcloze-diagram-status")?.textContent.includes("could not"));
  assert.equal(await page.locator("#cloze .mermaid svg").count(),0);
  assert.ok(await page.locator("#cloze pre").isHidden());
  assert.equal(await page.locator(".langcloze-mermaid-staging").count(),0);
  // Start/end marker boundaries can cross inline elements and preserve their identity.
  await mobile(1,14,"I<b>ch</b> und auf<b>heben</b> <i>gern</i>");
  assert.equal(await actual(),"ufhebenern");
  assert.equal(await page.locator("#cloze b").first().innerText(),"ch");
  const b = page.locator("#cloze b").last();
  assert.equal(await b.locator(".blurred-rest").count(),5);
  await page.locator("#cloze b").last().evaluate(node=>window.retainedBold=node);
  await page.locator("[data-langcloze-hint]").click();
  assert.equal(await actual(),"fhebenrn");
  assert.ok(await b.evaluate(node=>node===window.retainedBold));
  const previous = await blurred().count();
  await blurred().first().click();
  assert.equal(await blurred().count(),previous-1);
  await page.locator("[data-langcloze-hint]").dispatchEvent("keydown",{key:"8",code:"Digit8"});
  await page.waitForFunction(count=>document.querySelectorAll("#cloze .blurred-rest").length<count,previous-1);
  while (await page.locator("[data-langcloze-hint]").isEnabled()) {
    await page.locator("[data-langcloze-hint]").click();
  }
  assert.equal(await blurred().count(),0);

  for(let n=1;n<=5;n++) {
    await mobile(n,31,"Ich <b>lerne</b> <i>Deutsch</i>");
    assert.equal(await actual(),"lerneDeutsch");
    html=card(n,"Ich <b>lerne</b> <i>Deutsch</i>","back");
    await page.goto(base);
    await page.locator("[data-langcloze-back][data-langcloze-ready]").waitFor({state:"visible"});
    assert.equal(await blurred().count(),0);
    assert.equal(await page.locator("#cloze b").innerText(),"lerne");
    assert.equal(await page.locator("#cloze i").innerText(),"Deutsch");
    assert.match(await page.locator("#cloze .current-cloze").allTextContents().then(x=>x.join("")),/Ich lerne Deutsch/);
    assert.equal(await page.locator("#cloze input").count(),0);
    assert.equal(await page.locator("[data-langcloze-hint]").count(),0);
    assert.match(await page.locator("#back").innerText(),/Extra explanation/);
  }
  for(const [failure,type] of [["changed",2],["error",2],["slow",2],["",0],["",3]]) {
    await mobile(1,99,"Ich lerne Deutsch",failure,type);
    assert.equal(await stage(),"limited");
    assert.equal(await actual(),"Deutsch");
  }
  await mobile(1,32,"Ich lerne [(lɛʁnə)] Deutsch");
  assert.equal(await actual(),"lerneDeutsch");
  assert.doesNotMatch(await page.locator("#cloze").innerText(),/lɛʁnə/);
  // Marker aliases and formatting spanning the cloze delimiters themselves.
  html=card(1,"unused").replace("((c1::unused))","<b>((c1::auf</b><i>heben))</i>");
  html="<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:14}}};</script>"+html;
  await page.goto(base);await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
  assert.equal(await actual(),"ufheben");
  assert.equal(await page.locator("#cloze b").innerText(),"auf");
  assert.equal(await page.locator("#cloze i").innerText(),"heben");
  assert.doesNotMatch(await page.locator("#cloze").innerText(),/\(\(c1::|\)\)/);

  // All existing marker aliases retain identical masking semantics.
  for (const marker of ["|(c1::Ich lerne Deutsch|)", "INSTARTc1::Ich lerne Deutsch::INEND", "INSTARTc1::Ich lerne DeutschINEND"]) {
    html=card(1,"unused").replace("((c1::unused))",marker);
    html="<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:32}}};</script>"+html;
    await page.goto(base);
    await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
    assert.equal(await actual(),"lerneDeutsch");
  }
  // The actual lifecycle: no visible raw answer while a media request is pending.
  holdAsset=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base,{waitUntil:"domcontentloaded"});
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
  holdAsset=false;
  // Incomplete sync must never expose a raw front, but the full answer is recoverable.
  missingModule=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base);
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  html=card(1,"Ich lerne Deutsch","back");
  await page.goto(base);
  await page.locator("[data-langcloze-back][data-langcloze-ready=fallback]").waitFor({state:"visible"});
  assert.match(await page.locator("#cloze").innerText(),/Ich lerne Deutsch/);
  missingModule=false;
  missingReview=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base);
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  html=card(1,"Ich lerne Deutsch","back");
  await page.goto(base);
  await page.locator("[data-langcloze-back][data-langcloze-ready=fallback]").waitFor({state:"visible"});
  assert.match(await page.locator("#cloze").innerText(),/Ich lerne Deutsch/);
  missingReview=false;
  missingCss=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-status]")?.textContent.includes("Langcloze could not load"));
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  html=diagramCard(32,diagram);
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-status]")?.textContent.includes("Langcloze could not load"));
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  missingCss=false;
  // A stale but working legacy stylesheet is safe during sync. A partial
  // dot stylesheet without visible dots must instead stay in the error state.
  legacyCss=true;
  await mobile(1,32,"Ich lerne Deutsch");
  assert.equal(await actual(),"lerneDeutsch");
  assert.equal(await blurred().first().evaluate(el=>getComputedStyle(el).filter),"blur(8px)");
  legacyCss=false;
  // Reverse sync order: the default CSS contract remains the same as the
  // previous renderer's filter check; dot styling requires explicit opt-in.
  await mobile(1,32,"Ich lerne Deutsch");
  await page.locator("[data-langcloze-front]").evaluate(el=>el.removeAttribute("data-langcloze-mask"));
  await page.waitForFunction(()=>[...document.querySelectorAll("#cloze span.blurred-rest")].every(el=>
    getComputedStyle(el).filter === "blur(8px)" && getComputedStyle(el,"::after").content === "none"));
  if (previousRenderer) {
    // Local integration verification with the exact installed previous JS.
    legacyRenderer=true;
    for (const days of [13,14,32]) {
      await mobile(1,days,"Ich lerne Deutsch");
      assert.ok(await blurred().count());
      assert.equal(await page.locator("[data-langcloze-front]").getAttribute("data-langcloze-mask"),null);
      assert.ok(await blurred().evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).filter==="blur(8px)")));
      const count=await blurred().count();
      await page.locator("[data-langcloze-hint]").click();
      assert.ok(await blurred().count()<count);
    }
    for (const source of [diagram,'sequenceDiagram\n Alice->>Bob: ((c1::Ich lerne Deutsch))']) {
      html=diagramCard(32,source);
      await page.goto(base);
      await openDiagram(page.locator("#cloze .mermaid svg"));
      assert.ok(await page.locator("#cloze .mermaid .blurred-rest").evaluateAll(nodes=>
        nodes.length>0 && nodes.every(el=>getComputedStyle(el).filter===(el.namespaceURI==="http://www.w3.org/2000/svg"?"blur(1.5px)":"blur(8px)"))));
    }
    legacyRenderer=false;
  }
  // High contrast should keep the actual answer glyphs transparent and
  // paint a foreground-colored dot, including when toggled during review.
  for (const colorScheme of ["light","dark"]) {
    await page.emulateMedia({forcedColors:"active",colorScheme});
    for (const days of [13,14,32]) {
      await mobile(1,days,"Ich lerne <b>Deutsch</b>");
      assert.ok(await blurred().count());
      assert.ok(await blurred().evaluateAll(nodes=>nodes.every(el=>{
        const style=getComputedStyle(el), dot=getComputedStyle(el,"::after");
        return style.filter==="none" && style.forcedColorAdjust==="none" &&
          style.color==="rgba(0, 0, 0, 0)" && style.webkitTextFillColor==="rgba(0, 0, 0, 0)" &&
          dot.backgroundColor===getComputedStyle(document.body).color &&
          parseFloat(dot.width)>0;
      })));
      const count=await blurred().count();
      await page.locator("[data-langcloze-hint]").click();
      assert.ok(await blurred().count()<count);
      await page.emulateMedia({forcedColors:"none",colorScheme});
      assert.ok(await blurred().evaluateAll(nodes=>nodes.every(el=>
        getComputedStyle(el,"::after").backgroundColor==="rgb(169, 173, 181)")));
      await page.emulateMedia({forcedColors:"active",colorScheme});
    }
    for (const source of [diagram,'sequenceDiagram\n Alice->>Bob: ((c1::Ich lerne Deutsch))']) {
      html=diagramCard(32,source);
      await page.goto(base);
      await openDiagram(page.locator("#cloze .mermaid svg"));
      assert.ok(await page.locator("#cloze .mermaid .blurred-rest").evaluateAll(nodes=>
        nodes.length>0 && nodes.every(el=>{
          const style=getComputedStyle(el);
          return style.filter==="none" && (el.namespaceURI==="http://www.w3.org/2000/svg"
            ? el.textContent==="\u2022" && style.fill!=="rgba(0, 0, 0, 0)"
            : style.webkitTextFillColor==="rgba(0, 0, 0, 0)" &&
              getComputedStyle(el,"::after").backgroundColor===getComputedStyle(document.body).color);
        })));
    }
  }
  await page.emulateMedia({forcedColors:"none",colorScheme:"light"});
  incompleteDotsCss=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-status]")?.textContent.includes("Langcloze could not load"));
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  incompleteDotsCss=false;
  // Desktop uses the same already-installed scheduling hook and exact question stamp.
  const desktop=await browser.newContext();
  await desktop.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await desktop.route(base+"/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><body><main id='host'></main><script>window.anki={mutateNextCardStates(key,change){return change({current:{normal:{review:{scheduledDays:key}}}})}};window._showQuestion=html=>{const host=document.getElementById('host');host.innerHTML=html;for(const old of host.querySelectorAll('script')){const fresh=document.createElement('script');for(const attr of old.attributes)fresh.setAttribute(attr.name,attr.value);fresh.textContent=old.textContent;old.replaceWith(fresh)}};</script>"});
    if(path==="/_langclozeFrequencyDe.js")return route.fulfill({status:404});
    if(path==="/scheduler.js")return route.fulfill({contentType:"text/javascript",body:"export function install(states){"+scheduler+"}"});
    if(!assets.has(path))return route.fulfill({status:404});
    return route.fulfill({contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(path))});
  });
  const desk=await desktop.newPage();
  desk.on("pageerror",e=>errors.push(String(e)));
  await desk.goto(base);
  await desk.evaluate(async()=>{const {install}=await import("/scheduler.js");install({current:{normal:{review:{scheduledDays:0}}}})});
  // The actual reviewer keeps its document across questions: simulate WORD's
  // earlier captured key 8 and legacy ClozeAnything's key L before the new profile.
  const oldFront=await read("note_types/TF/TF_reversed_clozeanything1_01_front.html");
  await desk.evaluate(html=>_showQuestion(html),substitute(oldFront,{Card:"TF_reversed_clozeanything1",reversed:"1",Q:"Old",A:"((c1::old answer))"}));
  await desk.locator("#cloze[data-cloze-anything-initialized]").waitFor();
  await desk.evaluate(async()=>{
    const {initHintReveal}=await import("/_gv_hintReveal.js");
    const e=document.createElement("div");e.id="prior-word";e.textContent="Deutsch";document.getElementById("host").append(e);
    await initHintReveal({content:"#prior-word",mode:"progressive",keyboardKey:"8",excludeWords:[]});
  });
  for(const d of [13,14,30,31,32]){
    await desk.evaluate(({days,html})=>{anki.mutateNextCardStates(days,()=>{});_showQuestion(html);},{days:d,html:card(1,"Ich lerne Deutsch")});
    await desk.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
    assert.equal(await desk.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),d<14?"limited":d<=30?"initial":"full");
    assert.equal(await desk.locator("#cloze[data-cloze-anything-initialized]").count(),0);
    const oldKeyConsumed=await desk.evaluate(()=>!document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"l",bubbles:true,cancelable:true})));
    assert.equal(oldKeyConsumed,false);
    const before=await desk.locator("#cloze .blurred-rest").count();
    await desk.locator("[data-langcloze-hint]").dispatchEvent("keydown",{key:"8",code:"Digit8"});
    await desk.waitForFunction(count=>document.querySelectorAll("#cloze .blurred-rest").length<count,before);
  }
  // Native-like warm reviewer: the first missing-bridge lookup can time
  // out, but subsequent cards must not pay that timeout again.
  const startup=await desktop.newPage();
  startup.on("pageerror",e=>errors.push(String(e)));
  await startup.goto(base);
  await startup.evaluate(()=>{
    let timers=0, rankTimers=0;
    const original=window.setTimeout.bind(window);
    window.setTimeout=(callback,delay,...args)=>{
      // Distinguish the interval bridge from the separate rank-media
      // deadline; both have the same maximum wait in this revision.
      if(delay===850) {
        const owner=new Error().stack || "";
        if(owner.includes("/_adaptiveReview.js")) timers++;
        if(owner.includes("/_langclozeRotation.js")) rankTimers++;
      }
      return original(callback,delay,...args);
    };
    window.lookupTimers=()=>timers;
    window.rankTimers=()=>rankTimers;
    window.mountMeasured=html=>{
      const start=performance.now();window.measurement={};
      _showQuestion(html);
      const root=document.querySelector("[data-langcloze-front]");
      const observe=()=>{
        if(!root.isConnected) {observer.disconnect();return}
        if(!root.hidden&&window.measurement.visible===undefined) window.measurement.visible=performance.now()-start;
        if(root.dataset.langclozeReady&&window.measurement.ready===undefined){
          window.measurement.ready=performance.now()-start;observer.disconnect();
        }
      };
      const observer=new MutationObserver(observe);
      observer.observe(root,{attributes:true});observe();
    };
  });
  const startCard=(html)=>startup.evaluate(value=>mountMeasured(value),html);
  const ready=()=>startup.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
  const hiddenLetters=()=>startup.locator("#cloze .blurred-rest").allTextContents().then(x=>x.join(""));
  await startCard(card(1,"Ich lerne Deutsch"));
  await ready();
  assert.equal(await hiddenLetters(),"Deutsch");
  assert.equal(await startup.evaluate(()=>lookupTimers()),1);
  assert.equal(await startup.evaluate(()=>rankTimers()),1);
  const firstTiming=await startup.evaluate(()=>measurement);
  assert.ok(firstTiming.visible<=firstTiming.ready);
  await startCard(card(1,"Ich lerne Deutsch"));
  await ready();
  assert.equal(await hiddenLetters(),"lerne","next review rotates the concealed word");
  assert.equal(await startup.evaluate(()=>lookupTimers()),1,"no second absent-bridge timeout");
  assert.equal(await startup.evaluate(()=>rankTimers()),1,"no second rank-media timeout");
  const warmTiming=await startup.evaluate(()=>measurement);
  console.log("Langcloze missing-hook timings (visible/settled ms)",firstTiming,warmTiming);

  // A true late bridge invalidates the absent-bridge observation. Keep a
  // fully concealed prompt visible while its actual interval remains pending.
  await startup.evaluate(()=>{
    window.gvAdaptiveWordDesktopPending={};
    setTimeout(()=>{
      window.gvAdaptiveWordDesktop={read:()=>new Promise(resolve=>{window.releaseInterval=resolve})};
      delete window.gvAdaptiveWordDesktopPending;
    },60);
  });
  await startCard(card(1,"Ich <b>lerne</b> <i>Deutsch</i>)) und ((c1::Wir lesen Bücher"));
  await startup.locator("[data-langcloze-front][data-langcloze-visible]").waitFor({state:"visible"});
  await startup.waitForFunction(()=>typeof window.releaseInterval==="function");
  assert.equal(await startup.locator("[data-langcloze-front][data-langcloze-ready]").count(),0);
  assert.equal(await hiddenLetters(),"lerneDeutschlesenBücher");
  assert.ok(await startup.locator("[data-langcloze-hint]").isDisabled());
  await startup.locator("#cloze b").evaluate(node=>window.retainedPendingBold=node);
  await startup.evaluate(()=>releaseInterval(2));
  await ready();
  assert.equal(await hiddenLetters(),"DeutschBücher","settle one selected word per occurrence");
  assert.ok(await startup.locator("#cloze b").evaluate(node=>node===window.retainedPendingBold));
  assert.ok(await startup.locator("[data-langcloze-hint]").isEnabled());

  // If the next keyboard owner is registered while the prior prompt is
  // still mounted and preparing, the prior interval must not steal it back.
  await startup.evaluate(()=>{
    window.releaseInterval=null;
    window.gvAdaptiveWordDesktop={read:()=>new Promise(resolve=>{window.releaseInterval=resolve})};
  });
  await startCard(card(1,"Ich lerne Deutsch"));
  await startup.locator("[data-langcloze-front][data-langcloze-visible]").waitFor({state:"visible"});
  await startup.evaluate(async()=>{
    const {bindHintRevealShortcut}=await import("/_gv_hintReveal.js");
    window.nextOwnerCalls=0;
    window.disposeNextOwner=bindHintRevealShortcut(()=>window.nextOwnerCalls++,"8",()=>true);
    releaseInterval(2);
  });
  await ready();
  await startup.locator("[data-langcloze-hint]").dispatchEvent("keydown",{key:"8",code:"Digit8"});
  await startup.waitForFunction(()=>window.nextOwnerCalls===1);
  assert.equal(await hiddenLetters(),"Deutsch");
  await startup.evaluate(()=>disposeNextOwner());

  // A diagram may render while the interval is pending, but it must start
  // fully concealed and settle without creating a new SVG or exposing text.
  await startup.evaluate(()=>{
    window.releaseInterval=null;
    window.gvAdaptiveWordDesktop={read:()=>new Promise(resolve=>{window.releaseInterval=resolve})};
    window.mermaid={initialize(){},async render(_id,source){
      const marker=source.match(/\u2060[\u2061\u2062]+\u2060/)?.[0];
      return {svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 80"><foreignObject width="300" height="80"><div xmlns="http://www.w3.org/1999/xhtml">'+marker+'Ich lerne Deutsch'+marker+'</div></foreignObject></svg>'}
    }};
  });
  await startCard(card(1,"unused").replace("((c1::unused))",'<pre><code class="language-mermaid">flowchart TD\n A["((c1::Ich lerne Deutsch))"]</code></pre>'));
  const earlySvg=startup.locator("#cloze .mermaid svg");
  await earlySvg.waitFor({state:"visible"});
  assert.equal(await startup.locator("[data-langcloze-front][data-langcloze-ready]").count(),0);
  assert.equal(await hiddenLetters(),"lerneDeutsch");
  await earlySvg.evaluate(node=>window.retainedPendingSvg=node);
  await startup.evaluate(()=>releaseInterval(14));
  await ready();
  assert.equal(await hiddenLetters(),"erneeutsch");
  assert.ok(await earlySvg.evaluate(node=>node===window.retainedPendingSvg));

  // Custom thresholds change only the concealment, never the review interval.
  const custom=card(1,"Ich lerne Deutsch").replace('data-langcloze-first-character-from-days="14"','data-langcloze-first-character-from-days="7"').replace('data-langcloze-full-from-days="31"','data-langcloze-full-from-days="21"');
  for(const [d,stage,letters] of [[6,"limited","lerne"],[7,"initial","erneeutsch"],[20,"initial","erneeutsch"],[21,"full","lerneDeutsch"]]){
    await startup.evaluate(value=>{window.gvAdaptiveWordDesktop={read:()=>Promise.resolve(value)}},d);
    await startCard(custom);await ready();
    assert.equal(await startup.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),stage);
    assert.equal(await hiddenLetters(),letters);
  }
  await startup.evaluate(()=>{window.gvAdaptiveWordDesktop={read:()=>Promise.resolve(14)}});
  await startCard(custom.replace('data-langcloze-first-character-from-days="7"','data-langcloze-first-character-from-days="25"'));
  await ready();
  assert.equal(await startup.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),"initial","invalid thresholds use the current defaults");
  await startup.evaluate(()=>{window.gvAdaptiveWordDesktop={read:()=>Promise.resolve(31)}});
  const defaultFront=card(1,"Ich lerne Deutsch");
  for (const front of [defaultFront.replace('data-langcloze-first-character-from-days="14" data-langcloze-full-from-days="31"',''),
      defaultFront.replace('data-langcloze-full-from-days="31"','data-langcloze-full-from-days="13"'),
      defaultFront.replace(' data-langcloze-threshold-version="2"','').replace('data-langcloze-full-from-days="31"','data-langcloze-full-from-days="32"')]) {
    await startCard(front);await ready();
    assert.equal(await startup.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),"full");
    assert.equal(await hiddenLetters(),"lerneDeutsch");
  }
  await startCard(defaultFront.replace('data-langcloze-full-from-days="31"','data-langcloze-full-from-days="32"'));
  await ready();
  assert.equal(await startup.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),"initial","stamped custom 14/32 remains a choice");
  assert.equal(await hiddenLetters(),"erneeutsch");
  await startup.close();
  assert.deepEqual(errors,[]);
  await desktop.close();
  await context.close();
  console.log("Langcloze runtime: five reversed templates, schedule boundaries, rich text, real Mermaid labels/edges/sequence diagrams, exclusion counts, fallback safety, hints and question tickets passed.");
} finally {
  await browser.close();
}
