// Crop a photo before it is saved, to keep just the part that matters (a
// yard map without the neighbors, a house photo without the sky). Works with
// a finger or a mouse: drag a corner to resize, drag inside to move.
// Resolves to a new File, the original file (whole photo), or null (cancel).
export function cropPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a photo we can open. Try a JPG or PNG.')); };
    img.onload = () => open(img);
    img.src = url;

    function open(img) {
      const box = document.createElement('div');
      box.className = 'cropper';
      box.innerHTML = `<div class="crop-head"><h2>Crop the photo</h2><p>Drag the corners to keep just the part you need. Drag inside the box to move it.</p></div>
        <div class="crop-stage"><canvas></canvas></div>
        <div class="crop-buttons"><button class="btn big primary" data-v="crop">Use this part</button><button class="btn big" data-v="whole">Use the whole photo</button><button class="btn big" data-v="cancel">Cancel</button></div>`;
      document.body.appendChild(box);
      const cv = box.querySelector('canvas'), g = cv.getContext('2d'), stage = box.querySelector('.crop-stage');
      const W = img.naturalWidth, H = img.naturalHeight;
      // The kept part, as fractions of the photo.
      let r = { x0: 0.04, y0: 0.04, x1: 0.96, y1: 0.96 }, fit = { s: 1, ox: 0, oy: 0 }, drag = null;
      const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, HIT = touch ? 30 : 16, MIN = 0.08;

      function layout() {
        const dpr = window.devicePixelRatio || 1, bw = stage.clientWidth, bh = stage.clientHeight;
        cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr); cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
        const s = Math.min(bw / W, bh / H);
        fit = { s, ox: (bw - W * s) / 2, oy: (bh - H * s) / 2, dpr };
        draw();
      }
      const toScreen = (fx, fy) => [fit.ox + fx * W * fit.s, fit.oy + fy * H * fit.s];
      function draw() {
        g.setTransform(fit.dpr, 0, 0, fit.dpr, 0, 0);
        g.clearRect(0, 0, cv.width, cv.height);
        g.drawImage(img, fit.ox, fit.oy, W * fit.s, H * fit.s);
        const [ax, ay] = toScreen(r.x0, r.y0), [bx, by] = toScreen(r.x1, r.y1), [px, py] = toScreen(0, 0), [qx, qy] = toScreen(1, 1);
        // Darken what gets cut off.
        g.fillStyle = 'rgba(0,0,0,.6)';
        g.beginPath(); g.rect(px, py, qx - px, qy - py); g.rect(ax, ay, bx - ax, by - ay); g.fill('evenodd');
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(ax, ay, bx - ax, by - ay);
        g.fillStyle = '#FFC24A';
        for (const [x, y] of [[ax, ay], [bx, ay], [ax, by], [bx, by]]) { g.beginPath(); g.arc(x, y, touch ? 11 : 8, 0, Math.PI * 2); g.fill(); g.stroke(); }
      }
      const at = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left - fit.ox) / (W * fit.s), (e.clientY - b.top - fit.oy) / (H * fit.s)]; };
      cv.addEventListener('pointerdown', e => {
        const [fx, fy] = at(e), px = HIT / (W * fit.s), py = HIT / (H * fit.s);
        const corner = [['x0', 'y0'], ['x1', 'y0'], ['x0', 'y1'], ['x1', 'y1']].find(([kx, ky]) => Math.abs(fx - r[kx]) < px && Math.abs(fy - r[ky]) < py);
        if (corner) drag = { corner };
        else if (fx > r.x0 && fx < r.x1 && fy > r.y0 && fy < r.y1) drag = { move: [fx, fy, { ...r }] };
        else return;
        try { cv.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
        e.preventDefault();
      });
      cv.addEventListener('pointermove', e => {
        if (!drag) return;
        const [fx, fy] = at(e), cl = v => Math.max(0, Math.min(1, v));
        if (drag.corner) {
          const [kx, ky] = drag.corner;
          r[kx] = kx === 'x0' ? Math.min(cl(fx), r.x1 - MIN) : Math.max(cl(fx), r.x0 + MIN);
          r[ky] = ky === 'y0' ? Math.min(cl(fy), r.y1 - MIN) : Math.max(cl(fy), r.y0 + MIN);
        } else {
          const [sx, sy, o] = drag.move, w = o.x1 - o.x0, h = o.y1 - o.y0;
          const x0 = Math.max(0, Math.min(1 - w, o.x0 + fx - sx)), y0 = Math.max(0, Math.min(1 - h, o.y0 + fy - sy));
          r = { x0, y0, x1: x0 + w, y1: y0 + h };
        }
        draw();
      });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      window.addEventListener('resize', layout);

      box.querySelector('.crop-buttons').addEventListener('click', async e => {
        const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return;
        const done = out => { window.removeEventListener('resize', layout); box.remove(); URL.revokeObjectURL(url); resolve(out); };
        if (v === 'cancel') return done(null);
        if (v === 'whole') return done(file);
        const sx = Math.round(r.x0 * W), sy = Math.round(r.y0 * H), sw = Math.round((r.x1 - r.x0) * W), sh = Math.round((r.y1 - r.y0) * H);
        const sc = Math.min(1, 4000 / Math.max(sw, sh)), c = document.createElement('canvas');
        c.width = Math.round(sw * sc); c.height = Math.round(sh * sc);
        c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
        done(new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }));
      });
      requestAnimationFrame(layout);
    }
  });
}
