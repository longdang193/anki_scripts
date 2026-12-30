
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const window = {};
vm.runInNewContext(fs.readFileSync("packages/cloze_anything/_cloze_anything_0.5.js", "utf8"), { window });
const p = window.ClozeAnything;
const wrap = (n, text) => "INSTART-c" + n + "::" + text + "::c" + n + "-INEND";
const nested = wrap(1, "avoid " + wrap(2, "duration-based") + " timers");
const projected = (source, n) => p.projectNumberedClozes(source, n);
const active = (source, n) => Array.from(p.parseClozeRanges(projected(source, n)).filter(r => r.number === n), r => r.text);
assert.equal(projected(nested, 1), wrap(1, "avoid duration-based timers"));
assert.equal(projected(nested, 2), "avoid " + wrap(2, "duration-based") + " timers");
assert.equal(projected(nested, 3), wrap(1, "avoid duration-based timers"));
assert.deepEqual(active(nested, 1), ["avoid duration-based timers"]);
assert.deepEqual(active(nested, 2), ["duration-based"]);
assert.equal(p.renderPlainClozeText(nested), "avoid duration-based timers");
assert.match(p.renderAnswer(nested, 1), /class="current-cloze"[^>]*>avoid duration-based timers<\/span>/);
assert.match(p.renderAnswer(nested, 2), /^avoid <span class="current-cloze"[^>]*>duration-based<\/span> timers$/);
const mixed = "Before ((c1::legacy::hint)) " + nested + " and INSTARTc2::old::INEND.";
assert.deepEqual(active(mixed, 1), ["legacy","avoid duration-based timers"]);
assert.deepEqual(active(mixed, 2), ["duration-based","old"]);
assert.equal(p.renderPlainClozeText(mixed), "Before legacy avoid duration-based timers and old.");
const deeper = wrap(1,"alpha "+wrap(2,"beta "+wrap(3,"gamma")+" delta")+" "+wrap(2,"epsilon")+" zeta");
assert.deepEqual(active(deeper,1), ["alpha beta gamma delta epsilon zeta"]);
assert.deepEqual(active(deeper,2), ["beta gamma delta","epsilon"]);
assert.deepEqual(active(deeper,3), ["gamma"]);
assert.deepEqual(active(wrap(1,"outer "+wrap(1,"inner")+" tail"),1), ["outer inner tail"]);
assert.deepEqual(active(wrap(12,"eins "+wrap(2,"zwei")+" drei"),12), ["eins zwei drei"]);
assert.deepEqual(active(wrap(1,"<b>Über</b> "+wrap(2,"A::B")+" Straße"),2), ["A::B"]);
assert.equal(p.renderPlainClozeText(wrap(2,"x::y")), "x::y");
assert.match(p.renderAnswer(wrap(1,"<b>Über</b> "+wrap(2,"A::B")+" Straße"),1), /<b>Über<\/b> A::B Straße/);
const raw = "INSTART-c1::one INSTART-c2::two::c1-INEND three::c2-INEND";
assert.equal(projected(raw,1),raw);
assert.equal(p.renderPlainClozeText(raw),raw);
for(const invalid of ["INSTART-c1::missing", "::c1-INEND", "INSTART-c1::wrong::c2-INEND", "INSTART-c1::a INSTART-c2::b::c2-INEND"]) {
 assert.equal(projected(invalid,1),invalid);
 assert.equal(p.renderPlainClozeText(invalid),invalid);
}
assert.equal(p.renderPlainClozeText(raw + " " + wrap(2,"valid")),raw+" valid");
for(const invalid of [wrap(1,"old ((c2::inside))"), "((c1::outer "+wrap(2,"inner")+"))"]) assert.equal(p.renderPlainClozeText(invalid),invalid);
const broken = "INSTART-c1::outer ((c2::inside)) missing";
assert.equal(p.renderPlainClozeText(broken), broken);
assert.deepEqual(active(broken,2), []);
assert.equal(p.renderPlainClozeText("((c1::before)) " + broken), "before " + broken);
assert.equal(p.renderPlainClozeText(broken + " " + wrap(2,"nested")), broken + " " + wrap(2,"nested"));
assert.equal(p.renderPlainClozeText("INSTART-c1::bad ((c2::inside))::c3-INEND " + wrap(2,"valid") + " ((c2::later))"), "INSTART-c1::bad ((c2::inside))::c3-INEND valid later");
const crossed = "INSTART-c1::one INSTART-c2::two::c1-INEND ((c3::inside))::c2-INEND";
assert.equal(p.renderPlainClozeText(crossed + " " + wrap(2,"valid") + " ((c3::later))"), crossed + " valid later");
assert.deepEqual(active(crossed,3), []);
const target = projected(nested,2);
assert.match(p.renderInputQuestion(target,p.parseClozeOccurrences(target),2,{showBefore:"all",showAfter:"all"},{}),/^avoid <span class="cloze-anything-input-slot">.*<\/span> timers$/);
assert.equal(p.getAnswerOccurrenceIndexes(mixed,mixed,2).length,2);
// Decoration coordinates refer to the unchanged projected study text.
for (const n of [1,2,3]) {
  const layout=p.numberedClozeLayout(nested,n), projectedText=projected(nested,n);
  assert.deepEqual(JSON.parse(JSON.stringify(layout.removals)),JSON.parse(JSON.stringify(p.numberedMarkerRemovals(nested,n))));
  assert.deepEqual(Array.from(layout.boundaries,b=>[b.number,b.depth,b.levels,b.active,p.renderPlainClozeText(projectedText.slice(b.start,b.end))]),
    [[1,0,2,n===1,"avoid duration-based timers"],[2,1,2,n===2,"duration-based"]]);
}
assert.equal(p.numberedClozeLayout(broken,2).boundaries.length,0);
assert.equal(p.numberedClozeLayout(wrap(1,"single"),1).boundaries.length,0);
assert.deepEqual(Array.from(p.numberedClozeLayout(wrap(1,"same "+wrap(1,"number")),1).boundaries,b=>b.active),[true,false]);
// Deeply nested data uses an iterative stack, not recursive descent.
let depth=8000, opens="", closes="";
for(let i=1;i<=depth;i++) opens+="INSTART-c"+i+"::";
for(let i=depth;i>=1;i--) closes+="::c"+i+"-INEND";
assert.deepEqual(active(opens+"payload"+closes,depth),["payload"]);
assert.deepEqual(active(opens+"payload"+closes,1),["payload"]);
const deepLayout=p.numberedClozeLayout(opens+"payload"+closes,depth);
assert.equal(deepLayout.boundaries.length,depth);
assert.equal(deepLayout.boundaries.at(-1).active,true);
console.log("Numbered cloze grammar, projection, legacy compatibility, malformed recovery and deep nesting passed");
