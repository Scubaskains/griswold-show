// Shows the current setup step (a question with big buttons, or a photo to
// trace a strand on). Used by both the computer and the phone.
import { mediaSrc, shrinkPhoto, upload } from './project.js';
import { ICONS } from './icons.js';
import { placeBulbs, needs } from './shapes.js';
import { attachVoice, voiceOff } from './speak.js';

// ctx: {answer(value, data), addPhoto(file) -> Promise}
// A small tap on the phone, so you know an answer went through without
// looking. Android vibrates. iPhone (iOS 18 and later) gives a tap when a
// switch control is flipped, so we flip a hidden one.
// The iPhone only allows it during the tap itself, so the first tick happens
// right away (waiting even a moment loses it).
export function buzz(times = 1) {
  try { if (navigator.vibrate && navigator.vibrate(times > 1 ? [18, 70, 18] : 18)) return; } catch (e) { /* not allowed */ }
  const tick = () => {
    try {
      const l = document.createElement('label'), i = document.createElement('input');
      i.type = 'checkbox'; i.setAttribute('switch', ''); l.setAttribute('aria-hidden', 'true'); l.style.display = 'none';
      l.appendChild(i); document.head.appendChild(l); l.click(); l.remove();
    } catch (e) { /* no haptics here */ }
  };
  tick();
  if (times > 1) setTimeout(tick, 110);
}
// Sound. Phones only allow it after a tap, and the iPhone pauses it again
// whenever something interrupts (the screen dims or locks, a notification
// plays, another app). So every tap anywhere wakes it, and the chime for a
// new question wakes it too before it plays.
let audio = null;
// On iPhone, "playback" lets the sound play even with the silent switch on.
export function unlockChime() {
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* older iPhone */ }
  try {
    if (audio && audio.state === 'closed') audio = null;
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume().catch(() => { });
  } catch (e) { audio = null; }
}
function notes(list, vol) {
  const t = audio.currentTime + 0.01;
  for (const [f, d, len] of list) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(vol, t + d + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d + len);
    o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + len + 0.02);
  }
}
function play(list, vol) {
  if (!audio) return;
  if (audio.state === 'running') return notes(list, vol);
  // Paused by the phone: wake it, then play (works whenever the phone allows it).
  audio.resume().then(() => { if (audio.state === 'running') notes(list, vol); }).catch(() => { });
}
// "The next question is ready": three rising notes.
export function chime() { play([[880, 0, 0.22], [1320, 0.12, 0.22], [1760, 0.24, 0.22]], 0.25); }
// "Got your tap": a buzz and a short soft click, right away, during the tap.
// Phones only: on the computer a click sound on every answer would be noise.
const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export function tapFeedback() { if (!touch) return; buzz(); unlockChime(); play([[1200, 0, 0.06]], 0.18); }
if (typeof document !== 'undefined') {
  for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, unlockChime, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && audio && audio.state !== 'running') audio.resume().catch(() => { }); });
}

