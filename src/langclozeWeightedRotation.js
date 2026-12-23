// Compact per-card feedback. Ratings are weak evidence about all hidden gaps,
// never individual correctness. Ordinary coverage remains reserved.
import * as rotation from "./_langclozeRotation.js";
// A partially synchronized older rotation asset lacks the shared budget.
// Keep its previous boundary until both assets arrive, rather than breaking review.
const limitedWordCount = rotation.limitedWordCount ?? (n => n > 3 ? 2 : Math.min(n, 1));
const MAX_WEAK = 4;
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
  return weak.size === pairs.length ? { key:match[1],cursor,weak } : null;
}

function encode(key,cursor,weak,budget) {
  const entries = [...weak].sort((a,b)=>b[1]-a[1] || (a[0]<b[0]?-1:a[0]>b[0]?1:0)).slice(0,MAX_WEAK);
  while (true) {
    const value = `1.${key}.${cursor.toString(36)}.${entries.map(([id,score])=>`${id}:${score}`).join(",")}`;
    if (value.length <= budget) return value; // ASCII only: bytes == length.
    if (!entries.length) return null;
    entries.pop();
  }
}

export function createWeightedRotation(raw,key,seed,budget) {
  if (!KEY.test(key) || !integer(seed) || !integer(budget)) return null;
  const previous = raw == null ? null : decode(raw);
  // Do not overwrite another feature's unknown or malformed namespaced data.
  if (raw != null && !previous) return null;
  const state = previous?.key === key ? previous : {key,cursor:seed,weak:new Map()};
  const nextCursor = state.cursor >= Number.MAX_SAFE_INTEGER ? 0 : state.cursor+1;
  // Without room for even one worst-case ID, use ordinary rotation instead.
  const minimum=`1.${key}.${nextCursor.toString(36)}.zzzzzzz:1`.length;
  if (budget < minimum) return null;
  return {
    round:state.cursor,
    choose(words,ranks) {
      if (words.length <= 1) return new Set(words);
      // Coverage depends on the stable eligible-occurrence order rather than
      // a changing priority list. Ranks order the ring, like balanced rotation.
      const order=rotation.rankedOrder(words,ranks), n=order.length;
      const count=limitedWordCount(n), one=count===1;
      const coverage=one ? Math.floor(state.cursor/2)%n : state.cursor%n;
      const base=order[coverage];
      if (one && state.cursor%2===0) return new Set([base]);
      // Reserve all but the last slot for ordinary coverage. On alternate
      // reviews the final slot can prioritize one weak, not-yet-selected word.
      // A third blank therefore retains two coverage slots and one priority slot.
      const selected=new Set();
      for(let slot=0;slot<count-1;slot++) selected.add(order[(coverage+slot)%n]);
      let weak=null, bestScore=0;
      if (one || state.cursor%2===0) {
        for(const word of order) {
          const score=state.weak.get(word.ratingId)||0;
          if (!selected.has(word) && score>bestScore) { weak=word;bestScore=score; }
        }
      }
      selected.add(weak || order[(coverage+count-1)%n]);
      return selected;
    },
    candidates(ids) {
      const selected=new Set(ids);
      if (!selected.size || [...selected].some(id=>!ID.test(id))) return null;
      const candidates={};
      for (const [rating,delta] of Object.entries(DELTAS)) {
        const weak=new Map(state.weak);
        for (const id of selected) {
          const score=Math.min(MAX_SCORE,Math.max(0,(weak.get(id)||0)+delta));
          if (score) weak.set(id,score); else weak.delete(id);
        }
        const value=encode(key,nextCursor,weak,budget);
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
