// Song parts for the singing faces: the pasted words are split into verses,
// choruses and so on, and the owner picks who sings each part (male lead,
// female lead, both leads, everyone, nobody). See docs/FACES.md.
import { lyricWords } from './voicealign.js';
import { parseLyrics } from './lyrics.js';

// A line that only names a part, like "[Chorus]", "Verse 2:" or "(Bridge)".
const KW = '(verse|chorus|refrain|bridge|intro|outro|pre-?chorus|hook|interlude|break|tag|coda|ending|spoken)';
const LABEL_BOX = new RegExp(`^\\s*[[(]\\s*${KW}\\b([^\\])]*)[\\])]\\s*:?\\s*$`, 'i');
const LABEL_BARE = new RegExp(`^\\s*${KW}(\\s*\\d+)?\\s*(x\\s*\\d+)?\\s*(:\\s*([a-z']+\\s*){0,3})?$`, 'i');
const labelOf = l => { const m = l.match(LABEL_BOX) || l.match(LABEL_BARE); return m ? (m[1] + (m[2] || '')).trim() : null; };
const KIND = l => /chorus|refrain|hook/i.test(l) ? (/pre/i.test(l) ? 'pre' : 'chorus') : /bridge|interlude|break/i.test(l) ? 'bridge' : /intro/i.test(l) ? 'intro' : /outro|tag|coda|ending/i.test(l) ? 'ending' : /spoken/i.test(l) ? 'spoken' : 'verse';
const NAME = { chorus: 'Chorus', pre: 'Pre-chorus', bridge: 'Bridge', intro: 'Intro', ending: 'Ending', spoken: 'Spoken part', verse: 'Verse' };
const norm = l => l.toLowerCase().replace(/[^a-z]+/g, ' ').trim();

// Parts in order: [{ label, kind, lines }]. A part ends at a blank line or a
// label line. A label with no words under it, like a second "[Chorus]",
// repeats the words of the last part with that label, because the singer
// sings them again.
export function splitParts(text) {
  const parts = []; let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const given = labelOf(raw);
    if (given) { cur = { given, lines: [] }; parts.push(cur); continue; }
    if (!/[a-z]/i.test(raw.replace(/\[[^\]]*\]/g, ''))) { if (cur && cur.lines.length) cur = null; continue; }
    if (!cur) { cur = { given: null, lines: [] }; parts.push(cur); }
    cur.lines.push(raw.trim());
  }
  // Repeats named only by their label.
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k]; if (p.lines.length || !p.given) continue;
    const kind = KIND(p.given);
    const src = parts.slice(0, k).reverse().find(q => q.lines.length && q.given && (q.given.toLowerCase() === p.given.toLowerCase() || KIND(q.given) === kind && kind === 'chorus'));
    if (src) { p.lines = src.lines.slice(); p.repeat = true; }
  }
  const list = parts.filter(p => p.lines.length);
  // No labels: parts whose words come back are the chorus.
  const keys = list.map(p => p.lines.map(norm));
  const shared = (a, b) => a.filter(l => b.includes(l)).length / Math.max(a.length, b.length);
  list.forEach((p, k) => {
    if (p.given) { p.kind = KIND(p.given); return; }
    p.kind = keys.some((o, j) => j !== k && shared(keys[k], o) >= 0.6) ? 'chorus' : 'verse';
  });
  // A short last part after a chorus is the ending.
  const last = list[list.length - 1];
  if (last && !last.given && last.kind === 'verse' && last.lines.length <= 3 && list.length > 2 && list[list.length - 2].kind === 'chorus') last.kind = 'ending';
  let verse = 0;
  const verses = list.filter(p => p.kind === 'verse').length;
  return list.map(p => {
    const label = p.kind === 'verse' ? (verses > 1 ? `Verse ${++verse}` : 'Verse') : NAME[p.kind];
    return { label, kind: p.kind, lines: p.lines, repeat: !!p.repeat };
  });
}

// The words as they are sung, with label-only repeats filled in. This is
// what gets lined up with the singing.
export function fullLyrics(text) {
  const parts = splitParts(text);
  return parts.length ? parts.map(p => p.lines.join('\n')).join('\n\n') : String(text || '');
}

