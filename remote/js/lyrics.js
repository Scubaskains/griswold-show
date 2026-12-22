// Lines up pasted song words with the singing Griswold hears, so the faces
// make the right mouth shape for each sound. No speech recognition: we find
// the sung phrases and the start of each sung note in the voice, then match
// lyric lines to phrases by how many syllables they have.

// Mouth shapes, the same numbers the face setup uses: 0 closed, 1 a little
// open (e, ee), 2 open (i, eye), 3 wide open (a, ah), 4 round (o, oo, w).
const ROUND = /^(o|oo|ou|ow|oa|oe|u|ue|ui|eau|ew)$/, WIDE = /^(a|ah|au|aw|aa)$/, OPEN = /^(i|ai|ay|ie|igh|ei|ey|y)$/;
function shapeOf(vowels, before) {
  if (/w$/.test(before) || ROUND.test(vowels)) return 4;
  if (WIDE.test(vowels)) return 3;
  if (OPEN.test(vowels)) return 2;
  return 1;
}

// Words to syllables, roughly: one per vowel group, ignoring a silent final e.
export function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z']/g, '').replace(/'/g, '');
  if (!w) return [];
  const groups = [], re = /[aeiouy]+/g; let m;
  while ((m = re.exec(w))) groups.push({ v: m[0], at: m.index });
  if (groups.length > 1) {
    const last = groups[groups.length - 1];
    if (last.v === 'e' && last.at === w.length - 1 && !/[^aeiouy]le$/.test(w)) groups.pop();
  }
  if (!groups.length) return [{ shape: 1, close: /^[mbp]/.test(w) }];
  return groups.map((g, k) => {
    const before = w.slice(k ? groups[k - 1].at + groups[k - 1].v.length : 0, g.at);
    return { shape: shapeOf(g.v.replace(/^y(?=[aeiou])/, ''), before), close: /[mbp]$/.test(before) };
  });
}

export function parseLyrics(text) {
  return String(text || '').split(/\r?\n/)
    .map(l => l.replace(/\[[^\]]*\]/g, ' ').replace(/^\s*(verse|chorus|bridge|intro|outro|pre-?chorus|hook)\b.*:\s*$/i, '').trim())
    .filter(l => /[a-z]/i.test(l))
    .map(l => ({ text: l, syl: l.split(/\s+/).flatMap(syllables) }))
    .filter(l => l.syl.length);
}

const pct = (a, q) => { const s = Array.from(a).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] || 0; };
// Sung phrases, and the note starts inside each.
export function sungPhrases(hearing) {
  const v0 = hearing.curves?.vocal, fps = hearing.fps; if (!v0 || !fps) return [];
  const n = v0.length, v = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -1; k <= 1; k++) if (v0[i + k] != null) { s += v0[i + k]; c++; } v[i] = s / c; }
  const w = hearing.curves.voice && hearing.curves.voice.length === n ? hearing.curves.voice : v;
  const thr = Math.max(0.35, pct(v, 0.55)), out = [];
  let a = -1, gap = 0;
  for (let i = 0; i <= n; i++) {
    const on = i < n && v[i] > thr;
    if (on) { if (a < 0) a = i; gap = 0; }
    else if (a >= 0 && (++gap > fps * 0.25 || i === n)) { const b = i - gap; if ((b - a) / fps >= 0.25) out.push([a, b]); a = -1; gap = 0; }
  }
  return out.map(([a, b]) => {
    const on = [a]; const minGap = Math.round(fps * 0.12);
    // A note starts where the voice rises fastest (the fast voice curve
    // when there is one: it keeps each syllable's rise sharp).
    const d = i => w[i] - w[Math.max(0, i - 2)];
    for (let i = a + 2; i < b; i++) if (d(i) > 0.05 && d(i) >= d(i - 1) && d(i) > d(i + 1) && i - on[on.length - 1] >= minGap) on.push(i - 1);
    return { t0: a / fps, t1: b / fps, onsets: on.map(i => i / fps) };
  });
}

