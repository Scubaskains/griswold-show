// The show director (docs/SHOW-DIRECTOR.md). Listens to the song (listen.js),
// looks at the yard, then plans a show once: a palette, props cast as
// instruments, a cue list in three layers (base, accent, feature) plus
// blackouts, and a self-check. The player then draws that plan, locked to
// the beat. Nothing here needs a timeline from the owner.

import { singPlan, faceCells } from './faces.js';
import { YARD_LOOKS } from './looks.js';
import { alignLyrics, syllableAt } from './lyrics.js';
import { songParts, partTimes, partSingCues, fullLyrics } from './parts.js';

// ---------- colors ----------
export const COLORS = {
  'warm white': [255, 170, 80], 'bright white': [255, 255, 255], 'soft white': [255, 215, 170], 'silver': [190, 205, 230],
  'icy blue': [110, 190, 255], 'ice blue': [150, 225, 255], 'deep blue': [20, 40, 255], 'sky blue': [50, 160, 255],
  'red': [255, 16, 16], 'green': [16, 220, 50], 'gold': [255, 160, 10], 'soft gold': [255, 190, 70], 'orange': [255, 90, 0],
  'pink': [255, 50, 140], 'purple': [140, 30, 255], 'teal': [0, 220, 170], 'candy red': [255, 30, 50]
};
// Colors from the song's title, first match wins. Titles that match nothing
// get one of the general schemes below, picked from the title itself, so
// every song does not end up red and green (owner, Dec 12).
const PALETTE_RULES = [
  [/white christmas/i, ['warm white', 'icy blue', 'silver']],
  [/blue christmas/i, ['deep blue', 'ice blue', 'soft white']],
  [/grinch|mean one/i, ['green', 'red', 'bright white']],
  [/dominick|donkey|italian/i, ['green', 'bright white', 'red']],
  [/feliz navidad|navidad/i, ['green', 'bright white', 'red']],
  [/mele kalikimaka|hawaii|aloha|island/i, ['teal', 'orange', 'pink']],
  [/carol of the bells|wizards in winter|siberian|sarajevo|mad russian|tso\b|dubstep|techno|remix/i, ['purple', 'icy blue', 'bright white']],
  [/hear what i hear|wise men|three kings|we three|bethlehem|star of|starry|night divine|o holy|holy night|silent night|midnight clear/i, ['deep blue', 'gold', 'bright white']],
  [/away in a manger|first noel|nativity|little town|come all ye|adeste|o come|joy to the world|hark|angels?|gloria|hallelujah|messiah|ave maria|mary|what child|canon|pachelbel/i, ['warm white', 'soft gold', 'deep blue']],
  [/drummer boy|drum/i, ['red', 'gold', 'warm white']],
  [/jingle bell rock|rockin|rock(ing)? around|twist|swing|boogie|jazz/i, ['red', 'green', 'gold']],
  [/christmas tree|tannenbaum|evergreen|pine/i, ['green', 'gold', 'warm white']],
  [/frosty|snowman/i, ['bright white', 'sky blue', 'orange']],
  [/polar express|believe/i, ['gold', 'deep blue', 'warm white']],
  [/nutcracker|sugar ?plum|candy|sweet|peppermint|gingerbread/i, ['candy red', 'bright white', 'pink']],
  [/last christmas|all i want|mistletoe|kiss|love|underneath the tree|santa baby/i, ['pink', 'red', 'bright white']],
  [/christmas time is here|charlie brown|linus|peanuts/i, ['sky blue', 'soft white', 'gold']],
  [/chestnuts|fire|home for christmas|i.?ll be home|have yourself|merry little|warm|cozy|silver bells/i, ['warm white', 'soft gold', 'red']],
  [/rudolph|red.?nosed/i, ['red', 'bright white', 'sky blue']],
  [/jingle bells|sleigh|one horse/i, ['red', 'bright white', 'gold']],
  [/santa|claus|saint nick|st\.? nick|elf|elves|reindeer|north pole|toy/i, ['red', 'bright white', 'green']],
  [/snow|winter|wonderland|frozen|\bice\b|let it go|cold|december|frost/i, ['bright white', 'icy blue', 'deep blue']],
  [/northern|aurora|magic|dream/i, ['purple', 'teal', 'bright white']],
  [/\bstars?\b|gold|shine|light|bright|glow/i, ['gold', 'warm white', 'red']],
  [/blue/i, ['deep blue', 'ice blue', 'bright white']],
  [/holly|jolly|deck the|happy|merry|party|dance|feliz|wonderful|celebrate|fun/i, ['red', 'green', 'gold']],
  [/new year|auld lang|countdown/i, ['gold', 'silver', 'purple']]
];
// For titles no rule knows: still Christmas, never all the same.
const GENERAL = [
  ['red', 'green', 'warm white'], ['red', 'green', 'gold'], ['red', 'bright white', 'green'],
  ['warm white', 'soft gold', 'red'], ['deep blue', 'gold', 'bright white'], ['candy red', 'bright white', 'pink'],
  ['bright white', 'icy blue', 'deep blue'], ['purple', 'teal', 'bright white'], ['green', 'gold', 'warm white']
];
export const DEFAULT_PALETTE = ['red', 'green', 'warm white'];
// Named color schemes the owner can pick for a song, or for the whole show.
export const SCHEMES = [
  { name: 'Classic Christmas', colors: ['red', 'green', 'warm white'] },
  { name: 'Red, green and gold', colors: ['red', 'green', 'gold'] },
  { name: 'Warm whites', colors: ['warm white', 'soft gold', 'soft white'] },
  { name: 'Icy blues', colors: ['icy blue', 'ice blue', 'bright white'] },
  { name: 'White Christmas', colors: ['warm white', 'icy blue', 'silver'] },
  { name: 'Blue Christmas', colors: ['deep blue', 'ice blue', 'soft white'] },
  { name: 'Snowman', colors: ['bright white', 'sky blue', 'orange'] },
  { name: 'Silent night', colors: ['warm white', 'soft gold', 'deep blue'] },
  { name: 'Candy cane', colors: ['candy red', 'bright white', 'pink'] },
  { name: 'Grinch', colors: ['green', 'red', 'bright white'] },
  { name: 'Northern lights', colors: ['purple', 'teal', 'bright white'] },
  { name: 'Starry night', colors: ['deep blue', 'gold', 'bright white'] },
  { name: 'Green, white and red', colors: ['green', 'bright white', 'red'] },
  { name: 'Golden', colors: ['gold', 'warm white', 'red'] },
  { name: 'Blue lights', colors: ['deep blue', 'ice blue', 'bright white'] },
  { name: 'Santa red', colors: ['red', 'bright white', 'green'] },
  { name: 'By the fire', colors: ['warm white', 'soft gold', 'red'] },
  { name: 'Evergreen', colors: ['green', 'gold', 'warm white'] },
  { name: 'Sweetheart', colors: ['pink', 'red', 'bright white'] },
  { name: 'Drummer', colors: ['red', 'gold', 'warm white'] },
  { name: 'Sleigh bells', colors: ['red', 'bright white', 'gold'] },
  { name: 'Rudolph', colors: ['red', 'bright white', 'sky blue'] },
  { name: 'Snowy evening', colors: ['bright white', 'icy blue', 'deep blue'] },
  { name: 'Tropical', colors: ['teal', 'orange', 'pink'] },
  { name: 'Epic', colors: ['purple', 'icy blue', 'bright white'] },
  { name: 'Polar', colors: ['gold', 'deep blue', 'warm white'] },
  { name: 'Peanuts', colors: ['sky blue', 'soft white', 'gold'] },
  { name: 'New Year', colors: ['gold', 'silver', 'purple'] }
];
export const schemeName = colors => (SCHEMES.find(x => x.colors.join() === (colors || []).join()) || {}).name || 'Custom';
export const cssColor = name => `rgb(${(COLORS[name] || COLORS['warm white']).join(',')})`;
// A palette for a song from its title, unless the owner picked one.
export function suggestPalette(title) {
  // Drop track numbers and file leftovers ("01 - ", "(Official Audio)").
  const t = String(title || '').replace(/^\s*\d+\s*[-._)]\s*/, '').replace(/\((official|audio|lyric|video|remaster)[^)]*\)/gi, '');
  for (const [re, p] of PALETTE_RULES) if (re.test(t)) return p.slice();
  let h = 7; for (const ch of t.toLowerCase().replace(/[^a-z]/g, '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return t.trim() ? GENERAL[h % GENERAL.length].slice() : DEFAULT_PALETTE.slice();
}
const rgb = name => (COLORS[name] || COLORS['warm white']).map(v => v / 255);

// ---------- the yard ----------
const ROLE = { matrix: 'matrix', pixeltree: 'tree', wrapped: 'tree', tree: 'tree', roofline: 'roof', bush: 'bush', arch: 'arch', window: 'window', other: 'other', face: 'face' };
const PLURAL = { matrix: 'matrix', tree: 'trees', roof: 'rooflines', bush: 'bushes', arch: 'arches', window: 'windows', other: 'lights', face: 'faces' };
// Turns the strands into props with positions: x (0 left to 1 right, as
// seen from the street), depth (0 street to 1 house), height (0 ground, 1
// roof), area (from names like "Island Bush 2"), order and mirrored pairs.
export function describeYard(project, prep) {
  const byId = new Map(prep.strands.map(p => [p.id, p]));
  const groups = [], trees = new Map();
  for (const s of project.strands) {
    if (s.tree) { let g = trees.get(s.tree.id); if (!g) { g = { name: s.tree.name, kind: s.tree.matrix ? 'matrix' : 'pixeltree', strands: [] }; trees.set(s.tree.id, g); groups.push(g); } g.strands.push(s); }
    else groups.push({ name: s.name, kind: s.wrap ? 'wrapped' : s.kind || 'other', strands: [s] });
  }
  const allMap = groups.length && groups.every(g => g.strands.every(s => byId.get(s.id)?.onMap));
  // Street to house on one 0..1 scale from the yard map, for every bulb on it
  // (the street is along the bottom of the map).
  let g0 = Infinity, g1 = -Infinity;
  for (const p of prep.strands) if (p.onMap) for (let i = 0; i < p.n; i++) { g0 = Math.min(g0, p.gy[i]); g1 = Math.max(g1, p.gy[i]); }
  const depthOf = gy => g1 > g0 ? (g1 - gy) / (g1 - g0) : 0.5;
  for (const p of prep.strands) if (p.onMap) { p.pd = new Float32Array(p.n); for (let i = 0; i < p.n; i++) p.pd[i] = depthOf(p.gy[i]); }
  let y0 = 1, y1 = 0;
  for (const p of prep.strands) for (let i = 0; i < p.n; i++) { y0 = Math.min(y0, p.y ? p.y[i] : 0.5); y1 = Math.max(y1, p.y ? p.y[i] : 0.5); }
  const props = groups.map((g, idx) => {
    const ps = g.strands.map(s => byId.get(s.id)).filter(Boolean);
    let sx = 0, sd = 0, sh = 0, c = 0;
    const mapped = ps.length && ps.every(p => p.onMap);
    for (const p of ps) for (let i = 0; i < p.n; i++) { sx += allMap ? p.gx[i] : p.x[i]; sd += mapped ? p.pd[i] : 0; sh += p.y ? 1 - (p.y[i] - y0) / ((y1 - y0) || 1) : 0.5; c++; }
    const level = g.strands[0].level;
    const role = ROLE[g.kind] || 'other';
    const depthByRole = { matrix: 0.85, bush: 0.15, arch: 0.25, tree: 0.45, other: 0.4, window: 0.85, roof: 0.95, face: 0.4 };
    const m = /^(.*?)[\s#-]*(\d+)$/.exec(g.name.trim());
    return {
      idx, name: g.name, kind: g.kind, role, ids: g.strands.map(s => s.id), strands: ps,
      x: c ? sx / c : 0.5, depth: mapped && c ? sd / c : depthByRole[role], height: level != null ? level : role === 'roof' ? 1 : role === 'tree' ? 0.7 : c ? sh / c : 0.3,
      family: m ? m[1].trim() : g.name.trim(), num: m ? +m[2] : 0,
      cells: g.strands[0].cells || null, voice: g.strands[0].face?.voice || null
    };
  });
  // Areas: a first word shared by two or more props that is not just the kind ("Island").
  const kindWords = /^(roofline|window|arch|bush|bushes|pixel|wrapped|tree|lights?|other)$/i, first = new Map();
  for (const p of props) { const w = p.name.split(/\s+/)[0]; if (p.name.split(/\s+/).length >= 2 && !kindWords.test(w)) first.set(w, (first.get(w) || 0) + 1); }
  for (const p of props) { const w = p.name.split(/\s+/)[0]; p.area = first.get(w) >= 2 ? w : null; }
  // Left to right on one 0..1 scale for props and for every bulb, so
  // sweeps run smoothly through each strand.
  let x0 = Infinity, x1 = -Infinity;
  for (const p of prep.strands) for (let i = 0; i < p.n; i++) { const v = allMap ? p.gx[i] : p.x[i]; x0 = Math.min(x0, v); x1 = Math.max(x1, v); }
  if (!(x1 > x0)) { x0 = 0; x1 = 1; }
  for (const p of prep.strands) { p.px = new Float32Array(p.n); for (let i = 0; i < p.n; i++) p.px[i] = ((allMap ? p.gx[i] : p.x[i]) - x0) / (x1 - x0); }
  for (const p of props) p.sx = (p.x - x0) / (x1 - x0);
  // Up and down on one 0..1 scale (0 ground, 1 top) for falling and rising looks.
  // A prop marked ground, middle or high sits at that height, with a little
  // rise along its own shape. Trees reach from the ground to their tops.
  const byStrand = new Map(project.strands.map(s => [s.id, s]));
  for (const p of prep.strands) {
    p.py = new Float32Array(p.n);
    const st = byStrand.get(p.id), level = st && !st.tree && !st.wrap ? st.level : null;
    let a = 1, b = 0; if (p.y) for (let i = 0; i < p.n; i++) { a = Math.min(a, p.y[i]); b = Math.max(b, p.y[i]); }
    for (let i = 0; i < p.n; i++) {
      if (level != null) { const local = p.y && b > a ? (b - p.y[i]) / (b - a) : 0.5; p.py[i] = 0.1 + 0.8 * level + (local - 0.5) * 0.16; }
      else if (st && (st.tree || st.wrap) && p.h) p.py[i] = 0.05 + 0.9 * p.h[i];
      else p.py[i] = p.y ? 1 - (p.y[i] - y0) / ((y1 - y0) || 1) : 0.5;
    }
  }
  const roofs = props.filter(p => p.role === 'roof');
  const center = roofs.length ? roofs.reduce((a, p) => a + p.sx, 0) / roofs.length : 0.5;
  for (const p of props) { p.side = p.sx < center - 0.04 ? 'left' : p.sx > center + 0.04 ? 'right' : 'middle'; p.dist = Math.abs(p.sx - center); }
  const pairs = [];
  for (const a of props) for (const b of props) if (a.idx < b.idx && a.role === b.role && a.side !== b.side && a.side !== 'middle' && b.side !== 'middle' && Math.abs(a.dist - b.dist) < 0.08 && Math.abs(a.depth - b.depth) < 0.2) { pairs.push([a.idx, b.idx]); a.mirror = b.idx; b.mirror = a.idx; }
  const order = props.slice().sort((a, b) => a.sx - b.sx || a.num - b.num).map(p => p.idx);
  props.forEach(p => { p.rank = order.indexOf(p.idx); });
  return { props, order, center, pairs, mapped: !!allMap, areas: [...new Set(props.map(p => p.area).filter(Boolean))] };
}

// ---------- each song's own style ----------
// A seeded shuffle: the same song and take always get the same show.
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffled(list, rnd) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// Moves for each kind of prop. fast: only for songs with some pace; slow:
// only for slower songs.
const TEX = {
  tree: ['spin', 'spiral', 'rings', 'fillup', 'candy', 'pinwheel', 'wave', 'starburst'],
  // A matrix is one picture (owner, Dec 21, Home `matrixMoves`): moves drawn across
  // all of it, and the big pictures (fire, northern lights...) on it alone.
  matrix: ['pinwheel', 'rings', 'bar', 'fillup', 'checker', 'fire', 'candy', 'spin', 'aurora', 'wave', 'starburst', 'rain', 'bubbles', 'kaleido'],
  roof: ['chase', 'theater', 'comet', 'split', 'bounce', 'stripes', 'wave', 'wipe'],
  window: ['chase', 'theater', 'comet', 'split', 'bounce', 'stripes', 'wave', 'glitter'],
  bush: ['twinkle', 'glitter', 'randompop', 'pulse', 'sparkle'],
  arch: ['bounce', 'split', 'chase', 'comet', 'wipe', 'wave'],
  other: ['chase', 'pulse', 'glitter', 'wave', 'comet']
};
const FAST_ONLY = new Set(['theater', 'glitter', 'randompop', 'chase', 'starburst']), SLOW_ONLY = new Set(['wave', 'candy']);
export function songStyle(song, take, bpm) {
  let h = 2166136261; const name = String(song?.name || 'song');
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rnd = seeded(h + take * 7919), slowSong = bpm < 92, fastSong = bpm >= 128;
  const fits = f => !(slowSong && FAST_ONLY.has(f)) && !(fastSong && SLOW_ONLY.has(f) && f !== 'wave');
  const tex = {};
  for (const [r, list] of Object.entries(TEX)) { const ok = list.filter(fits); tex[r] = shuffled(ok.length >= 3 ? ok : list, rnd); }
  // The frame (roofline, windows) in verses: line moves, with the bass meter
  // as one rare choice.
  const frame = shuffled(['chase', 'theater', 'comet', 'split', 'stripes', 'wave', 'bounce', 'twinkle'].filter(fits), rnd).slice(0, 5);
  frame.splice(1 + Math.floor(rnd() * 4), 0, 'meter');
  // Shooting stars and the kaleidoscope join the big parts; northern lights,
  // bubbles and rain (lava lamp in slower songs) join the middle ones (Home moreEffects).
  const big = shuffled(['sweep', 'mirror', 'ripple', 'call', 'rise', 'depth', 'alternate', 'shooting', 'kaleido'], rnd).slice(0, 4);
  const medium = shuffled(['depth', 'rise', 'spotlight', 'alternate', 'gradient', 'sweep', 'aurora', 'bubbles', slowSong ? 'lava' : 'rain'], rnd).slice(0, 4);
  const quiet = shuffled(['breathe', 'breathe', slowSong ? 'candy' : 'spin', 'wave'], rnd)[0];
  return { tex, frame, big, medium, quiet };
}

// ---------- casting ----------
// Who plays which instrument, like a band on stage. Consistent for the song.
function castProps(yard, hearing) {
  const by = role => yard.props.filter(p => p.role === role).map(p => p.idx);
  const pick = (...roles) => { for (const r of roles) { const l = by(r); if (l.length) return l; } return []; };
  // Without singing faces, the windows glow softly with the voice.
  // A matrix leads with the trees (owner, Dec 21: it was a window before).
  const leads = [...by('tree'), ...by('matrix')];
  const cast = { lead: leads.length ? leads : pick('arch', 'other'), drums: pick('bush', 'arch'), bass: pick('roof', 'window'), vocal: by('face').length ? by('face') : by('window'), sparkle: [...by('arch'), ...by('other'), ...by('window')] };
  // One prop plays one part, as long as there is anyone else.
  const used = new Set();
  for (const k of ['lead', 'drums', 'bass', 'vocal', 'sparkle']) { const free = cast[k].filter(i => !used.has(i)); cast[k] = free.length ? free : (k === 'sparkle' || k === 'vocal' ? [] : cast[k]); cast[k].forEach(i => used.add(i)); }
  const pr = hearing.prominence || {};
  const quiet = { drums: (pr.drums ?? 1) < 0.25, bass: (pr.bass ?? 1) < 0.25, lead: (pr.other ?? 1) < 0.2, vocal: (pr.vocal ?? 1) < 0.2 };
  for (const k of Object.keys(quiet)) if (quiet[k]) cast[k + 'Quiet'] = true;
  const rest = yard.props.map(p => p.idx).filter(i => !used.has(i));
  return { ...cast, rest };
}

// ---------- hits in groups ----------
// Real shows (the owner's Light-O-Rama library, Dec 21) light whole props in
// groups of 5 to 14 (all the bushes, one side of the house) that snap on at
// full and fade, many times a second in loud parts. These are those groups:
// each kind of prop, split into left, middle and right when there are many,
// in order from left to right. The lead props (trees, the matrix) keep
// their own moves.
const PUNCH_ROLES = ['bush', 'arch', 'window', 'roof', 'other'];
function punchGroups(yard, cast) {
  const lead = new Set(cast.lead), by = new Map();
  for (const p of yard.props) if (PUNCH_ROLES.includes(p.role) && !lead.has(p.idx)) { if (!by.has(p.role)) by.set(p.role, []); by.get(p.role).push(p); }
  let groups = [];
  for (const list of by.values()) {
    list.sort((a, b) => a.rank - b.rank);
    const parts = list.length >= 10 ? 3 : list.length >= 5 ? 2 : 1;
    for (let k = 0; k < parts; k++) groups.push(list.slice(Math.round(k * list.length / parts), Math.round((k + 1) * list.length / parts)));
  }
  // One group of a few props: split it into left and right so they can take turns.
  if (groups.length === 1 && groups[0].length >= 2) { const g = groups[0]; groups = [g.slice(0, Math.ceil(g.length / 2)), g.slice(Math.ceil(g.length / 2))]; }
  const mid = g => g.reduce((a, p) => a + p.sx, 0) / g.length;
  return groups.filter(g => g.length).sort((a, b) => mid(a) - mid(b)).map(g => g.map(p => p.idx));
}
// When the hits land: each bar in calm parts, each beat in the middle ones,
// beats and drum hits (and half beats in slower songs) in the big ones.
// More Griswold adds hits, less Griswold takes them away.
function punchHits(hearing, t0, t1, pace, mood, bpm) {
  const beats = hearing.beats, down = hearing.down || 0, out = [];
  beats.forEach((t, i) => {
    if (t < t0 - 0.02 || t >= t1 - 0.02) return;
    const inBar = (((i - down) % 4) + 4) % 4;
    if (pace === 0 && inBar !== 0 && !(mood >= 0.7 && inBar === 2)) return;
    out.push({ t, down: inBar === 0, on: true });
    const next = beats[i + 1];
    if (pace === 2 && mood >= 0.4 && bpm < 125 && next && next < t1) out.push({ t: (t + next) / 2, down: false, on: false });
  });
  if (pace === 2 && mood >= 0.3 || pace === 1 && mood >= 0.75 && bpm < 110) for (const t of hearing.drumHits || []) if (t >= t0 && t < t1 - 0.02) out.push({ t, down: false, on: false });
  out.sort((a, b) => a.t - b.t || b.on - a.on);
  // Never two hits closer than about an eighth of a second.
  const keep = []; for (const h of out) { const last = keep[keep.length - 1]; if (last && h.t - last.t < 0.12) { if (h.on && !last.on) keep[keep.length - 1] = h; continue; } keep.push(h); }
  return keep;
}
const PUNCH_PATTERNS = ['turns', 'sides', 'pingpong', 'stack', 'scatter'];
const PUNCH_WORDS = { turns: 'groups take turns left to right', sides: 'left side, then right side', pingpong: 'groups bounce left and right', stack: 'groups stack up, then all together', scatter: 'groups pop around the yard' };
// Which groups each hit lights: [{ t, g: [group numbers], c: color 0 or 1 }].
function punchSeq(pat, hits, groups, pace, mood, hearing, seed) {
  const G = groups.length, all = groups.map((_, k) => k), left = all.slice(0, Math.ceil(G / 2)), right = all.slice(Math.ceil(G / 2));
  let k = -1, off = 0, bar = 0, last = -1;
  const rnd = seeded(Math.round(seed * 1000) + G);
  return hits.map(h => {
    if (h.down) bar++;
    const c = bar % 2;
    // Big parts: the whole group set hits together on each bar.
    if (pace === 2 && h.down && (mood >= 0.4 || bar % 2 === 1)) return { t: h.t, g: all, c: 0 };
    if (!h.on) { off++; return { t: h.t, g: [(last + 1 + off) % G], c: 1 - c }; }
    k++;
    let g;
    switch (pat) {
      case 'sides': g = k % 2 ? right : left; break;
      case 'pingpong': { const n = Math.max(1, 2 * G - 2), m = k % n; g = [m < G ? m : n - m]; break; }
      case 'stack': { const m = k % (G + 1); g = m < G ? all.slice(0, m + 1) : all; break; }
      case 'scatter': { let x = Math.floor(rnd() * G); if (x === last && G > 1) x = (x + 1) % G; g = [x]; break; }
      default: g = [k % G];
    }
    // More Griswold lights a second group across the yard on the beat.
    if (mood >= 0.75 && g.length === 1 && G >= 4 && pace >= 1) g = [g[0], (g[0] + Math.floor(G / 2)) % G];
    last = g[g.length - 1];
    return { t: h.t, g, c };
  });
}

// ---------- the plan ----------
const BIG = ['chorus'], QUIET = ['intro', 'outro', 'breakdown'];
export function direct(project, prep, hearing, song, opts = {}) {
  // mood: less Griswold (0, calm) to more Griswold (1, everything bigger).
  // take: which version of the show; each take picks other looks and colors.
  const mood = opts.mood ?? project.settings?.mood ?? 0.5, take = Math.max(0, opts.take | 0);
  const yard = describeYard(project, prep);
  // The whole-show colors win, then the song's own, then a suggestion from its title.
  const palette = (opts.palette && opts.palette.length === 3 ? opts.palette : song.palette && song.palette.length === 3 ? song.palette : suggestPalette(song.name)).slice();
  const P = palette.map(rgb), W = [1, 1, 1];
  const cast = castProps(yard, hearing);
  const beats = hearing.beats, period = hearing.period, all = yard.props.map(p => p.idx);
  const nameOf = list => describeWho(yard, list);
  const secs = hearing.sections;
  const maxE = Math.max(...secs.map(s => s.energy), 0.01);
  const cues = [];
  const add = c => { cues.push(c); return c; };
  const beatBefore = t => { let b = beats[0] || 0; for (const x of beats) { if (x > t - 0.02) break; b = x; } return b; };
  // Section size: quiet, medium or big. Most of the song is not big.
  // Choruses are big. Only a song with no chorus gets its loudest parts made big.
  const hasChorus = secs.some(s => s.label === 'chorus');
  secs.forEach(s => {
    s.size = QUIET.includes(s.label) ? 'quiet' : s.label === 'chorus' || (!hasChorus && s.energy >= 0.92 * maxE) ? 'big' : s.energy < 0.6 * maxE ? 'quiet' : 'medium';
    if (s.label === 'solo') s.size = 'medium';
  });
  // More Griswold: loud parts go big and fewer parts stay quiet. Less
  // Griswold: only the final chorus is whole-house big.
  if (mood >= 0.75) secs.forEach(s => { if (s.size === 'medium' && s.energy >= 0.85 * maxE && s.label !== 'solo') s.size = 'big'; else if (s.size === 'quiet' && !QUIET.includes(s.label) && s.energy >= 0.45 * maxE) s.size = 'medium'; });
  if (mood <= 0.25 && secs.some(s => s.final && s.size === 'big')) secs.forEach(s => { if (s.size === 'big' && !s.final) s.size = 'medium'; });
  // Colors per part: each kind of part leads with its own palette color, the
  // same every time it comes back.
  const lead = {}; let li = 0;
  for (const s of secs) if (!(s.group in lead)) lead[s.group] = ((s.label === 'chorus' ? 0 : ++li) + take) % 3;
  const colorsFor = s => { const k = lead[s.group]; return [P[k], P[(k + 1) % 3], P[(k + 2) % 3]]; };
  const names = { c0: s => palette[lead[s.group]], c1: s => palette[(lead[s.group] + 1) % 3] };
  // This song's own mix of effects (owner, Dec 11: songs looked alike). A
  // seed from the title and the take shuffles every list, and the tempo
  // picks which moves suit the song, so no two songs run the same order.
  const style = songStyle(song, take, hearing.bpm || 120);
  // Spatial looks used for big parts, one per 4 bar phrase, same order every chorus.
  const BIG_LOOKS = yard.props.length >= 3 ? style.big : ['rings', 'chase', 'fillup', 'stripes'];
  const MED_LOOKS = style.medium;
  // What each prop does inside a yard-wide look: trees spin and spiral,
  // windows and rooflines chase, bushes glitter. tex(group, step, who):
  // { prop index: effect } for the props in who.
  const groupNo = {}; for (const s of secs) if (!(s.group in groupNo)) groupNo[s.group] = Object.keys(groupNo).length;
  const tex = (deckStep, who, big) => { const m = {}; for (const i of who) { const r = yard.props[i].role, d = style.tex[r]; if (!d || !d.length) continue; const list = big ? d : d.filter(x => x !== 'starburst'); m[i] = list[deckStep % list.length]; } return m; };
  const texWords = m => { const by = new Map(); for (const [i, f] of Object.entries(m)) { const r = yard.props[i].role; if (!by.has(r)) by.set(r, f); } return [...by].map(([r, f]) => `${PLURAL[r] || r} ${effectName(f).toLowerCase()}`).join(', '); };
  // A slow song gets firelight and heartbeats in its quiet parts; a wintry
  // palette gets snowfall at the end.
  const slow = (hearing.bpm || 120) < 88, wintry = palette.some(n => /white|blue|silver/.test(n)) && !palette.includes('red');
  const warmName = n => /warm|gold|orange|red/.test(n);
  const phrasesIn = s => hearing.phrases.filter(p => p.t0 >= s.t0 - 0.01 && p.t0 < s.t1 - 0.01);
  // Hits (owner, Dec 21, from the study of real Light-O-Rama shows): bushes,
  // arches, windows and the roof snap on at full in groups and fade, taking
  // turns on the beat. Louder parts get more hits, not more lights.
  const groups = punchGroups(yard, cast), punchers = groups.flat();
  const usePunch = groups.length >= 2;
  const punchDone = new Set();
  const punch = (s, label, C) => {
    if (!usePunch) return;
    const phs = phrasesIn(s).length ? phrasesIn(s) : [{ t0: s.t0, t1: s.t1 }];
    const bpm = hearing.bpm || 120, pace = s.size === 'big' ? 2 : s.size === 'medium' ? 1 : 0;
    phs.forEach((ph, k) => {
      const hits = punchHits(hearing, ph.t0, ph.t1, pace, mood, bpm);
      if (!hits.length) return;
      const pat = PUNCH_PATTERNS[(groupNo[s.group] * 3 + k + take) % PUNCH_PATTERNS.length];
      // How long a hit stays lit: held at full, then a fade. A group stays on
      // about half the time it waits for its next turn, so about half the house is lit.
      const G = groups.length, fade = pace === 2 ? period * (s.final ? 2 : 1.5) : pace === 1 ? Math.min(period * 4, Math.max(period, period * G * 0.55)) : period * 4;
      const seq = punchSeq(pat, hits, groups, pace, mood, hearing, ph.t0);
      // The final chorus is the biggest: two groups light on every hit.
      if (s.final && G >= 3) for (const h of seq) if (h.g.length === 1) h.g = [h.g[0], (h.g[0] + Math.floor(G / 2)) % G];
      add({ t0: ph.t0, t1: ph.t1, layer: 'base', who: punchers, fx: 'punch', pattern: pat, groups, hits: seq, fade, col: [C[0], C[1]], bri: pace ? 1 : 0.75,
        text: `${label}, ${describeWho(yard, punchers)}, ${PUNCH_WORDS[pat]} ${pace === 2 ? 'on every hit' : pace === 1 ? 'on the beat' : 'on each bar'}` });
    });
    punchDone.add(s);
  };
  secs.forEach((s, si) => {
    const C = colorsFor(s), next = secs[si + 1], prev = secs[si - 1];
    const label = s.label === 'chorus' && s.final ? 'final chorus' : s.label;
    if (s.size === 'quiet' && (s.label === 'intro' || si === 0)) {
      // The opening builds (owner, Dec 11: starts were too small and calm):
      // the lead props first, then more props each phrase, spreading out
      // from the middle, so the whole yard glows softly before the song
      // takes off. More Griswold builds faster and brighter.
      const order = [...new Set([...cast.lead, ...yard.props.slice().sort((a, b) => a.dist - b.dist).map(p => p.idx)])];
      const phs = phrasesIn(s).length ? phrasesIn(s) : [{ t0: s.t0, t1: s.t1 }];
      const f = slow && warmName(names.c0(s)) ? 'flicker' : 'breathe';
      phs.forEach((ph, k) => {
        const share = Math.min(1, ((k + 1) / phs.length) * (0.7 + 0.6 * mood));
        const who = order.slice(0, Math.max(cast.lead.length || 1, Math.ceil(order.length * share)));
        const mx = who.filter(i => yard.props[i].role === 'matrix');
        add({ t0: ph.t0, t1: ph.t1, layer: 'base', who, fx: f, ...(mx.length ? { tex: Object.fromEntries(mx.map(i => [i, 'drift'])), texFloor: 0.35 } : {}), col: [C[0], C[2]], bri: 0.35 + 0.25 * (k + 1) / phs.length, text: `${label}, building up: ${who.length === all.length ? 'the whole yard' : nameOf(who)}, ${f === 'flicker' ? 'warm firelight' : 'slow breathe'} in ${names.c0(s)}` });
      });
      if (cast.sparkle.length) add({ t0: phs[phs.length - 1].t0, t1: s.t1, layer: 'accent', who: cast.sparkle, fx: 'twinkle', col: [P[2]], bri: 0.35, text: `${label}, ${nameOf(cast.sparkle)}, twinkle as it builds` });
    } else if (s.size === 'quiet') {
      // A spotlight: the lead props (or one prop near the middle) glow alone,
      // handing off each phrase if there are several.
      const pool = cast.lead.length ? cast.lead : [yard.props.slice().sort((a, b) => a.dist - b.dist)[0]?.idx].filter(x => x != null);
      phrasesIn(s).forEach((ph, k) => {
        const who = pool.length > 1 && s.label !== 'intro' ? [pool[(k + take) % pool.length]] : pool;
        let f = slow && s.label === 'breakdown' ? 'heartbeat' : slow && warmName(names.c0(s)) && s.label !== 'outro' ? 'flicker' : 'breathe';
        // Some songs' quiet parts move slowly instead of breathing.
        if (f === 'breathe' && style.quiet !== 'breathe' && who.every(i => yard.props[i].role === 'tree')) f = style.quiet;
        // A matrix drifts slowly in the song's colors instead of one flat color.
        if (f === 'breathe' && who.every(i => yard.props[i].role === 'matrix')) f = 'drift';
        add({ t0: ph.t0, t1: ph.t1, layer: 'base', who, fx: f, col: [C[0], C[2]], bri: s.label === 'breakdown' ? 0.45 : 0.35, text: `${label}, ${nameOf(who)} only, ${({ breathe: 'slow breathe', heartbeat: 'heartbeat', flicker: 'warm firelight' })[f] || effectName(f).toLowerCase()} in ${names.c0(s)}` });
      });
      if (!QUIET.includes(s.label)) punch(s, label, C);
      if (s.label === 'outro' && wintry) add({ t0: s.t0, t1: s.t1, layer: 'accent', who: all, fx: 'snowfall', col: [W, C[1]], bri: 0.5, text: `${label}, whole yard, gentle snowfall` });
      else if (s.label === 'outro' && cast.sparkle.length) add({ t0: s.t0, t1: s.t1, layer: 'accent', who: cast.sparkle, fx: 'twinkle', col: [P[2]], bri: 0.3, text: `${label}, ${nameOf(cast.sparkle)}, gentle twinkle` });
    } else if (s.size === 'medium') {
      // Frame the house dimly; the cast plays on top (accents below).
      const frame = cast.bass.filter(i => !usePunch || !punchers.includes(i));
      punch(s, label, C);
      // The frame gets this song's line moves, a new one every 8 bars (the
      // meter, which follows the bass, at most once a song).
      if (frame.length) {
        const phs = phrasesIn(s).length ? phrasesIn(s) : [{ t0: s.t0, t1: s.t1 }];
        for (let k = 0; k < phs.length; k += 2) {
          const f = style.frame[(groupNo[s.group] * 2 + k / 2) % style.frame.length], t1 = (phs[k + 1] || phs[k]).t1;
          add({ t0: phs[k].t0, t1, layer: 'base', who: frame, fx: f, curve: 'bass', col: [C[1], C[2]], bri: 0.55, text: `${label}, ${nameOf(frame)}, ${f === 'meter' ? 'pulse with the bass' : effectName(f).toLowerCase()} in ${names.c1(s)}` });
        }
      }
      // The first verse keeps the rest of the yard softly lit, so the song
      // does not drop back to a few props right after the opening.
      const early = secs.slice(0, si).every(x => x.label === 'intro' || x.size === 'quiet');
      const restLit = all.filter(i => !cast.lead.includes(i) && !frame.includes(i) && !(usePunch && punchers.includes(i)));
      if (early && restLit.length && cast.lead.length) add({ t0: s.t0, t1: s.t1, layer: 'base', who: restLit, fx: 'twinkle', col: [C[1], C[2]], bri: 0.3, text: `${label}, ${nameOf(restLit)}, soft twinkle in ${names.c1(s)} behind the lead` });
      phrasesIn(s).forEach((ph, k) => {
        const look = MED_LOOKS[(k + (s.n || 1) - 1 + take * 2) % MED_LOOKS.length], who = cast.lead.length ? cast.lead : cast.rest;
        if (!who.length) return;
        const step = groupNo[s.group] * 3 + Math.floor(k / 2);
        if (who.length === 1) {
          // One lead prop: its own moves.
          const f = tex(step, who, false)[who[0]] || ['spin', 'comet', 'bounce'][(k + take) % 3];
          add({ t0: ph.t0, t1: ph.t1, layer: 'base', who, fx: f, col: [C[0], C[1]], bri: 0.5, text: `${label}, ${nameOf(who)}, ${effectName(f).toLowerCase()} in ${names.c0(s)}` });
          return;
        }
        const m = YARD_LOOKS[look] ? {} : tex(step, who, false); // a picture across the yard stays clean
        add({ t0: ph.t0, t1: ph.t1, layer: 'base', who, fx: look, tex: m, col: [C[0], C[1]], bri: 0.5, text: `${label}, ${nameOf(who)}, ${lookName(look, who.length)} in ${names.c0(s)}${Object.keys(m).length ? `; inside, ${texWords(m)}` : ''}` });
      });
      if (s.label === 'solo' || hearing.moments.some(m => m.kind === 'solo' && m.t < s.t1 && m.t1 > s.t0)) {
        const who = cast.lead.length ? cast.lead : all;
        add({ t0: s.t0, t1: s.t1, layer: 'feature', who, fx: 'spin', col: [C[0], W], bri: 1, text: `${label}, solo, ${nameOf(who)} in the spotlight, everything else drops back` });
      }
    } else {
      // Big: the whole yard moves, one spatial look per phrase. The frame
      // stays on so the house reads as one picture.
      const bigBri = s.final ? 1 : 0.85, moving = usePunch ? all.filter(i => !punchers.includes(i)) : all;
      punch(s, label, C);
      if (moving.length) phrasesIn(s).forEach((ph, k) => {
        const look = BIG_LOOKS[(k + take) % BIG_LOOKS.length];
        const m = YARD_LOOKS[look] ? {} : tex(groupNo[s.group] * 5 + k + (s.final ? 2 : 0), moving.filter(i => yard.props[i].role !== 'face'), true);
        add({ t0: ph.t0, t1: ph.t1, layer: 'base', who: moving, fx: look, tex: m, texFloor: s.final ? 0.8 : 0.5, col: [C[0], C[1]], bri: bigBri, floor: s.final ? 0.4 : 0.25, text: `${label}, ${moving.length === all.length ? 'whole yard' : nameOf(moving)}, ${lookName(look, moving.length)} in ${names.c0(s)} and ${names.c1(s)}${Object.keys(m).length ? `; inside, ${texWords(m)}` : ''}` });
      });
      if (s.final && cast.sparkle.length) add({ t0: s.t0, t1: s.t1, layer: 'accent', who: cast.sparkle, fx: 'sparkle', col: [W], bri: 1, text: `${label}, ${nameOf(cast.sparkle)}, white sparkle on top` });
      // Anticipation: a blackout on the last beat before the big part, unless
      // the music already stops or a drum fill leads in.
      const leadIn = hearing.moments.some(m => (m.kind === 'stop' || m.kind === 'fill') && m.t1 > s.t0 - period * 1.5 && m.t < s.t0 + 0.05);
      if (prev && prev.size !== 'big' && !leadIn) {
        const b = beatBefore(s.t0);
        add({ t0: b, t1: s.t0, layer: 'blackout', who: all, fx: 'off', text: 'blackout, 1 beat' });
      }
    }
    // Rhythm: drums and bass accents in medium and big parts.
    if (s.size !== 'quiet') {
      if (cast.drums.length && !cast.drumsQuiet && !(usePunch && cast.drums.every(i => punchers.includes(i)))) add({ t0: s.t0, t1: s.t1, layer: 'accent', who: cast.drums, fx: s.size === 'big' ? 'hop' : 'hits', hits: hearing.drumHits.filter(t => t >= s.t0 && t < s.t1), col: [C[s.size === 'big' ? 1 : 0]], bri: s.size === 'big' ? 1 : 0.6, text: `${label}, ${nameOf(cast.drums)}, ${s.size === 'big' ? 'hop left to right on the drums' : 'pulse on the drums'}` });
      const vocal = cast.vocal.filter(i => !(usePunch && punchers.includes(i)));
      if (vocal.length && !cast.vocalQuiet) add({ t0: s.t0, t1: s.t1, layer: 'accent', who: vocal, fx: 'voice', curve: 'vocal', col: [P[2]], bri: 0.5, text: `${label}, ${nameOf(vocal)}, soft glow with the singing` });
    }
  });
  // Singing faces: who sings when, like a vocal group.
  // With the words pasted, the owner picks who sings each part (parts.js);
  // an instrumental song has no singing at all.
  const faceProps = yard.props.filter(p => p.role === 'face' && p.cells);
  const singers = faceProps.map(p => ({ idx: p.idx, name: p.name, voice: p.voice }));
  let lined = null;
  if (faceProps.length && !song?.instrumental && !opts.voice && song?.lyrics) { try { lined = alignLyrics(fullLyrics(song.lyrics), hearing); } catch (e) { lined = null; } }
  let singCues = null;
  if (song?.instrumental) singCues = [];
  else if (faceProps.length && song?.lyrics) {
    const parts = songParts(song);
    singCues = partSingCues(parts, partTimes(parts, { words: opts.voice?.wordTimes, lineTimes: lined?.lineTimes }), singers, hearing.duration);
  }
  for (const c of singCues || singPlan(singers, secs, phrasesIn, song?.singers || 'auto')) {
    const sec = secs.find(s => c.t0 >= s.t0 - 0.01 && c.t0 < s.t1);
    add({ t0: c.t0, t1: c.t1, layer: 'sing', who: c.who, fx: 'sing', text: `${sec ? (sec.final ? 'final chorus' : sec.label) : 'song'}, ${c.text}` });
  }
  // Moments: where the choreography happens.
  for (let m of hearing.moments) {
    const sec = secs.find(s => m.t >= s.t0 - 0.15 && m.t < s.t1 - 0.15) || secs.find(s => m.t >= s.t0 && m.t < s.t1) || secs[0];
    // A hit a moment before a big part belongs to its first beat.
    if ((m.kind === 'hit' || m.kind === 'crash' || m.kind === 'drop') && sec.size === 'big' && m.t < sec.t0 && sec.t0 - m.t < 0.16) m = { ...m, t: sec.t0 };
    if (m.kind !== 'stop' && m.kind !== 'pause' && cues.some(c => c.layer === 'blackout' && m.t >= c.t0 && m.t < c.t1 - 0.02)) continue;
    const C = colorsFor(sec);
    if (m.kind === 'stop' || m.kind === 'pause') add({ t0: m.t, t1: m.t1, layer: 'blackout', who: all, fx: 'off', text: `sudden stop, all dark for ${fmtDur(m.t1 - m.t)}` });
    else if (m.kind === 'fill' && cast.drums.length) add({ t0: m.t, t1: m.t1, layer: 'feature', who: cast.drums, fx: 'hop', hits: m.hits, col: [W, C[0]], bri: 1, dim: 0.15, text: `drum fill, ${nameOf(cast.drums)}, hop left to right on each hit` });
    else if ((m.kind === 'hit' || m.kind === 'crash' || m.kind === 'drop') && sec.size === 'big' && Math.abs(m.t - sec.t0) < period * 1.5) {
      if (cues.some(c => c.fx === 'flash' && c.who.length === all.length && Math.abs(c.t0 - m.t) < period * 1.5)) continue;
      const strobe = sec.final && mood > 0.55;
      add({ t0: m.t, t1: m.t + period * (strobe ? 2 : 1), layer: 'feature', who: all, fx: strobe ? 'strobe' : 'flash', col: [W], bri: 1, dim: 1, text: `${sec.final ? 'final chorus' : sec.label} hit, whole house, ${strobe ? 'strobe' : 'flash'}` });
      add({ t0: m.t + period, t1: m.t + period * 5, layer: 'feature', dim: 1, who: all, fx: 'shockwave', col: [C[1]], bri: 1, text: 'shockwave out from the middle' });
    } else if (m.kind === 'crash' && sec.final && !slow && mood > 0.6 && m.s >= 0.5) {
      add({ t0: m.t, t1: m.t + period * 2, layer: 'feature', dim: 0.5, who: all, fx: 'lightning', col: [W], bri: 1, text: 'cymbal crash, lightning across the yard' });
    } else if (m.kind === 'drop' && sec.size !== 'quiet' && cast.lead.some(i => yard.props[i].role === 'tree' || yard.props[i].role === 'matrix')) {
      const trees = cast.lead.filter(i => yard.props[i].role === 'tree' || yard.props[i].role === 'matrix');
      add({ t0: m.t, t1: m.t + period * 2, layer: 'feature', dim: 0.4, who: trees, fx: 'starburst', col: [W, C[0]], bri: 1, text: `bass drop, ${nameOf(trees)}, starburst` });
    } else if ((m.kind === 'crash' || m.kind === 'hit') && sec.size !== 'quiet' && cast.drums.length && m.s >= 0.5) {
      add({ t0: m.t, t1: m.t + period, layer: 'feature', dim: 1, who: cast.drums, fx: 'flash', col: [W], bri: 1, text: `${m.kind === 'crash' ? 'cymbal crash' : 'big hit'}, ${nameOf(cast.drums)} flash` });
    } else if (m.kind === 'riff' && cast.lead.length && sec.size !== 'quiet') {
      add({ t0: m.t, t1: m.t1, layer: 'accent', who: cast.lead, fx: 'spiral', hits: m.hits, col: [C[1], W], bri: 1, text: `guitar riff, ${nameOf(cast.lead)}, spiral` });
    } else if (m.kind === 'solo' && cast.lead.length) {
      // handled as a feature in its section
    } else if (m.kind === 'build') {
      add({ t0: m.t, t1: m.t1, layer: 'accent', who: all, fx: 'cascade', col: [C[0]], bri: 0.8, text: `build, props light up one after another, left to right` });
    }
  }
  // The very end: if the song ends on a hit, a big finish, then a fade.
  const end = hearing.duration, lastHit = hearing.moments.filter(m => m.kind === 'hit' && m.t > end - 6).pop();
  if (lastHit) {
    add({ t0: lastHit.t, t1: lastHit.t + period, layer: 'feature', who: all, fx: 'flash', col: [W], bri: 1, dim: 1, text: 'last note, whole house flash' });
    const fw = mood >= 0.4 && end - lastHit.t > period * 6;
    if (fw) add({ t0: lastHit.t + period, t1: lastHit.t + period * 5, layer: 'feature', who: all, fx: 'fireworks', col: [P[0], P[1]], bri: 1, dim: 0, text: 'fireworks over the house' });
    add({ t0: lastHit.t + period * (fw ? 5 : 1), t1: Math.min(end, lastHit.t + period * (fw ? 11 : 9)), layer: 'feature', who: all, fx: 'fadeout', col: [P[0]], bri: 1, dim: 1, text: `fade out in ${palette[0]}` });
  }
  // Brightness follows the setting too: calmer is softer, more is brighter.
  const glow = 0.7 + 0.6 * mood;
  for (const c of cues) if (c.bri != null && c.layer !== 'blackout') c.bri = Math.min(1, +(c.bri * glow).toFixed(3));
  cues.sort((a, b) => a.t0 - b.t0 || layerRank(a.layer) - layerRank(b.layer));
  const plan = { version: 1, palette, P, cast, yard, cues, hearing, mood, take, beats, period, down: hearing.down, mouthShift: opts.mouthShift || 0, instrumental: !!song?.instrumental };
  // Pasted song words, lined up with the singing, give the faces real mouth shapes.
  // Best: the singer's voice, separated from the music and matched letter by
  // letter (voice.js). Otherwise the pasted words spread over the singing.
  if (song?.instrumental) plan.words = null;
  else if (faceProps.length && opts.voice) {
    const v = opts.voice;
    plan.voice = v;
    plan.words = { syllables: v.sounds, voice: true, fromLyrics: v.fromLyrics, matched: v.words || 0, lines: v.words || 0 };
  } else if (faceProps.length && song?.lyrics) plan.words = lined;
  plan.checks = selfCheck(plan, prep);
  // Fix what the check flags, then check again.
  if (fixPlan(plan)) plan.checks = selfCheck(plan, prep);
  return plan;
}
const layerRank = l => ({ base: 0, sing: 0.5, accent: 1, feature: 2, blackout: 3 })[l] ?? 0;
function lookName(look, n) {
  return ({ sweep: 'sweep left to right', mirror: 'mirror, rushing in to the middle', ripple: 'ripples out from the trees', call: 'call and response, left then right', pulse: 'pulse on the beat', rings: 'rings rising on the beat', fillup: 'fill up on each bar', chase: 'chase on the beat', stripes: 'sliding stripes', depth: 'depth wave from the street to the house', rise: 'waves rising from the ground to the roof', spotlight: 'spotlight handing off', alternate: 'alternating on the beat', gradient: 'slow color roll', spin: 'slow spin' })[look] || effectName(look).toLowerCase();
}
function fmtDur(s) { return s < 1.5 ? `${Math.max(1, Math.round(s * 10) / 10)} seconds`.replace(/^1 seconds/, '1 second') : `${Math.round(s)} seconds`; }
export function fmtTime(t) { t = Math.max(0, Math.round(t)); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; }
function describeWho(yard, list) {
  if (!list || !list.length) return 'nothing';
  if (list.length === yard.props.length && list.length > 2) return 'whole yard';
  const ps = list.map(i => yard.props[i]);
  if (ps.length === 1) return ps[0].name;
  const fam = new Set(ps.map(p => p.family));
  if (fam.size === 1) { const f = [...fam][0]; return /s$/.test(f) ? f : f + (/(sh|ch|x)$/i.test(f) ? 'es' : 's'); }
  const roles = new Set(ps.map(p => p.role));
  if (roles.size === 1) { const r = [...roles][0], allOfRole = yard.props.filter(p => p.role === r).length === ps.length; return (allOfRole ? 'all ' : '') + PLURAL[r]; }
  return ps.length <= 3 ? ps.map(p => p.name).join(', ') : `${ps.length} props`;
}

// The cue list, as plain lines like "0:43 chorus hit, whole house, flash".
export function cueList(plan) {
  return plan.cues.filter(c => c.layer !== 'base' || true).map(c => ({ t: c.t0, line: `${fmtTime(c.t0)} ${c.text}`, layer: c.layer }));
}

// ---------- drawing the plan ----------
const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
function hash(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
// Musical time: beat number (with fraction) and bar number.
function beatAt(plan, t) {
  const b = plan.beats; if (!b.length) return t / plan.period;
  let lo = 0, hi = b.length - 1;
  if (t < b[0]) return (t - b[0]) / plan.period;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1; }
  const next = b[lo + 1] ?? b[lo] + plan.period;
  return lo + (t - b[lo]) / Math.max(0.05, next - b[lo]);
}
const MOUTH_LEAD = 0.05;
// The separated voice's loudness (voice.js), 50 steps a second.
function voiceAt(plan, name, t) { const c = plan.voice[name]; return c[Math.max(0, Math.min(c.length - 1, Math.round(t * plan.voice.fps)))] || 0; }
function curveAt(plan, name, t) { const c = plan.hearing.curves?.[name]; if (!c) return 0.5; return c[Math.max(0, Math.min(c.length - 1, Math.round(t * plan.hearing.fps)))]; }

// Fills out (Map strandId -> Uint8Array RGB) for song time t.
export function renderPlan(plan, prep, t, out) {
  const yard = plan.yard, props = yard.props, beat = beatAt(plan, t), bar = (beat - plan.down) / 4;
  const active = plan.cues.filter(c => t >= c.t0 && t < c.t1);
  const byStrand = new Map(prep.strands.map(p => [p.id, p]));
  // Who is featured right now: everyone else drops back.
  const feats = active.filter(c => c.layer === 'feature'), featured = new Set(feats.flatMap(c => c.who));
  const dimOthers = feats.length ? Math.min(...feats.map(c => c.dim ?? 0.25)) : 1;
  const black = active.some(c => c.layer === 'blackout');
  const ctx = { t, beat, bar, plan, yard };
  for (const pr of props) {
    const base = active.filter(c => c.layer === 'base' && c.who.includes(pr.idx));
    const acc = active.filter(c => c.layer === 'accent' && c.who.includes(pr.idx));
    const fea = feats.filter(c => c.who.includes(pr.idx));
    const k = featured.size && !featured.has(pr.idx) ? dimOthers : 1;
    for (const sid of pr.ids) {
      const s = byStrand.get(sid); if (!s) continue;
      let a = out.get(sid); if (!a || a.length !== s.n * 3) { a = new Uint8Array(s.n * 3); out.set(sid, a); }
      for (let i = 0; i < s.n; i++) {
        let r = 0, g = 0, b = 0;
        if (!black) {
          for (const c of base) { const v = fxAt(c, pr, s, i, ctx); if (v) { r = Math.max(r, v[0]); g = Math.max(g, v[1]); b = Math.max(b, v[2]); } }
          for (const c of acc) { const v = fxAt(c, pr, s, i, ctx); if (v) { r = Math.max(r, v[0]); g = Math.max(g, v[1]); b = Math.max(b, v[2]); } }
          r *= k; g *= k; b *= k;
          for (const c of fea) { const v = fxAt(c, pr, s, i, ctx); if (v) { r = Math.max(r, v[0]); g = Math.max(g, v[1]); b = Math.max(b, v[2]); } }
        }
        a[i * 3] = clamp(r) * 255; a[i * 3 + 1] = clamp(g) * 255; a[i * 3 + 2] = clamp(b) * 255;
      }
      if (pr.cells && !black) {
        const ms = plan.mouthShift || 0;
        const sec = plan.hearing.sections.find(x => t >= x.t0 && t < x.t1);
        faceCells(pr.cells, a, { t, idx: pr.idx, syl: plan.words ? syllableAt(plan.words.syllables, t + (plan.voice ? MOUTH_LEAD : 0) - ms) : null, singing: active.some(c => c.layer === 'sing' && c.who.includes(pr.idx)),
          level: plan.voice ? voiceAt(plan, 'level', t + MOUTH_LEAD - ms) : curveAt(plan, 'vocal', t - ms), exact: !!plan.voice,
          // A little early, so the mouth lines up once the lights get the message.
          // ms: the owner's timing slider (later is positive).
          open: plan.voice ? null : plan.hearing.curves?.mouth ? curveAt(plan, 'mouth', t + MOUTH_LEAD - ms) : null,
          palette: (plan.P[0] || [1, 1, 1]).map(v => v * 255), big: sec && sec.size === 'big', ending: t > plan.hearing.duration - 3 });
      }
    }
  }
  return out;
}

// A yard-wide look with each prop's own move inside it (c.tex): the look
// gives the color and where the light is, the move shapes it along the prop.
const texCues = new WeakMap(), orderCache = new WeakMap(), punchCache = new WeakMap();
// Each prop's hit times in a hits-in-groups cue, worked out once.
function punchTimes(c) {
  let m = punchCache.get(c); if (m) return m;
  const per = new Map();
  for (const h of c.hits || []) for (const g of h.g) for (const i of c.groups[g] || []) { if (!per.has(i)) per.set(i, { t: [], c: [] }); const e = per.get(i); e.t.push(h.t); e.c.push(h.c); }
  m = per; punchCache.set(c, m); return m;
}
function fxAt(c, pr, s, i, ctx) {
  const base = fx(c, pr, s, i, ctx), name = c.tex && c.tex[pr.idx];
  if (!name || !base) return base;
  let m = texCues.get(c); if (!m) { m = {}; texCues.set(c, m); }
  const tc = m[name] || (m[name] = { ...c, fx: name, tex: null, col: [[1, 1, 1], [0, 0, 0]], bri: 1, floor: 0, local: true });
  const lo = c.texFloor ?? 0.22, tv = fx(tc, pr, s, i, ctx), k = lo + (1 - lo) * (tv ? Math.max(tv[0], tv[1], tv[2]) : 0);
  return [base[0] * k, base[1] * k, base[2] * k];
}
// One effect at one bulb. Returns [r,g,b] in 0..1, or null for dark.
// Timing is in beats and bars, so everything steps with the music.
function fx(c, pr, s, i, ctx) {
  const { t, beat, bar, plan, yard } = ctx;
  const u = s.n > 1 ? i / (s.n - 1) : 0;
  const col = c.col || [[1, 1, 1]], c0 = col[0], c1 = col[1] || col[0], bri = c.bri ?? 1;
  const lt = t - c.t0, len = Math.max(0.01, c.t1 - c.t0), frac = lt / len;
  const lb = beat - beatAt(plan, c.t0); // beats since the cue started
  const px = s.px ? s.px[i] : pr.sx; // left to right position of this bulb
  const sc = (v, color = c0) => v <= 0 ? null : [color[0] * v * bri, color[1] * v * bri, color[2] * v * bri];
  const beatPh = beat - Math.floor(beat), barPh = bar - Math.floor(bar);
  const n = c.who.length, fl = c.floor ?? 0.12;
  // The cue's props in order from left to right, worked out once per cue.
  let oc = orderCache.get(c);
  if (!oc || oc.yard !== yard) { const ord = c.who.slice().sort((a, b) => yard.props[a].rank - yard.props[b].rank); oc = { yard, ordered: ord, pos: new Map(ord.map((x, k) => [x, k])) }; orderCache.set(c, oc); }
  const ordered = oc.ordered, opos = oc.pos.get(pr.idx) ?? -1;
  // The big whole-yard pictures (looks.js): their time runs with the beat, so a fast song moves faster.
  if (s.mu) { const v = matrixMove(c, s, i, ctx, sc, c0, c1, fl, lt, frac, lb, beatPh, barPh); if (v !== undefined) return v; }
  const big = YARD_LOOKS[c.fx], alone = s.mu && (c.local || n === 1);
  if (big && alone) { const v = big(s.mu[i], s.mv[i], s.mv[i], beat * 0.5, 0.5, [c0, c1, col[2] || (plan.P && plan.P[2]) || c1], c.fx === 'rainbow' ? Math.min(1, frac * 1.6) : null); return v ? [v[0] * bri, v[1] * bri, v[2] * bri] : null; }
  if (big) { const v = big(px, s.py ? s.py[i] : u, s.h ? s.h[i] : u, beat * 0.5, yard.center, [c0, c1, col[2] || (plan.P && plan.P[2]) || c1], c.fx === 'rainbow' ? Math.min(1, frac * 1.6) : null); return v ? [v[0] * bri, v[1] * bri, v[2] * bri] : null; }
  switch (c.fx) {
    case 'off': return null;
    case 'on': return sc(1);
    case 'punch': {
      // Hits in groups: the prop snaps on at full and fades.
      const hs = punchTimes(c).get(pr.idx); if (!hs) return null;
      let lo = 0, hi = hs.t.length - 1; if (hi < 0 || hs.t[0] > t) return null;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (hs.t[m] <= t) lo = m; else hi = m - 1; }
      const d = t - hs.t[lo], hold = c.fade * 0.4; if (d > c.fade) return null;
      return sc(d <= hold ? 1 : Math.pow(1 - (d - hold) / (c.fade - hold), 1.5), hs.c[lo] ? c1 : c0);
    }
    case 'breathe': { const v = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (lb / 8))); return sc(v * Math.min(1, lt / (plan.period * 2))); }
    case 'rings': { const hh = s.h ? s.h[i] : u, p = ((hh * 3 - beat) % 1 + 1) % 1; return sc(p < 0.4 ? fl + (1 - fl) * (1 - p / 0.4) : fl, p < 0.4 ? c0 : c1); }
    case 'fillup': { const hh = s.h ? s.h[i] : u, f = barPh * 1.15; return hh <= f ? sc(Math.max(fl, 1 - Math.max(0, barPh - 0.85) * 4), Math.floor(bar) % 2 ? c1 : c0) : sc(fl * 0.4, c1); }
    case 'pulse': return sc(0.35 + 0.65 * Math.pow(1 - beatPh, 2), Math.floor(beat) % 2 ? c1 : c0);
    case 'meter': { const lv = curveAt(plan, c.curve || 'total', t); const lim = 0.2 + 0.8 * lv; return u <= lim ? sc(0.4 + 0.6 * lv) : sc(0.12, c1); }
    case 'voice': { const lv = curveAt(plan, 'vocal', t); return sc(Math.max(0, lv - 0.25) * 1.3); }
    case 'twinkle': { const h = hash(i + pr.idx * 977, Math.floor(t * 2 + hash(i, 7) * 10)); return h > 0.75 ? sc((h - 0.75) * 4 * (0.5 + 0.5 * Math.sin(t * 3 + i))) : sc(0.05); }
    case 'sparkle': { const h = hash(i * 13 + pr.idx, Math.floor(t * 12)); return h > 0.93 ? sc(1) : null; }
    case 'flash': { const v = Math.pow(Math.max(0, 1 - lt / Math.max(0.15, len)), 1.6); return sc(v); }
    case 'strobe': return Math.floor(lt / 0.06) % 2 ? null : sc(1);
    case 'fadeout': return sc(Math.max(0, 1 - frac) * 0.9);
    case 'spin': { const th = s.theta ? s.theta[i] : u; const p = (th + bar * 0.5) % 1; return sc(0.25 + 0.75 * Math.max(0, Math.cos(2 * Math.PI * p)), p < 0.5 ? c0 : c1); }
    case 'gradient': { const p = (u + px * 0.5 + bar * 0.25) % 1; return sc(0.6, mixc(c0, c1, 0.5 - 0.5 * Math.cos(2 * Math.PI * p))); }
    case 'chase': { const p = ((u * 6 - beat) % 1 + 1) % 1; return sc(p < 0.35 ? 1 : 0.1, p < 0.35 ? c0 : c1); }
    case 'stripes': { const p = ((u * 5 + bar * 0.5) % 1 + 1) % 1; return sc(0.9, p < 0.5 ? c0 : c1); }
    case 'spiral': {
      // Each riff note winds the spiral a step further.
      const notes = c.hits ? c.hits.filter(h => h <= t).length : Math.floor(lb * 2);
      const last = c.hits ? c.hits.filter(h => h <= t).pop() ?? c.t0 : c.t0, decay = Math.max(0.3, 1 - (t - last) * 2);
      const h = s.theta ? s.theta[i] + (s.h ? s.h[i] : u) : u * 3, p = ((h - notes * 0.125) % 1 + 1) % 1;
      return sc(p < 0.25 ? decay : 0.08, p < 0.25 ? c0 : c1);
    }
    // Across the yard
    case 'sweep': { const head = barPh * 1.3 - 0.15, d = px - head; const v = d > 0 ? Math.max(0, 1 - d / 0.06) : Math.max(0, 1 + d / 0.35); return sc(fl + (1 - fl) * v, v > 0.5 ? c0 : c1); }
    case 'mirror': { const d = Math.abs(px - yard.center), head = (1 - barPh) * 0.6; const v = Math.max(0, 1 - Math.abs(d - head) / 0.12); return sc(fl + (1 - fl) * v, v > 0.4 ? c0 : c1); }
    case 'ripple': {
      const ph = beatPh, src = yard.props.filter(p => p.role === 'tree'); const cx = src.length ? src.reduce((a, p) => a + p.sx, 0) / src.length : yard.center;
      const d = Math.abs(px - cx) + (1 - pr.depth) * 0.2, v = Math.max(0, 1 - Math.abs(d - ph * 0.8) / 0.12); return sc(fl + (1 - fl) * v, v > 0.4 ? c0 : c1);
    }
    case 'call': { const half = Math.floor(lb / 4) % 2, side = pr.side === 'middle' ? -1 : pr.side === 'left' ? 0 : 1; const on = side === -1 || side === half; return sc(on ? 0.35 + 0.65 * Math.pow(1 - beatPh, 1.5) : fl, on ? c0 : c1); }
    case 'depth': { const lo = Math.max(0.15, c.floor ?? 0), head = barPh * 1.2 - 0.1, dd = s.pd ? s.pd[i] : pr.depth, v = Math.max(0, 1 - Math.abs(dd - head) / 0.2); return sc(lo + (1 - lo) * v, v > 0.4 ? c0 : c1); }
    case 'rise': { const lo = Math.max(0.12, c.floor ?? 0), head = barPh * 1.3 - 0.15, py = s.py ? s.py[i] : u, v = Math.max(0, 1 - Math.abs(py - head) / 0.18); return sc(lo + (1 - lo) * v, v > 0.4 ? c0 : c1); }
    case 'alternate': return sc(((opos + Math.floor(beat)) % 2) ? 0.9 : Math.max(0.15, c.floor ?? 0), (opos % 2) ? c1 : c0);
    case 'spotlight': { const who = ordered[Math.floor(lb / 4) % Math.max(1, n)]; return who === pr.idx ? sc(0.9) : sc(0.06, c1); }
    case 'hits': {
      // Each drum hit lights the drum props, odd and even trading places.
      const hs = c.hits || [], k = hs.filter(h => h <= t).length, last = hs[k - 1];
      if (last == null) return sc(0.1);
      const on = n <= 1 || (k + opos) % 2 === 0, v = Math.max(0, 1 - (t - last) / Math.max(0.12, plan.period * 0.7));
      return on ? sc(0.15 + 0.85 * v) : sc(0.1);
    }
    case 'hop': {
      // One prop per hit (or per beat), in order from left to right.
      const hs = c.hits && c.hits.length ? c.hits : null, k = hs ? hs.filter(h => h <= t).length - 1 : Math.floor(lb), last = hs ? hs[k] : c.t0 + k * plan.period;
      if (k < 0) return sc(0.08);
      const who = ordered[k % Math.max(1, n)], v = Math.max(0, 1 - (t - last) / Math.max(0.15, plan.period * 0.8));
      return who === pr.idx ? sc(0.2 + 0.8 * v) : sc(0.08, c1);
    }
    case 'cascade': { const need = (opos + 1) / Math.max(1, n); return frac >= need * 0.95 ? sc(0.3 + 0.7 * frac) : null; }
    // Movement along a prop
    case 'comet': { const d = barPh - u; return d >= 0 && d < 0.3 ? sc(1 - d / 0.3) : sc(0.04, c1); }
    case 'bounce': { const q = bar % 2, pos = q < 1 ? q : 2 - q; const v = Math.max(0, 1 - Math.abs(u - pos) / 0.1); return sc(0.06 + 0.94 * v, v > 0.3 ? c0 : c1); }
    case 'theater': return (i + Math.floor(beat * 2)) % 3 === 0 ? sc(1) : sc(0.08, c1);
    case 'wipe': return u <= frac * 1.05 ? sc(0.9) : null;
    case 'split': { const d = Math.abs(u - 0.5) * 2; return d <= barPh * 1.1 ? sc(0.9, Math.floor(bar) % 2 ? c1 : c0) : sc(0.08, c1); }
    case 'wave': { const v = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u * 2 - beat * 0.25)); return sc(0.25 + 0.75 * v, mixc(c1, c0, v)); }
    case 'glitter': { const h = hash(i * 7 + pr.idx * 31, Math.floor(t * 8)); return h > 0.6 ? sc(0.4 + 1.5 * (h - 0.6), h > 0.8 ? c1 : c0) : sc(0.1); }
    case 'candy': { const th = s.theta ? s.theta[i] : 0, hh = s.h ? s.h[i] : u, p = ((th + hh * (s.theta ? 2 : 4) - bar * 0.5) % 1 + 1) % 1; return sc(p < 0.5 ? 0.95 : 0.3, p < 0.5 ? c0 : c1); }
    case 'pinwheel': { const th = s.theta ? s.theta[i] : u, k = Math.floor(th * 6 + Math.floor(beat)) % 2; return sc(k ? 0.95 : 0.12, k ? c0 : c1); }
    case 'unfill': return u > frac ? sc(0.9) : null;
    // Trees
    case 'starburst': { const hh = s.h ? s.h[i] : u, ray = s.theta ? Math.floor(s.theta[i] * 8) % 2 === 0 : i % 2 === 0, reach = 1 - beatPh * 1.1; return hh >= reach && ray ? sc(1 - beatPh * 0.7) : sc(0.05, c1); }
    // Special moments
    case 'snowfall': {
      const py = s.py ? s.py[i] : u, col = Math.floor(px * 48);
      if (hash(col, 5) < 0.45) return sc(0.05, c1);
      const fy = 1.1 - (((t * 0.22 * (0.7 + hash(col, 9) * 0.6) + hash(col, 11)) % 1) * 1.2), v = Math.max(0, 1 - Math.abs(py - fy) / 0.05);
      return v > 0 ? sc(v) : sc(0.05, c1);
    }
    case 'lightning': {
      // A double flash at a random spot on each bar, strongest near the bolt.
      const k = Math.floor(bar), at = hash(k, 21) * 0.5, x = hash(k, 23), q = barPh - at;
      const on = (q >= 0 && q < 0.035) || (q >= 0.07 && q < 0.1), near = Math.max(0.15, 1 - Math.abs(px - x) * 2.5);
      return on ? sc(near, [1, 1, 1]) : null;
    }
    case 'fireworks': {
      // One burst per beat somewhere up high, a ring that grows and fades.
      const k = Math.floor(beat), bx = 0.15 + hash(k, 31) * 0.7, by = 0.55 + hash(k, 37) * 0.35, py = s.py ? s.py[i] : 0.5;
      const d = Math.hypot(px - bx, (py - by) * 0.8), r = beatPh * 0.3, v = Math.max(0, 1 - Math.abs(d - r) / 0.035) * (1 - beatPh);
      const glint = d < r && hash(i + pr.idx * 131, Math.floor(t * 20)) > 0.92 ? 0.5 * (1 - beatPh) : 0;
      return v || glint ? sc(Math.max(v, glint), k % 2 ? c1 : c0) : null;
    }
    case 'flicker': {
      // Warm firelight: slow random wavering, never fully dark.
      const a = hash(i + pr.idx * 97, Math.floor(t * 9)), b = hash(i + pr.idx * 97, Math.floor(t * 9) + 1), q = t * 9 % 1;
      const v = 0.3 + 0.5 * (a + (b - a) * q); return sc(v, mixc(c0, c1, a * 0.4));
    }
    case 'heartbeat': { const q = (lb / 2) % 1, v = Math.max(Math.exp(-q * 14), q > 0.18 ? 0.7 * Math.exp(-(q - 0.18) * 14) : 0); return sc(0.06 + 0.94 * v); }
    case 'randompop': return hash(pr.idx * 7 + 3, Math.floor(beat)) > 0.55 ? sc(1 - beatPh * 0.6) : sc(0.05, c1);
    case 'countdown': { if (frac > 0.88) return sc(1, [1, 1, 1]); return opos >= Math.floor(frac / 0.88 * n) ? sc(0.8) : null; }
    case 'shockwave': { const d = Math.abs(px - yard.center), head = frac * 0.7, v = Math.max(0, 1 - Math.abs(d - head) / 0.1) * (1 - frac); return sc(v); }
    default: return sc(0.5);
  }
}

