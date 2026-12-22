// Singing faces (LOR V2 Singing Trees on a Pixie). See docs/FACES.md.
// Each face answers at a fixed pair of unit IDs. With its "personality"
// set, the Pixie turns 200 bulbs into 14 sections: outline, topper, eyes
// open, eyes closed and 10 mouths. We learn which section is which by
// lighting one at a time and asking, once, because all faces share it.

export const FACE_SLOTS = [
  { base: 0x30, name: 'Elden', voice: 'male lead' },
  { base: 0x36, name: 'Zuzu', voice: 'female lead' },
  { base: 0x32, name: 'Felix', voice: 'backup' },
  { base: 0x34, name: 'Ralphie', voice: 'backup' }
];
export const FACE_NAMES = FACE_SLOTS.map(s => s.name);

// Answers to "What lit up?" in plain words. open: how open a mouth is
// (0 closed to 3 wide open, 4 round like an O).
export const PART_ANSWERS = [
  { label: 'The outline', part: 'outline' },
  { label: 'The star on top', part: 'topper' },
  { label: 'Eyes, open', part: 'eyesOpen' },
  { label: 'Eyes, closed', part: 'eyesClosed' },
  { label: 'Mouth, closed', part: 'mouth', open: 0 },
  { label: 'Mouth, a little open', part: 'mouth', open: 1 },
  { label: 'Mouth, open', part: 'mouth', open: 2 },
  { label: 'Mouth, wide open', part: 'mouth', open: 3 },
  { label: 'Mouth, round like an O', part: 'mouth', open: 4 },
  { label: 'Mouth, smiling', part: 'mouth', open: 5 },
  { label: 'Something else', part: 'other' }
];

// A best guess, used for practice mode only. Real faces are learned.
export const GUESS_CELLS = [
  { port: 0, i: 0, part: 'outline' }, { port: 0, i: 1, part: 'topper' },
  { port: 1, i: 0, part: 'eyesOpen' }, { port: 1, i: 1, part: 'eyesClosed' },
  ...[0, 1, 2, 3, 4, 1, 2, 3, 5, 2].map((open, k) => ({ port: 1, i: 2 + k, part: 'mouth', open }))
];

export function makeFace(slot, network, cells) {
  return {
    id: 'face-' + slot.name.toLowerCase() + '-' + Math.random().toString(36).slice(2, 7),
    name: slot.name, kind: 'face', network, units: [slot.base, slot.base + 1],
    cells: cells.map(c => ({ unit: slot.base + c.port, i: c.i, part: c.part, open: c.open })),
    pixels: cells.length, paths: {}, face: { voice: slot.voice, base: slot.base }
  };
}

// Who sings in each part of the song, like a vocal group: leads take turns
// on verses, duets in the bridge, everyone on big choruses, nobody when
// there is no singing.
// choice (per song): 'auto', a face's name (that face leads), 'duet' (the
// two leads together) or 'all' (everyone, the whole song).
export const SINGER_CHOICES = faces => [
  { value: 'auto', label: 'Automatic', note: 'The leads take turns, everyone joins on the big parts' },
  ...faces.map(f => ({ value: f.name, label: `${f.name} leads`, note: 'Everyone joins on the big parts' })),
  ...(faces.filter(f => /lead/.test(f.face?.voice || f.voice)).length > 1 ? [{ value: 'duet', label: 'Duet', note: 'The two leads sing together' }] : []),
  { value: 'all', label: 'Everyone together', note: 'All the faces sing the whole song' }
];
export function singPlan(faces, sections, phrasesIn, choice = 'auto') {
  const out = [];
  if (!faces.length) return out;
  const leads = faces.filter(f => /lead/.test(f.voice)), all = faces.map(f => f.idx);
  const chosen = faces.find(f => f.name === choice);
  let pool = chosen ? [chosen] : leads.length ? leads : faces.slice(0, 1);
  if (choice === 'all') { for (const s of sections) if (s.vocal == null || s.vocal >= 0.12) out.push({ t0: s.t0, t1: s.t1, who: all, text: 'all the faces sing' }); return out; }
  if (choice === 'duet' && leads.length > 1) {
    for (const s of sections) if (s.vocal == null || s.vocal >= 0.12) out.push({ t0: s.t0, t1: s.t1, who: s.size === 'big' ? all : leads.map(f => f.idx), text: s.size === 'big' ? 'all the faces sing' : `${leads.map(f => f.name).join(' and ')} sing a duet` });
    return out;
  }
  let turn = 0;
  for (const s of sections) {
    if (s.vocal != null && s.vocal < 0.12) continue;
    if (s.size === 'big') { out.push({ t0: s.t0, t1: s.t1, who: all, text: 'all the faces sing' }); continue; }
    if (s.label === 'bridge' && pool.length > 1) { out.push({ t0: s.t0, t1: s.t1, who: pool.map(f => f.idx), text: `${pool.map(f => f.name).join(' and ')} sing a duet` }); continue; }
    const phrases = phrasesIn(s);
    if (!phrases.length) { const f = pool[turn++ % pool.length]; out.push({ t0: s.t0, t1: s.t1, who: [f.idx], text: `${f.name} sings` }); continue; }
    for (const ph of phrases) { const f = pool[turn++ % pool.length]; out.push({ t0: ph.t0, t1: ph.t1, who: [f.idx], text: `${f.name} sings lead` }); }
  }
  return out;
}

