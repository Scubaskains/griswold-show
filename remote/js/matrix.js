// Pixel matrix: a flat grid of bulbs, any size (docs/PPD.md section 15;
// Home, docs/EDITIONS.md `matrix`).
//
// A matrix is one long chain of bulbs spread over one or more controller
// ports, in port order. Each port is a strand in the project, grouped like
// a pixel tree's strings (s.tree with s.tree.matrix), so naming, editing,
// removing and the show treat it as one prop.
//
// s.tree.matrix = { w, h, start, across, zigzag }
//   w, h    bulbs across and up
//   start   the corner where the chain starts: 'tl', 'tr', 'bl' or 'br'
//   across  true when the lines of bulbs run side to side, false up and down
//   zigzag  true when every other line comes back the other way
//   restart lines in each string, when every string starts on the same side
//           instead of picking up where the last one ended
//   tri     a triangle (a side of a pyramid, Pro `shapes3d`): only the cells
//           inside a triangle with its point at the top have bulbs; the
//           chain skips the rest
// Everything here is plain math so test/matrix.test.mjs can check it and the
// phone can use it.

import { spiralAt, faceOf } from './layers3d.js';

export const MATRIX_SIZES = [[16, 16], [20, 20], [32, 16], [32, 32], [48, 24], [64, 32]];
export const MAX_PORT = 170;
export const CORNERS = [['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']];

// Is cell x, y (y from the top) inside the triangle of a pyramid side?
export function inTri(w, h, x, y) { return Math.abs(x + 0.5 - w / 2) <= (w / 2) * (y + 1) / h + 1e-9; }
export const triCount = (w, h) => { let n = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inTri(w, h, x, y)) n++; return n; };
export const bulbTotal = m => m.spiral ? m.n : m.rings ? m.rings.reduce((a, n) => a + n, 0) : m.tri ? triCount(m.w, m.h) : m.w * m.h;
// A ball wired in rings around it (Pro `sphere`): m.rings is the bulbs on each
// ring from the top, m.w the most on any ring (the grid's columns), m.h the
// rings. The chain goes ring by ring from the top ('t') or bottom ('b'),
// every other ring back the other way when zigzag. A bulb's column is how far
// around its ring it is.
export function ringXY(m, i) {
  const h = m.rings.length;
  for (let q = 0; q < h; q++) {
    const r = m.start[0] === 't' ? q : h - 1 - q, n = m.rings[r];
    if (i < n) { const j = m.zigzag && q % 2 ? n - 1 - i : i; return [Math.min(m.w - 1, Math.floor((j + 0.5) * m.w / n)), r]; }
    i -= n;
  }
  return [0, 0];
}
// A guess at each ring's bulbs when they are not all the same: smaller toward
// the top and bottom, like the size of each ring on a ball.
export const guessRings = (rings, most) => Array.from({ length: rings }, (_, r) => Math.max(1, Math.round(most * Math.sin(Math.PI * (r + 0.5) / rings))));
// A triangle's chain: the full grid's order with the empty cells skipped.
const triCache = new Map();
function triCells(m) {
  const key = `${m.w},${m.h},${m.start},${m.across},${m.zigzag},${m.restart || 0}`;
  let c = triCache.get(key);
  if (!c) {
    c = []; const full = { ...m, tri: false };
    for (let i = 0; i < m.w * m.h; i++) { const p = matrixXY(full, i); if (inTri(m.w, m.h, p[0], p[1])) c.push(p); }
    triCache.set(key, c);
  }
  return c;
}
// Where chain bulb i sits: [x, y], x from the left, y from the top.
export function matrixXY(m, i) {
  if (m.spiral) { const { ph, col } = spiralAt(m, i); return [Math.min(m.w - 1, Math.floor(col)), Math.min(m.h - 1, Math.floor(ph / Math.PI * m.h))]; }
  if (m.rings) return ringXY(m, i);
  if (m.tri) return triCells(m)[i] || [0, 0];
  const L = m.across ? m.w : m.h, line = Math.floor(i / L);
  let pos = i % L;
  // restart: each string is its own zigzag of this many lines, every string
  // starting on the same side (owner, Dec 21: each strand starts at the bottom).
  if (m.zigzag && (m.restart ? line % m.restart : line) % 2) pos = L - 1 - pos;
  const x0 = m.across ? pos : line, y0 = m.across ? line : pos;
  return [m.start.includes('l') ? x0 : m.w - 1 - x0, m.start.includes('t') ? y0 : m.h - 1 - y0];
}

// How many ports a size needs and how many bulbs go on each (the last
// port may be shorter). ports: how many were found, or null to work it out.
export function portPlan(w, h, ports = null, tri = false, rings = null) {
  const total = rings ? rings.reduce((a, n) => a + n, 0) : tri ? triCount(w, h) : w * h, n = ports || Math.max(1, Math.ceil(total / MAX_PORT)), per = Math.ceil(total / n);
  const counts = [];
  for (let k = 0, left = total; k < n; k++) { const c = Math.max(0, Math.min(per, left)); counts.push(c); left -= c; }
  return { total, ports: n, per, counts, fits: per <= MAX_PORT && counts.every(c => c > 0) };
}

// Strands of one matrix, in chain order.
export const matrixGroup = (strands, id) => strands.filter(s => s.tree && s.tree.id === id).sort((a, b) => a.tree.index - b.tree.index);