// Moves on a flat matrix (owner, Dec 21, Home `matrixMoves`): drawn on its
// columns and rows, so they go across the whole matrix instead of along each
// strand's wire. Tree moves turn around the middle, line moves run left to
// right. undefined: not a matrix move, the usual one draws.
function matrixMove(c, s, i, ctx, sc, c0, c1, fl, lt, frac, lb, beatPh, barPh) {
  const { t, beat, bar, plan } = ctx, x = s.mu[i], y = s.mv[i], asp = s.mxH ? s.mxW / s.mxH : 1;
  const dx = (x - 0.5) * asp, dy = y - 0.5, r = Math.hypot(dx, dy) / Math.hypot(asp * 0.5, 0.5), ang = ((Math.atan2(dy, dx) / (2 * Math.PI)) % 1 + 1) % 1;
  switch (c.fx) {
    case 'pinwheel': { const k = Math.floor(ang * 8 + Math.floor(beat)) % 2; return sc(k ? 0.95 : 0.12, k ? c0 : c1); }
    case 'spin': { const p = (ang + bar * 0.5) % 1; return sc(0.15 + 0.85 * Math.pow(Math.max(0, Math.cos(2 * Math.PI * p)), 3), p < 0.5 ? c0 : c1); }
    case 'rings': { const p = ((r * 3 - beat) % 1 + 1) % 1; return sc(p < 0.4 ? fl + (1 - fl) * (1 - p / 0.4) : fl, p < 0.4 ? c0 : c1); }
    case 'fillup': { const f = barPh * 1.15; return y <= f ? sc(Math.max(fl, 1 - Math.max(0, barPh - 0.85) * 4), Math.floor(bar) % 2 ? c1 : c0) : sc(fl * 0.4, c1); }
    case 'starburst': { const ray = Math.floor(ang * 12) % 2 === 0, head = beatPh * 1.2; return ray && r <= head && r >= head - 0.4 ? sc(1 - beatPh * 0.7) : sc(0.05, c1); }
    case 'candy': { const p = (((x * asp + y) * 2 - bar * 0.5) % 1 + 1) % 1; return sc(p < 0.5 ? 0.95 : 0.3, p < 0.5 ? c0 : c1); }
    case 'spiral': {
      const notes = c.hits ? c.hits.filter(h => h <= t).length : Math.floor(lb * 2);
      const last = c.hits ? c.hits.filter(h => h <= t).pop() ?? c.t0 : c.t0, decay = Math.max(0.3, 1 - (t - last) * 2);
      const p = ((ang + r * 1.5 - notes * 0.125) % 1 + 1) % 1; return sc(p < 0.25 ? decay : 0.08, p < 0.25 ? c0 : c1);
    }
    case 'wave': { const v = 0.5 + 0.5 * Math.sin(2 * Math.PI * (x * 2 - beat * 0.25)); return sc(0.25 + 0.75 * v, mixc(c1, c0, v)); }
    case 'chase': { const p = ((x * 6 - beat) % 1 + 1) % 1; return sc(p < 0.35 ? 1 : 0.1, p < 0.35 ? c0 : c1); }
    case 'comet': { const d = barPh - x; return d >= 0 && d < 0.3 ? sc(1 - d / 0.3) : sc(0.04, c1); }
    case 'bounce': { const q = bar % 2, pos = q < 1 ? q : 2 - q, v = Math.max(0, 1 - Math.abs(x - pos) / 0.1); return sc(0.06 + 0.94 * v, v > 0.3 ? c0 : c1); }
    case 'theater': return (Math.round(x * (s.mxW - 1)) + Math.floor(beat * 2)) % 3 === 0 ? sc(1) : sc(0.08, c1);
    case 'wipe': return x <= frac * 1.05 ? sc(0.9) : null;
    case 'unfill': return x > frac ? sc(0.9) : null;
    case 'split': { const d = Math.abs(x - 0.5) * 2; return d <= barPh * 1.1 ? sc(0.9, Math.floor(bar) % 2 ? c1 : c0) : sc(0.08, c1); }
    case 'stripes': { const p = ((x * 5 + bar * 0.5) % 1 + 1) % 1; return sc(0.9, p < 0.5 ? c0 : c1); }
    case 'meter': { const lv = curveAt(plan, c.curve || 'total', t), lim = 0.2 + 0.8 * lv; return y <= lim ? sc(0.4 + 0.6 * lv) : sc(0.12, c1); }
    case 'gradient': { const p = (x + y * 0.5 + bar * 0.25) % 1; return sc(0.6, mixc(c0, c1, 0.5 - 0.5 * Math.cos(2 * Math.PI * p))); }
    // Only on a matrix
    case 'bar': { const k = Math.floor(beat), pos = k % 2 ? 1 - beatPh : beatPh, v = Math.max(0, 1 - Math.abs(x - pos) / 0.08); return sc(0.08 + 0.92 * v, v > 0.3 ? c0 : c1); }
    case 'checker': { const on = (Math.floor(x * s.mxW / 4) + Math.floor(y * s.mxH / 4) + Math.floor(beat)) % 2; return sc(on ? 0.9 : 0.1, on ? c0 : c1); }
    case 'drift': { const v = 0.5 + 0.5 * Math.sin(2 * Math.PI * (x * 0.8 + y * 0.4 - t * 0.06)); return sc((0.35 + 0.35 * v) * Math.min(1, lt / (plan.period * 2)), mixc(c0, c1, v)); }
  }
  return undefined;
}