// Matches lines to phrases (several short lines can share a phrase, a long
// line can span two), then places each syllable on a note start.
export function alignLyrics(text, hearing) {
  const lines = parseLyrics(text), ph = sungPhrases(hearing);
  if (!lines.length || !ph.length) return { syllables: [], lines: lines.length, phrases: ph.length, matched: 0 };
  const L = lines.length, P = ph.length, INF = 1e9;
  const cost = (syl, slots, dur) => 1.5 * Math.abs(Math.log((syl + 1) / (Math.max(slots, dur * 2) + 1)));
  const dp = Array.from({ length: L + 1 }, () => new Float64Array(P + 1).fill(INF)), from = Array.from({ length: L + 1 }, () => new Array(P + 1));
  dp[0][0] = 0;
  const sylSum = (k, i) => { let s = 0; for (let x = k; x < i; x++) s += lines[x].syl.length; return s; };
  for (let j = 1; j <= P; j++) for (let i = 0; i <= L; i++) {
    const p = ph[j - 1];
    // This phrase is not a lyric line (an "ooh", or the listener got it wrong).
    let best = dp[i][j - 1] + 0.6 + (p.t1 - p.t0) * 0.15, arg = [i, j - 1];
    for (let k = Math.max(0, i - 3); k < i; k++) {
      const c = dp[k][j - 1] + cost(sylSum(k, i), p.onsets.length, p.t1 - p.t0);
      if (c < best) { best = c; arg = [k, j - 1]; }
      if (j >= 2 && i - k === 1) {
        const q = ph[j - 2], c2 = dp[k][j - 2] + cost(sylSum(k, i), q.onsets.length + p.onsets.length, p.t1 - q.t0) + 0.1 + Math.max(0, p.t0 - q.t1 - 0.4);
        if (c2 < best) { best = c2; arg = [k, j - 2]; }
      }
    }
    dp[i][j] = best; from[i][j] = arg;
  }
  // Leftover lyric lines at the end are simply not sung.
  let i = L, j = P, bestI = L; for (let x = L; x >= 0; x--) if (dp[x][P] + (L - x) * 0.5 < dp[bestI][P] + (L - bestI) * 0.5) bestI = x;
  i = bestI; const groups = [];
  while (i > 0 && j > 0) {
    const [k, jj] = from[i][j];
    if (k < i) groups.push({ lines: [k, i], ph: [jj, j] });
    i = k; j = jj;
  }
  groups.reverse();
  const out = [], lineTimes = new Array(L).fill(null);
  for (const g of groups) {
    const syl = lines.slice(g.lines[0], g.lines[1]).flatMap(l => l.syl), ps = ph.slice(g.ph[0], g.ph[1]);
    const t0 = ps[0].t0, t1 = ps[ps.length - 1].t1, ons = ps.flatMap(p => p.onsets);
    for (let x = g.lines[0]; x < g.lines[1]; x++) lineTimes[x] = { t0, t1 };
    const times = syl.length <= ons.length ? syl.map((_, k) => ons[Math.round(k * ons.length / syl.length)]) : syl.map((_, k) => t0 + (t1 - t0) * k / syl.length);
    syl.forEach((s, k) => out.push({ t0: times[k], t1: Math.min(k + 1 < times.length ? times[k + 1] : t1, times[k] + 0.6), shape: s.shape, close: s.close }));
  }
  return { syllables: out, lineTimes, lines: L, phrases: P, matched: groups.reduce((a, g) => a + g.lines[1] - g.lines[0], 0) };
}

// The syllable being sung at time t, if any.
export function syllableAt(list, t) {
  let lo = 0, hi = list.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].t0 <= t) lo = m + 1; else hi = m - 1; }
  const s = list[hi]; return s && t < s.t1 ? s : null;
}