// Who sings: the owner's choices for each part.
export const WHO = {
  male: 'Male lead', female: 'Female lead', both: 'Both leads', all: 'Everyone', none: 'Nobody'
};
// Short names for the buttons.
export const WHO_SHORT = {
  male: 'Male', female: 'Female', both: 'Both', all: 'Everyone', none: 'Nobody'
};
// The faces in each group. faces: [{ idx, name, voice }]. A house without a
// face set up as the female lead uses Zuzu (her usual name), or else a
// backup face.
export function singerGroups(faces) {
  const male = faces.filter(f => /male lead/.test(f.voice) && !/female/.test(f.voice));
  let female = faces.filter(f => /female lead/.test(f.voice));
  if (!female.length) female = faces.filter(f => /^zuzu$/i.test(f.name));
  if (!female.length) female = faces.filter(f => !male.includes(f)).slice(0, 1);
  const m = male.length ? male : faces.filter(f => !female.includes(f)).slice(0, 1);
  const both = [...new Set([...m, ...female])];
  return { male: m, female, both, all: faces.slice(), none: [] };
}
export const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
// The choices to show for a house: [{ value, label, names }].
export function whoChoices(faces) {
  const g = singerGroups(faces);
  return Object.keys(WHO).filter(k => k === 'none' || g[k].length).filter(k => !(k === 'both' && (g.both.length < 2 || g.both.length === g.all.length)))
    .map(k => ({ value: k, label: WHO[k], short: WHO_SHORT[k], names: k === 'none' ? 'the faces smile and blink' : andList(g[k].map(f => f.name)) }));
}
// A sensible first guess: verses take turns, male then female; the chorus
// is everyone; a bridge is both leads.
export function defaultWho(parts) {
  let v = 0;
  return parts.map(p => p.kind === 'verse' || p.kind === 'spoken' ? (v++ % 2 ? 'female' : 'male') : p.kind === 'bridge' || p.kind === 'pre' ? 'both' : 'all');
}
// A first guess at who sings each part, from how high the separated voice is
// (pitch: Hz per frame, fps frames a second, 0 for no note). Choruses and
// endings stay Everyone; a low verse is the male lead, a high one the female
// lead, in between both. Parts without enough clear notes keep the default.
export function guessWho(parts, times, pitch, fps = 50) {
  const def = defaultWho(parts);
  if (!pitch || !pitch.length) return def;
  return parts.map((p, k) => {
    if (def[k] === 'all') return 'all';
    const t = times[k]; if (!t) return def[k];
    const f = [];
    for (let i = Math.floor(t.t0 * fps); i < Math.min(pitch.length, Math.ceil(t.t1 * fps)); i++) if (pitch[i] > 0) f.push(pitch[i]);
    if (f.length < 15) return def[k];
    f.sort((a, b) => a - b);
    const mid = f[f.length >> 1];
    return mid < 175 ? 'male' : mid > 215 ? 'female' : 'both';
  });
}
// The parts of a song with the owner's choices: [{ label, kind, lines, who }].
export function songParts(song) {
  const parts = splitParts(song?.lyrics), def = defaultWho(parts), chosen = song?.parts || [];
  return parts.map((p, k) => ({ ...p, who: WHO[chosen[k]] ? chosen[k] : def[k] }));
}

// When each part is sung. words: [{ t0, t1 }] in the order of
// lyricWords(fullLyrics(...)) (from the separated voice), or lineTimes:
// [{ t0, t1 } | null] in the order of parseLyrics(fullLyrics(...)) (from the
// music alone). Returns [{ t0, t1 } | null] per part.
export function partTimes(parts, { words, lineTimes } = {}) {
  const span = list => { const ok = list.filter(Boolean); return ok.length ? { t0: Math.min(...ok.map(x => x.t0)), t1: Math.max(...ok.map(x => x.t1)) } : null; };
  if (words && words.length) {
    const counts = parts.map(p => lyricWords(p.lines.join('\n')).length), total = counts.reduce((a, b) => a + b, 0);
    // Older results may have been lined up with slightly different words:
    // then the parts share the words in proportion.
    const scale = total ? words.length / total : 1;
    let at = 0;
    return counts.map(c => { const a = Math.round(at * scale), b = Math.round((at + c) * scale); at += c; return span(words.slice(a, b)); });
  }
  if (lineTimes && lineTimes.length) {
    let at = 0;
    return parts.map(p => { const n = parseLyrics(p.lines.join('\n')).length, s = span(lineTimes.slice(at, at + n)); at += n; return s; });
  }
  return parts.map(() => null);
}

// Singing cues from the parts: [{ t0, t1, who: [idx], text }]. Null when the
// parts cannot be placed in the song (then the automatic plan is used).
export function partSingCues(parts, times, faces, duration) {
  if (!parts.length || !times.some(Boolean)) return null;
  const g = singerGroups(faces), out = [];
  parts.forEach((p, k) => {
    const t = times[k]; if (!t || p.who === 'none') return;
    const who = g[p.who] || [];
    if (!who.length) return;
    // A moment before the first word and after the last, but never into the
    // next part's singing.
    const next = times.slice(k + 1).find(Boolean), prev = times.slice(0, k).reverse().find(Boolean);
    const t0 = Math.max(prev ? (prev.t1 + t.t0) / 2 : 0, t.t0 - 0.15), t1 = Math.min(next ? (t.t1 + next.t0) / 2 : duration || t.t1 + 1, t.t1 + 0.35);
    out.push({ t0, t1, who: who.map(f => f.idx), text: `${p.label}, ${andList(who.map(f => f.name))} ${who.length > 1 ? 'sing' : 'sings'}`, part: k });
  });
  return out;
}

// For the check screen: every word with its line and part, in sung order.
// [{ w, line, part }], lines: [{ part, words: [w] }].
export function wordList(parts) {
  const words = [], lines = [];
  parts.forEach((p, pk) => p.lines.forEach(l => {
    const ws = l.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/[^A-Za-z']+/).map(w => w.replace(/^'+|'+$/g, '')).filter(w => /[A-Za-z]/.test(w));
    if (!ws.length) return;
    lines.push({ part: pk, words: ws, first: words.length });
    for (const w of ws) words.push({ w, line: lines.length - 1, part: pk });
  }));
  return { words, lines };
}
