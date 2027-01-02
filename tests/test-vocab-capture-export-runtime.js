import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const read = file => fs.readFile(new URL(`../${file}`, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({...config.sharedScripts,...config.sharedStyles,...config.sharedData,...config.packages.gv.styles}).map(([file,name]) => [`/${name}`,file]));
const dir = "note_types/german_vocab";
const backs = (await fs.readdir(new URL(`../${dir}/`, import.meta.url))).filter(name => name.endsWith("_02_back.html") && name !== "german_vocab_speaking_02_back.html");
assert.equal(backs.length,9);
for (const name of backs) {
  const html = await read(`${dir}/${name}`);
  assert.match(html,/class="gv-tag-float linkRender"/);
  assert.match(html,/boldMatchingContext\(data\)/,`${name} calls the deployed shared reviewer decorator`);
}
const front = execFileSync(process.env.PYTHON || "python",["tools/setup_note_types.py","vocab_german_v3","--print-front","WORD"],{encoding:"utf8"});
const back = await read(`${dir}/german_vocab_card_1_02_back.html`);
function render(template,fields) {
  const section=/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while(template.includes("{{/")) {const next=template.replace(section,(_,mode,name,body)=>((mode==="#")===Boolean(fields[name]))?body:"");assert.notEqual(next,template);template=next;}
  return template.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g,(_,name)=>fields[name]??"");
}
const sentence="Obwohl ich anfangs Zweifel hatte, stellte sich die Entscheidung im Nachhinein als richtig heraus.";
const emphasized=sentence.replace("Zweifel hatte",'<b data-vocab-capture="1">Zweifel hatte</b>');
const owner="vocab_capture::b48d8da6-3c52-464a-8565-e5829b91825c";
const fields={word:"Zweifel haben",meaning:"to have doubts",de_1:emphasized,en_1:"Although I had doubts at first, the decision turned out to be right in hindsight.",Tags:`mobile-mining ${owner}`};
const browser=await chromium.launch();
const origin="https://vocab-capture.test";
try {
  for(const [width,night] of [[360,true],[412,false],[1000,true]]) {
    const context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
    const page=await context.newPage();
    let html;
    await page.route(origin+"/**",async route=>{
      const path=new URL(route.request().url()).pathname;
      if(assets.has(path))return route.fulfill({contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(path))});
      if(path==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:`<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1"><body class="card ${night?"nightMode":""}">${html}</body>`});
      return route.fulfill({status:404,body:""});
    });
    async function show(template,values) {html=render(template,values);await page.goto(origin);await page.waitForFunction(()=>document.querySelector('.hide_context[data-processed-bold]'));}
    for(const template of [front,back]) {
      await show(template,fields);
      const highlight=page.locator('.hide_context b[data-vocab-capture="1"]').first();
      assert.equal(await highlight.textContent(),"Zweifel hatte");
      assert.equal(await highlight.evaluate(el=>getComputedStyle(el).fontWeight),"700");
      assert.equal(await highlight.evaluate(el=>getComputedStyle(el).color),"rgb(0, 153, 255)");
      assert.equal(await highlight.evaluate(el=>el.closest('.hide_context').textContent.trim()),sentence);
    }
    const tag=page.locator('.gv-tag-float');assert.equal(await tag.innerText(),"mobile-mining");
    const heading=await page.locator('.gv-word-header').boundingBox(),tagBox=await tag.boundingBox();assert.ok(tagBox.y>=heading.y+heading.height,"tag cannot overlap title");
    await show(back,{...fields,Tags:owner});assert.equal(await tag.isVisible(),false,"owner-only tag badge hidden");
    await show(back,{...fields,Tags:`${owner} ${"long-unbroken-tag-".repeat(16)} normal`});const bounds=await tag.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width,"long visible tags fit viewport");
    assert.equal(await tag.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,"long visible tag wraps instead of overflowing");
    await show(back,{...fields,word:"Zweifel",de_1:'<b data-vocab-capture="1">Zweifel</b> hatte er, aber Zweifel verschwanden.'});
    assert.equal(await page.locator('.hide_context b').count(),1,"verified occurrence is authoritative; fallback does not bold unrelated repetition");
    for(const template of [front,back]) {
      const prefix="Zweifel hatte er, doch ";
      const suffix=" blieben. &amp; &lt;script&gt; &quot;Text&quot;.";
      const manual=text=>`<span data-vocab-capture-emphasis="manual">${text}</span>`;
      const expected="Zweifel hatte er, doch Zweifel blieben. & <script> \"Text\".";
      for(const [html,expectedBold] of [
        [manual(prefix+'<b data-vocab-capture="1">Zweifel</b>'+suffix),["Zweifel"]],
        [manual(prefix+"Zweifel"+suffix),[]],
      ]) {
        await show(template,{...fields,word:"Zweifel",de_1:html});
        const example=page.locator('.hide_context').filter({has:page.locator('[data-vocab-capture-emphasis="manual"]')});
        assert.equal(await example.textContent().then(text=>text.trim()),expected);
        assert.deepEqual(await example.locator('b').allTextContents(),expectedBold,"manual emphasis (including none) is authoritative");
        if(expectedBold.length) {
          assert.equal(await example.locator('b').evaluate(el=>el.previousSibling.textContent),prefix,"only the second occurrence is bold");
        }
        assert.equal(await example.locator('script').count(),0,"escaped text is not executable markup");
        await page.evaluate(async()=>{
          const {boldMatchingContext}=await import("/_contextHighlighter.js");
          boldMatchingContext({word:"Zweifel"});
          boldMatchingContext({word:"Zweifel"});
        });
        assert.deepEqual(await example.locator('b').allTextContents(),expectedBold,"repeated decoration cannot change manual emphasis");
        assert.equal(await example.textContent().then(text=>text.trim()),expected);
      }
      for(const de_1 of [
        "Zweifel hatte er, doch Zweifel blieben.",
        '<span data-vocab-capture-emphasis="automatic">Zweifel hatte er, doch Zweifel blieben.</span>',
      ]) {
        await show(template,{...fields,word:"Zweifel",de_1});
        assert.deepEqual(await page.locator('.hide_context b').allTextContents(),["Zweifel","Zweifel"],"legacy text and non-manual markers still use literal fallback");
      }
    }
    await context.close();
  }
}finally{await browser.close();}
console.log(`Vocabulary Capture export renderer passed: ${backs.length} backs, actual WORD front/back, mobile and desktop, both themes`);

