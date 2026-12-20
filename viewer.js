// The viewer page (Home `viewerPicks`, PPD section 23). Plain script, no
// build step, so the same files can go on the public website as they are.
(function () {
  const $ = s => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const code = (params.get('h') || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  // Test hook: ?peer=host:port uses a local PeerJS server instead of the free one.
  const p = params.get('peer');
  const opts = p ? { host: p.split(':')[0], port: +p.split(':')[1] || 9000, path: '/', secure: false, debug: 0 } : { debug: 0 };
  // This phone's own name, so each phone gets one pick a round.
  let phone = '';
  try { phone = localStorage.getItem('griswold-viewer') || ''; } catch (e) { /* private browsing */ }
  if (!/^[a-z0-9]{8,20}$/.test(phone)) {
    phone = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('');
    try { localStorage.setItem('griswold-viewer', phone); } catch (e) { /* fine */ }
  }
  const status = t => { $('#status').textContent = t; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  if (!code) { status('This link is missing the house code. Scan the sign again.'); return; }

  let peer = null, conn = null, retry = 1500, msgTimer = null;
  const send = m => { if (conn && conn.open) try { conn.send(m); } catch (e) { /* reconnects */ } };
  function connect() {
    if (!peer || peer.destroyed) {
      peer = new window.Peer(opts);
      peer.on('open', connect);
      peer.on('error', e => {
        if (e.type === 'peer-unavailable') status('The show is not on right now. Come back when the lights are on.');
        else status('Trying to reach the show...');
        if (e.type !== 'peer-unavailable') { try { peer.destroy(); } catch (x) { /* fine */ } }
        later();
      });
      return;
    }
    if (!peer.open) return;
    const c = peer.connect('gv-' + code, { reliable: true });
    c.on('open', () => { conn = c; retry = 1500; send({ t: 'hi', phone }); });
    c.on('data', show);
    const lost = () => { if (conn === c) conn = null; $('#box').hidden = true; status('Lost the show. Trying again...'); later(); };
    c.on('close', lost); c.on('error', lost);
  }
  function later() { setTimeout(connect, retry); retry = Math.min(15000, retry * 1.6); }

  function show(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'msg') {
      $('#msg').textContent = m.text || ''; $('#msg').className = m.ok ? '' : 'no';
      clearTimeout(msgTimer); msgTimer = setTimeout(() => { $('#msg').textContent = ''; }, 8000);
      return;
    }
    if (m.t !== 'view') return;
    if (!m.open) { $('#box').hidden = true; status(m.why || 'The show is resting. Come back when the lights are on.'); return; }
    status(m.house ? 'Welcome to ' + m.house + '!' : 'Welcome!');
    $('#box').hidden = false;
    $('#now').textContent = m.now || 'Getting the next song ready';
    $('#like').setAttribute('aria-pressed', String(!!m.liked)); $('#like').disabled = !m.now || m.liked;
    $('#like').textContent = m.liked ? 'Thanks!' : 'Thumbs up';
    $('#lineBox').hidden = !m.line.length;
    $('#line').innerHTML = m.line.map(n => '<li>' + esc(n) + '</li>').join('');
    $('#pickBox').hidden = m.mode !== 'requests';
    $('#songs').innerHTML = m.songs.map(s => '<li class="song"><span>' + esc(s.name) + '</span><button class="primary" data-pick="' + esc(s.id) + '"' + (s.ok && !m.picked ? '' : ' disabled') + '>Pick</button></li>').join('');
    $('#voteBox').hidden = m.mode !== 'voting';
    $('#options').innerHTML = m.options.map(s => '<li class="song"><span>' + esc(s.name) + ' <span class="votes">' + s.votes + (s.votes === 1 ? ' vote' : ' votes') + '</span></span><button class="primary" data-vote="' + esc(s.id) + '" aria-pressed="' + (m.voted === s.id) + '"' + (m.voted ? ' disabled' : '') + '>' + (m.voted === s.id ? 'Voted' : 'Vote') + '</button></li>').join('');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'like') send({ t: 'like' });
    else if (b.dataset.pick) send({ t: 'pick', id: b.dataset.pick });
    else if (b.dataset.vote) send({ t: 'vote', id: b.dataset.vote });
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !(conn && conn.open)) { retry = 1500; connect(); } });
  connect();
})();
