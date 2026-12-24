// Balanced rotation for the limited stage. No scheduling mutation or per-word
// grading; the cyclic order gives each occurrence equal coverage over time.
const EMPTY_RANKS = new Map();
const STORAGE_PREFIX = "langcloze-rotation-v1:";
const BUCKET_SIZE = 64;
const memoryBuckets = new Map();
// Pin one ranking decision for the lifetime of the reviewer. A slow but
// healthy local-media load gets a chance to finish; a missing or stalled
// asset must never switch the order of later questions in the same realm.
const RANK_WAIT_MS = 850;
let ranksPromise;

export function loadFrequencyRanks() {
  if (!ranksPromise) {
    let timer;
    const loading = import("./_langclozeFrequencyDe.js")
      .then(module => module.rankedWords)
      .catch(() => null);
    ranksPromise = Promise.race([
      loading,
      new Promise(resolve => { timer = setTimeout(() => resolve(null), RANK_WAIT_MS); }),
    ]).then(words => {
      if (!Array.isArray(words) || words.length !== 20000) {
        console.warn("Langcloze: frequency media unavailable; using length-based rotation until the reviewer is reopened.");
        return EMPTY_RANKS;
      }
      const ranks = new Map();
      words.forEach((word,index) => ranks.set(word,index+1));
      return ranks;
    }).finally(() => clearTimeout(timer));
  }
  return ranksPromise;
}

// Keep only a compact content hash rather than card text in the WebView store.
// Two independent 32-bit accumulators reduce accidental collision risk.
export function rotationKey(card, fields) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (const value of [card, ...fields]) {
    const text = `${value.length}:${value}`;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 0x01000193);
      b = Math.imul(b ^ code, 0x85ebca6b);
    }
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

const validRound = value => Number.isSafeInteger(value) && value >= 0;
function readBucket(raw) {
  try {
    const items = JSON.parse(raw || "[]");
    if (!Array.isArray(items)) return new Map();
    return new Map(items.slice(-BUCKET_SIZE).filter(pair => Array.isArray(pair) &&
      /^[0-9a-f]{16}$/.test(pair[0]) && validRound(pair[1])));
  } catch { return new Map(); }
}

export function createRotation(key, reps) {
  // AnkiDroid's actual review count is sufficient for a deterministic cycle;
  // this branch needs no localStorage permission or additional native calls.
  if (validRound(reps)) return { round: reps, source: "reviews", commit() {} };

  const bucketName = STORAGE_PREFIX + key.slice(0, 2);
  let store, bucket;
  try {
    store = globalThis.localStorage;
    // Access itself can throw when Android's DOM storage is disabled.
    bucket = readBucket(store.getItem(bucketName));
  } catch { store = null; bucket = new Map(); }
  const memory = memoryBuckets.get(bucketName) || new Map();
  for (const [id, round] of memory) {
    if (!bucket.has(id) || bucket.get(id) < round) bucket.set(id, round);
  }
  // In an ephemeral, storage-disabled host the day seed still varies after
  // restarting the reviewer. In-session visits advance using bounded memory.
  // Anki Desktop serves media from a loopback port that can change after
  // restart. Seed an unseen key there by day, even when storage is permitted,
  // so an origin reset does not always return to the same fixed first gaps.
  const transientOrigin = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(globalThis.location?.hostname || "");
  const round = bucket.get(key) ?? (store && !transientOrigin ? 0 : Math.floor(Date.now() / 86400000));
  let committed = false;
  return {
    round, source: store ? "device-storage" : "session",
    commit() {
      if (committed) return;
      committed = true;
      bucket.delete(key);
      bucket.set(key, round >= Number.MAX_SAFE_INTEGER ? 0 : round + 1);
      while (bucket.size > BUCKET_SIZE) bucket.delete(bucket.keys().next().value);
      memoryBuckets.set(bucketName, bucket);
      try { store?.setItem(bucketName, JSON.stringify([...bucket])); } catch {}
    },
  };
}

export function rankedOrder(words, ranks = EMPTY_RANKS) {
  // Larger subtitle rank = less common. Unlisted words use length and position.
  if (words.length <= 1) return words;
  const rank = word => ranks.size ? (ranks.get(word.text.normalize("NFC").toLowerCase()) ?? ranks.size + 1) : 0;
  return words.map((word, index) => ({ word, index, rank: rank(word) }))
    .sort((a, b) => b.rank - a.rank || b.word.total - a.word.total || a.index - b.index)
    .map(entry => entry.word);
}

// Shared limited-stage concealment budget for ordinary and rating-weighted rotation.
export function limitedWordCount(eligibleCount) {
  return eligibleCount >= 6 ? 3 : eligibleCount >= 3 ? 2 : Math.min(eligibleCount, 1);
}

export function limitedWords(words, round, ranks = EMPTY_RANKS) {
  if (words.length <= 1) return new Set(words);
  const count = limitedWordCount(words.length);
  const order = rankedOrder(words, ranks);
  const start = ((round % order.length) * count) % order.length;
  return new Set(Array.from({ length: count }, (_, i) => order[(start + i) % order.length]));
}