// Variety (owner, Dec 11): the props change their moves through the song,
// and trees do tree things, not only solid colors.
function variety(plan) {
  const { yard, cues } = plan, per = new Map();
  for (const c of cues) {
    if (c.layer === 'blackout' || c.layer === 'sing') continue;
    for (const i of c.who) { const set = per.get(i) || new Set(); set.add(c.tex && c.tex[i] ? c.tex[i] : c.fx); per.set(i, set); }
  }
  const all = new Set([...per.values()].flatMap(s => [...s]));
  const trees = yard.props.filter(p => p.role === 'tree' && per.has(p.idx));
  const treeMoves = new Set(trees.flatMap(p => [...per.get(p.idx)].filter(f => TEX.tree.includes(f))));
  const big = plan.hearing.sections.some(s => s.size !== 'quiet');
  const ok = !big || yard.props.length < 3 || (all.size >= 10 && (!trees.length || treeMoves.size >= 3));
  return { q: 'Plenty of variety, each kind of prop with its own moves', ok, skip: !big || yard.props.length < 3, note: `${all.size} different effects${trees.length ? `; the trees use ${treeMoves.size} tree moves (${[...treeMoves].map(f => effectName(f).toLowerCase()).join(', ')})` : ''}` };
}

// ---------- the self-check ----------
// Samples the plan and answers the owner's nine questions.
export function selfCheck(plan, prep) {
  const { yard, cues, hearing } = plan, n = yard.props.length || 1, dur = hearing.duration;
  // At most about 240 looks at the song: enough to judge it, quick for a big house.
  const step = Math.max(0.25, dur / 240); let whole = 0, total = 0;
  let maxSame = 0; const run = new Map(); let over = 0;
  const secBri = new Map(), frame = new Map();
  // How bright each prop really is: play the plan and measure the bulbs.
  const propBri = () => yard.props.map(p => {
    let m = 0;
    for (const id of p.ids) { const a = frame.get(id); if (!a) continue; let q = 0; for (let i = 0; i < a.length; i += 3) q += Math.max(a[i], a[i + 1], a[i + 2]); m = Math.max(m, q / (a.length / 3) / 255); }
    return m;
  });
  for (let t = 0; t < dur; t += step) {
    const act = cues.filter(c => t >= c.t0 && t < c.t1);
    if (act.some(c => c.layer === 'blackout')) { total++; continue; }
    renderPlan(plan, prep, t, frame);
    const pb = propBri();
    let lit = 0, bsum = 0;
    for (const p of yard.props) {
      const mine = act.filter(c => c.who.includes(p.idx) && c.layer !== 'blackout');
      const b = pb[p.idx];
      if (b >= 0.3) lit++; bsum += b;
      const effects = mine.filter(c => c.layer === 'base' || c.layer === 'accent');
      if (effects.length > 2) over++;
      const key = effects.map(c => c.fx === 'punch' ? 'punch-' + c.pattern : c.fx).sort().join('+');
      const r = run.get(p.idx); if (r && r.key === key) r.len += step; else run.set(p.idx, { key, len: step });
      maxSame = Math.max(maxSame, run.get(p.idx).len);
    }
    // The final chorus is meant to be the whole house, so it does not count
    // against "most of the song is smaller than the whole house".
    const sec = hearing.sections.find(s => t >= s.t0 && t < s.t1);
    if (!(sec && sec.final)) { if (n >= 3 && lit >= Math.ceil(n * 0.75)) whole++; total++; }
    if (sec) { const k = sec.label + (sec.final ? '*' : '') + sec.t0; const e = secBri.get(k) || { s: 0, c: 0, final: sec.final, label: sec.label }; e.s += bsum / n; e.c++; secBri.set(k, e); }
  }
  const bigStarts = hearing.sections.filter(s => s.size === 'big').map(s => s.t0);
  const anticipation = cues.some(c => c.layer === 'blackout' && bigStarts.some(b => Math.abs(c.t1 - b) < 0.3 || (c.t1 <= b + 0.3 && c.t1 > b - plan.period * 2)));
  const castOk = ['drums', 'lead', 'bass'].filter(k => plan.cast[k].length).length >= Math.min(2, new Set(yard.props.map(p => p.role)).size);
  const offBeat = cues.filter(c => c.layer === 'base' && !plan.beats.some(b => Math.abs(b - c.t0) < 0.08) && c.t0 > 0.1).length;
  const spatial = new Set(cues.map(c => c.fx).filter(f => ['sweep', 'mirror', 'ripple', 'call', 'depth', 'rise', 'hop', 'cascade', 'shockwave', 'spotlight', 'alternate', 'snowfall', 'fireworks', 'lightning', 'randompop', 'aurora', 'fire', 'shooting', 'lava', 'kaleido', 'bubbles', 'rain', 'rainbow', 'punch'].includes(f)));
  const finals = [...secBri.values()].filter(e => e.final), others = [...secBri.values()].filter(e => !e.final);
  const avg = e => e.s / Math.max(1, e.c);
  const finalBig = !finals.length || Math.max(...finals.map(avg)) >= Math.max(0, ...others.map(avg)) - 0.02;
  const choruses = hearing.sections.filter(s => s.label === 'chorus');
  const looks = choruses.map(s => cues.filter(c => c.layer === 'base' && c.t0 >= s.t0 - 0.01 && c.t0 < s.t1).map(c => c.fx).join(','));
  const sameChorus = looks.length < 2 || looks.slice(0, -1).every(l => l === looks[0]) && looks[looks.length - 1].startsWith(looks[0].split(',').slice(0, 2).join(','));
  const wholeFrac = whole / Math.max(1, total);
  const faceN = yard.props.filter(p => p.role === 'face').length, singers = new Set(cues.filter(c => c.layer === 'sing').flatMap(c => c.who));
  return [
    { q: 'Most of the song is smaller than the whole house', ok: wholeFrac <= 0.3, note: `Whole house ${Math.round(wholeFrac * 100)}% of the time, not counting the final chorus` },
    { q: 'A blackout or fade before a big moment', ok: anticipation || !bigStarts.length, note: anticipation ? 'Yes' : 'Missing' },
    { q: 'Props play instruments, the same all song', ok: castOk, note: castNote(plan) },
    { q: 'Locked to beats, bars and phrases', ok: offBeat <= 1, note: offBeat ? `${offBeat} cues start off the beat` : 'Every cue starts on a beat' },
    { q: 'Moves across the yard', ok: spatial.size >= 3 || yard.props.length < 3, note: [...spatial].join(', ') || 'none' },
    { q: 'Colors from the song palette, choruses match', ok: sameChorus, note: plan.palette.join(', ') },
    { q: 'At most 2 effects per prop at once, nothing runs too long', ok: over === 0 && maxSame <= 48 * plan.period, note: over ? 'Some props stack 3 effects' : maxSame > 48 * plan.period ? `One look runs ${Math.round(maxSame)} seconds` : 'Yes' },
    variety(plan),
    { q: 'Singing faces sing and look alive', ok: !faceN || singers.size > 0 || plan.instrumental, skip: !faceN || plan.instrumental, note: !faceN ? 'No singing faces set up yet' : plan.instrumental ? 'No singing in this song, so the faces smile and blink' : singers.size ? `${[...singers].map(i => yard.props[i].name).join(', ')} sing; the others blink and glow` + (plan.words?.voice ? `. Mouths follow the singer's voice, ${plan.words.matched} words lined up` : plan.words ? `. Words lined up: ${plan.words.matched} of ${plan.words.lines} lines` : '') : 'No singing found in this song' },
    { q: 'The final chorus is the biggest moment', ok: finalBig, note: finals.length ? (finalBig ? 'Yes' : `Another part is brighter (${(others.slice().sort((x, y) => avg(y) - avg(x))[0] || {}).label}, ${Math.round(Math.max(0, ...others.map(avg)) * 100)}% against ${Math.round(Math.max(...finals.map(avg)) * 100)}%)`) : 'No final chorus found' }
  ];
}
function castNote(plan) {
  const y = plan.yard, w = l => describeWho(y, l), c = plan.cast, parts = [];
  if (c.lead.length) parts.push(`Lead: ${w(c.lead)}`);
  if (c.drums.length) parts.push(`Drums: ${w(c.drums)}`);
  if (c.bass.length) parts.push(`Bass: ${w(c.bass)}`);
  if (c.vocal.length) parts.push(`Voice: ${w(c.vocal)}`);
  return parts.join('. ') || 'Add more props to cast';
}
// Small automatic fixes for what the self-check flags.
function fixPlan(plan) {
  let changed = false;
  const fail = q => plan.checks.find(c => c.q.startsWith(q) && !c.ok);
  if (fail('Most of the song')) {
    for (const c of plan.cues) if (c.layer === 'base' && ['pulse', 'chase', 'stripes', 'rings', 'fillup'].includes(c.fx) && c.who.length === plan.yard.props.length) { c.bri = (c.bri ?? 1) * 0.6; changed = true; }
    for (const c of plan.cues) if (c.layer === 'accent' && c.fx === 'cascade') { c.bri = 0.5; changed = true; }
  }
  if (fail('A blackout')) {
    const fin = plan.hearing.sections.find(s => s.final) || plan.hearing.sections.find(s => s.size === 'big');
    if (fin && fin.t0 > plan.period) { plan.cues.push({ t0: Math.max(0, fin.t0 - plan.period), t1: fin.t0, layer: 'blackout', who: plan.yard.props.map(p => p.idx), fx: 'off', text: 'blackout, 1 beat' }); changed = true; }
  }
  if (fail('The final chorus')) {
    for (const c of plan.cues) { const s = plan.hearing.sections.find(x => x.final); if (s && c.t0 >= s.t0 && c.t0 < s.t1) { c.bri = 1; changed = true; } }
  }
  plan.cues.sort((a, b) => a.t0 - b.t0 || layerRank(a.layer) - layerRank(b.layer));
  return changed;
}

