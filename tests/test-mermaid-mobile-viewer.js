import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const [renderer, mermaid, cloze, sharedCss] = await Promise.all([
  read("src/mermaidRenderer.js"), read("packages/mermaid_anki/src/_mermaid.min.js"),
  read("packages/cloze_anything/_cloze_anything_0.5.js"), read("src/styles/card-base-shared.css")
]);
const browser = await chromium.launch();
const markup = '<main id="cloze" data-langcloze-front data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="mobile-viewer">' +
  '<p>Review prompt</p><button data-langcloze-hint>Show Hint (8)</button><pre><code class="mermaid">flowchart LR; A[Stable clue] --&gt; B[INSTARTc1::typed answer::INEND]</code></pre>' +
  '<pre><code class="mermaid">sequenceDiagram\n Alice-&gt;&gt;Bob: INSTARTc1::second answer::INEND</code></pre></main>';
async function load(page) {
  await page.route("https://viewer.test/**", route => route.fulfill({
    contentType:"text/html", body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+sharedCss+'body {font-size:30px;} button {margin:1em .5em;font-size:32px;}</style><body class="nightMode">' + markup
  }));
  await page.goto("https://viewer.test/");
  await page.addScriptTag({content:cloze});
  await page.addScriptTag({content:mermaid});
  await page.addScriptTag({content:renderer});
  await page.waitForFunction(()=>document.querySelectorAll(".mermaid svg").length===2);
}
try {
  const desktop = await browser.newPage({viewport:{width:400,height:680}});
  await load(desktop);
  assert.equal(await desktop.locator(".anki-mermaid-viewer").count(),0);
  assert.ok(await desktop.locator(".mermaid svg").first().isVisible());
  await desktop.close();
  const context = await browser.newContext(devices["Pixel 7"]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error=>errors.push(String(error)));
  await load(page);
  const links = page.locator(".anki-mermaid-viewer > button");
  assert.equal(await links.count(),2);
  assert.ok(await page.locator(".mermaid svg").first().isHidden());
  assert.equal(await page.locator("pre > code").count(),0);
  assert.ok((await links.first().boundingBox()).height<=48);
  await page.evaluate(()=>{
    window.savedSvg=document.querySelector(".mermaid svg");
    window.cardTouches=0;
    window.cardClicks=0;
    document.querySelector("main").addEventListener("click",()=>window.cardClicks++);
    document.querySelector("main").addEventListener("touchmove",()=>window.cardTouches++);
  });
  await links.first().tap();
  const dialog = page.getByRole("dialog",{name:"Diagram 1"});
  assert.ok(await dialog.isVisible());
  const toolbarMetrics = () => dialog.evaluate(element => {
    const buttons = [...element.querySelectorAll("button")];
    const rects = buttons.map(button=>button.getBoundingClientRect());
    const viewport = element.querySelector(".anki-mermaid-viewport").getBoundingClientRect();
    const stage = element.querySelector(".mermaid svg").getBoundingClientRect();
    const panel = element.getBoundingClientRect();
    return { rows:new Set(rects.map(r=>Math.round(r.top))).size,
      targets:rects.every(r=>r.height>=44&&r.width>=44&&r.bottom<=panel.bottom),
      toolbarHeight:viewport.top-panel.top,
      verticalCenterError:Math.abs((stage.top+stage.bottom)/2-(viewport.top+viewport.bottom)/2),
      backdrop:getComputedStyle(element,"::backdrop").backgroundColor };
  });
  const portrait=await toolbarMetrics();
  if(process.env.MERMAID_VIEWER_SCREENSHOT) { await page.waitForTimeout(300); await page.screenshot({path:process.env.MERMAID_VIEWER_SCREENSHOT}); }
  assert.equal(portrait.rows,1,JSON.stringify(portrait));
  assert.ok(portrait.targets && portrait.toolbarHeight<=55 && portrait.verticalCenterError<3,JSON.stringify(portrait));
  assert.equal(portrait.backdrop,"rgba(18, 18, 18, 0.94)");
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent("anki:cloze-content-updated")));
  assert.ok(await dialog.isVisible());
  assert.ok(await page.evaluate(()=>document.querySelector(".mermaid svg")===window.savedSvg));
  const input = dialog.locator(".cloze-anything-input");
  await input.fill("typed response");
  assert.equal(await input.inputValue(),"typed response");
  assert.doesNotMatch(await dialog.locator("svg").textContent(),/typed answer/);
  const measured = await dialog.locator("svg").boundingBox();
  await dialog.getByRole("button",{name:"Zoom in",exact:true}).tap();
  const larger = await dialog.locator("svg").boundingBox();
  assert.ok(larger.width > measured.width * 1.24);
  for(let i=0;i<5;i++) await dialog.getByRole("button",{name:"Zoom in",exact:true}).tap();
  const viewport = dialog.locator(".anki-mermaid-viewport");
  assert.ok(await viewport.evaluate(el=>el.scrollWidth>el.clientWidth));
  await viewport.evaluate(el=>{el.scrollLeft=100;el.dispatchEvent(new Event("touchmove",{bubbles:true}))});
  assert.equal(await page.evaluate(()=>window.cardTouches),0);
  const clicksBeforePan = await page.evaluate(()=>window.cardClicks);
  await viewport.dispatchEvent("click");
  assert.equal(await page.evaluate(()=>window.cardClicks),clicksBeforePan);
  assert.ok(await viewport.evaluate(el=>el.scrollLeft>0));
  await dialog.getByRole("button",{name:"Fit diagram to window"}).tap();
  assert.ok(await viewport.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1));
  assert.equal(await input.inputValue(),"typed response");
  await dialog.getByRole("button",{name:"Close",exact:true}).tap();
  assert.ok(await dialog.isHidden());
  await page.waitForFunction(()=>document.querySelector(".anki-mermaid-viewer > button").getAttribute("aria-expanded")==="false");
  assert.ok(await page.evaluate(()=>document.querySelector(".mermaid svg")===window.savedSvg));
  await links.nth(1).tap();
  const second=page.getByRole("dialog",{name:"Diagram 2"});
  assert.ok(await second.isVisible());
  const overlay = second.locator(".cloze-anything-mermaid-input");
  assert.equal(await overlay.count(),1);
  await overlay.fill("second response");
  const relativeGeometry = async () => second.evaluate(element=>{
    const svg=element.querySelector("svg").getBoundingClientRect();
    const input=element.querySelector(".cloze-anything-mermaid-input").getBoundingClientRect();
    return [(input.left-svg.left)/svg.width,(input.top-svg.top)/svg.width,input.width/svg.width];
  });
  const a=await relativeGeometry();
  await second.getByRole("button",{name:"Zoom in",exact:true}).tap();
  const b=await relativeGeometry();
  assert.ok(a.every((value,index)=>Math.abs(value-b[index])<.005));
  await second.getByRole("button",{name:"Close",exact:true}).tap();
  await links.first().tap();
  assert.equal(await input.inputValue(),"typed response");
  await page.setViewportSize({width:320,height:640});
  await dialog.getByRole("button",{name:"Fit diagram to window"}).tap();
  const narrow=await toolbarMetrics();
  assert.ok(narrow.rows<=2&&narrow.targets&&narrow.toolbarHeight<=100&&narrow.verticalCenterError<3,JSON.stringify(narrow));
  // Simulate large inherited reviewer font and Android text autosizing.
  await page.evaluate(()=>{document.documentElement.style.webkitTextSizeAdjust="200%";document.body.style.fontSize="40px"});
  await page.setViewportSize({width:640,height:280});
  await dialog.getByRole("button",{name:"Fit diagram to window"}).tap();
  const landscape=await toolbarMetrics();
  assert.ok(landscape.rows<=2&&landscape.targets&&landscape.toolbarHeight<=100&&landscape.verticalCenterError<3,JSON.stringify(landscape));
  console.log("Viewer toolbar geometry",JSON.stringify({portrait,narrow,landscape}));
  const shortClose = await dialog.getByRole("button",{name:"Close",exact:true}).boundingBox();
  assert.ok(shortClose.y>=0&&shortClose.y+shortClose.height<=280);
  await page.evaluate(()=>document.querySelector("main").style.display="none");
  await page.waitForFunction(()=>!document.querySelector("dialog").open);
  await page.evaluate(()=>document.querySelector("main").style.display="");
  await links.first().tap();
  // Anki changes the card in the same document. No stale modal may survive.
  await page.evaluate(()=>document.querySelector("main").replaceChildren(document.createElement("p")));
  assert.equal(await page.locator("dialog[open]").count(),0);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log("Mobile Mermaid viewer: desktop inline, two real diagrams, input identity, resize/pan, gesture isolation, card replacement passed.");
} finally { await browser.close(); }
