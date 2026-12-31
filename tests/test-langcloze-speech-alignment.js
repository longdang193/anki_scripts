import assert from "node:assert/strict";
import { speechTokens, exactSpeechMatches, MAX_SPEECH_WORDS } from "../src/langclozeSpeechAlignment.js";

const matches = (a,b) => exactSpeechMatches(speechTokens(a).map(x=>x.value), speechTokens(b).map(x=>x.value));
const cases = [
  ["Wir gehen heute gemeinsam","wir gehen heute gemeinsam",[0,1,2,3]],
  ["Wir gehen heute gemeinsam","wir gehen morgen gemeinsam",[0,1,3]],
  ["Wir gehen heute gemeinsam","wir gehen gemeinsam",[0,1,3]],
  ["Wir gehen heute gemeinsam","wir gehen wirklich heute gemeinsam",[0,1,2,3]],
  ["Wir gehen gehen heute","Wir gehen heute",[0,3]],
  ["Garten Garten","Garten",[]],
  ["Garten","",[]],
  ["schön","schon",[]],
  ["schön","scho\u0308n",[0]],
  ["Das ist gut.","das ist gut!",[0,1,2]],
  ["Wir könnten doch im Garten gemeinsam grillen","Wir könnten doch im Garten alleine grillen",[0,1,2,3,4,6]],
  ["Ich mag den Garten und den Garten","Ich mag den Garten",[0,1]],
  ["Der Baum ist grün","Der Baum ist gruen",[0,1,2]],
  ["Apfel, Birne, Apfel","Apfel Birne Apfel",[0,1,2]],
  ["ich gehe jetzt","jetzt gehe ich",[1]],
];
for (const [a,b,expected] of cases) assert.deepEqual(matches(a,b),expected,a+" / "+b);
assert.equal(speechTokens("x ".repeat(MAX_SPEECH_WORDS + 1)), null);
assert.equal(speechTokens("a".repeat(16385)), null);
assert.deepEqual(exactSpeechMatches(Array(MAX_SPEECH_WORDS + 1).fill("a"), ["a"]), []);

const identicalRepeated = Array.from({length:MAX_SPEECH_WORDS}, (_, i) => String(i % 5));
assert.deepEqual(exactSpeechMatches(identicalRepeated, [...identicalRepeated]), identicalRepeated.map((_, i) => i));
assert.deepEqual(exactSpeechMatches([, "a"], ["b", "a"]), [1]);

// Independent exhaustive oracle: enumerate all minimum-edit paths and
// intersect their exact matched index sets, not just one backtracked path.
function oracle(a,b) {
  const paths = [];
  let best = Infinity;
  function go(i,j,cost,exact) {
    if (cost > best) return;
    if (i===a.length && j===b.length) {
      if (cost < best) { best=cost; paths.length=0; }
      paths.push(exact);
      return;
    }
    if (i<a.length) go(i+1,j,cost+1,exact);
    if (j<b.length) go(i,j+1,cost+1,exact);
    if (i<a.length && j<b.length) go(i+1,j+1,cost+Number(a[i]!==b[j]),a[i]===b[j]?[...exact,i]:exact);
  }
  go(0,0,0,[]);
  return paths[0].filter(i=>paths.every(p=>p.includes(i)));
}
function seqs(max) {
  const all=[[]];
  let prev=[[]];
  for(let n=1;n<=max;n++){prev=prev.flatMap(s=>["a","b","c"].map(c=>[...s,c]));all.push(...prev);}
  return all;
}
const corpus=seqs(4);
for(const a of corpus) for(const b of corpus) assert.deepEqual(exactSpeechMatches(a,b),oracle(a,b));
console.log("Speech alignment:",cases.length,"direct cases and",corpus.length**2,"oracle comparisons passed.");
