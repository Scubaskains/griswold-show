// Layered pixel curtains (owner, Dec 16, Pro `layers`): several pixel
// matrices hung one behind another, so together they are a block of lights
// to draw inside. Each layer is an ordinary pixel matrix (matrix.js), with
// s.tree.stack = { id, name, layer, layers } (layer 1 is the front, nearest
// the street). Layers can be on different cables.
// Here: the 3D effects (each layer shows its slice of the effect), and how
// full each light cable is (so a big curtain does not look choppy).
//
// Cubes and pyramids (Pro `shapes3d`) use the same parts: each side is a
// matrix (a triangle on a pyramid, matrix.js `tri`) with
// s.tree.stack = { id, name, layer, layers, shape, sides, face }. FACES says
// where each side sits in 3D, so every bulb has a spot inside the shape.

// ---------- 3D effects ----------
export const ANIMS3D = [
  ['fly', 'Flying toward you'], ['depth', 'Depth picture'], ['spin', 'Spinning star'],
  ['snow3d', 'Snow falling through'], ['burst', '3D fireworks'], ['tunnel', 'Tunnel of light'],
  ['ripple', 'Ripples'], ['ball', 'Glowing ball'], ['fireflies', 'Fireflies'], ['slice', 'Layer sweep'],
  ['colorspin', 'Colors spinning around'], ['rise', 'Rising sheet of light']
];
export const anim3dName = id => (ANIMS3D.find(a => a[0] === id) || [, '3D effect'])[1];

