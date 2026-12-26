// The phone camera page (Home `cameraMap`, PPD section 16). Plain script, no
// build step, so the same files go on the public website as they are. It only
// takes pictures when the computer asks (app/js/phonecam.js). The private room
// name comes after the # in the link, so the website never sees it.
(function () {
  const $ = s => document.querySelector(s);
  const room = (new URLSearchParams(location.hash.slice(1)).get('r') || '').toLowerCase();
  const RELAY = 'wss://griswold-relay.griswold-a68075.workers.dev/';
  const say = (t, more) => { $('#say').textContent = t; $('#more').textContent = more || ''; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  if (!/^[a-z0-9]{20,40}$/.test(room)) { say('This link is missing its code.', 'Scan the QR code on your Griswold computer again.'); return; }

  const video = $('#video');
  let ws = null, wait = 1500, ping = null, house = false, stream = null, starting = false, ui = { s: 'wait' }, awake = null;

  // ---------- the words on the screen ----------
  function paint() {
    const on = !!stream, linked = ws && ws.readyState === 1 && house;
    video.hidden = !on; $('#bar').hidden = !(on && ui.s === 'run');
    const go = $('#go'); go.hidden = true;
    if (!on) {
      if (starting) return say('Starting the camera...', 'If your phone asks, tap Allow.');
      go.hidden = false; go.textContent = 'Turn on the camera'; go.dataset.do = 'camera';
      return say('Put your phone on a tripod, or lean it on something steady.', 'Point the back of the phone at your lights. Then tap the button.');
    }
    if (!linked) return say(navigator.onLine === false ? 'Your phone has no internet.' : 'Looking for your computer...', 'Keep "Map my lights with a camera" open on the computer. This page keeps trying by itself.');
    if (ui.s === 'aim') {
      go.hidden = false; go.textContent = 'Start'; go.dataset.do = 'start';
      return say('Can you see all your lights?', 'Move the phone until every light fits. Then tap Start and let go. Do not touch the phone while the lights blink.');
    }
    if (ui.s === 'run') { $('#bar i').style.width = (ui.pct || 0) + '%'; return say('Keep the phone still.', 'The lights are blinking. This takes about a minute.'); }
    if (ui.here && (ui.s === 'done' || ui.s === 'problem')) {
      // Started from the Griswold page on a phone: finish there. This page can close itself when Griswold opened it.
      if (window.opener) { go.hidden = false; go.textContent = 'Back to Griswold'; go.dataset.do = 'back'; }
      return ui.s === 'done' ? say('Got it! You can pick up your phone.', 'Go back to the Griswold page to finish.') : say('That did not work.', 'Go back to the Griswold page to see what to do.');
    }
    if (ui.s === 'done') return say('Got it! You can pick up your phone.', 'Go back to your computer to finish.');
    if (ui.s === 'problem') return say('That did not work.', 'Look at your computer to see what to do.');
    say('Your phone is ready.', 'Go on with the next step on your computer.');
  }

  // ---------- the camera ----------
  async function camera() {
    if (starting) return; starting = true; paint();
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('none');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      const old = stream; stream = s; if (old) for (const t of old.getTracks()) t.stop();
      video.srcObject = s; await video.play().catch(() => {});
      for (let k = 0; k < 50 && !video.videoWidth; k++) await sleep(100);
      s.getVideoTracks()[0].addEventListener('ended', () => { if (stream === s) { stream = null; tell({ t: 'cam', ok: false, why: 'The phone stopped its camera. Tap "Turn on the camera" on the phone.' }); paint(); } });
      starting = false; stayAwake(); ready(); paint();
    } catch (e) {
      starting = false; stream = null; paint();
      const no = e && e.name === 'NotAllowedError';
      say(no ? 'The camera is blocked.' : 'The camera did not start.', no ? 'Reload this page and tap Allow. If it does not ask, allow the camera for this website in your phone\'s settings.' : 'Close other apps that use the camera, then try again.');
      tell({ t: 'cam', ok: false, why: no ? 'The phone blocked the camera. On the phone, reload the page and tap Allow.' : 'The phone\'s camera did not start. Close other camera apps on the phone and try again.' });
    }
  }
  // The screen must stay on: a sleeping phone stops its camera.
  async function stayAwake() { try { awake = await navigator.wakeLock.request('screen'); } catch (e) { awake = null; } }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (stream) { stayAwake(); video.play().catch(() => {}); const t = stream.getVideoTracks()[0]; if (!t || t.readyState !== 'live') { stream = null; camera(); } }
    if (!ws) { wait = 1500; connect(); }
  });
  // Stops the camera from changing its own brightness, when the phone allows it.
  async function lock() {
    const t = stream && stream.getVideoTracks()[0]; if (!t || !t.getCapabilities) return false;
    try {
      const c = t.getCapabilities(), s = t.getSettings ? t.getSettings() : {}, a = {};
      if ((c.exposureMode || []).includes('manual')) { a.exposureMode = 'manual'; if (c.exposureTime && s.exposureTime) a.exposureTime = s.exposureTime; if (c.iso && s.iso) a.iso = s.iso; }
      if ((c.whiteBalanceMode || []).includes('manual')) a.whiteBalanceMode = 'manual';
      if ((c.focusMode || []).includes('manual')) { a.focusMode = 'manual'; if (c.focusDistance && s.focusDistance) a.focusDistance = s.focusDistance; }
      if (!a.exposureMode) return false;
      await t.applyConstraints({ advanced: [a] }); locked = true; return true;
    } catch (e) { return false; }
  }
  // Aiming again, maybe from another spot: let the camera focus and set its brightness for what it sees now.
  let locked = false;
  async function unlock() {
    const t = locked && stream && stream.getVideoTracks()[0]; locked = false; if (!t || !t.getCapabilities) return;
    try { const c = t.getCapabilities(), a = {}; for (const k of ['exposureMode', 'whiteBalanceMode', 'focusMode']) if ((c[k] || []).includes('continuous')) a[k] = 'continuous'; await t.applyConstraints({ advanced: [a] }); } catch (e) { /* stays as it was */ }
  }
  // Waits for a new picture from the camera.
  const fresh = () => Promise.race([sleep(400), new Promise(r => { if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => r()); else setTimeout(r, 70); })]);
  function size(max) { const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(1, max / Math.max(vw, vh)); return [Math.round(vw * k), Math.round(vh * k)]; }
  const cv = document.createElement('canvas');
  function drawn(w, h) { cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, w, h); return g; }
  // Several frames averaged into one gray picture, so camera noise fades out.
  async function grab(n) {
    const [w, h] = size(960), sum = new Float32Array(w * h); let g;
    for (let k = 0; k < n; k++) {
      await fresh(); g = drawn(w, h);
      const d = g.getImageData(0, 0, w, h).data;
      for (let i = 0; i < sum.length; i++) sum[i] += 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    }
    const img = g.createImageData(w, h);
    for (let i = 0; i < sum.length; i++) { const v = sum[i] / n; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
  }
  async function picture(id, q) {
    const w = cv.width, h = cv.height, data = cv.toDataURL('image/jpeg', q).split(',')[1], CUT = 300000, of = Math.ceil(data.length / CUT) || 1;
    for (let part = 0; part < of; part++) tell({ t: 'pic', id, part, of, w, h, data: data.slice(part * CUT, (part + 1) * CUT) });
  }
  // One request at a time, so two never draw on the same picture.
  let line = Promise.resolve();
  function asked(m) {
    line = line.then(async () => {
      if (!stream || !video.videoWidth) return;
      if (m.t === 'lock') return tell({ t: 'ok', id: m.id, ok: await lock() });
      if (m.t === 'grab') { await grab(Math.max(1, Math.min(6, m.n | 0))); return picture(m.id, 0.92); }
      if (m.t === 'look') { drawn(...size(480)); return picture(m.id, 0.7); }
      if (m.t === 'photo') { drawn(...size(2000)); return picture(m.id, 0.88); }
    }).catch(() => {});
  }

  // ---------- the line to the computer ----------
  const tell = m => { if (ws && ws.readyState === 1) try { ws.send(JSON.stringify(m)); } catch (e) { /* reconnects */ } };
  const ready = () => { if (stream && house) tell({ t: 'cam', ok: true }); };
  function connect() {
    if (ws) return;
    let w; try { w = ws = new WebSocket(RELAY + 'setphone/' + room); } catch (e) { ws = null; return again(); }
    w.onopen = () => { clearInterval(ping); ping = setInterval(() => { try { w.send('ping'); } catch (e) { /* closing */ } }, 25000); };
    w.onmessage = e => {
      if (ws !== w || e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === '_house') { house = !!m.on; if (house) { wait = 1500; ready(); } paint(); }
      else if (m.t === 'ui') { if (m.s === 'aim' && ui.s !== 'aim') unlock(); ui = m; paint(); }
      else asked(m);
    };
    w.onclose = () => { if (ws !== w) return; ws = null; house = false; clearInterval(ping); paint(); again(); };
  }
  function again() { setTimeout(connect, wait); wait = Math.min(15000, wait * 1.6); }
  window.addEventListener('online', () => { wait = 1500; connect(); });
  $('#go').addEventListener('click', () => { if ($('#go').dataset.do === 'back') window.close(); else if ($('#go').dataset.do === 'start') { ui = { s: 'run', pct: 0 }; paint(); tell({ t: 'start' }); } else camera(); });
  connect(); paint();
})();
