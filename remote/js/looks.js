// Eight big effects that use the whole yard as one picture (owner, Dec 17,
// Home `moreEffects`): northern lights, fire, shooting stars, lava lamp,
// kaleidoscope, bubbles, rain and a rainbow. Songs (director.js), calm
// lights and the looks between songs (show.js) all draw them from here.
//
// Each one gets a bulb's place and returns its color, 0 to 1, or null for dark:
//   x  left to right across the yard, 0 to 1
//   y  ground to roof, 0 to 1
//   hh up along its own prop, 0 bottom to 1 top
//   t  time in seconds (songs pass a beat-based time, so moves keep the pace)
//   cx the middle of the house, 0 to 1
//   c  three colors, each [r, g, b] 0 to 1
//   f  for the rainbow: how far it has grown, 0 to 1 (null keeps it growing and fading on its own)

const hash = (a, b) => { let x = (a * 374761393 + b * 668265263) | 0; x = (x ^ (x >>> 13)) * 1274126177; return ((x ^ (x >>> 16)) >>> 0) / 4294967295; };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const times = (c, v) => v <= 0.004 ? null : [c[0] * v, c[1] * v, c[2] * v];
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const TAU = 2 * Math.PI;
const FIRE = [[1, 0.12, 0], [1, 0.45, 0.02], [1, 0.85, 0.3]];
const RAINBOW = [[1, 0, 0], [1, 0.45, 0], [1, 0.9, 0], [0, 0.85, 0.1], [0, 0.35, 1], [0.45, 0, 0.85]];

