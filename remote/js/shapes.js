// Where the bulbs of a prop sit on a photo, from what the person drew.
// Shared by the setup steps (wizard.js) and the drawing screen (prompt.js),
// which shows the bulbs live before Save. Everything here works on photo
// points from 0 to 1, and a "spec" is plain data so the phone can use it too.
//
// spec.shape:
//   'line'      the lights follow the drawn line
//   'bush'      draw around the bush; rows of bulbs fill it
//   'wrap'      a tree wrapped in a spiral: tap where the lights start, where
//               they end, then the edge of the tree (spec.rings loops)
//   'pixeltree' tap the top, then the bottom left and bottom right edges
//               (spec.cone: [across 0..1, height 0..1] for every bulb)
//   'spot'      one tap where the prop stands (a pixel tree, a wrapped tree
//               or a singing face on the yard map): a small ring
// spec.pixels is the bulb count, spec.aspect the photo's width / height.

//   'matrix'    tap the four corners: top left, top right, bottom right,
//               bottom left (spec.m: the matrix wiring, matrix.js)
//   'box3d'     a cube, pyramid or ball: tap a box around its front
//               (spec.points: every bulb's spot in 3D, spec.flat for a ball)
import { matrixPath } from './matrix.js';
import { photoPoint } from './layers3d.js';

const r4 = v => +Math.max(0, Math.min(1, v)).toFixed(4);

// How many points each shape needs before it can show bulbs.
export const needs = spec => spec.shape === 'matrix' || spec.shape === 'box3d' ? 4 : spec.shape === 'bush' ? 3 : spec.shape === 'spot' ? 1 : 2;

export function placeBulbs(spec, pts, opt = {}) {
  if (!pts || pts.length < needs(spec)) return null;
  if (spec.shape === 'matrix') return spec.m ? matrixPath(spec.m, pts.slice(0, 4)) : null;
  if (spec.shape === 'box3d') return spec.points ? spec.points.map(p => photoPoint(p, pts.slice(0, 4), spec.flat)) : null;
  const n = spec.pixels || 50, aspect = spec.aspect || 1.5;
  if (spec.shape === 'bush') return bushPath(pts, n, aspect);
  if (spec.shape === 'spot') return spotPath(pts[0], n, aspect, spec.r);
  if (spec.shape === 'pixeltree') return spec.cone ? pixelTree(spec.cone, pts) : null;
  if (spec.shape === 'wrap') return wrapPath(pts, n, spec.rings || 8, aspect, (opt.style || spec.style) !== 'trunk');
  return resample(pts, n);
}

// One spot: the bulbs in a small ring around it (r: share of the photo's height).
export function spotPath(c, n, aspect = 1.5, r = 0.012) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; out.push([r4(c[0] + r * Math.cos(a) / aspect), r4(c[1] + r * Math.sin(a))]); }
  return out;
}

// A bush: rows of bulbs fill the drawn outline, back and forth from the bottom up.
export function bushPath(outline, n, aspect = 1.5) {
  const P = outline.map(q => [q[0] * aspect, q[1]]);
  let y0 = Infinity, y1 = -Infinity, area = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]); area += a[0] * b[1] - b[0] * a[1];
  }
  area = Math.abs(area) / 2;
  if (!(area > 1e-6) || y1 - y0 < 1e-4) return resample(outline, n);
  // About as far between rows as between bulbs in a row.
  const gap = Math.sqrt(area / n), rows = Math.max(1, Math.min(n, Math.round((y1 - y0) / gap)));
  const spans = [];
  for (let r = 0; r < rows; r++) {
    const y = y1 - (r + 0.5) * (y1 - y0) / rows, xs = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    const row = [];
    for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > 1e-5) row.push([xs[k], xs[k + 1], y]);
    if (r % 2) { row.reverse(); row.forEach(s => { const t = s[0]; s[0] = s[1]; s[1] = t; }); }
    spans.push(...row);
  }
  const total = spans.reduce((t, s) => t + Math.abs(s[1] - s[0]), 0);
  if (!total) return resample(outline, n);
  const out = []; let j = 0, before = 0;
  for (let k = 0; k < n; k++) {
    const at = total * (k + 0.5) / n;
    while (j < spans.length - 1 && before + Math.abs(spans[j][1] - spans[j][0]) < at) { before += Math.abs(spans[j][1] - spans[j][0]); j++; }
    const s = spans[j], len = Math.abs(s[1] - s[0]) || 1, t = Math.max(0, Math.min(1, (at - before) / len));
    out.push([r4((s[0] + (s[1] - s[0]) * t) / aspect), r4(s[2])]);
  }
  return out;
}

// A wrapped tree: loops of lights around the trunk, seen from the front.
// a = where the lights start, b = where they end, edge = a tap on the edge of
// the tree. cone: the tree narrows toward its top (the higher of a and b);
// otherwise it is a straight trunk (a palm).
export function wrapPath(pts, n, rings, aspect = 1.5, cone = true) {
  const a = pts[0], b = pts[1], edge = pts.length >= 3 ? pts[2] : null;
  const ax = a[0] * aspect, bx = b[0] * aspect, dx = bx - ax, dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;      // along and across the trunk
  const topAt = b[1] < a[1] ? 1 : 0;                           // which end (t) is the top
  const tip = cone ? 0.08 : 1;                                 // width at the top, as a share of the base
  const widthAt = t => tip + (1 - tip) * Math.abs(t - topAt);   // full width at the base
  let base = len * (cone ? 0.32 : 0.12);
  if (edge) {
    const ex = edge[0] * aspect - ax, ey = edge[1] - a[1], t = Math.max(0, Math.min(1, (ex * ux + ey * uy) / len));
    const half = Math.abs(ex * nx + ey * ny);
    base = half / Math.max(0.15, widthAt(t));
  }
  base = Math.min(base, len * 0.8);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0, th = 2 * Math.PI * rings * t, w = base * widthAt(t);
    // Front of each loop dips a little toward the viewer, so the loops read as rings, not a zigzag.
    const across = Math.sin(th) * w, along = Math.cos(th) * w * 0.22;
    const x = ax + dx * t + nx * across + ux * along, y = a[1] + dy * t + ny * across + uy * along;
    out.push([r4(x / aspect), r4(y)]);
  }
  return out;
}

// A pixel tree: strings from the base edge to the top. cone[i] = [across, height].
export function pixelTree(cone, pts) {
  const apex = pts[0], l = pts.length >= 3 ? pts[1] : [pts[1][0] - 0.06, pts[1][1]], r = pts.length >= 3 ? pts[2] : [pts[1][0] + 0.06, pts[1][1]];
  return cone.map(([k, h]) => {
    const bx = l[0] + (r[0] - l[0]) * k, by = l[1] + (r[1] - l[1]) * k;
    return [r4(bx + (apex[0] - bx) * h), r4(by + (apex[1] - by) * h)];
  });
}

// Spreads n bulbs evenly along a drawn line.
export function resample(points, n) {
  if (!points.length) return [];
  if (points.length === 1 || n === 1) return Array.from({ length: n }, () => [...points[0]]);
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = d[d.length - 1] || 1, out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = total * k / (n - 1);
    while (j < d.length - 2 && d[j + 1] < target) j++;
    const seg = d[j + 1] - d[j] || 1, t = Math.max(0, Math.min(1, (target - d[j]) / seg));
    out.push([+(points[j][0] + (points[j + 1][0] - points[j][0]) * t).toFixed(4), +(points[j][1] + (points[j + 1][1] - points[j][1]) * t).toFixed(4)]);
  }
  return out;
}
