// Lines up song words with the singer's voice, letter by letter, and turns
// the letters into mouth shapes. Pure math, no downloads: used by the voice
// worker (voice-worker.js) and by the unit tests.
//
// Input: what the speech model heard (for every 20 ms of the separated voice,
// how likely each letter is), the voice's loudness, and the pasted words.
// Method: "forced alignment". The words are known, so we only find the most
// likely moment for each letter, in order. Two rules from testing on songs
// with a known answer (test/voice): a letter cannot sit where the voice is
// silent, and a word starts where the voice rises, because the speech model
// marks a letter a little after it begins.

// Short fingerprint of the words, so changed words are noticed.
export function wordsKey(text) {
  let h = 2166136261; const s = String(text || '').trim();
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ':' + s.length;
}
export const FPS = 50; // one step every 20 ms
// The speech model's letters (wav2vec2-base-960h). 0 is "no new letter".
const VOCAB = { "'": 27, A: 7, B: 24, C: 19, D: 14, E: 5, F: 20, G: 21, H: 11, I: 10, J: 29, K: 26, L: 15, M: 17, N: 9, O: 8, P: 23, Q: 30, R: 13, S: 12, T: 6, U: 16, V: 25, W: 18, X: 28, Y: 22, Z: 31, '|': 4 };
const LETTER = Object.fromEntries(Object.entries(VOCAB).map(([k, v]) => [v, k]));
const NC = 32, NEG = -1e9;