export const YARD_LOOKS = {
  // Soft curtains of color drifting across the sky, highest over the roof.
  aurora(x, y, hh, t, cx, c) {
    const top = 0.62 + 0.14 * Math.sin(TAU * (x * 1.1 + t * 0.035)) + 0.06 * Math.sin(TAU * (x * 3.7 - t * 0.05));
    const band = Math.exp(-Math.pow((y - top) / 0.32, 2));
    const folds = 0.55 + 0.45 * Math.sin(TAU * (x * 4 - t * 0.09) + 1.5 * Math.sin(t * 0.21 + x * 6));
    // Two colors side by side, dimming where they meet (red and green mixed would look muddy yellow).
    const w = Math.sin(TAU * (x * 0.8 + t * 0.025)), edge = Math.min(1, Math.abs(w) * 3);
    return times(w > 0 ? c[0] : c[1], (0.1 + 0.9 * band * folds) * (0.35 + 0.65 * edge));
  },
  // Flames rising up every prop, flickering, deep red at the bottom, yellow at the tips.
  fire(x, y, hh, t, cx) {
    const col = Math.floor(x * 60), k = Math.floor(t * 7), q = t * 7 - k;
    const a = hash(col, k), b = hash(col, k + 1), flame = 0.45 + 0.45 * (a + (b - a) * q);
    if (hh > flame) return hh - flame < 0.08 && hash(col * 7, Math.floor(t * 15)) > 0.85 ? times(FIRE[2], 0.4) : null;
    const up = hh / flame, c = up < 0.5 ? mix(FIRE[0], FIRE[1], up * 2) : mix(FIRE[1], FIRE[2], (up - 0.5) * 2);
    return times(c, 0.55 + 0.45 * (1 - up * 0.6));
  },
  // A few bright streaks flying down across the yard, from prop to prop.
  shooting(x, y, hh, t, cx, c) {
    let best = 0, bc = c[0];
    for (let s = 0; s < 3; s++) {
      const run = t * 0.35 + s / 3, m = Math.floor(run), q = run - m, dir = hash(m, s * 11) > 0.5 ? 1 : -1;
      const x0 = dir > 0 ? -0.1 + hash(m, s * 13) * 0.4 : 1.1 - hash(m, s * 13) * 0.4, y0 = 0.7 + hash(m, s * 17) * 0.3;
      const hx = x0 + dir * q * 1.1, hy = y0 - q * 0.45, along = dir * (hx - x);
      if (along < -0.015 || along > 0.3) continue;
      const off = Math.abs(y - (hy + Math.max(0, along) * 0.41));
      if (off > 0.07) continue;
      const v = (1 - Math.max(0, along) / 0.3) * (1 - off / 0.07);
      if (v > best) { best = v; bc = along < 0.04 ? [1, 1, 1] : c[s % 2]; }
    }
    return best ? times(bc, best) : null;
  },
  // Slow blobs of color that drift and melt together.
  lava(x, y, hh, t, cx, c) {
    let field = 0, which = 0, most = 0;
    for (let k = 0; k < 5; k++) {
      const bx = 0.5 + 0.45 * Math.sin(t * 0.045 * (1 + k * 0.37) + k * 1.9), by = 0.5 + 0.42 * Math.sin(t * 0.06 * (1 + k * 0.23) + k * 2.7);
      const d2 = Math.pow((x - bx) * 1.4, 2) + Math.pow(y - by, 2), part = 0.016 / (d2 + 0.002);
      field += part; if (part > most) { most = part; which = k % 2; }
    }
    const inside = clamp01((field - 0.8) / 0.6);
    return times(mix(c[2], c[which], inside), 0.18 + 0.72 * inside);
  },
  // Mirrored patterns turning out from the middle of the house.
  kaleido(x, y, hh, t, cx, c) {
    const dx = (x - cx) * 2, dy = y - 0.5, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    const seg = ((th / TAU * 8 + t * 0.12) % 1 + 1) % 1, a = Math.abs(seg - 0.5) * 2;
    const p = 0.5 + 0.5 * Math.sin(TAU * (r * 3 - t * 0.3) + a * 5);
    const which = Math.floor(((r * 3 - t * 0.3) % 3 + 3) % 3);
    return times(c[a < 0.5 ? which : (which + 1) % 3], (0.12 + 0.88 * p * p) * (0.4 + 0.6 * Math.min(1, Math.abs(a - 0.5) * 5)));
  },
  // Round bubbles floating up through the yard, wobbling as they go.
  bubbles(x, y, hh, t, cx, c) {
    const col = Math.floor(x * 22);
    let best = 0, k = 0;
    for (let j = col - 1; j <= col + 1; j++) {
      if (hash(j, 3) < 0.35) continue;
      const sp = 0.06 + hash(j, 5) * 0.07, by = ((t * sp + hash(j, 7)) % 1) * 1.3 - 0.15;
      const bx = (j + 0.5) / 22 + 0.012 * Math.sin(t * 1.3 + j), d = Math.hypot((x - bx) * 2.2, y - by), r = 0.05 + hash(j, 9) * 0.03;
      const v = d < r ? 0.35 + 0.65 * Math.pow(d / r, 3) : 0;
      if (v > best) { best = v; k = j; }
    }
    return best ? times(c[((k % 3) + 3) % 3], best) : times(c[2], 0.05);
  },
  // Drops falling down the house, splashing at the bottom.
  rain(x, y, hh, t, cx, c) {
    const col = Math.floor(x * 70);
    if (hash(col, 41) < 0.3) return times(c[1], 0.04);
    const run = t * (0.55 + hash(col, 43) * 0.4) + hash(col, 47), fy = 1.1 - (run % 1) * 1.25, d = y - fy;
    if (d >= 0 && d < 0.1) return times(mix([1, 1, 1], c[0], d / 0.1), 1 - d / 0.1);
    // A splash: low bulbs near a drop that just landed flash briefly.
    const landed = (run % 1) * 1.25 - 1.1;
    if (y < 0.12 && landed > 0 && landed < 0.12) return times([1, 1, 1], (1 - landed / 0.12) * 0.8);
    return times(c[1], 0.04);
  },
  // A rainbow that grows across the yard from left to right, then fades.
  rainbow(x, y, hh, t, cx, c, f = null) {
    const grow = f ?? Math.min(1, (t % 16) / 6), fade = f == null ? clamp01((16 - t % 16) / 3) : 1;
    const dx = (x - cx) / 0.5, dy = y / 0.85, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    if (r < 0.62 || r > 1.05 || dy < -0.05) return null;
    if (th < Math.PI * (1 - grow * 1.05)) return null;
    const band = (1.05 - r) / 0.43, k = Math.min(5, Math.floor(band * 6));
    return times(RAINBOW[k], 0.85 * fade);
  }
};
export const YARD_LOOK_IDS = Object.keys(YARD_LOOKS);

// One bulb, colors given 0 to 255 (calm lights and between songs).
export function yardLook(id, x, y, hh, t, cx, P255) {
  const c = P255.map(p => [p[0] / 255, p[1] / 255, p[2] / 255]);
  while (c.length < 3) c.push(c[c.length - 1] || [1, 1, 1]);
  return YARD_LOOKS[id](x, y, hh, t, cx, c);
}
