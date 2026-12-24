import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, devices } from "playwright";

// Exercise the real TF matching front and back templates with deployed assets.
const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const deploy = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(await Promise.all(Object.entries({
  ...deploy.sharedScripts, ...deploy.sharedStyles, ...deploy.sharedData,
  ...Object.assign({}, ...Object.values(deploy.packages).map(pkg => ({ ...pkg.scripts, ...pkg.styles })))
}).map(async ([source, destination]) => ["/" + destination, await read(source)])));
const front = await read("note_types/TF/TF_clozeanything1_01_front.html");
const back = await read("note_types/TF/TF_clozeanything1_02_back.html");
const css = await read("note_types/TF/styles/model.css");
function substitute(template, fields) {
  const section = /{{([#^])(\w+)}}((?:(?!{{[#^/])[\s\S])*){{\/\2}}/g;
  while (template.includes("{{/")) {
    const next = template.replace(section, (_, mode, name, content) =>
      ((mode === "#") === Boolean(fields[name])) ? content : "");
    assert.notEqual(next, template);
    template = next;
  }
  return template.replace(/{{(?:edit:|text:|type:)?(\w+)}}/g, (_, name) => fields[name] ?? "");
}
const origin = "https://matching-session.test";
const largeItems = Array.from({ length: 20 }, (_, category) => "Category " + category + "::" +
  Array.from({ length: 20 }, (_, item) => "Item " + category + "-" + item).join(",,")).join("<br>");
const smallItems = "Alpha::A1,,A2<br>Beta::B1,,B2<br>Gamma::G1,,G2";
const indexKey = "tf_match:index:v2:TF_clozeanything1";
const prefix = "tf_match:v2:";
const measurements = [];
async function fixture(browser, options, denyStorage = false) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let fields = { Card: "TF_clozeanything1", nodeid: "synthetic-matching", Q:"Prompt", A:"Answer", items:largeItems };
  await context.addInitScript(({ denyStorage }) => {
    if (denyStorage) {
      Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("disabled", "SecurityError"); } });
      return;
    }
    window.placementWrites = [];
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (String(key).startsWith("tf_match:v2:")) placementWrites.push(String(value).length);
      return original.call(this, key, value);
    };
  }, { denyStorage });
  await page.route(origin + "/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (assets.has(path)) return route.fulfill({ contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain", body:assets.get(path) });
    if (path.endsWith(".js")) return route.fulfill({ status:404 });
    return route.fulfill({ contentType:"text/html; charset=utf-8", body:
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><body class="card">'+
      substitute(path === "/back" ? back : front, fields) });
  });
  async function showFront(items) {
    if (items) fields = { ...fields, items };
    await page.goto(origin + "/front");
    await page.locator("#tf-match-root").waitFor({ state:"attached" });
  }
  async function showBack() {
    await page.goto(origin + "/back");
    await page.locator(".tf-sum").waitFor({ state:"attached" });
    return page.locator(".tf-sum").innerText();
  }
  return { context, page, showFront, showBack, errors };
}
async function stored(page) {
  return page.evaluate(({ indexKey, prefix }) => {
    const index = JSON.parse(sessionStorage.getItem(indexKey));
    return JSON.parse(sessionStorage.getItem(prefix + index.id) || "{}");
  }, { indexKey, prefix });
}
async function click(page, id) { await page.locator(`.tf-chip[data-id="${id}"]`).evaluate(el => el.click()); }
async function move(page, id, category) {
  await page.locator(`.tf-col[data-category="${category}"]`).evaluate((el, id) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", id);
    el.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles:true, cancelable:true }));
  }, id);
}
const browser = await chromium.launch();
try {
  for (const [label, opts] of [["desktop", {}], ["mobile", devices["Pixel 7"]]]) {
    const { context,page,showFront,showBack,errors } = await fixture(browser, opts);
    await showFront();
    const restored = await page.evaluate(({ indexKey, prefix }) => {
      const index = JSON.parse(sessionStorage.getItem(indexKey)), key = prefix + index.id;
      const ids = [...document.querySelectorAll("#tf-pool .tf-chip")].map(e=>e.dataset.id).sort();
      // A dense legacy snapshot still restores, in its original stored order.
      const seed = Object.fromEntries(ids.map((id,i)=>[id,i<200?id.split("::")[0]:null]));
      sessionStorage.setItem(key,JSON.stringify(seed));
      placementWrites.length = 0;
      const start = performance.now();
      Matching.front.mount();
      const elapsedMs = performance.now() - start;
      const assignments = Object.fromEntries([...document.querySelectorAll(".tf-col-drop .tf-chip")]
        .map(el=>[el.dataset.id,el.closest(".tf-col").dataset.category]));
      return { elapsedMs, writes:placementWrites.length, bytes:placementWrites.reduce((s,n)=>s+n,0), assignments,
        before:seed, unchanged:sessionStorage.getItem(key) === JSON.stringify(seed) };
    }, { indexKey, prefix });
    assert.equal(restored.writes, 0, `${label}: restoration should never rewrite valid saved assignments`);
    assert.equal(restored.unchanged, true);
    assert.deepEqual(restored.assignments, Object.fromEntries(Object.entries(restored.before).filter(([,cat])=>cat)));
    // Same-card document reload consumes the same session and should not write either.
    await page.reload();
    await page.locator("#tf-match-root").waitFor({ state:"attached" });
    assert.equal(await page.locator(".tf-col-drop .tf-chip").count(), 200);
    assert.equal(await page.evaluate(()=>placementWrites.length),0);
    const clicks = await page.evaluate(() => {
      document.querySelector(".tf-actions button").click();
      placementWrites.length=0;
      const pool = [...document.querySelectorAll("#tf-pool .tf-chip")].sort((a,b)=>a.dataset.id<b.dataset.id?-1:1);
      const start=performance.now();
      for (const chip of pool.slice(0,300)) chip.click();
      return { elapsedMs:performance.now()-start, writes:placementWrites.length,
        bytes:placementWrites.reduce((s,n)=>s+n,0), expected:Object.fromEntries(pool.slice(0,300).map((e,i)=>[e.dataset.id,"Category "+(i%20)])) };
    });
    // Same first-empty and fewest-count choice, with original-order ties.
    assert.deepEqual(await stored(page),clicks.expected);
    assert.equal(clicks.writes,300);
    assert.ok(clicks.bytes<1_800_000,"sparse placement snapshots avoid serializing all untouched options");
    assert.equal(await showBack(),"Matching result: 15 / 400 correct");
    assert.equal(await page.evaluate(({ indexKey,prefix })=>sessionStorage.getItem(indexKey)===null&&!Object.keys(sessionStorage).some(k=>k.startsWith(prefix)),{indexKey,prefix}),true);

    await showFront(smallItems);
    await click(page,"Alpha::A1"); await click(page,"Beta::B1"); await click(page,"Gamma::G1");
    await move(page,"Alpha::A1","Beta");
    await click(page,"Alpha::A2");
    await page.locator('.tf-chip[data-id="Beta::B1"] .tf-x').evaluate(el=>el.click());
    await click(page,"Beta::B2");
    const beforeNoop=await page.evaluate(()=>placementWrites.length);
    await move(page,"Beta::B2","Alpha"); // already in Alpha: reordering needs no state write
    await move(page,"unrecognized external drag","Beta");
    assert.equal(await page.evaluate(()=>placementWrites.length),beforeNoop);
    await click(page,"Gamma::G2");
    assert.deepEqual(await stored(page), {"Alpha::A1":"Beta", "Gamma::G1":"Gamma", "Alpha::A2":"Alpha", "Beta::B2":"Alpha", "Gamma::G2":"Beta"});
    assert.equal(await showBack(),"Matching result: 2 / 6 correct");

    // Corrupt/outdated categories cannot leave disabled chips in the pool or
    // get counted on the back. A real repair may write once, not per item.
    await showFront(smallItems);
    assert.deepEqual(await stored(page),{});
    await page.evaluate(({indexKey,prefix})=>{
      const key=prefix+JSON.parse(sessionStorage.getItem(indexKey)).id;
      sessionStorage.setItem(key,JSON.stringify({"Alpha::A1":"Missing category", "Alpha::A2":null, "Beta::B1":"Beta"}));
      placementWrites.length=0;
      Matching.front.mount();
    },{indexKey,prefix});
    assert.deepEqual(await stored(page),{"Beta::B1":"Beta"});
    assert.equal(await page.locator('#tf-pool .tf-chip[data-id="Alpha::A1"]').getAttribute("data-disabled"),"0");
    assert.equal(await page.evaluate(()=>placementWrites.length),1);
    await page.locator('.tf-actions button').evaluate(el=>el.click());
    assert.deepEqual(await stored(page),{});
    const resetWrites=await page.evaluate(()=>placementWrites.length);
    await page.locator('.tf-actions button').evaluate(el=>el.click());
    assert.equal(await page.evaluate(()=>placementWrites.length),resetWrites,"empty reset needs no write");
    await showBack();

    // Unfinished sessions must not accumulate on subsequent fronts. Other
    // template indexes and unrelated state remain untouched.
    await page.evaluate(()=>{
      sessionStorage.setItem("tf_match:index:v2:other-template",JSON.stringify({id:"other-session",signature:"other"}));
      sessionStorage.setItem("tf_match:v2:other-session",JSON.stringify({"Other::One":"Other"}));
      sessionStorage.setItem("unrelated","keep");
    });
    for (let i=0;i<20;i++) {
      await showFront(`Group ${i}::One,,Two<br>Other::Three`);
      await page.locator("#tf-pool .tf-chip").first().evaluate(el=>el.click());
    }
    const stale=await page.evaluate(()=>({keys:Object.keys(sessionStorage).filter(k=>k.startsWith("tf_match:v2:")),other:sessionStorage.getItem("tf_match:v2:other-session"),unrelated:sessionStorage.getItem("unrelated")}));
    assert.equal(stale.keys.length,2,"only latest current placement + the other template's active session may remain");
    assert.equal(stale.other,'{"Other::One":"Other"}');
    assert.equal(stale.unrelated,"keep");
    assert.deepEqual(errors,[]);
    measurements.push({label,restoreMs:restored.elapsedMs,restoreWrites:restored.writes,restoreBytes:restored.bytes,clickMs:clicks.elapsedMs,clickBytes:clicks.bytes,activeCurrentSessions:stale.keys.length-1});
    await context.close();
  }
  // Some reviewer environments disallow DOM storage. Matching remains
  // interactive on the question and safely grades unknown answers missed.
  const denied=await fixture(browser,devices["Pixel 7"],true);
  await denied.showFront(smallItems);
  await click(denied.page,"Alpha::A1");
  assert.equal(await denied.page.locator('.tf-col[data-category="Alpha"] .tf-chip').count(),1);
  assert.equal(await denied.showBack(),"Matching result: 0 / 6 correct");
  assert.deepEqual(denied.errors,[]);
  await denied.context.close();
} finally { await browser.close(); }
console.log("Matching session measurements:",JSON.stringify(measurements));