// The words as the model spells them: capitals, apostrophes, nothing else.
// Section labels like [Chorus] or "Verse 2:" are dropped.
export function lyricWords(text) {
  return String(text || '').split(/\r?\n/)
    .map(l => l.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/^\s*(verse|chorus|bridge|intro|outro|pre-?chorus|hook|refrain)\b[^a-z]*$/i, ''))
    .join(' ').toUpperCase().replace(/[^A-Z' ]+/g, ' ').split(/\s+/)
    .map(w => w.replace(/^'+|'+$/g, '')).filter(w => /[A-Z]/.test(w));
}

// Loudness in dB every 20 ms, and the level of the loud parts (95th percentile).
export function loudness(pcm, rate) {
  const step = Math.round(rate / FPS), n = Math.floor(pcm.length / step), db = new Float32Array(n);
  for (let f = 0; f < n; f++) { let s = 0; for (let i = f * step; i < (f + 1) * step; i++) s += pcm[i] * pcm[i]; db[f] = 10 * Math.log10(s / step + 1e-12); }
  const sorted = Float32Array.from(db).sort();
  return { db, hi: sorted[Math.floor(sorted.length * 0.95)] || 0 };
}

// logp: Float32Array T*32 of log probabilities. Returns the words with the
// frame each letter starts on: [{ w, f0, f1, letters: [{ c, f }] }].
export function alignWords(logp, T, words, db, hi) {
  const toks = [], wordOf = [];
  words.forEach((w, wi) => { for (const c of w) if (VOCAB[c] != null) { toks.push(VOCAB[c]); wordOf.push(wi); } });
  if (!toks.length || !T) return [];
  const S = 2 * toks.length + 1, lab = new Int32Array(S);
  for (let k = 0; k < S; k++) lab[k] = k % 2 ? toks[k >> 1] : 0;
  const skip = new Uint8Array(S); for (let k = 3; k < S; k += 2) skip[k] = lab[k] !== lab[k - 2] ? 1 : 0;
  const quiet = t => db[t] < hi - 30;
  const em = (t, k) => { const v = logp[t * NC + lab[k]]; return k % 2 && quiet(t) ? v - 10 : v; };
  let prev = new Float64Array(S).fill(NEG), cur = new Float64Array(S);
  const back = new Uint8Array(T * S);
  prev[0] = em(0, 0); if (S > 1) prev[1] = em(0, 1);
  for (let t = 1; t < T; t++) {
    const row = t * S;
    // A letter can only be reached in order; most of the song is far from any given letter.
    const lo = Math.max(0, S - 2 * (T - t) - 2);
    for (let k = 0; k < S; k++) {
      if (k < lo) { cur[k] = NEG; continue; }
      let best = prev[k], b = 0;
      if (k >= 1 && prev[k - 1] > best) { best = prev[k - 1]; b = 1; }
      if (skip[k] && prev[k - 2] > best) { best = prev[k - 2]; b = 2; }
      cur[k] = best + em(t, k); back[row + k] = b;
    }
    const x = prev; prev = cur; cur = x;
  }
  let k = S > 1 && prev[S - 2] > prev[S - 1] ? S - 2 : S - 1;
  const stateAt = new Int32Array(T);
  for (let t = T - 1; t >= 0; t--) { stateAt[t] = k; if (t) k -= back[t * S + k]; }
  const out = words.map(w => ({ w, f0: -1, f1: -1, letters: [] }));
  let last = -1;
  for (let t = 0; t < T; t++) {
    const s = stateAt[t];
    if (s % 2 === 0) continue;
    const ti = s >> 1, wd = out[wordOf[ti]];
    if (ti !== last) { wd.letters.push({ c: LETTER[toks[ti]], f: t }); if (wd.f0 < 0) wd.f0 = t; last = ti; }
    wd.f1 = t;
  }
  return refine(out.filter(w => w.f0 >= 0), db, hi);
}

// The two rules from testing (see the top of this file).
function refine(words, db, hi) {
  for (const w of words) {
    // A silent stretch (0.16 s or more) inside a word: some of its letters
    // were put down on the wrong side of a pause. The word belongs on the
    // side with most of its letters (usually after: a first letter put down
    // too early; sometimes before: a last letter put down too late).
    let run = 0, after = -1, from = -1;
    for (let u = w.f0; u <= w.f1; u++) { if (db[u] < hi - 25) run++; else { if (run >= 8) { after = u; from = u - run; } run = 0; } }
    if (after >= 0 && w.letters.filter(l => l.f < from).length > w.letters.filter(l => l.f >= after).length) {
      w.f1 = Math.max(w.f0, from - 1);
      for (const l of w.letters) if (l.f > w.f1) l.f = w.f1;
      let u = w.f0; while (u < w.f1 && db[u] < hi - 20) u++; w.f0 = u;
    } else if (after >= 0) w.f0 = after;
    else { let u = w.f0; while (u < w.f1 && db[u] < hi - 20) u++; w.f0 = u; }
  }
  for (let i = 0; i < words.length; i++) {
    // Then back to where the voice rises: the deepest dip just before, then
    // the first step at least 6 dB above it.
    const w = words[i], t = w.f0, lo = Math.max(1, t - 12, i ? words[i - 1].f0 + 3 : 0);
    if (lo >= t) continue;
    let d = lo; for (let u = lo; u <= Math.min(db.length - 1, t + 1); u++) if (db[u] < db[d]) d = u;
    let u = d; while (u < t + 2 && db[u] < db[d] + 6) u++;
    w.f0 = Math.min(u, t);
  }
  for (const w of words) {
    if (w.letters.length) { const shift = w.letters[0].f - w.f0; if (shift > 0) w.letters[0].f = w.f0; }
    for (let j = 1; j < w.letters.length; j++) if (w.letters[j].f < w.letters[j - 1].f) w.letters[j].f = w.letters[j - 1].f;
  }
  return words;
}

// Without pasted words: the letters the model hears on its own. Rougher (it
// mishears sung words), but the mouth shapes still follow the sounds.
export function heardWords(logp, T, db, hi) {
  const words = []; let w = null, prev = -1;
  for (let t = 0; t < T; t++) {
    let best = 0, bv = -Infinity;
    for (let c = 0; c < NC; c++) { const v = logp[t * NC + c]; if (v > bv) { bv = v; best = c; } }
    if (db[t] < hi - 30) best = 0;
    if (best !== prev && best !== 0) {
      const ch = LETTER[best];
      if (ch === '|' || !ch) w = null;
      else if (ch !== "'") { if (!w) { w = { w: '', f0: t, f1: t, letters: [] }; words.push(w); } w.w += ch; w.letters.push({ c: ch, f: t }); }
    }
    if (w && best !== 0) w.f1 = t;
    prev = best;
  }
  return refine(words, db, hi);
}

// Mouth shapes, the same numbers the face setup uses: 0 closed, 1 a little
// open, 2 open, 3 wide open, 4 round.
// Letters to sounds: vowel groups decide the shape (o and oo round, a wide,
// i and y open, e a little open), m, b and p close the lips, w rounds them.
const VOWELS = /^[AEIOUY]+$/;
function vowelShape(v, next) {
  if (/^(O|OO|OU|OW|OA|OE|U|UE|UI|EW|AU|AW|OI|OY)$/.test(v)) return v === 'U' && next && !/[AEIOU]/.test(next) ? 2 : 4;
  if (/^(A|AA|AH)$/.test(v)) return 3;
  if (/^(I|AI|AY|IE|EI|EY|Y|IGH)$/.test(v)) return 2;
  return 1;
}
// words: from alignWords or heardWords. Returns sounds [{ t0, t1, shape }]
// in seconds; between words the mouth follows the voice's loudness.
export function soundsFrom(words, db, hi) {
  const out = [];
  words.forEach((w, wi) => {
    const L = w.letters, end = endOf(w, wi + 1 < words.length ? words[wi + 1].f0 : db.length, db, hi);
    for (let j = 0; j < L.length;) {
      const c = L[j].c, f = L[j].f;
      let shape, len = 1, vowel = false;
      if (/[AEIOU]/.test(c) || (c === 'Y' && j > 0)) {
        vowel = true;
        while (j + len < L.length && /[AEIOUY]/.test(L[j + len].c) && L[j + len].f - f < 8) len++;
        let v = L.slice(j, j + len).map(x => x.c).join('');
        if (v.length > 1 && !VOWELS.test(v)) v = v[0];
        shape = vowelShape(v, L[j + len]?.c);
      } else if (/[MBP]/.test(c)) shape = 0;
      else if (c === 'W' || (c === 'Q' && L[j + 1]?.c === 'U')) shape = 4;
      else if (c === 'E' || c === 'Y') shape = 1;
      else shape = 1;
      // A final silent e makes no sound of its own.
      if (c === 'E' && j === L.length - 1 && j > 0) { j += len; continue; }
      const next = j + len < L.length ? L[j + len].f : end;
      out.push({ t0: f / FPS, t1: Math.max(f + 1, next) / FPS, shape, vowel, wi });
      j += len;
    }
  });
  // Singers hold the vowel: a consonant after a vowel takes only the last
  // moment before the next sound, and the vowel keeps its shape until then.
  for (let i = 1; i < out.length; i++) {
    const s = out[i], p = out[i - 1];
    if (!s.vowel && p.vowel && p.wi === s.wi) { const split = Math.max(s.t0, s.t1 - 0.07); p.t1 = split; s.t0 = split; }
  }
  // Lips closed (m, b, p) only for a moment.
  for (const s of out) if (s.shape === 0) s.t1 = Math.min(s.t1, s.t0 + 0.08);
  return out.map(({ t0, t1, shape }) => ({ t0, t1, shape }));
}
// Where a word's sound ends: the voice dropping off after its last letter,
// but never past the next word.
function endOf(w, nextF, db, hi) {
  let u = w.f1 + 1; const cap = Math.min(nextF, db.length, w.f1 + FPS * 2);
  while (u < cap && db[u] >= hi - 20) u++;
  return Math.max(w.f1 + 1, u);
}

// The voice's loudness, 0 (silent) to 1 (loud singing), every 20 ms, for the
// mouths to open and close by.
export function levelCurve(db, hi) {
  const out = new Float32Array(db.length);
  for (let i = 0; i < db.length; i++) out[i] = Math.max(0, Math.min(1, (db[i] - (hi - 35)) / 35));
  return out;
}

// The sound being sung at time t, if any (binary search).
export function soundAt(list, t) {
  let lo = 0, hi = list.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].t0 <= t) lo = m + 1; else hi = m - 1; }
  const s = list[hi]; return s && t < s.t1 ? s : null;
}