// The screen for tree items: one cell per bulb (treescreen.js grids).
export function matrixGrid(group) {
  const m = group[0].tree.matrix;
  const g = { id: group[0].tree.id, name: group[0].tree.name, matrix: true, cols: m.w, rows: m.h, aspect: m.w / m.h, strands: [] };
  // A layer of a layered curtain (layers3d.js): z is its depth, 0 at the front.
  const st = group[0].tree.stack;
  if (st) { g.stack = st.id; g.layer = st.layer; g.layers = st.layers; g.z = st.layers > 1 ? (st.layer - 1) / (st.layers - 1) : 0; }
  // A side of a cube or pyramid (layers3d.js FACES): where it sits in 3D.
  if (st && st.shape) { const f = faceOf(st); g.shape = st.shape; g.face = st.face; g.quad = f ? f.quad : null; g.tri = !!m.tri; }
  if (st && st.shape === 'sphere') g.sphere = m;
  let at = 0;
  for (const s of group) {
    const cell = new Int32Array(s.pixels), back = new Uint8Array(s.pixels);
    for (let j = 0; j < s.pixels; j++) { const [x, y] = matrixXY(m, at + j); cell[j] = y * m.w + x; }
    g.strands.push({ id: s.id, n: s.pixels, cell, back });
    at += s.pixels;
  }
  return g;
}

// Where every chain bulb sits on a photo, from the four corners the person
// tapped: top left, top right, bottom right, bottom left.
const r4 = v => +Math.max(0, Math.min(1, v)).toFixed(4);
export function matrixPath(m, corners, from = 0, n = bulbTotal(m)) {
  const [tl, tr, br, bl] = corners, out = [];
  for (let i = from; i < from + n; i++) {
    const [x, y] = matrixXY(m, i), u = (x + 0.5) / m.w, v = (y + 0.5) / m.h;
    const top = [tl[0] + (tr[0] - tl[0]) * u, tl[1] + (tr[1] - tl[1]) * u], bot = [bl[0] + (br[0] - bl[0]) * u, bl[1] + (br[1] - bl[1]) * u];
    out.push([r4(top[0] + (bot[0] - top[0]) * v), r4(top[1] + (bot[1] - top[1]) * v)]);
  }
  return out;
}
// On the yard map a matrix is a short line where it stands, facing the street.
export function matrixMapPath(m, c, from, n, aspect = 1.5, width = 0.06) {
  const out = [];
  for (let i = from; i < from + n; i++) { const [x] = matrixXY(m, i); out.push([r4(c[0] + ((x + 0.5) / m.w - 0.5) * width / aspect), r4(c[1])]); }
  return out;
}

// The check picture: a white arrow pointing up, and a red stripe down the
// left side. Wrong corner, wrong way or a missed zigzag all scramble it.
export function checkColor(m, x, y) {
  const stripe = Math.max(1, Math.round(m.w / 10));
  // On a triangle the stripe runs down its left edge.
  const left = m.tri ? Math.ceil(m.w / 2 - (m.w / 2) * (y + 1) / m.h - 0.5 - 1e-9) : 0;
  if (m.tri && !inTri(m.w, m.h, x, y)) return [0, 0, 0];
  if (x - left < stripe) return [255, 0, 0];
  const cx = (m.w - 1) / 2, head = Math.max(2, Math.round(m.h * 0.45)), shaft = Math.max(0.5, m.w / 12);
  if (y <= head) { if (Math.abs(x - cx) <= (y / head) * (m.w * 0.4) + 0.5) return [255, 255, 255]; }
  else if (Math.abs(x - cx) <= shaft) return [255, 255, 255];
  return [0, 0, 0];
}
// Fills the chain bulbs of each port with colorAt(chain index, x, y).
export function chainColors(m, counts, colorAt) {
  const out = []; let at = 0;
  for (const c of counts) {
    const a = new Uint8Array(c * 3);
    for (let j = 0; j < c; j++) { const [x, y] = matrixXY(m, at + j); a.set(colorAt(at + j, x, y), j * 3); }
    out.push(a); at += c;
  }
  return out;
}
export const sizeName = (w, h) => `${w} across by ${h} up`;

// Where each bulb of a matrix is on the photos and the yard map, worked out
// again from its corners. A matrix whose strings each start on the same side
// (restart) was placed as one long zigzag until Dec 21, so every other string
// was upside down and effects showed as stripes (owner, Dec 21: fire on one
// strand, not across the matrix). Only flat matrices with restart.
export function matrixPlaces(p) {
  const groups = new Map();
  for (const s of p.strands || []) {
    const m = s.tree && s.tree.matrix;
    if (!m || !m.restart || m.sphere || m.spiral || m.rings || m.tri || (s.tree.stack && s.tree.stack.shape)) continue;
    if (!groups.has(s.tree.id)) groups.set(s.tree.id, []);
    groups.get(s.tree.id).push(s);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => (a.tree.index || 0) - (b.tree.index || 0));
    let at = 0;
    for (const s of g) {
      const m = s.tree.matrix;
      s.paths ||= {};
      for (const [view, c] of Object.entries(m.corners || {})) if (Array.isArray(c) && c.length === 4) s.paths[view] = matrixPath(m, c.map(q => typeof q === 'string' ? q.split(' ').map(Number) : q), at, s.pixels);
      if (m.spot && p.map && p.map.w && p.map.h) s.mapPath = matrixMapPath(m, m.spot, at, s.pixels, p.map.w / p.map.h);
      at += s.pixels;
    }
  }
}