function hash(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function hue(h) {
  const k = ((h % 1) + 1) % 1 * 6, s = Math.floor(k), q = k - s;
  return [[1, q, 0], [1 - q, 1, 0], [0, 1, q], [0, 1 - q, 1], [q, 0, 1], [1, 0, 1 - q]][s].map(v => v * 255);
}
// Inside a five pointed star of radius R centered at 0,0 (y up).
function inStar(x, y, R) {
  const d = Math.hypot(x, y), a = Math.atan2(x, y);
  const k = ((a / (2 * Math.PI)) * 5 % 1 + 1) % 1;
  return d <= R * (1 - 0.55 * Math.abs(k - 0.5) * 2);
}
// One layer's slice of a 3D effect. g: the layer's screen (cols, rows,
// aspect, z: 0 front to 1 back, layers: how many). Space: x across
// (-aspect/2..aspect/2), y up (-0.5..0.5), z into the curtain (0..1).
export function drawSlice(buf, g, name, t) {
  const { cols, rows } = g, L = Math.max(1, g.layers || 1);
  let ar = g.aspect || cols / rows, z = g.z || 0;
  // A cube or pyramid side: every cell has its own spot in 3D (z 0 front to 1 back).
  const shape = !!(g.quad || g.sphere); if (shape) ar = 1;
  const dz = shape ? 0.3 : L > 1 ? 1 / (L - 1) : 1; // how far apart the layers are
  buf.fill(0);
  const set = (c, r, rgb, v = 1) => {
    if (v <= 0.02) return;
    const k = (r * cols + c) * 4; v = Math.min(1, v);
    buf[k] = Math.max(buf[k], rgb[0] * v); buf[k + 1] = Math.max(buf[k + 1], rgb[1] * v); buf[k + 2] = Math.max(buf[k + 2], rgb[2] * v); buf[k + 3] = 255;
  };
  const near = (a, w = dz * 0.6) => Math.max(0, 1 - Math.abs(a - z) / w); // how close a depth is to this layer
  // A few moving points shared by the point effects.
  const flies = name === 'fireflies' ? Array.from({ length: 12 }, (_, f) => [Math.sin(t * (0.3 + hash(f, 1) * 0.4) + f) * ar * 0.42, Math.sin(t * (0.25 + hash(f, 2) * 0.3) + f * 2) * 0.42, 0.5 + 0.5 * Math.sin(t * (0.2 + hash(f, 3) * 0.3) + f * 3), 0.6 + 0.4 * Math.sin(t * 3 + f)]) : null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let x = (cols > 1 ? c / (cols - 1) - 0.5 : 0) * ar, y = 0.5 - (rows > 1 ? r / (rows - 1) : 0.5);
    if (shape) { const p = cellPoint(g, c, r); x = p[0]; y = p[1]; z = p[2] + 0.5; }
    switch (name) {
      case 'fireflies': {
        // Little glowing lights drifting all through the space.
        let v = 0; for (const [fx, fy, fz, glow] of flies) v = Math.max(v, glow * Math.max(0, 1 - Math.hypot(x - fx, y - fy, (z - fz) * (shape ? 1 : 0.11 / (dz * 0.6))) / 0.11));
        if (v > 0.05) set(c, r, [255, 230, 90], v);
        break;
      }
      case 'colorspin': set(c, r, hue(Math.atan2(x, z - 0.5) / (2 * Math.PI) + t * 0.25 + y * 0.3), 0.9); break;
      case 'rise': {
        const at = (t * 0.45) % 1.4 - 0.7 + (z - 0.5) * 0.35, v = Math.max(0, 1 - Math.abs(y - at) / 0.12); // tilted, so it rises front first
        if (v > 0) set(c, r, hue(Math.floor(t * 0.45 / 1.4) * 0.17 + 0.05), v);
        break;
      }
      case 'fly': {
        // A star comes from the back to the front, growing as it comes.
        const p = (t * 0.35) % 1, sz = 1 - p, R = 0.12 + 0.28 * p;
        if (inStar(x, y, R)) set(c, r, [255, 200, 60], near(sz));
        break;
      }
      case 'depth': {
        // Back: stars. Middle: trees. Front: snow.
        if (z > 0.66) { if (hash(c * 7 + r, 3) > 0.9) set(c, r, [200, 210, 255], 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + hash(c, r) * 9))); }
        else if (z > 0.2) {
          const tx = ((x / ar + 0.5) * 3) % 1 - 0.5, base = -0.45, top = 0.25;
          if (y > base && y < top && Math.abs(tx) < (top - y) / (top - base) * 0.28) set(c, r, [30, 200, 70], 0.9);
        } else for (let f = 0; f < 2; f++) {
          const sp = 0.1 + hash(c, f + 1) * 0.12, fy = 0.5 - ((t * sp + hash(c, f + 5)) % 1) * 1.1;
          if (Math.abs(fy - y) < 0.5 / rows + 0.01 && hash(c, f + 9) > 0.55) set(c, r, [255, 255, 255]);
        }
        break;
      }
      case 'spin': {
        // A star turning around its upright middle, seen from every side.
        const a = t * 1.2, xs = x * Math.cos(a) + (z - 0.5) * Math.sin(a) * 0.8, zs = -x * Math.sin(a) + (z - 0.5) * Math.cos(a) * 0.8;
        // On a ball the bulbs are all on the outside, so the star is big enough to reach them.
        if (Math.abs(zs) < Math.max(0.08, dz * 0.45, g.sphere ? 0.16 : 0) && inStar(xs, y, g.sphere ? 0.62 : 0.42)) set(c, r, [255, 190, 40], 0.9);
        break;
      }
      case 'snow3d': {
        // Each layer has its own flakes, falling a little slower toward the back.
        const sp = 0.16 - z * 0.08;
        for (let f = 0; f < 2; f++) {
          const fy = 0.55 - ((t * sp + hash(c * 13 + Math.round(z * 10), f)) % 1) * 1.1;
          if (Math.abs(fy - y) < 0.55 / rows + 0.005 && hash(c, f * 3 + Math.round(z * 10)) > 0.6) set(c, r, [255, 255, 255], 1 - z * 0.4);
        }
        break;
      }
      case 'burst': {
        for (let b = 0; b < 2; b++) {
          const k = Math.floor(t / 1.6 + b / 2), ph = t / 1.6 + b / 2 - k;
          const bx = (hash(k, b * 11) - 0.5) * ar * 0.6, by = hash(k, b * 13 + 5) * 0.4 - 0.1, bz = hash(k, b * 7 + 2);
          const d = Math.hypot(x - bx, y - by, (z - bz) * 0.6), v = Math.max(0, 1 - Math.abs(d - ph * 0.4) / 0.05) * (1 - ph);
          if (v > 0.05) set(c, r, hue(hash(k, b * 17)), v);
        }
        break;
      }
      case 'tunnel': {
        // Rings rushing from the back to the front.
        const d = Math.max(Math.abs(x) / ar * 2, Math.abs(y) * 2);
        for (let k = 0; k < 3; k++) {
          const p = (t * 0.6 + k / 3) % 1, rz = 1 - p;
          const v = near(rz) * Math.max(0, 1 - Math.abs(d - 0.85) / 0.18);
          if (v > 0) set(c, r, hue(t * 0.1 + k / 3), v);
        }
        break;
      }
      case 'ripple': {
        // A wave rolling out from the back middle, through to the front.
        const d = Math.hypot(x, y, (1 - z) * 0.7), w = (t * 0.5) % 1.3;
        const v = Math.max(0, 1 - Math.abs(d - w) / 0.08);
        if (v > 0) set(c, r, [60, 170, 255], v);
        break;
      }
      case 'ball': {
        const beat = (t * 1.1) % 1, R = (0.2 + 0.12 * Math.exp(-beat * 6)) * (shape ? 1.9 : 1); // a shape's bulbs are on its outside
        const d = Math.hypot(x, y, (z - 0.5) * 0.8);
        if (d < R) set(c, r, [255, 60, 30], 1 - d / R * 0.5);
        break;
      }
      case 'slice': {
        // One layer at a time, front to back and back again.
        const p = (t * 0.7) % 2, at = p < 1 ? p : 2 - p;
        const v = near(at, dz * 0.55);
        if (v > 0) set(c, r, hue(at * 0.6 + 0.05), v);
        break;
      }
    }
  }
  return buf;
}