// ---------- effects preview (Test step) ----------
// Every effect in the library, in plain words, so the owner can watch each
// one on the real house by itself.
export const EFFECTS = [
  ['Basics', [['on', 'All on'], ['pulse', 'Pulse'], ['breathe', 'Slow breathe'], ['twinkle', 'Twinkle'], ['sparkle', 'Sparkle'], ['glitter', 'Glitter'], ['flash', 'Flash'], ['strobe', 'Strobe']]],
  ['Along each prop', [['chase', 'Chase'], ['comet', 'Comet'], ['wipe', 'Fill'], ['unfill', 'Unfill'], ['bounce', 'Bounce'], ['theater', 'Theater chase'], ['stripes', 'Stripes'], ['meter', 'Meter'], ['gradient', 'Color roll'], ['split', 'Fill from the middle'], ['wave', 'Color wave']]],
  ['Across the yard', [['sweep', 'Sweep'], ['depth', 'Depth wave'], ['rise', 'Ground to roof'], ['ripple', 'Ripple'], ['mirror', 'Rush to the middle'], ['call', 'Call and response'], ['hop', 'Hop'], ['cascade', 'Cascade'], ['alternate', 'Alternate'], ['spotlight', 'Spotlight'], ['randompop', 'Random pop'], ['punch', 'Hits in groups']]],
  ['Matrix', [['bar', 'Sweeping bar'], ['checker', 'Checkerboard'], ['drift', 'Slow drift']]],
  ['Trees', [['spiral', 'Spiral'], ['spin', 'Spin'], ['rings', 'Rings'], ['fillup', 'Fill up'], ['starburst', 'Starburst'], ['candy', 'Candy cane'], ['pinwheel', 'Pinwheel']]],
  ['Big pictures', [['aurora', 'Northern lights'], ['fire', 'Fire'], ['shooting', 'Shooting stars'], ['lava', 'Lava lamp'], ['kaleido', 'Kaleidoscope'], ['bubbles', 'Bubbles'], ['rain', 'Rain'], ['rainbow', 'Rainbow']]],
  ['Special moments', [['fireworks', 'Fireworks'], ['shockwave', 'Shockwave'], ['snowfall', 'Snowfall'], ['lightning', 'Lightning'], ['flicker', 'Firelight'], ['heartbeat', 'Heartbeat'], ['countdown', 'Countdown']]]
];
export function effectName(id) { for (const [, list] of EFFECTS) for (const [k, n] of list) if (k === id) return n; return id; }
// A pretend song at 120 beats a minute, 8 seconds long, that plays one
// effect on every prop. Loop it with renderPlan(plan, prep, t % 8, out).
export function previewPlan(project, prep, id, palette = DEFAULT_PALETTE) {
  // The test shows northern lights in green and purple, like the real thing (in a song they use the song's colors).
  if (id === 'aurora') palette = ['green', 'purple', 'teal'];
  const yard = describeYard(project, prep), all = yard.props.map(p => p.idx), period = 0.5, len = 8;
  const beats = []; for (let t = 0; t <= len + 1; t += period) beats.push(t);
  const P = palette.map(rgb), each = ({ flash: 2, shockwave: 2, wipe: 4, unfill: 4, cascade: 4, countdown: 8, fadeout: 4 })[id] || len;
  const cues = [];
  if (id === 'punch') {
    // Hits in groups: every prop's own group, taking turns on the beat, all together on each bar.
    const groups = punchGroups(yard, { lead: [] }), G = groups.length || 1;
    const seq = beats.filter(b => b < len).map((t, k) => ({ t, g: k % 4 === 0 ? groups.map((_, j) => j) : [k % G], c: Math.floor(k / 4) % 2 }));
    cues.push({ t0: 0, t1: len, layer: 'base', who: groups.flat(), fx: 'punch', pattern: 'turns', groups, hits: seq, fade: period * Math.max(1, G * 0.55), col: [P[0], P[1]], bri: 1, text: effectName(id) });
  } else for (let t0 = 0; t0 < len - 0.01; t0 += each) cues.push({ t0, t1: t0 + each, layer: 'base', who: all, fx: id, col: [P[0], P[1]], bri: 1, floor: 0.15, curve: 'total', hits: beats.filter(b => b >= t0 && b < t0 + each), text: effectName(id) });
  return { version: 1, palette, P, cast: { lead: [], drums: [], bass: [], vocal: [], sparkle: [], rest: all }, yard, cues, mood: 0.5, beats, period, down: 0,
    hearing: { duration: len, bpm: 120, fps: 20, curves: {}, sections: [], moments: [], phrases: [], drumHits: beats } };
}