export function renderPrompt(el, p, ctx) {
  el.innerHTML = '';
  if (!p) return voiceOff();
  const wrap = document.createElement('div');
  wrap.className = 'prompt';
  // The steps of adding a prop: Find it, Count it, Name it, Yard map, Photo.
  if (p.stage) {
    const bar = document.createElement('ol'); bar.className = 'stages'; bar.setAttribute('aria-label', p.stage.i < p.stage.labels.length ? `Step ${p.stage.i + 1} of ${p.stage.labels.length}: ${p.stage.labels[p.stage.i]}` : 'All steps done');
    p.stage.labels.forEach((l, k) => { const li = document.createElement('li'); li.className = k < p.stage.i ? 'done' : k === p.stage.i ? 'now' : ''; li.textContent = l; bar.appendChild(li); });
    wrap.appendChild(bar);
  }
  if (p.progress) {
    // "Question 3, about 7 to go" (or "Part 3, about 7 to go", "String 2 of 8")
    // becomes a bar that fills up.
    let m = /(?:Question|Part) (\d+), about (\d+) to go/.exec(p.progress);
    const of = /^[A-Za-z ]+ (\d+) of (\d+)$/.exec(p.progress);
    if (!m && of) m = [0, of[1], String(+of[2] - +of[1] + 1)];
    if (m) {
      const done = +m[1] - 1, left = +m[2], pct = Math.round(100 * done / Math.max(1, done + left));
      const meter = document.createElement('div'); meter.className = 'meter'; meter.setAttribute('role', 'progressbar'); meter.setAttribute('aria-valuenow', pct);
      meter.innerHTML = `<i style="width:${pct}%"></i>`;
      wrap.appendChild(meter);
      wrap.appendChild(Object.assign(document.createElement('div'), { className: 'progress', textContent: left <= 1 ? 'Last question' : left <= 3 ? 'Almost there' : `About ${left} more` }));
    } else wrap.appendChild(Object.assign(document.createElement('div'), { className: 'progress', textContent: p.progress }));
  }
  wrap.appendChild(Object.assign(document.createElement('h2'), { textContent: p.title }));
  // A line is plain text, or {text, strong} (bold) or {text, small} (small print).
  if (p.text) for (const line of [].concat(p.text)) {
    const el = document.createElement('p');
    if (typeof line === 'string') el.textContent = line;
    else { el.textContent = line.text || ''; if (line.strong) el.className = 'strong'; if (line.small) el.className = 'small muted'; }
    wrap.appendChild(el);
  }
  if (p.image) {
    const img = Object.assign(document.createElement('img'), { className: 'prompt-img', alt: '' });
    mediaSrc('photo', p.image).then(u => { img.src = u; }, e => console.warn(e));
    wrap.appendChild(img);
  }
  if (p.swatches) {
    const row = document.createElement('div'); row.className = 'swatch-row';
    for (const s of p.swatches) { const i = document.createElement('i'); i.style.background = s; row.appendChild(i); }
    wrap.appendChild(row);
  }
  if (p.trace) wrap.appendChild(traceBox(p, ctx));
  let inp = null;
  if (p.input) {
    inp = Object.assign(document.createElement('input'), { type: 'text', className: 'prompt-input', value: p.input.value || '', maxLength: 40, autocomplete: 'off' });
    inp.setAttribute('aria-label', p.input.label || 'Name');
    if (p.input.placeholder) inp.placeholder = p.input.placeholder;
    if (p.input.numeric) { inp.inputMode = 'numeric'; inp.pattern = '[0-9]*'; }
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = (p.buttons || []).find(x => x.kind === 'primary') || (p.buttons || [])[0]; if (b) { tapFeedback(); ctx.answer(b.value, { text: inp.value }); } } });
    wrap.appendChild(inp);
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
  }
  const btns = document.createElement('div'); btns.className = 'prompt-buttons' + (p.compact ? ' compact' : '') + (p.icons ? ' icon-grid' : '');
  // A computer has no camera to point at the house, so camera buttons show on phones only.
  const phoneLike = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // Leaving (Cancel, Stop) is a small link under the answers, not a big
  // button next to them, so a slipped thumb does not end the whole setup.
  const isLeave = b => b.value === 'cancel' && !b.kind && /^(Cancel|Stop)$/.test(b.label);
  const leave = (p.buttons || []).find(isLeave);
  for (const b of p.buttons || []) {
    if (isLeave(b)) continue;
    if (b.camera && !phoneLike) continue;
    const btn = document.createElement(b.action === 'photo' ? 'label' : 'button');
    btn.className = 'btn big ' + (b.kind || '');
    btn.textContent = b.action === 'photo' && !b.camera && !phoneLike ? (b.desktopLabel || b.label) : b.label;
    // A photo choice shows a small picture of the photo, so it is easy to pick.
    if (b.img) {
      btn.classList.add('has-thumb');
      const img = Object.assign(document.createElement('img'), { alt: '' });
      mediaSrc('photo', b.img).then(u => { img.src = u; }, e => console.warn(e));
      btn.prepend(img);
    }
    // A color choice shows the color as a glowing bulb.
    if (b.swatch) {
      btn.classList.add('has-swatch');
      const dot = Object.assign(document.createElement('i'), { className: 'bswatch' });
      dot.style.background = b.swatch; dot.style.color = b.swatch;
      btn.prepend(dot);
    }
    // A prop kind shows its little picture.
    if (b.icon && ICONS[b.icon]) {
      btn.classList.add('has-icon');
      const ic = Object.assign(document.createElement('span'), { className: 'ico', innerHTML: ICONS[b.icon] });
      btn.prepend(ic);
    }
    if (b.action === 'photo') {
      const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      if (b.camera) inp.setAttribute('capture', 'environment');
      inp.addEventListener('change', async () => {
        const f = inp.files[0]; if (!f) return;
        btn.classList.add('busy'); btn.firstChild.textContent = 'Saving photo…';
        try { await (b.map ? ctx.addMap(f) : ctx.addPhoto(f)); } catch (e) { alert(e.message); }
        btn.classList.remove('busy');
      });
      btn.appendChild(inp);
    } else btn.addEventListener('click', () => {
      // Feedback right away: a tap on the phone and the button stays lit.
      tapFeedback();
      btn.classList.add('sent'); wrap.classList.add('answered');
      ctx.answer(b.value, inp ? { text: inp.value } : undefined);
      // Still the same question 8 seconds later (the answer is slow to get
      // through)? Make the buttons look ready again, so a second tap is easy.
      setTimeout(() => { if (wrap.isConnected) { wrap.classList.remove('answered'); btn.classList.remove('sent'); } }, 8000);
    });
    btns.appendChild(btn);
  }
  wrap.appendChild(btns);
  // Tapped the wrong answer? Go back one question instead of starting over.
  if (p.canUndo) {
    const undo = Object.assign(document.createElement('button'), { className: 'undo', textContent: 'Oops, go back one question' });
    undo.addEventListener('click', () => { tapFeedback(); ctx.answer('undo'); });
    wrap.appendChild(undo);
  }
  // All the lights went dark mid-question? Get them back without losing the place.
  if (p.canDark) {
    const dark = Object.assign(document.createElement('button'), { className: 'undo', textContent: 'All the lights went out' });
    dark.addEventListener('click', () => { tapFeedback(); ctx.answer('dark'); });
    wrap.appendChild(dark);
  }
  if (leave) wrap.appendChild(leaveLink(leave.label === 'Stop' ? 'Stop' : p.stage ? 'Cancel adding this prop' : 'Cancel', p, ctx));
  // Every step can be left, even when it has no Cancel button of its own.
  if (!(p.buttons || []).some(b => b.value === 'cancel') && !/^(All set|Saved)$/.test(p.title)) {
    wrap.appendChild(leaveLink(p.quitLabel || (p.stage ? 'Cancel adding this prop' : 'Stop setup'), p, ctx));
  }
  el.appendChild(wrap);
  // Read it to me, and answer by voice (speak.js).
  attachVoice(wrap, p, {
    press: b => b.click(),
    fill: (t, submit) => { if (!inp) return; inp.value = t; if (submit) { const b = wrap.querySelector('.prompt-buttons .primary') || wrap.querySelector('.prompt-buttons > button'); if (b) b.click(); } },
    redraw: () => renderPrompt(el, p, ctx)
  });
}