// ---------- how full each cable is ----------
// A cable (one Light-O-Rama network at 1000K) carries about 100,000 bytes a
// second. A matrix or curtain layer showing pictures, videos and 3D effects
// changes every bulb every frame, 3 bytes each. A pixel tree does that only
// some of the time; other props mostly show solid colors and chases, which
// pack down to a small part. For smooth movement each light needs about 20
// updates a second. This is a starting guess for a new curtain: the cables
// list shows what each cable really sent (serial.js loadOf).
export const CABLE_BYTES = 100000, SMOOTH_FPS = 20;
export function cableLoad(strands, share = 1) {
  const per = new Map();
  for (const s of strands) {
    const busy = s.kind === 'matrix' ? 1 : s.tree ? 0.4 : 0.15, n = s.face ? 200 : s.pixels || 0;
    const bytes = (n * 3 * busy + 8 * Math.max(1, (s.units || []).length)) * SMOOTH_FPS;
    per.set(s.network, (per.get(s.network) || 0) + bytes);
  }
  const out = new Map();
  for (const [net, b] of per) out.set(net, b / (CABLE_BYTES * share));
  return out;
}
export const loadWord = v => v <= 0.7 ? 'smooth' : v <= 1 ? 'getting full' : 'too full, may look choppy';

// ---------- the layers of each curtain ----------
// Returns [{ id, name, layers: [[strands of layer 1], [layer 2]...] }].
export function stacks(project) {
  const by = new Map();
  for (const s of project.strands) {
    const k = s.tree && s.tree.stack; if (!k) continue;
    let st = by.get(k.id); if (!st) by.set(k.id, st = { id: k.id, name: k.name, count: k.layers, layers: [] });
    (st.layers[k.layer - 1] ||= []).push(s);
  }
  for (const st of by.values()) { st.layers = st.layers.filter(Boolean); for (const l of st.layers) l.sort((a, b) => a.tree.index - b.tree.index); }
  return [...by.values()];
}

