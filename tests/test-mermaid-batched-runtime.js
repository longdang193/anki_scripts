import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

const read=file=>fs.readFile(new URL("../"+file,import.meta.url),"utf8");
const config=JSON.parse(await read("tools/deploy-config.json"));
const model=JSON.parse(await read("tools/note-type-config.json")).note_types.tf_obsidian_v2;
const assets=new Map(Object.entries({
  ...config.sharedScripts,...config.sharedStyles,...config.sharedData,
  ...Object.assign({},...Object.values(config.packages).map(p=>({...p.scripts,...p.styles})))
}).map(([file,media])=>["/"+media,file]));
const media=new Map(await Promise.all([...assets].map(async([url,file])=>[url,await read(file)])));
const baseline=process.env.MERMAID_BATCH_BASELINE;
if (baseline) media.set("/_mermaidRenderer_v2.js",execFileSync("git",["show",baseline+":src/mermaidRenderer.js"],{encoding:"utf8"}));
const front=execFileSync(process.env.PYTHON||"python",["tools/setup_note_types.py","tf_obsidian_v2","--print-front","TF_reversed_clozeanything1"],{encoding:"utf8"});
const back=await read("note_types/TF/TF_reversed_clozeanything1_02_back.html");
const style=await read("note_types/TF/"+model.styling_file);

function substitute(source,fields) {
  const conditional=/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*?){{\/\2}}/g;
  while(source.includes("{{/")){
    const next=source.replace(conditional,(_,mode,k,body)=>((mode==="#")===Boolean(fields[k]))?body:"");
    assert.notEqual(next,source);source=next;
  }
  return source.replace(/{{(?:edit:|text:)?(\w+)}}/g,(_,k)=>fields[k]??"");
}