// A small "Cancel" link. While adding a prop it asks first, because it
// throws away the answers so far.
function leaveLink(label, p, ctx) {
  const a = Object.assign(document.createElement('button'), { className: 'undo leave', textContent: label });
  a.addEventListener('click', () => {
    tapFeedback();
    if (!p.stage) return ctx.answer('cancel');
    const box = Object.assign(document.createElement('div'), { className: 'leave-ask' });
    box.innerHTML = '<p><b>Stop adding this prop?</b> Your answers so far are lost.</p>';
    const keep = Object.assign(document.createElement('button'), { className: 'btn', textContent: 'Keep going' });
    const stop = Object.assign(document.createElement('button'), { className: 'btn danger', textContent: 'Yes, stop' });
    keep.addEventListener('click', () => box.replaceWith(a));
    stop.addEventListener('click', () => { tapFeedback(); ctx.answer('cancel'); });
    const row = Object.assign(document.createElement('div'), { className: 'row' }); row.append(keep, stop); box.appendChild(row);
    a.replaceWith(box);
  });
  return a;
}

function traceBox(p, ctx) {
  const box = document.createElement('div'); box.className = 'trace';
  const stage = document.createElement('div'); stage.className = 'trace-stage';
  stage.style.aspectRatio = `${p.trace.w || 3} / ${p.trace.h || 2}`;
  const cv = document.createElement('canvas'); stage.appendChild(cv);
  const img = new Image();
  mediaSrc('photo', p.trace.photo).then(u => { img.src = u; }, e => console.warn(e));
  const segs = []; // array of point arrays; each new touch continues from the last point
  let cur = null;
  const pts = () => segs.flat();
  // The bulbs, shown live where they will go (spec from shapes.js).
  const spec = p.trace.spec || null, closed = spec && spec.shape === 'bush', spot = spec && spec.shape === 'spot', taps = spec && (spec.shape === 'wrap' || spec.shape === 'pixeltree' || spec.shape === 'matrix' || spot);
  let style = spec && spec.style || (p.trace.styles ? p.trace.styles[0].value : null);
  // Zoom: the part of the photo in view. x, y = its top left corner (0..1), s = how far zoomed in.
  const view = { s: 1, x: 0, y: 0 }, MAXZ = 8;
  const clampView = () => { view.s = Math.max(1, Math.min(MAXZ, view.s)); const m = 1 - 1 / view.s; view.x = Math.max(0, Math.min(m, view.x)); view.y = Math.max(0, Math.min(m, view.y)); };
  const toScreen = q => [(q[0] - view.x) * view.s, (q[1] - view.y) * view.s];
  const zoomAt = (f, sx, sy) => { const u = view.x + sx / view.s, v = view.y + sy / view.s; view.s *= f; clampView(); view.x = u - sx / view.s; view.y = v - sy / view.s; clampView(); draw(); };
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const P = q => { const t = toScreen(q); return [t[0] * W, t[1] * H]; };
    g.fillStyle = '#050a16'; g.fillRect(0, 0, W, H);
    if (img.complete && img.naturalWidth) { const nw = img.naturalWidth, nh = img.naturalHeight; g.drawImage(img, view.x * nw, view.y * nh, nw / view.s, nh / view.s, 0, 0, W, H); }
    g.fillStyle = 'rgba(3,7,20,.35)'; g.fillRect(0, 0, W, H);
    const line = a => a.forEach((q, i) => { const [x, y] = P(q); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    for (const o of p.trace.others || []) { g.strokeStyle = 'rgba(200,210,230,.45)'; g.lineWidth = 2 * d; g.beginPath(); line(o); g.stroke(); }
    const a = pts();
    const bulbs = spec ? placeBulbs(spec, a, { style }) : null;
    if (a.length) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      if (closed && a.length > 2) { g.beginPath(); line(a); g.closePath(); g.fillStyle = 'rgba(255,181,71,.12)'; g.fill(); }
      g.setLineDash(taps || bulbs ? [6 * d, 6 * d] : []);
      if (!taps) {
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = (bulbs ? 4 : 7) * d; g.beginPath(); line(a); if (closed) g.closePath(); g.stroke();
        g.strokeStyle = '#FFB547'; g.lineWidth = (bulbs ? 2 : 4) * d; g.stroke();
      }
      g.setLineDash([]);
      if (bulbs) {
        const rad = Math.max(1.6, Math.min(4, 2.2 * Math.sqrt(view.s))) * d;
        for (const q of bulbs) { const [x, y] = P(q); if (!spot) { g.beginPath(); g.arc(x, y, rad + 1.2 * d, 0, 7); g.fillStyle = 'rgba(0,0,0,.55)'; g.fill(); } g.beginPath(); g.arc(x, y, rad, 0, 7); g.fillStyle = '#FFE2A8'; g.fill(); }
      }
      const dot = (q, c, rad = 8) => { const [x, y] = P(q); g.beginPath(); g.arc(x, y, rad * d, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2 * d; g.strokeStyle = '#fff'; g.stroke(); };
      // Every tapped dot can be dragged, so show each one.
      for (let k = 1; k < segs.length; k++) if (segs[k].length) dot(segs[k][0], '#FFB547', 6);
      dot(a[0], '#22c55e', spot ? 4 : 8); if (a.length > 1) dot(a[a.length - 1], '#ef4444');
    }
    save.disabled = a.length < (spec ? needs(spec) : 2);
    zin.disabled = view.s >= MAXZ; zout.disabled = view.s <= 1; panBtn.hidden = view.s <= 1;
    if (view.s <= 1 && panning) setPan(false);
  }
  img.onload = draw;
  const scr = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const norm = e => { const [sx, sy] = scr(e); return [Math.max(0, Math.min(1, view.x + sx / view.s)), Math.max(0, Math.min(1, view.y + sy / view.s))]; };
  // Which dot is under the finger? Tapped dots and the ends first, then any point on the line.
  const hit = e => {
    const r = cv.getBoundingClientRect(), [sx, sy] = scr(e), R = (e.pointerType === 'mouse' ? 12 : 22);
    let best = null, bd = R;
    const test = (si, pi, bonus) => { const [x, y] = toScreen(segs[si][pi]); const dd = Math.hypot((x - sx) * r.width, (y - sy) * r.height) - bonus; if (dd < bd) { bd = dd; best = [si, pi]; } };
    segs.forEach((sg, si) => sg.forEach((_, pi) => test(si, pi, pi === 0 || (si === segs.length - 1 && pi === sg.length - 1) ? 6 : 0)));
    return best;
  };
  const touches = new Map(); let act = null, pinch = null, panning = false;
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} touches.set(e.pointerId, scr(e));
    if (touches.size === 2) {
      // Second finger: this is a pinch or a two-finger slide, so undo what the first finger started.
      if (act && act.kind === 'new' && Date.now() - act.t < 600) { segs.pop(); }
      if (act && act.kind === 'move') act.ref[act.i] = act.orig;
      act = null; cur = null;
      const [p1, p2] = [...touches.values()];
      pinch = { d: Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) || 0.001, m: [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], v: { ...view } };
      draw(); return;
    }
    if (touches.size > 2) return;
    if (panning) { act = { kind: 'pan', start: scr(e), v: { ...view } }; return; }
    const h = hit(e);
    // On a dot: a drag moves it, a plain tap still adds a new dot.
    if (h) { const ref = segs[h[0]]; act = { kind: 'maybe', ref, i: h[1], orig: ref[h[1]].slice(), t: Date.now(), at: [e.clientX, e.clientY], q: norm(e) }; return; }
    if (spot) segs.length = 0; // one spot: a new tap moves it
    cur = [norm(e)]; segs.push(cur); act = { kind: 'new', t: Date.now() }; draw();
  });
  cv.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, scr(e));
    if (pinch && touches.size >= 2) {
      const [p1, p2] = [...touches.values()], dd = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]), m = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
      const u = pinch.v.x + pinch.m[0] / pinch.v.s, v = pinch.v.y + pinch.m[1] / pinch.v.s;
      view.s = pinch.v.s * dd / pinch.d; clampView(); view.x = u - m[0] / view.s; view.y = v - m[1] / view.s; clampView(); draw(); return;
    }
    if (!act) { if (e.pointerType === 'mouse') cv.style.cursor = panning ? 'grab' : hit(e) ? 'grab' : 'crosshair'; return; }
    if (act.kind === 'pan') { const [sx, sy] = scr(e); view.x = act.v.x - (sx - act.start[0]) / view.s; view.y = act.v.y - (sy - act.start[1]) / view.s; clampView(); draw(); return; }
    if (act.kind === 'maybe') { if (Math.hypot(e.clientX - act.at[0], e.clientY - act.at[1]) < 5) return; act.kind = 'move'; cv.style.cursor = 'grabbing'; }
    if (act.kind === 'move') { act.ref[act.i] = norm(e); draw(); return; }
    if (!cur) return; const q = norm(e), l = cur[cur.length - 1];
    if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.004 / view.s) { cur.push(q); draw(); }
  });
  const end = e => { if (act && act.kind === 'maybe' && touches.size === 1) { if (spot) segs.length = 0; segs.push([act.q]); draw(); } touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (!touches.size) { cur = null; act = null; cv.style.cursor = ''; } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => { e.preventDefault(); const [sx, sy] = scr(e); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, sx, sy); }, { passive: false });
  // Zoom buttons on the photo.
  const zbar = document.createElement('div'); zbar.className = 'zoombar';
  const zb = (t, label, fn) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: t, title: label }); b.setAttribute('aria-label', label); b.addEventListener('click', fn); zbar.appendChild(b); return b; };
  const zin = zb('+', 'Zoom in', () => { const a = pts(), c = a.length ? toScreen(a[a.length - 1]) : [0.5, 0.5]; zoomAt(1.6, Math.max(0, Math.min(1, c[0])), Math.max(0, Math.min(1, c[1]))); });
  const zout = zb('−', 'Zoom out', () => zoomAt(1 / 1.6, 0.5, 0.5));
  const panBtn = zb('Move photo', 'Slide the photo around', () => setPan(!panning)); panBtn.className = 'pan';
  function setPan(on) { panning = on; panBtn.setAttribute('aria-pressed', String(on)); panBtn.textContent = on ? 'Done moving' : 'Move photo'; cv.style.cursor = on ? 'grab' : ''; }
  stage.appendChild(zbar);
  const tools = document.createElement('div'); tools.className = 'trace-tools';
  const mk = (t, cls, fn) => { const b = Object.assign(document.createElement('button'), { className: 'btn ' + cls, textContent: t }); b.addEventListener('click', fn); tools.appendChild(b); return b; };
  mk('Undo', '', () => { segs.pop(); draw(); });
  mk('Start over', '', () => { segs.length = 0; draw(); });
  const save = mk(p.trace.save || 'Save this line', 'primary', () => { tapFeedback(); ctx.answer('save', style ? { points: pts(), style } : { points: pts() }); });
  let shapeRow = null;
  if (p.trace.styles) {
    shapeRow = document.createElement('div'); shapeRow.className = 'seg trace-shape'; shapeRow.setAttribute('role', 'group'); shapeRow.setAttribute('aria-label', 'Shape');
    for (const o of p.trace.styles) {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'segbtn', textContent: o.label });
      b.setAttribute('aria-pressed', String(o.value === style));
      b.addEventListener('click', () => { style = o.value; shapeRow.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); });
      shapeRow.appendChild(b);
    }
  }
  const tip = Object.assign(document.createElement('p'), { className: 'small muted trace-tip', textContent: 'Zoom with + and − (or pinch). Drag any dot to move it.' });
  box.appendChild(stage); if (shapeRow) box.appendChild(shapeRow); box.appendChild(tip); box.appendChild(tools);
  new ResizeObserver(draw).observe(stage);
  return box;
}

// Uploads a photo (shrunk) and returns {file, w, h}.
export async function uploadPhoto(file, turns = 0) {
  const { blob, w, h } = await shrinkPhoto(file, 2000, turns);
  const r = await upload('photo', blob, (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg');
  return { file: r.file, w, h };
}