// The plan in a few plain sentences, for the owner.
export function storyOf(plan) {
  const secs = plan.hearing.sections, cues = plan.cues, out = [];
  const firstBase = s => cues.find(c => c.layer === 'base' && c.t0 >= s.t0 - 0.01 && c.t0 < s.t1);
  const after = c => c ? c.text.split(', ').slice(1).join(', ') : '';
  const sizeOf = s => s.size || (s.label === 'chorus' ? 'big' : 'medium');
  const first = secs[0];
  if (first) out.push(sizeOf(first) === 'big' ? 'It starts big, with the whole yard.' : `It starts small: ${after(firstBase(first))}.`);
  const med = secs.find(s => sizeOf(s) === 'medium');
  if (med && after(firstBase(med))) out.push(`In the ${med.label === 'verse' ? 'verses' : med.label}, a little more joins in: ${after(firstBase(med))}.`);
  const big = secs.find(s => sizeOf(s) === 'big');
  if (big) out.push((cues.some(c => c.layer === 'blackout' && c.text.startsWith('blackout')) ? `Just before the ${big.label}, everything goes dark for a beat. Then ` : 'In the chorus, ') + 'the whole yard lights up and moves together.');
  if (secs.some(s => s.final)) out.push('The final chorus is the brightest part of the song.');
  const sing = cues.filter(c => c.layer === 'sing');
  if (sing.length) {
    const solo = [...new Set(sing.filter(c => c.who.length === 1).map(c => plan.yard.props[c.who[0]].name))];
    out.push((solo.length > 1 ? `${solo.slice(0, -1).join(', ')} and ${solo[solo.length - 1]} take turns singing the verses` : solo.length ? `${solo[0]} sings the verses` : 'The faces sing') + (sing.some(c => c.who.length > 1) ? ', and all the faces sing together on the big parts.' : '.'));
    if (plan.words?.voice) out.push(plan.words.fromLyrics ? 'Their mouths follow the words you added, sound by sound.' : 'Their mouths follow the words Griswold heard.');
    else if (plan.words?.matched) out.push('Their mouths follow the words you added.');
  }
  const extras = [];
  const has = f => cues.some(c => c.fx === f);
  if (has('hop')) extras.push(`${describeWho(plan.yard, plan.cast.drums)} ${plan.cast.drums.length > 1 ? 'hop' : 'hops'} with the drums`);
  if (has('spiral')) extras.push(`${describeWho(plan.yard, plan.cast.lead)} ${plan.cast.lead.length > 1 ? 'spiral' : 'spirals'} with the guitar`);
  if (has('lightning')) extras.push('a crash brings lightning');
  if (has('starburst')) extras.push('the trees burst on the bass drop');
  if (has('heartbeat')) extras.push('the quiet part beats like a heart');
  if (has('flicker')) extras.push('quiet parts glow like firelight');
  if (extras.length) out.push('Along the way, ' + extras.join(', ') + '.');
  out.push(has('fireworks') ? 'It ends with fireworks over the house, then fades out.' : has('snowfall') ? 'It ends with gentle snowfall.' : has('fadeout') ? 'It ends with a flash, then fades out.' : 'Then it winds down softly.');
  return out.join(' ');
}
