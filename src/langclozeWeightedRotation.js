// Compact per-card feedback. Ratings are weak evidence about all hidden gaps,
// never individual correctness. Ordinary coverage remains reserved.
import * as rotation from "./_langclozeRotation.js";
// A partially synchronized older rotation asset lacks the shared budget.
// Keep its previous boundary until both assets arrive, rather than breaking review.
const limitedWordCount = rotation.limitedWordCount ?? (n => n > 3 ? 2 : Math.min(n, 1));
// Preserve the v1 native wire format and 100-byte shared budget. Canonical
// base36 word IDs never start with zero; reserve "00" for the previous grade.
// Older native bridges still validate this as a normal v1 pair.
const LAST_GRADE = "00";
const MAX_WEAK = 3;
const GRADES = { again: 1, hard: 2, good: 3, easy: 4 };
const MAX_SCORE = 4;
const DELTAS = { again: 2, hard: 1, good: -1, easy: -2 };
const KEY = /^[0-9a-f]{16}$/;
const ID = /^[0-9a-z]{1,7}$/;
const integer = value => Number.isSafeInteger(value) && value >= 0;

// Identify an occurrence, not a spelling; repeated words are distinct. The
// surrounding content key resets the sparse model when a note is edited.
export function ratingWordId(occurrence, offset, word = "") {
  const text = `${occurrence}:${offset}:${word.normalize("NFC").toLowerCase()}`;
  let hash = 0x811c9dc5;
  for (let i=0;i<text.length;i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}

function decode(raw) {
  if (typeof raw !== "string") return null;
  const match = /^1\.([0-9a-f]{16})\.([0-9a-z]{1,11})\.((?:[0-9a-z]{1,7}:[1-4](?:,[0-9a-z]{1,7}:[1-4]){0,3})?)$/.exec(raw);
  if (!match) return null;
  const cursor = parseInt(match[2],36);
  if (!integer(cursor)) return null;
  const pairs = match[3] ? match[3].split(",").map(item => { const [id,score]=item.split(":");return [id,Number(score)]; }) : [];
  const weak = new Map(pairs);
  if (weak.size !== pairs.length) return null;
  const lastGrade = weak.get(LAST_GRADE) ?? GRADES.good;
  weak.delete(LAST_GRADE);
  return { key:match[1],cursor,weak,lastGrade };
}

function encode(key,cursor,weak,grade,budget) {
  // Map order is recent observation first. Stable sort preserves that order
  // for equal scores, so eviction never permanently favors a hash value.
  const entries = [...weak].sort((a,b)=>b[1]-a[1]).slice(0,MAX_WEAK);
  while (true) {
    const pairs = [[LAST_GRADE,grade],...entries];
    const value = `1.${key}.${cursor.toString(36)}.${pairs.map(([id,score])=>`${id}:${score}`).join(",")}`;
    if (value.length <= budget) return value;
    if (!entries.length) return null;
    entries.pop();
  }
}

export function createWeightedRotation(raw,key,seed,budget) {
  if (!KEY.test(key) || !integer(seed) || !integer(budget)) return null;
  const previous = raw == null ? null : decode(raw);
  // Do not overwrite another feature's unknown or malformed namespaced data.
  if (raw != null && !previous) return null;
  const state = previous?.key === key ? previous : {key,cursor:seed,weak:new Map(),lastGrade:GRADES.good};
  const nextCursor = state.cursor >= Number.MAX_SAFE_INTEGER ? 0 : state.cursor+1;
  // Without room for even one worst-case ID, use ordinary rotation instead.
  const minimum=`1.${key}.${nextCursor.toString(36)}.00:1,zzzzzzz:1`.length;
  if (budget < minimum) return null;
  return {
    round:state.cursor,
    choose(words,ranks) {
      if (words.length <= 1) return new Set(words);
      const order=rotation.rankedOrder(words,ranks), n=order.length;
      const count=limitedWordCount(n), start=((state.cursor%n)*count)%n;
      const selected=new Set(Array.from({length:count},(_,i)=>order[(start+i)%n]));
      // Exactly ordinary rotation without differential evidence. Alternate
      // complete sweeps: one may adapt its last slot, the other is unmodified
      // and guarantees every occurrence is covered, regardless of feedback.
      const sweep=Math.ceil(n/count);
      if (!state.weak.size || Math.floor(state.cursor/sweep)%2!==0) return selected;
      const replace=order[(start+count-1)%n];
      let weak=null, bestScore=state.weak.get(replace.ratingId)||0;
      // Break ties in the rotating order, not by a fixed rank or hash.
      // Equal evidence must never displace a scheduled coverage word.
      for(let i=count;i<n;i++) {
        const word=order[(start+i)%n], score=state.weak.get(word.ratingId)||0;
        if (score>bestScore) { weak=word;bestScore=score; }
      }
      if (weak) { selected.delete(replace);selected.add(weak); }
      return selected;
    },
    candidates(ids) {
      const selected=new Set(ids);
      if (!selected.size || [...selected].some(id=>!ID.test(id) || id===LAST_GRADE)) return null;
      const candidates={};
      const observed=[...selected];
      // If a card has multiple cloze occurrences, equal-score eviction also
      // rotates across their selected IDs instead of always retaining the first.
      const offset=state.cursor%observed.length;
      const rotated=observed.slice(offset).concat(observed.slice(0,offset));
      for (const [rating,delta] of Object.entries(DELTAS)) {
        const grade=GRADES[rating], weak=new Map(state.weak);
        // Old evidence fades even if the corresponding gaps are not selected.
        if (nextCursor%4===0) {
          for (const [id,score] of weak) {
            if (score===1) weak.delete(id); else weak.set(id,score-1);
          }
        }
        // A card-level Hard/Again is differential evidence only when worse
        // than the preceding answer. Identical Hard ratings cannot continually
        // reinforce whichever words happened to be selected first.
        const signal=delta>0 && grade>=state.lastGrade ? 0 : delta;
        const recent=[];
        for (const id of rotated) {
          const score=Math.min(MAX_SCORE,Math.max(0,(weak.get(id)||0)+signal));
          weak.delete(id);
          if (score) recent.push([id,score]);
        }
        const value=encode(key,nextCursor,new Map([...recent,...weak]),grade,budget);
        if (!value) return null;
        candidates[rating]=value;
      }
      return candidates;
    },
  };
}

export function isWeightedLangcloze(root) {
  return root?.dataset.langclozeRatingWeighted === "true" &&
    /^langcloze_reversed_clozeanything[1-5]$/i.test(root.querySelector("#cloze")?.dataset.card || "");
}

// Optional mobile handshake is bounded and overlaps interval/corpus loading.
// Desktop's opt-in add-on stamps exact question context in the rendered HTML.
export function desktopRatingContext(root) {
  const token=root.dataset.langclozeRatingToken;
  const budget=Number(root.dataset.langclozeRatingBudget);
  if (!/^[0-9a-f]{16}$/.test(token || "") || !integer(budget) || typeof globalThis.pycmd !== "function") return null;
  let prior;
  try { prior=JSON.parse(root.dataset.langclozeRatingPrior || "null"); } catch { return null; }
  return {prior,budget,submit(candidates){
    if(root.isConnected) globalThis.pycmd("langcloze-rating:"+JSON.stringify({token,candidates}));
  }};
}
let mobileHookAbsent=false;
export async function mobileRatingContext(root, cardId, waitMs=120) {
  if(mobileHookAbsent && !globalThis.__langclozeRatingScheduler && !root.__langclozeRatingBridge)return null;
  const deadline=performance.now()+waitMs;
  do {
    const context=root.__langclozeRatingBridge;
    if (context?.cardId === cardId && context.open() && integer(context.budget)) return context;
    if (!root.isConnected) break;
    await new Promise(resolve=>setTimeout(resolve,Math.min(15,Math.max(0,deadline-performance.now()))));
  } while (performance.now()<deadline);
  mobileHookAbsent=!globalThis.__langclozeRatingScheduler && !root.__langclozeRatingBridge;
  return null;
}
