// The viewer page (Home `viewerPicks`, PPD section 23). Plain script, no
// build step, so the same files can go on the public website as they are.
(function () {
  const $ = s => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const code = (params.get('h') || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  // Or tonight's short code, typed from the lights (owner, Dec 26): ?c=SNOW42.
  const cleanShort = v => String(v || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const short = code ? '' : cleanShort(params.get('c'));
  function askCode(text) {
    $('#box').hidden = true; $('#suggestBox').hidden = true; $('#charityBox').hidden = true;
    $('#status').textContent = text; $('#codeBox').hidden = false; $('#nearBox').hidden = false;
  }
  $('#codeForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = cleanShort($('#codeText').value);
    if (!/^[a-z]{3,8}[0-9]{2}$/.test(v)) { askCode('A code is a word and 2 numbers, like SNOW42. Look at the lights again.'); $('#codeText').focus(); return; }
    const q = new URLSearchParams(location.search); q.delete('h'); q.set('c', v); location.search = q.toString();
  });
  // Test hook: ?peer=host:port uses a local PeerJS server instead of the free one.
  const p = params.get('peer');
  const opts = p ? { host: p.split(':')[0], port: +p.split(':')[1] || 9000, path: '/', secure: false, debug: 0 } : { debug: 0 };
  // A step that never finishes starts again (owner, Dec 20: a phone stayed on
  // "Finding the show" for good).
  let tries = 0, stuckTimer = null;
  const STEP_WAIT = 15000; // a step that has not finished by now is started again
  // This phone's own name, so each phone gets one pick a round.
  let phone = '';
  try { phone = localStorage.getItem('griswold-viewer') || ''; } catch (e) { /* private browsing */ }
  if (!/^[a-z0-9]{8,20}$/.test(phone)) {
    phone = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('');
    try { localStorage.setItem('griswold-viewer', phone); } catch (e) { /* fine */ }
  }
  const status = t => { $('#status').textContent = t; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const RELAY = params.get('relay') === 'off' ? '' : params.get('relay') || 'wss://griswold-relay.griswold-a68075.workers.dev/';
  // Light shows near me (owner, Dec 26, Home `viewerNearby`): asks the phone where
  // it is, only after a tap (or the button on griswoldmania.com), and never keeps it.
  function nearSay(t) { $('#nearMsg').textContent = t; }
  function findNear() {
    if (!navigator.geolocation) return nearSay('This phone cannot share where it is. Type the code from the lights instead.');
    $('#nearGo').disabled = true; $('#nearList').innerHTML = ''; nearSay('Your phone may ask if this page can use your location. Tap Allow.');
    navigator.geolocation.getCurrentPosition(async pos => {
      nearSay('Looking for light shows...');
      let r = null;
      try { r = await (await fetch(RELAY.replace(/^ws/, 'http') + 'near', { method: 'POST', body: JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude }) })).json(); } catch (e) { /* no answer */ }
      $('#nearGo').disabled = false; $('#nearGo').textContent = 'Look again';
      if (r && r.slow) return nearSay('That is a lot of looking. Wait 10 minutes, then try again.');
      if (!r || !r.shows) return nearSay('No answer right now. Check your signal and try again.');
      if (!r.shows.length) return nearSay('No shows on the list near you yet. See lights with a code? Type it below.');
      nearSay(r.shows.length === 1 ? 'Found 1 light show near you.' : 'Found ' + r.shows.length + ' light shows near you.');
      const q = new URLSearchParams(location.search); q.delete('near'); q.delete('h');
      $('#nearList').innerHTML = r.shows.map(s => {
        q.set('c', String(s.code || '').toLowerCase());
        const map = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(s.address || Number(s.lat) + ',' + Number(s.lon));
        return '<li class="near"><b>' + esc(s.name) + '</b><span class="small">' + (s.miles < 0.2 ? 'Right here' : esc(s.miles) + (s.miles === 1 ? ' mile' : ' miles') + ' away') + (s.show ? '. <strong>The show is on.</strong>' : '. The show is off right now.') + (s.radio ? ' Tune to ' + esc(s.radio) + ' FM.' : '') + '</span><span class="small">' + esc(s.address) + '</span><span class="nearbtns">'
          + (s.code ? '<a class="btnlink" href="?' + esc(q.toString()) + '">Pick a song</a>' : '') + '<a class="btnlink plain" target="_blank" rel="noopener noreferrer" href="' + esc(map) + '">Directions</a></span>'
          + (s.show && !s.code ? '<span class="small">You can pick a song when you get there.</span>' : '') + '</li>';
      }).join('');
    }, err => {
      $('#nearGo').disabled = false;
      nearSay(err.code === 1 ? 'Your phone said no to sharing your location. You can still type the code from the lights.' : 'Your phone could not tell where it is. Try again, or type the code from the lights.');
    }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 });
  }
  $('#nearGo').addEventListener('click', findNear);
  if (!code && !short) { askCode('Find a light show near you, or type the code you see on the lights.'); if (params.has('near')) findNear(); return; }
  if (short && !/^[a-z]{3,8}[2-9]{2}$/.test(short)) { askCode('That code did not work. Look at the lights and type it again.'); return; }

  // (The go-between's address is set above.) Our own go-between first (owner, Dec 21, 2026: some phone companies block
  // the direct line). The direct PeerJS line is only for houses that have not
  // updated yet. Test hook: ?relay=<wss address>, or ?relay=off.
  let ws = null, link = '', wsRetry = 1500, wsTimer = null, wsPing = null, useDirect = !RELAY && !short; // a short code only works on the go-between
  let peer = null, conn = null, retry = 1500, msgTimer = null, laterTimer = null;
  const linked = () => link === 'relay' ? !!(ws && ws.readyState === 1) : !!(conn && conn.open);
  const send = m => {
    if (link === 'relay' && ws && ws.readyState === 1) { try { ws.send(JSON.stringify(m)); return; } catch (e) { /* reconnects */ } }
    if (link === 'peer' && conn && conn.open) { try { conn.send(m); return; } catch (e) { /* reconnects */ } }
    say(false, navigator.onLine === false ? 'Your phone has no internet right now. Check your signal.' : 'Not connected to the show right now. Try again in a moment.');
  };
  // Plain words for each problem (owner, Dec 19: "as proactive as we can for
  // both the user and the viewer"). The page keeps trying by itself.
  const NO_PHONE_NET = 'Your phone lost its internet. Check your signal or Wi-Fi. This page keeps trying by itself.';
  const NO_SHOW = 'The show cannot take picks right now. The lights may still be on, so enjoy the show! This page keeps trying by itself.';
  const offline = () => navigator.onLine === false;
  function relayConnect() {
    if (!RELAY || ws || offline()) return;
    clearTimeout(wsTimer); wsTimer = null;
    let w;
    try { w = ws = new WebSocket(RELAY + (short ? 'tonight/' + short : 'view/' + code)); } catch (e) { ws = null; useDirect = !short; return; }
    // No answer in time: the direct line gets a try too, and this tries again.
    const slow = setTimeout(() => { if (ws === w && w.readyState !== 1) { try { w.close(); } catch (x) { /* fine */ } } }, 10000);
    w.onopen = () => { clearTimeout(slow); clearInterval(wsPing); wsPing = setInterval(() => { try { w.send('ping'); } catch (x) { /* fine */ } }, 25000); };
    w.onmessage = e => {
      if (ws !== w || e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m && m.t === '_house') {
        if (m.on) { if (!(link === 'peer' && conn && conn.open)) useRelay(); }
        else {
          // The house is not on the go-between: maybe it has not updated, so try the direct line.
          if (short) { link = ''; $('#box').hidden = true; status(NO_SHOW); return; } // the go-between says when it is back
          useDirect = true;
          if (link === 'relay') { link = ''; $('#box').hidden = true; status(NO_SHOW); }
          if (!linked()) connect();
        }
        return;
      }
      if (link === 'relay') show(m);
    };
    w.onclose = ev => {
      clearTimeout(slow); if (ws !== w) return;
      ws = null; clearInterval(wsPing); useDirect = !short;
      if (ev.code === 4404) { link = ''; ended = true; return askCode('That code did not work. Look at the lights and type it again. The code is new every day.'); }
      if (ev.code === 4429) { link = ''; ended = true; return askCode('Too many wrong codes. Wait 10 minutes, then try again.'); }
      if (link === 'relay') { link = ''; $('#box').hidden = true; status(offline() ? NO_PHONE_NET : 'Lost touch with the show. Trying again by itself...'); }
      wsTimer = setTimeout(() => { wsTimer = null; relayConnect(); }, wsRetry); wsRetry = Math.min(15000, wsRetry * 1.6);
      if (!linked() && !short) connect();
    };
  }
  function useRelay() {
    link = 'relay'; wsRetry = 1500; retry = 1500; tries = 0;
    clearTimeout(stuckTimer); clearTimeout(laterTimer); laterTimer = null;
    if (peer) { try { peer.destroy(); } catch (x) { /* fine */ } peer = null; conn = null; }
    send({ t: 'hi', phone });
  }
  let ended = false; // a short code that did not work: wait for a new one, do not keep trying
  function connect() {
    if (ended) return;
    clearTimeout(laterTimer); laterTimer = null;
    if (offline()) { $('#box').hidden = true; status(NO_PHONE_NET); return later(); }
    relayConnect();
    if (link === 'relay') return;
    if (!useDirect) { if (!/Finding|looking/.test($('#status').textContent)) status('Finding the show...'); return; }
    if (!peer || peer.destroyed) {
      tries++;
      status(tries > 1 ? 'Still looking for the show. Trying again...' : 'Finding the show...');
      peer = new window.Peer(opts);
      // Step 1: reach the helper that introduces this phone to the house.
      const mine = peer;
      clearTimeout(stuckTimer);
      stuckTimer = setTimeout(() => { if (peer === mine && !mine.open) { try { mine.destroy(); } catch (x) { /* fine */ } connect(); } }, STEP_WAIT);
      peer.on('open', () => { clearTimeout(stuckTimer); connect(); });
      peer.on('error', e => {
        clearTimeout(stuckTimer);
        if (offline() || e.type === 'network') status(NO_PHONE_NET);
        else if (e.type === 'peer-unavailable') status(NO_SHOW);
        else status('Trying to reach the show...');
        if (e.type !== 'peer-unavailable') { try { peer.destroy(); } catch (x) { /* fine */ } }
        later();
      });
      peer.on('disconnected', () => { if (!peer.destroyed) try { peer.reconnect(); } catch (x) { /* fine */ } });
      return;
    }
    if (!peer.open) return later();
    if (conn && conn.open) return;
    // Step 2: call the house.
    if ($('#status').textContent !== NO_SHOW) status(tries > 1 ? 'Calling the show again...' : 'Calling the show...');
    const c = peer.connect('gv-' + code, { reliable: true });
    clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => {
      if (c.open || conn === c) return;
      // The call never went through: start over.
      try { c.close(); } catch (x) { /* fine */ }
      try { peer.destroy(); } catch (x) { /* fine */ }
      connect();
    }, STEP_WAIT);
    c.on('open', () => { clearTimeout(stuckTimer); if (link === 'relay') { try { c.close(); } catch (x) { /* fine */ } return; } conn = c; link = 'peer'; retry = 1500; tries = 0; send({ t: 'hi', phone }); });
    c.on('data', m => { if (link === 'peer' && conn === c) show(m); });
    const lost = () => { if (conn !== c && conn) return; conn = null; if (link === 'relay') return; link = ''; $('#box').hidden = true; status(offline() ? NO_PHONE_NET : 'Lost touch with the show. Trying again by itself...'); later(); };
    c.on('close', lost); c.on('error', lost);
  }
  function later() { if (laterTimer) return; laterTimer = setTimeout(connect, retry); retry = Math.min(15000, retry * 1.6); }
  // The phone's own internet comes back: try right away.
  window.addEventListener('online', () => {
    retry = 1500;
    wsRetry = 1500;
    if (linked()) { status('Finding the show...'); return send({ t: 'hi', phone }); } // still linked: ask for the page again
    if (peer && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch (x) { /* fine */ }
    connect();
  });
  window.addEventListener('offline', () => { $('#box').hidden = true; status(NO_PHONE_NET); });

  function say(ok, text) {
    $('#msg').textContent = text || ''; $('#msg').className = ok ? '' : 'no';
    clearTimeout(msgTimer); msgTimer = setTimeout(() => { $('#msg').textContent = ''; }, 8000);
  }
  let left = null;
  function tick() {
    const s = left ? Math.max(0, Math.round(left.s - (Date.now() - left.at) / 1000)) : null;
    $('#left').textContent = s === null ? '' : s > 0 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' left' : 'Ending';
  }
  $('#suggestForm').addEventListener('submit', e => {
    e.preventDefault();
    const t = $('#suggestText').value.trim();
    if (!t) { $('#suggestText').focus(); return; }
    send({ t: 'suggest', text: t.slice(0, 60) }); $('#suggestText').value = '';
  });
  let sparkleUntil = 0;
  function sparkleTick() {
    const w = Math.ceil((sparkleUntil - Date.now()) / 1000);
    $('#sparkle').disabled = w > 0;
    $('#sparkleNote').textContent = w > 0 ? 'Ready again in ' + w + ' seconds.' : 'Tap to make the house twinkle.';
  }
  setInterval(() => { tick(); sparkleTick(); }, 1000);
  function show(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'msg') return say(m.ok, m.text);
    if (m.t !== 'view') return;
    // The charity button shows even while the show rests.
    $('#charityBox').hidden = !(m.charity && /^https:\/\//.test(m.charity.url));
    if (m.charity && /^https:\/\//.test(m.charity.url)) {
      $('#charityText').textContent = 'This show raises money for ' + m.charity.name + '.';
      $('#charityLink').textContent = 'Give to ' + m.charity.name; $('#charityLink').href = m.charity.url;
    }
    $('#suggestBox').hidden = !m.suggest;
    if (!m.open) { $('#box').hidden = true; status(m.why || 'The show is resting. Come back when the lights are on.'); return; }
    // Sparkle: a short wait between sparkles, counted down here.
    $('#sparkleBox').hidden = !m.sparkle;
    if (m.sparkle) { sparkleUntil = Date.now() + m.sparkle.wait * 1000; sparkleTick(); }
    $('#msgBox').hidden = !(m.messages && m.messages.length);
    const ml = (m.messages || []).map(t => '<li class="msg"><button data-msg="' + esc(t) + '">' + esc(t) + '</button></li>').join('');
    if ($('#msgs').innerHTML !== ml) $('#msgs').innerHTML = ml;
    status(m.house ? 'Welcome to ' + m.house + '!' : 'Welcome!');
    $('#box').hidden = false;
    $('#now').textContent = m.now || 'Getting the next song ready';
    // Time left in the song now, counted down here between updates.
    left = typeof m.left === 'number' ? { s: m.left, at: Date.now() } : null; tick();
    // This phone's own pick, while it waits.
    $('#mine').hidden = !m.mine;
    if (m.mine) $('#mine').textContent = m.mine.place === 1 ? 'Your song is up next: ' + m.mine.name : 'Your song: ' + m.mine.name + ', number ' + m.mine.place + ' in line';
    $('#like').setAttribute('aria-pressed', String(!!m.liked)); $('#like').disabled = !m.now || m.liked;
    $('#like').textContent = m.liked ? 'Thanks!' : 'Thumbs up';
    $('#lineBox').hidden = !m.line.length;
    $('#line').innerHTML = m.line.map(n => '<li>' + esc(n) + '</li>').join('');
    $('#pickBox').hidden = m.mode !== 'requests';
    // Each song once. A song already picked shows its place in line; tapping it says so.
    $('#songs').innerHTML = m.songs.map(s => '<li class="song"><span>' + esc(s.name) + '</span>' + (
      s.playing ? '<span class="tag">Playing now</span>'
        : s.place ? '<button class="inline" data-place="' + s.place + '">' + (s.place === 1 ? 'Up next' : '#' + s.place + ' in line') + '</button>'
          : s.rest ? '<span class="tag">Just played. Back in ' + s.rest + (s.rest === 1 ? ' song' : ' songs') + '</span>'
          : '<button class="primary" data-pick="' + esc(s.id) + '"' + (s.ok && !m.picked ? '' : ' disabled') + '>Pick</button>') + '</li>').join('');
    $('#voteBox').hidden = m.mode !== 'voting';
    $('#options').innerHTML = m.options.map(s => '<li class="song"><span>' + esc(s.name) + ' <span class="votes">' + s.votes + (s.votes === 1 ? ' vote' : ' votes') + '</span></span><button class="primary" data-vote="' + esc(s.id) + '" aria-pressed="' + (m.voted === s.id) + '"' + (m.voted ? ' disabled' : '') + '>' + (m.voted === s.id ? 'Voted' : 'Vote') + '</button></li>').join('');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.place) { const n = +b.dataset.place; say(true, n === 1 ? 'Already picked! It plays next.' : 'Already picked! It is number ' + n + ' in line.'); }
    else if (b.id === 'like') send({ t: 'like' });
    else if (b.id === 'sparkle') send({ t: 'sparkle' });
    else if (b.dataset.msg) send({ t: 'message', text: b.dataset.msg });
    else if (b.dataset.pick) send({ t: 'pick', id: b.dataset.pick });
    else if (b.dataset.vote) send({ t: 'vote', id: b.dataset.vote });
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !linked()) { retry = 1500; wsRetry = 1500; connect(); } });
  connect();
})();