const MOUTH = [1, 0.12, 0.08], EYES = [1, 1, 1], GLOW = 0.12;
function h(a, b) { let x = (a * 374761393 + b * 668265263) | 0; x = (x ^ (x >>> 13)) * 1274126177; return ((x ^ (x >>> 16)) >>> 0) / 4294967295; }
// Turns a face's rendered colors into a singing face: outline and star keep
// the show's colors (with a soft glow so the face never goes dead), eyes
// blink, and one mouth at a time follows the voice.
export function faceCells(cells, rgb, o) {
  const { t, singing, level, idx, palette, big, ending, syl } = o;
  // Mouth shape: opens on each sung syllable and closes in the small gaps
  // between them (open, from the voice's rise and fall). Without it, the
  // mouth follows how loud the voice is.
  const step = Math.floor(t / 0.11), lv = singing ? level : 0;
  const op = o.open == null ? lv : lv < 0.12 ? 0 : o.open;
  let want = op < 0.2 ? 0 : op < 0.45 ? 1 : op < 0.7 ? 2 : 3;
  // With the song's words: the shape of the sound being sung (m, b, p close
  // the lips first). Gaps between syllables still close the mouth.
  if (singing && syl && lv >= 0.06 && op >= 0.2) want = syl.close && t - syl.t0 < 0.07 ? 0 : syl.shape;
  // From the separated voice (exact): the sound being sung right now, and a
  // closed mouth between words.
  if (o.exact) want = singing && syl && lv >= 0.04 ? syl.shape : 0;
  const mouths = cells.map((c, k) => c.part === 'mouth' ? k : -1).filter(k => k >= 0);
  const shapes = mouths.filter(k => cells[k].open !== 5), smiles = mouths.filter(k => cells[k].open === 5);
  // Most faces (the owner's too) have no round mouth: their widest mouth is
  // the big O. Keep it for real O sounds (o, oo, w), and give "ah" and loud
  // singing the next one down, so "la la la" never reads as "oh oh oh".
  if (singing && !shapes.some(k => cells[k].open === 4)) want = want === 4 ? 3 : want === 3 ? 2 : want;
  let mouth = -1;
  if (!singing) {
    // Not singing: a big smile (or the closed mouth if there is no smile).
    const rest = smiles.length ? smiles : shapes.filter(k => cells[k].open === 0);
    mouth = rest.length ? rest[0] : -1;
  } else {
    let best = shapes.filter(k => cells[k].open === want);
    if (!best.length) best = shapes.filter(k => Math.abs((cells[k].open ?? 2) % 4 - want % 4) <= 1);
    if (!best.length && want === 0) best = smiles;
    mouth = best.length ? best[Math.floor(h(step, idx) * best.length)] : -1;
  }
  const blink = ((t + idx * 1.7) % (3.6 + idx * 0.4)) < 0.16, shut = blink || ending;
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k], j = k * 3;
    let col = null, v = 0;
    if (c.part === 'mouth') { if (k === mouth) { col = MOUTH; v = 1; } }
    else if (c.part === 'eyesOpen') { if (!shut) { col = EYES; v = big ? 1 : 0.75; } }
    else if (c.part === 'eyesClosed') { if (shut) { col = EYES; v = 0.6; } }
    else {
      // Outline, star and anything else: the show's own colors, never dark.
      const r = rgb[j], g = rgb[j + 1], b = rgb[j + 2];
      if (r + g + b < 30) { const p = c.part === 'topper' ? [255, 170, 20] : palette; col = [p[0] / 255, p[1] / 255, p[2] / 255]; v = c.part === 'topper' ? 0.3 : GLOW; }
      else continue;
    }
    rgb[j] = col ? col[0] * v * 255 : 0; rgb[j + 1] = col ? col[1] * v * 255 : 0; rgb[j + 2] = col ? col[2] * v * 255 : 0;
  }
  return rgb;
}
