// The show project: house photos (views), light strands, songs and
// settings. Saved to project.json in the show folder.

export const VERSION = 2;

export function emptyProject() {
  return {
    version: VERSION,
    name: 'My house',
    views: [],     // {id, name, photo (file name), w, h}
    map: null,     // overhead yard picture {photo, w, h}; strands get mapPath on it
    strands: [],   // {id, name, kind, network, units:[unitId...], pixels, paths:{viewId:[[x,y]...]}, mapPath?:[[x,y]...]}
    songs: [],     // {id, name, file}
    settings: { brightness: 0.5, mood: 0.5, colorOrder: 'RGB', night: true },
    schedule: { enabled: false, start: '17:30', end: '22:00' },
    networks: []   // saved network number per adapter, in Chrome's port order
  };
}

export const uid = p => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Saving and loading go through store.js, which works with the local
// server (start file) or a folder on this computer (Griswold website).
import { loadProjectData, saveProjectData, uploadMedia } from './store.js';
import { matrixPlaces } from './matrix.js';
export { mediaUrl, mediaSrc, mediaBlob } from './store.js';

export async function loadProject() {
  const p = await loadProjectData();
  if (!p) return emptyProject();
  const base = emptyProject();
  forgetOldColors(p);
  matrixPlaces(p);
  return { ...base, ...p, settings: { ...base.settings, ...(p.settings || {}) }, schedule: { ...base.schedule, ...(p.schedule || {}) } };
}

// Songs used to save the colors guessed from their title when added, and the
// guess was red and green for most titles. Those guesses are dropped once, so
// each song gets the better guess from its title now (owner, Dec 12). Colors
// the owner picked are kept (and are marked paletteMine from now on).
const OLD_GUESS = [
  [/white christmas/i, 'warm white,icy blue,silver'], [/blue christmas/i, 'deep blue,ice blue,soft white'],
  [/jingle bell rock|rockin|rock(ing)? around/i, 'red,green,gold'], [/frosty|snowman/i, 'bright white,sky blue,orange'],
  [/silent night|holy night|o holy|away in a manger|hark|angels?|nativity|little town|first noel|joy to the world|come all ye/i, 'warm white,soft gold,deep blue'],
  [/grinch/i, 'green,red,bright white'], [/nutcracker|sugar ?plum|candy|sweet/i, 'candy red,bright white,pink'],
  [/santa|rudolph|reindeer|elf|sleigh/i, 'red,bright white,green'], [/snow|winter|frozen|ice|let it go|cold/i, 'bright white,icy blue,deep blue'],
  [/star|gold|shine|light/i, 'gold,warm white,red'], [/blue/i, 'deep blue,ice blue,bright white'],
  [/feliz|navidad|party|dance|rock|wonderful|merry|happy/i, 'red,green,gold']
];
function forgetOldColors(p) {
  if (p.colorsByTitle || !Array.isArray(p.songs)) return;
  for (const s of p.songs) {
    if (s.paletteMine || !Array.isArray(s.palette)) continue;
    const guess = (OLD_GUESS.find(([re]) => re.test(s.name || '')) || [0, 'red,green,warm white'])[1];
    if (s.palette.join() === guess) delete s.palette;
  }
  p.colorsByTitle = 1;
}

let saveTimer = null, saving = Promise.resolve();
export function saveProject(p, onDone) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const body = JSON.stringify(p, null, 1);
    saving = saving.then(() => saveProjectData(body))
      .then(() => onDone && onDone(null), e => onDone && onDone(e));
  }, 400);
}

export async function upload(kind, blob, name) { return uploadMedia(kind, blob, name); }

// Shrinks a photo to at most 2000 px on its long side, as a JPEG.
export async function shrinkPhoto(file, max = 2000, turns = 0) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not a photo we can open. Try a JPG or PNG.')); i.src = url; });
    const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    // turns: quarter turns clockwise (used to put the street at the bottom of a yard map).
    const w = Math.round(img.naturalWidth * sc), h = Math.round(img.naturalHeight * sc), q = ((turns % 4) + 4) % 4;
    c.width = q % 2 ? h : w; c.height = q % 2 ? w : h;
    const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 2); g.drawImage(img, -w / 2, -h / 2, w, h);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
    return { blob, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}

// Splits a strand's pixels across its units (170 pixels per unit, or each
// strand's own count for a prop made of several strands).
// skip (owner, Dec 16, Home `spareStart`): spare bulbs at the start of the
// wire, before the prop begins (coiled up, or hanging below a window). They
// stay dark; the prop's first bulb is the one after them. at: where the
// prop's bulbs start on that plug.
export function unitSlices(strand) {
  const out = []; let left = strand.pixels, from = 0;
  const skip = Math.max(0, Math.min(169, strand.skip | 0));
  for (const [k, unit] of strand.units.entries()) {
    const at = k === 0 ? skip : 0;
    // A prop of several strands has each strand's own count. Otherwise
    // every plug but the last is full.
    const n = Math.min(strand.counts ? strand.counts[k] || 0 : 170 - at, left);
    if (n <= 0) break;
    // flip: this strand's wire plugs in at the far end, so its bulbs run backward.
    out.push({ unit, from, n, flip: !!strand.flip?.[k], at });
    from += n; left -= n;
  }
  return out;
}

export function usedUnits(project, exceptId) {
  const s = new Set();
  for (const st of project.strands) if (st.id !== exceptId) for (const u of st.units) s.add(`${st.network}:${u}`);
  return s;
}

// Evenly places n points along a hand-drawn path.
export { resample } from './shapes.js';

export const KIND_NAMES = { roofline: 'Roofline', window: 'Window', tree: 'Tree', wrapped: 'Wrapped tree', pixeltree: 'Pixel tree', matrix: 'Pixel matrix', arch: 'Arch', bush: 'Bush', other: 'Lights' };
export function nextName(project, kind) {
  const base = KIND_NAMES[kind] || 'Lights';
  let i = 1; const names = new Set(project.strands.map(s => s.name));
  while (names.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}