const count=Number(process.env.MERMAID_BATCH_NODES||12);
const lines=Array.from({length:count},(_,i)=>
  " N"+i+'["INSTARTc1::Alpha'+i+'::INEND and INSTARTc1::Beta'+i+'::INEND / INSTARTc2::Other'+i+'::INEND"]'
).join("\n");
const fields={
  Card:"TF_reversed_clozeanything1",reversed:"1",nodeid:"1234567890123",Q:"Dense diagram test",
  A:'<pre><code class="language-mermaid">flowchart TD\n'+lines+'</code></pre>',E:"Explanation"
};
const base="https://mermaid-batch.test";
const browser=await chromium.launch();
const all=[];
try {
  for (const [label,opts] of [
    ["desktop",{viewport:{width:1280,height:800}}],
    ["mobile",devices["Pixel 7"]]
  ]) {
    const samples=[];
    for (let trial=0;trial<(process.env.MERMAID_BATCH_PROFILE?3:1);trial++) {
      const context=await browser.newContext(opts);
      await context.addInitScript(()=>{
        window.measure={walks:0,visited:0,replacements:0,fitWrites:0,layoutReads:0,layoutMs:0};
        const walker=document.createTreeWalker.bind(document);
        document.createTreeWalker=function(root,...args){
          const result=walker(root,...args);
          if(root?.classList?.contains("mermaid")){
            measure.walks++;
            if(measure.start===undefined)measure.start=performance.now();
            const next=result.nextNode.bind(result);
            result.nextNode=function(){const value=next();if(value)measure.visited++;return value;};
          }
          return result;
        };
        const publish=Element.prototype.replaceWith;
        Element.prototype.replaceWith=function(...nodes){
          if(this.localName==="pre" && nodes[0]?.classList?.contains("mermaid") && measure.start!==undefined){
            measure.maskMs=performance.now()-measure.start;
          }
          return publish.apply(this,nodes);
        };
        const replace=Node.prototype.replaceChild;
        Node.prototype.replaceChild=function(fragment,node){
          if(node?.nodeType===3 && this.closest?.(".mermaid"))measure.replacements++;
          return replace.call(this,fragment,node);
        };
        const set=Element.prototype.setAttribute;
        Element.prototype.setAttribute=function(name,value){
          if(name==="width" && this.localName==="foreignObject" && this.isConnected && this.closest(".mermaid"))measure.fitWrites++;
          return set.call(this,name,value);
        };
        const rect=Element.prototype.getBoundingClientRect;
        Element.prototype.getBoundingClientRect=function(){
          if(this.isConnected && this.closest?.(".mermaid")){
            measure.layoutReads++;
            const start=performance.now();
            const result=rect.call(this);
            measure.layoutMs+=performance.now()-start;
            return result;
          }
          return rect.call(this);
        };
      });
      let html=substitute(front,fields);
      await context.route(base+"/**",async route=>{
        const url=new URL(route.request().url()).pathname;
        if(url==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+style+'</style><body class="card nightMode">'+html});
        if(!media.has(url))return route.fulfill({status:404});
        return route.fulfill({contentType:url.endsWith(".js")?"text/javascript":url.endsWith(".css")?"text/css":"text/plain",body:media.get(url)});
      });
      const page=await context.newPage();
      const errors=[];page.on("pageerror",error=>errors.push(String(error)));
      await page.goto(base);
      await page.waitForFunction(n=>document.querySelectorAll(".mermaid .cloze-anything-input").length===n,count*2);
      await page.evaluate(()=>globalThis.__ankiMermaidRendererState.promise);
      // Measure render completion before opening the mobile viewer.
      const renderElapsed = await page.evaluate(()=>performance.now()-measure.start);
      const openViewer = page.locator(".anki-mermaid-viewer > button");
      if (await openViewer.count()) await openViewer.click();
      const frontResult=await page.evaluate(elapsed=>{
        const inputs=[...document.querySelectorAll(".mermaid .cloze-anything-input")];
        const metrics={...measure,elapsed};
        return {metrics,indices:inputs.map(e=>Number(e.dataset.clozeInputIndex)),
          geometry:inputs.map(e=>{
            const r=e.getBoundingClientRect(),box=e.closest("foreignObject").getBoundingClientRect();
            return r.width>0&&r.height>0&&r.right<=box.right+1&&r.bottom<=box.bottom+1;
          }),
          labels:[...document.querySelectorAll(".mermaid .nodeLabel")].map(e=>e.textContent),
        };
      },renderElapsed);
      assert.equal(new Set(frontResult.indices).size,count*2);
      assert.ok(frontResult.geometry.every(Boolean),"each typed input stays visible inside its shared label");
      assert.ok(frontResult.labels.every(text=>!/(?:Alpha|Beta|ANKI_CLOZE_)/.test(text)),"front must not expose concealed text or synthetic tokens");
      assert.equal(frontResult.labels.filter(text=>text.includes("Other")).length,count);
      if(!baseline){
        assert.equal(frontResult.metrics.walks,1,"map all exact occurrences in one SVG traversal");
        assert.equal(frontResult.metrics.fitWrites,count,"fit each label once, not once per input");
      }
      // Verify native cloze input identity and grading bookkeeping survive
      // batching by filling two controls in the actual TF front and showing
      // the actual back (same storage origin).
      await page.locator('.mermaid input[data-cloze-input-index="0"]').fill("Alpha0");
      await page.locator('.mermaid input[data-cloze-input-index="1"]').fill("wrong");
      html=substitute(back,fields);
      await page.goto(base);
      await page.waitForFunction(n=>document.querySelectorAll(".mermaid .anki-mermaid-cloze-text").length===n,count*2);
      await page.evaluate(()=>globalThis.__ankiMermaidRendererState.promise);
      const backResult=await page.evaluate(()=>{
        const elapsed=performance.now()-measure.start;
        const metrics={...measure,elapsed};
        return {metrics,
          current:[...document.querySelectorAll(".mermaid .anki-mermaid-cloze-text")].map(e=>e.textContent).sort(),
          other:[...document.querySelectorAll(".mermaid .cloze-anything-other")].map(e=>e.textContent).sort(),
          graded:[...document.querySelectorAll(".mermaid .cloze-anything-input-answer")].map(e=>[Number(e.dataset.clozeInputIndex),e.textContent,e.className.baseVal??e.className]),
        };
      });
      assert.equal(backResult.current.length,count*2);
      assert.equal(backResult.other.length,count);
      assert.ok(backResult.current.includes("Alpha0")&&backResult.current.includes("Beta0"));
      assert.ok(backResult.other.includes("Other0"));
      const right=backResult.graded.find(row=>row[0]===0),wrong=backResult.graded.find(row=>row[0]===1);
      assert.ok(right?.[1]==="✓ Alpha0"&&right[2].includes("--correct"),JSON.stringify(backResult.graded));
      assert.ok(wrong?.[1]==="wrong"&&wrong[2].includes("--incorrect"),JSON.stringify(backResult.graded));
      if(!baseline)assert.equal(backResult.metrics.walks,1,"back occurrences and graded answers share one traversal");
      assert.deepEqual(errors,[]);
      const semanticHash=createHash("sha256").update(JSON.stringify({
        indices:frontResult.indices,labels:frontResult.labels,
        current:backResult.current,other:backResult.other,graded:backResult.graded
      })).digest("hex").slice(0,16);
      samples.push({front:frontResult.metrics,back:backResult.metrics,semanticHash});
      await context.close();
    }
    all.push({label,samples});
  }
}finally{await browser.close();}
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
for(const {label,samples} of all){
  const summary={label,semanticHash:samples[0].semanticHash};
  assert.ok(samples.every(sample=>sample.semanticHash===summary.semanticHash));
  for(const side of ["front","back"]){
    summary[side]={...samples[0][side],maskMs:median(samples.map(sample=>sample[side].maskMs)),layoutMs:median(samples.map(sample=>sample[side].layoutMs)),elapsed:median(samples.map(sample=>sample[side].elapsed))};
    delete summary[side].start;
  }
  console.log("Mermaid batch measurements:",JSON.stringify(summary));
}
console.log("Mermaid batch real TF front/back, geometry, exact occurrence and grade identity verified.");