// ---------- cubes and pyramids ----------
// Each side is a flat patch with four corners in 3D, as seen from outside
// looking at it: top left, top right, bottom right, bottom left. Space: x to
// the right, y up, z away from the street, the shape filling -0.5..0.5. A
// pyramid side is a quad whose top two corners are both the point.
const A = [0, 0.5, 0];
export const SHAPES = {
  cube: { name: 'Cube', faces: [
    ['front', 'front side', [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]]],
    ['right', 'right side', [[0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5]]],
    ['back', 'back side', [[0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5]]],
    ['left', 'left side', [[-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5]]],
    ['top', 'top', [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]]]] },
  pyramid4: { name: 'Pyramid', faces: [
    ['front', 'front side', [A, A, [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]]],
    ['right', 'right side', [A, A, [0.5, -0.5, 0.5], [0.5, -0.5, -0.5]]],
    ['back', 'back side', [A, A, [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5]]],
    ['left', 'left side', [A, A, [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5]]]] },
  pyramid3: { name: 'Pyramid', faces: [
    ['front', 'front side', [A, A, [0.5, -0.5, -0.29], [-0.5, -0.5, -0.29]]],
    ['right', 'right side', [A, A, [0, -0.5, 0.58], [0.5, -0.5, -0.29]]],
    ['left', 'left side', [A, A, [-0.5, -0.5, -0.29], [0, -0.5, 0.58]]]] },
  // A sphere is one grid wrapped around the ball (spherePoint), not flat sides.
  sphere: { name: 'Sphere', faces: [['ball', 'ball', null]] }
};
export const faceOf = st => { const f = SHAPES[st.shape] && SHAPES[st.shape].faces.find(x => x[0] === st.face); return f ? { key: f[0], name: f[1], quad: f[2] } : null; };
// A spot on a side: u across (0 left .. 1 right), v down (0 top .. 1 bottom).
export function quadPoint(q, u, v) {
  const [tl, tr, br, bl] = q, out = [0, 0, 0];
  for (let k = 0; k < 3; k++) { const top = tl[k] + (tr[k] - tl[k]) * u, bot = bl[k] + (br[k] - bl[k]) * u; out[k] = top + (bot - top) * v; }
  return out;
}
export const cellPoint = (g, c, r) => g.sphere ? spherePoint(g.sphere, c, r) : quadPoint(g.quad, (c + 0.5) / g.cols, (r + 0.5) / g.rows);
// A sphere (Pro `sphere`) wired in lines from the top to the bottom, like the
// lines on a globe: column c is line c around the ball, row r goes down it.
// m.front is the line facing the street, m.dir +1 when the next line is to its
// right (seen from the street), -1 to its left.
// A ball wired in one long spiral (m.spiral): bulb i of m.n, going m.turns
// times around from the top ('t') or bottom. Evenly spaced bulbs on evenly
// spaced turns fill the ball evenly, so the height follows cos = 1 - 2f.
export function spiralAt(m, i) {
  const f = (i + 0.5) / m.n, ph0 = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * f)));
  return { ph: m.start[0] === 'b' ? Math.PI - ph0 : ph0, col: ((m.turns * f) % 1) * m.w };
}
// Its exact spot (spherePoint gives the spot of a grid cell, for the effects).
export function spiralPoint(m, i) {
  const { ph, col } = spiralAt(m, i), th = ((col - 0.5 - (m.front || 0)) * (m.dir || 1)) / m.w * 2 * Math.PI;
  return [0.5 * Math.sin(ph) * Math.sin(th), 0.5 * Math.cos(ph), -0.5 * Math.sin(ph) * Math.cos(th)];
}
export function spherePoint(m, c, r) {
  const th = ((c - (m.front || 0)) * (m.dir || 1)) / m.w * 2 * Math.PI, ph = Math.PI * (r + 0.5) / m.h;
  return [0.5 * Math.sin(ph) * Math.sin(th), 0.5 * Math.cos(ph), -0.5 * Math.sin(ph) * Math.cos(th)];
}
// Where a shape's bulb shows on a photo: the box tapped around the front
// side, with the sides behind it drawn a little up and to the right.
export function photoPoint(p, corners, flat = false) {
  // flat: a ball is drawn as seen from the front, its back hidden behind it.
  const [tl, tr, br, bl] = corners, u = p[0] + 0.5, v = 0.5 - p[1], d = flat ? 0 : p[2] + 0.5;
  const top = [tl[0] + (tr[0] - tl[0]) * u, tl[1] + (tr[1] - tl[1]) * u], bot = [bl[0] + (br[0] - bl[0]) * u, bl[1] + (br[1] - bl[1]) * u];
  const w = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]), h = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  const c = v1 => +Math.max(0, Math.min(1, v1)).toFixed(4);
  return [c(top[0] + (bot[0] - top[0]) * v + d * w * 0.35), c(top[1] + (bot[1] - top[1]) * v - d * h * 0.3)];
}
// On the yard map: seen from above, the street at the bottom.
export const mapPoint = (p, spot, aspect = 1.5, size = 0.05) => [+(spot[0] + p[0] * size / aspect).toFixed(4), +(spot[1] - p[2] * size).toFixed(4)];

// A cube or pyramid preview: every side's bulbs in 3D, turning slowly so
// every side shows, the far side dimmer. sides: [{ g, buf }].
export function drawShapePreview(canvas, sides, angle) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#14120f'; ctx.fillRect(0, 0, W, H);
  const ca = Math.cos(angle), sa = Math.sin(angle), tilt = 0.45, ct = Math.cos(tilt), stt = Math.sin(tilt);
  const S = Math.min(W, H) * 0.55, dots = [];
  for (const { g, buf } of sides) for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
    if (g.tri && Math.abs(c + 0.5 - g.cols / 2) > (g.cols / 2) * (r + 1) / g.rows + 1e-9) continue;
    const [x, y, z] = cellPoint(g, c, r), x1 = x * ca + z * sa, z1 = -x * sa + z * ca, y1 = y * ct - z1 * stt, z2 = y * stt + z1 * ct;
    const i = (r * g.cols + c) * 4;
    dots.push([W / 2 + x1 * S, H / 2 - y1 * S, z2, buf[i], buf[i + 1], buf[i + 2]]);
  }
  dots.sort((a, b) => b[2] - a[2]);
  const rad = Math.max(0.8, S / 60);
  for (const [px, py, z, R, G, B] of dots) {
    const dim = 0.45 + 0.55 * (0.5 - z), lit = R + G + B;
    ctx.fillStyle = lit ? `rgb(${R * dim | 0},${G * dim | 0},${B * dim | 0})` : `rgba(255,255,255,${0.04 + 0.05 * (0.5 - z)})`;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
}