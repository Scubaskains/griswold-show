// Where Griswold keeps your show, and how the phone reaches the computer.
//
// Two ways to run:
//  - 'server': opened from the start file (http://localhost:8040). The small
//    local server saves the show and relays phone messages.
//  - 'web': opened from the Griswold website. The show is saved in a folder
//    on this computer that you pick once (Chrome asks permission), and the
//    phone talks to the computer directly over Wi-Fi (WebRTC). A free
//    introduction service (PeerJS) only helps them find each other.

const params = new URLSearchParams(location.search);
// The phone remote from far away (owner, Dec 21, 2026, Pro `farRemote`): the
// phone page on the website (show.griswoldmania.com/remote/), opened from a
// private QR code with the pairing key after the # (so it never reaches the
// website), talks to the house only through Griswold's go-between.
const hashKey = new URLSearchParams((location.hash || '').slice(1)).get('k') || '';
// Test hook: ?far=1 acts as the website copy on this computer.
const onWebsite = params.has('far') || (location.protocol === 'https:' && !/^(localhost|127\.|\[::1\])/.test(location.hostname));
const FAR_KEY = (() => {
  if (!onWebsite) return '';
  try { if (/^[a-f0-9]{12,}$/.test(hashKey)) { localStorage.setItem('griswold-far-key', hashKey); return hashKey; } return localStorage.getItem('griswold-far-key') || ''; } catch { return hashKey; }
})();
export const SERVER_KEY = params.get('k') || FAR_KEY || '';   // phone, server mode (and far away)
export const HOST_ID = params.get('h') || '';      // phone, web mode
// Test hook: ?peer=host:port uses a local PeerJS server instead of the free one.
export const PEER_OPTS = (() => {
  const p = params.get('peer') || sessionStorage.getItem('griswold-peer');
  if (!p) return { debug: 0 };
  sessionStorage.setItem('griswold-peer', p);
  const [host, port] = p.split(':');
  return { host, port: +port || 9000, path: '/', secure: false, debug: 0 };
})();

export let MODE = null; // 'server' | 'web' | 'peer' (phone in web mode)
let ROLE = null;         // 'host' (computer) or 'phone'

// ---------- small helpers ----------
const withKey = u => SERVER_KEY ? u + (u.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(SERVER_KEY) : u;
async function serverApi(path, opts = {}) {
  const r = await fetch(withKey(path), opts);
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  const t = r.headers.get('content-type') || '';
  return t.includes('json') ? r.json() : r.text();
}
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/ogg': '.ogg', 'audio/aac': '.aac', 'audio/flac': '.flac' };
const MIME = Object.fromEntries(Object.entries(EXT).map(([k, v]) => [v, k]));
function newName(kind, name, type) {
  let ext = (/\.[a-z0-9]{2,5}$/i.exec(name || '') || [''])[0].toLowerCase();
  if (!MIME[ext]) ext = EXT[type] || (kind === 'photo' ? '.jpg' : '.mp3');
  return `${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}${ext}`;
}
const blobUrls = new Map(); // 'photo/file' -> object URL

// ---------- the show folder (web mode, computer) ----------
const IDB = 'griswold';
function idb(op, value) {
  return new Promise((res, rej) => {
    const rq = indexedDB.open(IDB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => {
      const tx = rq.result.transaction('kv', op === 'get' ? 'readonly' : 'readwrite');
      const st = tx.objectStore('kv');
      const r = op === 'get' ? st.get('folder') : op === 'del' ? st.delete('folder') : st.put(value, 'folder');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    };
  });
}
export const folder = {
  handle: null,
  name: '',
  canPick: typeof window !== 'undefined' && 'showDirectoryPicker' in window,
  // 'ready' | 'ask' (needs a click to allow again) | 'none' (never picked)
  async status() {
    if (this.handle) return 'ready';
    let h = null;
    try { h = await idb('get'); } catch { }
    if (!h) return 'none';
    this.name = h.name;
    const perm = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
    if (perm === 'granted') { this.handle = h; return 'ready'; }
    this._pending = h;
    return 'ask';
  },
  // Must be called from a click.
  async allow() {
    const h = this._pending;
    if (h && (await h.requestPermission({ mode: 'readwrite' })) === 'granted') { this.handle = h; this.name = h.name; return true; }
    return false;
  },
  async pick() {
    const h = await window.showDirectoryPicker({ id: 'griswold-show', mode: 'readwrite', startIn: 'documents' });
    this.handle = h; this.name = h.name;
    try { await idb('put', h); } catch { }
    return h;
  },
  // Keeps the show only inside this browser (no folder). For browsers
  // without folder access, and for tests.
  async useBrowserStorage() {
    this.handle = await navigator.storage.getDirectory();
    this.name = 'this browser';
    this.browserOnly = true;
    try { navigator.storage.persist && navigator.storage.persist(); } catch { }
  },
  async forget() { this.handle = null; try { await idb('del'); } catch { } }
};
async function dir(name, create = true) { return name ? folder.handle.getDirectoryHandle(name, { create }) : folder.handle; }
async function readFile(sub, name) {
  try { return await (await (await dir(sub, false)).getFileHandle(name)).getFile(); }
  catch (e) { if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null; throw e; }
}
async function writeFile(sub, name, data) {
  const fh = await (await dir(sub)).getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(data); await w.close();
}
let lastBackup = 0;
async function folderBackup(text) {
  if (Date.now() - lastBackup < 10 * 60 * 1000) return;
  lastBackup = Date.now();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeFile('backups', `project-${stamp}.json`, text);
  const bd = await dir('backups'), names = [];
  for await (const [n] of bd.entries()) if (n.startsWith('project-')) names.push(n);
  names.sort();
  for (const n of names.slice(0, Math.max(0, names.length - 40))) await bd.removeEntry(n).catch(() => { });
}

// ---------- the phone link (web mode) ----------
let peer = null;
const conns = new Set();
const pending = new Map(); // request id -> resolve (phone side)
let peerHostConn = null;
const KEY_FILE = '.pairing-key';
let keyPromise = null;
function hostKey() { return keyPromise || (keyPromise = makeHostKey().catch(e => { keyPromise = null; throw e; })); }
async function makeHostKey() {
  const f = await readFile('', KEY_FILE);
  if (f) { const k = (await f.text()).trim(); if (/^[a-f0-9]{16,}$/.test(k)) return k; }
  const k = [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('');
  await writeFile('', KEY_FILE, k);
  return k;
}
const peerId = key => `griswold-${key}`;
// The cellular link's name, made from the pairing key so the key itself never
// leaves the house. Plain math, because a phone page on Wi-Fi is not a secure page.
function linkId(key) {
  const h = (str, seed) => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return 'c' + h('griswold:' + key, 1) + h('griswold:' + key, 7);
}
// fetch that gives up, so a phone out of Wi-Fi range does not wait forever.
function fetchT(url, opts = {}, ms = 5000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  return fetch(url, { ...opts, signal: ac.signal }).finally(() => clearTimeout(t));
}
const phoneServer = () => (MODE === 'server' || MODE === 'far') && ROLE === 'phone';
// What the connection check reads. 'service' is the free introduction service.
const diag = { wifi: false, service: 'connecting', serviceErr: null, rtt: null, pingAt: 0, phones: 0 };
const cellOpen = () => !!(peerHostConn && peerHostConn.open && !peerHostConn.dead);

// ---------- public API ----------
// Works out how this page was opened. role: 'host' (computer) or 'phone'.
export async function detectMode(role) {
  ROLE = role;
  if (role === 'phone') { MODE = HOST_ID ? 'peer' : onWebsite ? 'far' : 'server'; return MODE; }
  if (location.protocol === 'https:' && !/^(localhost|127\.)/.test(location.hostname)) { MODE = 'web'; return MODE; }
  try {
    const r = await fetch('api/ping', { cache: 'no-store' });
    const j = r.ok && (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
    MODE = j && j.ok ? 'server' : 'web';
  } catch { MODE = 'web'; }
  return MODE;
}

export async function loadProjectData() {
  if (MODE === 'server') return serverApi('api/project');
  const f = await readFile('', 'project.json');
  if (!f) return null;
  const text = await f.text();
  return text.trim() ? JSON.parse(text) : null;
}
export async function saveProjectData(text) {
  if (MODE === 'server') return serverApi('api/project', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text });
  await writeFile('', 'project.json', text);
  await folderBackup(text).catch(() => { });
}

// Saves a photo or song. Returns {file}.
export async function uploadMedia(kind, blob, name) {
  if (phoneServer()) {
    // Over Wi-Fi when it works, otherwise over the cellular link.
    try {
      if (MODE === 'far') throw new Error('far away');
      const r = await fetchT(withKey(`api/upload?kind=${kind}&name=${encodeURIComponent(name || 'file')}`), { method: 'POST', body: blob }, 30000);
      if (!r.ok) throw new Error((await r.text()) || r.statusText);
      return r.json();
    } catch (e) {
      if (!cellOpen()) throw new Error('The phone cannot reach the computer right now. Walk back toward the house and try again.');
      const r = await request({ t: 'upload', kind, name, type: blob.type, data: await blob.arrayBuffer() }, 120000);
      if (r.error) throw new Error(r.error);
      return { file: r.file };
    }
  }
  if (MODE === 'server') return serverApi(`api/upload?kind=${kind}&name=${encodeURIComponent(name || 'file')}`, { method: 'POST', body: blob });
  if (MODE === 'peer') {
    const r = await request({ t: 'upload', kind, name, type: blob.type, data: await blob.arrayBuffer() }, 120000);
    if (r.error) throw new Error(r.error);
    return { file: r.file };
  }
  const file = newName(kind, name, blob.type);
  await writeFile(kind === 'photo' ? 'photos' : 'songs', file, blob);
  if (kind === 'photo') blobUrls.set(`photo/${file}`, URL.createObjectURL(blob));
  return { file };
}

// Address an <img> can use right away. In web mode photos are loaded at
// start (see preloadPhotos), so this is always ready on the computer.
export function mediaUrl(kind, file) {
  if (MODE === 'server') return withKey(`media/${kind}/${encodeURIComponent(file)}`);
  return blobUrls.get(`${kind}/${file}`) || '';
}
// Same, but waits for it (phone in web mode asks the computer for the photo).
export async function mediaSrc(kind, file) {
  if (MODE === 'server' && !phoneServer()) return mediaUrl(kind, file);
  const k = `${kind}/${file}`;
  if (blobUrls.has(k)) return blobUrls.get(k);
  let blob;
  if (phoneServer()) {
    if (MODE !== 'far') try { const r = await fetchT(mediaUrl(kind, file), {}, 6000); if (r.ok) blob = await r.blob(); } catch { /* out of Wi-Fi range */ }
    if (!blob && cellOpen()) {
      const r = await request({ t: 'getMedia', kind, file }, 60000);
      if (r.data) blob = new Blob([r.data], { type: r.type || 'image/jpeg' });
    }
    if (!blob) throw new Error('Could not get that photo from the computer.');
  } else if (MODE === 'peer') {
    const r = await request({ t: 'getMedia', kind, file }, 60000);
    if (!r.data) throw new Error('Could not get that photo from the computer.');
    blob = new Blob([r.data], { type: r.type || 'image/jpeg' });
  } else blob = await mediaBlob(kind, file);
  if (!blob) return '';
  const u = URL.createObjectURL(blob); blobUrls.set(k, u); return u;
}
export async function mediaBlob(kind, file) {
  if (MODE === 'server') { const r = await fetch(mediaUrl(kind, file)); return r.ok ? r.blob() : null; }
  return readFile(kind === 'photo' ? 'photos' : 'songs', file);
}
export async function preloadPhotos(files) {
  if (MODE !== 'web') return;
  await Promise.all(files.map(f => mediaSrc('photo', f).catch(() => '')));
}

// The phone link. onMsg gets messages; onStatus(true/false) the connection.
// Returns {send(to, msg)}. Same shape in both modes.
export function connectLink(role, onMsg, onStatus) {
  if (MODE === 'server' || MODE === 'far') return bothLinks(role, onMsg, onStatus);
  return role === 'host' ? peerHostLink(onMsg, onStatus) : peerPhoneLink(onMsg, onStatus);
}

function serverLink(role, onMsg, onStatus) {
  const es = new EventSource(withKey(`api/events?role=${role}`));
  es.onmessage = e => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  es.onopen = () => onStatus && onStatus(true);
  es.onerror = () => onStatus && onStatus(false);
  return {
    // Resolves true when the computer got it.
    send(to, msg) {
      return fetchT(withKey('api/send'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, msg }) }, 4000).then(r => r.ok, () => false);
    }
  };
}

// Wi-Fi and cellular at the same time. Every message goes both ways with an
// id, and the other end ignores the second copy. When neither way works, the
// phone keeps what you tapped and sends it as soon as it reconnects.
function bothLinks(role, onMsg, onStatus) {
  const seen = new Set(), order = [];
  // Each message travels both ways, so the second copy is dropped. A whole
  // screen update ('state') can also arrive after a newer one, when the two
  // ways run at different speeds: an older screen is dropped too, so the
  // phone never goes back to a question that was already answered.
  const lastState = new Map();
  const fresh = m => {
    if (!m || !m.mid) return true;
    if (seen.has(m.mid)) return false;
    seen.add(m.mid); order.push(m.mid); if (order.length > 400) seen.delete(order.shift());
    if (m.t === 'state' && m.from && m.seq) {
      if (m.seq <= (lastState.get(m.from) || 0)) return false;
      lastState.set(m.from, m.seq);
    }
    return true;
  };
  const from = Math.random().toString(36).slice(2, 10);
  let lan = false, cell = false, lanPhones = 0, cellPhones = 0, n = 0, cellLink = null;
  // Phone: every message stays here until the computer confirms it got it
  // (the Wi-Fi request succeeds, or a receipt comes back over cellular), and
  // is sent again every few seconds until then, for up to 3 minutes.
  const outbox = new Map();
  const api = { via: null, queued: 0 };
  // Tells the page only when something changed (the page says hello to the
  // computer on every report, so repeating it would flood the link).
  let said = '';
  const status = () => {
    api.via = lan ? 'wifi' : cell ? 'cell' : null; api.queued = outbox.size;
    const now = `${lan || cell}|${api.via}|${api.queued > 0}`;
    if (now === said) return; said = now;
    onStatus && onStatus(lan || cell, api.via);
  };
  const phones = () => onMsg({ t: 'phones', count: Math.max(lanPhones, cellPhones) });
  // Far away there is no Wi-Fi way to the house, only the go-between.
  const lanLink = MODE === 'far' ? { send: async () => false } : serverLink(role, m => {
    if (role === 'host' && m && m.t === 'phones') { lanPhones = m.count; return phones(); }
    if (fresh(m)) onMsg(m);
  }, ok => { lan = ok; diag.wifi = ok; status(); if (ok) flush(); });
  (async () => {
    let key = SERVER_KEY;
    if (role === 'host') { try { key = (await serverApi('api/info')).key; } catch { return; } }
    if (!key) return;
    // The backup goes through Griswold's own go-between (owner, Dec 21, 2026;
    // the free PeerJS relay never answered, see Dec 10). Its room name is made
    // from the pairing key, so only a paired phone can find it.
    const room = linkId(key);
    cellLink = role === 'host'
      ? relayHostLink(m => { if (m && m.t === 'phones') { cellPhones = m.count; return phones(); } if (fresh(m)) onMsg(m); }, room, linkId('house/' + key))
      : relayPhoneLink(m => { if (fresh(m)) onMsg(m); }, ok => { cell = ok; status(); if (ok) flush(); }, room, () => lan);
    if (role === 'phone') { cellLink.onAck = mid => { if (outbox.delete(mid)) status(); }; window.__cellLink = cellLink; }
  })();
  async function deliver(to, msg) {
    const viaCell = !!cellLink && (role === 'host' || cellOpen());
    if (role === 'phone') { const o = outbox.get(msg.mid); if (o) o.tried = Date.now(); }
    if (viaCell) cellLink.send(to, msg);
    const ok = await lanLink.send(to, msg);
    if (role !== 'phone') return;
    if (ok) outbox.delete(msg.mid);
    else if (lan) lan = diag.wifi = false;
    status();
  }
  function flush() { for (const o of outbox.values()) deliver(o.to, o.msg); status(); }
  if (role === 'phone') setInterval(() => {
    const now = Date.now();
    for (const [mid, o] of outbox) {
      if (now - o.at > 180000) outbox.delete(mid);
      else if ((lan || cell) && now - o.tried > 3000) deliver(o.to, o.msg);
    }
    status();
  }, 1000);
  api.send = (to, msg) => {
    if (!msg.mid) { msg.seq = ++n; msg.from = from; msg.mid = `${Date.now().toString(36)}${n.toString(36)}${Math.random().toString(36).slice(2, 6)}`; }
    if (role === 'phone') {
      // The regular check-in is not worth keeping for later.
      if (msg.t !== 'hello' && msg.t !== 'netcheck') { outbox.set(msg.mid, { to, msg, at: Date.now(), tried: 0 }); while (outbox.size > 20) outbox.delete(outbox.keys().next().value); }
      if (!lan && !cell) return status();
    }
    deliver(to, msg);
  };
  return api;
}

// ---------- Griswold's own go-between (relay/worker.js) ----------
// Test hook: ?relay=<wss address> (kept for the visit).
const RELAY = (() => {
  const p = params.get('relay') || sessionStorage.getItem('griswold-relay');
  if (p) { sessionStorage.setItem('griswold-relay', p); return p; }
  return 'wss://griswold-relay.griswold-a68075.workers.dev/';
})();
// Photos travel as text, and big messages in pieces.
const PART = 400000;
function b64(buf) {
  const a = new Uint8Array(buf); let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(t) { const b = atob(t), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; }
function packOut(msg, put) {
  const m = msg && msg.data instanceof ArrayBuffer ? { ...msg, data: b64(msg.data), bin: 1 } : msg;
  const s = JSON.stringify(m);
  if (s.length <= PART) return put(s);
  const id = Math.random().toString(36).slice(2, 10), n = Math.ceil(s.length / PART);
  for (let i = 0; i < n; i++) put(JSON.stringify({ t: 'part', id, i, n, s: s.slice(i * PART, (i + 1) * PART) }));
}
function unpacker() {
  const parts = new Map();
  return m => {
    if (m && m.t === 'part') {
      let p = parts.get(m.id);
      if (!p) { p = { got: 0, a: [] }; parts.set(m.id, p); if (parts.size > 6) parts.delete(parts.keys().next().value); }
      if (p.a[m.i] == null) { p.a[m.i] = m.s; p.got++; }
      if (p.got < m.n) return null;
      parts.delete(m.id);
      try { m = JSON.parse(p.a.join('')); } catch { return null; }
    }
    if (m && m.bin && typeof m.data === 'string') { m = { ...m, data: unb64(m.data) }; delete m.bin; }
    return m;
  };
}
// Computer side. key: the house's own key for the room (the first one used keeps it).
function relayHostLink(onMsg, room, key) {
  let ws = null, retry = 1000, ping = null;
  const phones = new Map(); // phone's id on the go-between -> its stand-in line
  const count = () => { diag.phones = phones.size; onMsg({ t: 'phones', count: phones.size }); };
  function join(id) {
    if (typeof id !== 'string' || !id) return null;
    if (phones.has(id)) return phones.get(id);
    const c = {
      open: true, relay: true, heard: Date.now(), unpack: unpacker(),
      send: m => { const w = ws; if (w && w.readyState === 1) packOut(m, s => w.send('{"to":' + JSON.stringify(id) + ',"m":' + s + '}')); }
    };
    phones.set(id, c); return c;
  }
  function start() {
    diag.service = 'connecting';
    let w;
    try { w = ws = new WebSocket(RELAY + 'sethouse/' + room + '?k=' + encodeURIComponent(key)); } catch { ws = null; return again(); }
    w.onopen = () => { if (ws !== w) return; retry = 1000; diag.service = 'on'; diag.serviceErr = null; clearInterval(ping); ping = setInterval(() => { try { w.send('ping'); } catch { } }, 30000); };
    w.onmessage = e => {
      if (ws !== w || e.data === 'pong') return;
      let o; try { o = JSON.parse(e.data); } catch { return; }
      if (o.t === '_hello') { (o.phones || []).forEach(join); return count(); }
      if (o.t === '_join') { join(o.from); return count(); }
      if (o.t === '_leave') { phones.delete(o.from); return count(); }
      if (!o.from) return;
      const c = join(o.from); if (!c) return;
      const m = c.unpack(o.m); if (!m || typeof m !== 'object') return;
      c.heard = Date.now();
      if (m.t === 'ping') return c.send({ t: 'pong' });
      // A receipt, so the phone knows its answer arrived and stops resending.
      if (m.mid) c.send({ t: 'ack', mid: m.mid });
      hostData(c, m, onMsg);
    };
    w.onclose = e => {
      if (ws !== w) return;
      ws = null; clearInterval(ping);
      diag.service = 'off'; diag.serviceErr = e.code === 4003 ? 'wrong-key' : 'closed';
      phones.clear(); count(); again();
    };
  }
  function again() { setTimeout(start, retry); retry = Math.min(10000, retry * 2); }
  start();
  return { send(to, msg) { if (to === 'phone') for (const c of phones.values()) c.send(msg); } };
}
// Phone side. isLan(): Wi-Fi works right now. While it does, the backup only
// checks in now and then (the go-between counts every message); without it,
// every 2.5 seconds, and a line silent for 8 seconds is started fresh, which
// finds its way over cellular.
function relayPhoneLink(onMsg, onStatus, room, isLan) {
  let ws = null, retry = 1000, timer = null, conn = null, quiet = false, lastPing = 0;
  const unpack = unpacker();
  function start() {
    clearTimeout(timer); timer = null;
    if (ws) return;
    diag.service = 'connecting';
    let w;
    try { w = ws = new WebSocket(RELAY + 'setphone/' + room); } catch { ws = null; return again(); }
    const slow = setTimeout(() => { if (ws === w && w.readyState !== 1) { try { w.close(); } catch { } } }, 8000);
    w.onopen = () => { clearTimeout(slow); if (ws !== w) return; retry = 1000; diag.service = 'on'; diag.serviceErr = null; };
    w.onmessage = e => {
      if (ws !== w || e.data === 'pong' || quiet) return;
      let o; try { o = JSON.parse(e.data); } catch { return; }
      if (o.t === '_house') { if (o.on) openLine(w); else { diag.serviceErr = 'computer-not-found'; drop(); } return; }
      const m = unpack(o); if (!m || typeof m !== 'object') return;
      if (conn) conn.heard = Date.now();
      if (m.t === 'pong') { if (diag.pingAt) diag.rtt = Date.now() - diag.pingAt; return; }
      if (m.t === 'ack') return api.onAck && api.onAck(m.mid);
      if (m.t === 'reply' && pending.has(m.rid)) { pending.get(m.rid)(m); pending.delete(m.rid); }
      else onMsg(m);
    };
    w.onclose = () => { clearTimeout(slow); if (ws !== w) return; ws = null; diag.service = 'off'; drop(); again(); };
  }
  function openLine(w) {
    if (conn && !conn.dead) return;
    conn = { open: true, dead: false, relay: true, heard: Date.now(), send: m => { if (w.readyState === 1) packOut(m, s => w.send(s)); }, lost: () => restart() };
    peerHostConn = conn; onStatus && onStatus(true);
  }
  function drop() {
    if (!conn) return;
    conn.dead = true; conn.open = false;
    if (peerHostConn === conn) peerHostConn = null;
    conn = null; onStatus && onStatus(false);
  }
  function restart() { const w = ws; ws = null; quiet = false; drop(); if (w) try { w.close(); } catch { } retry = 1000; start(); }
  function again() { if (timer) return; timer = setTimeout(start, retry); retry = Math.min(4000, retry * 1.6); }
  setInterval(() => {
    if (!ws) { if (!timer) start(); return; }
    if (!conn) return;
    const lan = isLan(), every = lan ? 20000 : 2500, limit = lan ? 50000 : 8000;
    if (Date.now() - conn.heard > limit) return restart();
    if (Date.now() - lastPing >= every) { lastPing = Date.now(); diag.pingAt = lastPing; conn.send({ t: 'ping' }); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !cellOpen()) restart(); });
  window.addEventListener('online', () => { if (!cellOpen()) restart(); });
  const api = {
    send(to, msg) { if (to === 'host' && conn && !conn.dead) conn.send(msg); },
    onAck: null,
    // Test hooks: the line still looks open, but nothing gets through.
    blackhole() { quiet = true; },
    hangService() { quiet = true; }
  };
  return api;
}

// Computer side: waits for phones. Also answers their photo and upload requests.
export async function phoneAddress() {
  if (MODE === 'server') { const info = await serverApi('api/info'); return { url: info.phoneUrls[0], dataDir: info.dataDir }; }
  const key = await hostKey();
  const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
  return { url: `${base}phone.html?h=${key}`, dataDir: folder.browserOnly ? null : folder.name };
}
function peerHostLink(onMsg, onStatus, id) {
  let retry = 1000;
  const count = () => { diag.phones = [...conns].filter(c => c.open).length; onMsg({ t: 'phones', count: diag.phones }); };
  async function start() {
    peer = new window.Peer(id || peerId(await hostKey()), PEER_OPTS);
    diag.service = 'connecting';
    peer.on('open', () => { retry = 1000; diag.service = 'on'; diag.serviceErr = null; onStatus && onStatus(true); });
    peer.on('connection', c => {
      c.heard = Date.now();
      c.on('open', () => { conns.add(c); count(); });
      c.on('data', m => {
        if (c.dead) return;
        c.heard = Date.now();
        if (m && m.t === 'ping') { try { c.send({ t: 'pong' }); } catch { } return; }
        // A receipt, so the phone knows its answer arrived and stops resending.
        if (m && m.mid) try { c.send({ t: 'ack', mid: m.mid }); } catch { }
        hostData(c, m, onMsg);
      });
      c.on('close', () => { conns.delete(c); count(); });
      c.on('error', () => { conns.delete(c); count(); });
    });
    peer.on('disconnected', () => { diag.service = 'off'; diag.serviceErr = 'disconnected'; onStatus && onStatus(false); setTimeout(() => { try { peer.reconnect(); } catch { } }, retry); retry = Math.min(10000, retry * 2); });
    peer.on('error', e => {
      diag.service = 'off'; diag.serviceErr = e.type;
      onStatus && onStatus(false, e.type);
      if (e.type === 'unavailable-id' || e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
        try { peer.destroy(); } catch { }
        setTimeout(start, retry); retry = Math.min(10000, retry * 2);
      }
    });
  }
  start();
  // Same watchdog as the phone: off the introduction service for 15 seconds
  // (its own reconnect can hang), start fresh.
  let downSince = 0;
  setInterval(() => {
    if (!peer || peer.open || peer.destroyed) { downSince = 0; return; }
    if (!downSince) downSince = Date.now();
    if (Date.now() - downSince > 15000) { downSince = 0; try { peer.destroy(); } catch { } retry = 1000; start(); }
  }, 3000);
  // A phone that has gone quiet (its connection died without closing) is dropped.
  setInterval(() => { let gone = false; for (const c of conns) if (Date.now() - c.heard > 10000) { conns.delete(c); try { c.close(); } catch { } gone = true; } if (gone) count(); }, 3000);
  return {
    send(to, msg) { if (to === 'phone') for (const c of conns) if (c.open && !c.dead) try { c.send(msg); } catch { } }
  };
}
async function hostData(c, m, onMsg) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'getMedia') {
    const f = await mediaBlob(m.kind === 'song' ? 'song' : 'photo', String(m.file)).catch(() => null);
    c.send({ t: 'reply', rid: m.rid, data: f ? await f.arrayBuffer() : null, type: f ? f.type : null });
  } else if (m.t === 'upload') {
    try {
      if (m.kind !== 'photo' || !m.data || m.data.byteLength > 30 * 1024 * 1024) throw new Error('Only photos can be sent from the phone.');
      const r = await uploadMedia('photo', new Blob([m.data], { type: m.type || 'image/jpeg' }), m.name);
      c.send({ t: 'reply', rid: m.rid, file: r.file });
    } catch (e) { c.send({ t: 'reply', rid: m.rid, error: e.message }); }
  } else onMsg(m);
}

// Phone side.
function peerPhoneLink(onMsg, onStatus, id) {
  let retry = 1000, timer = null, trying = null, downSince = 0;
  function connect() {
    clearTimeout(timer); timer = null;
    if (!peer || peer.destroyed) {
      peer = new window.Peer(PEER_OPTS);
      diag.service = 'connecting';
      peer.on('open', () => { diag.service = 'on'; diag.serviceErr = null; connect(); });
      peer.on('error', e => {
        if (e.type !== 'peer-unavailable') { diag.service = 'off'; diag.serviceErr = e.type; } else diag.serviceErr = 'computer-not-found';
        onStatus && onStatus(false, e.type);
        if (e.type === 'peer-unavailable') { trying = null; timer = setTimeout(connect, retry); retry = Math.min(4000, retry * 1.6); }
        else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'browser-incompatible') { try { peer.destroy(); } catch { } timer = setTimeout(connect, retry); retry = Math.min(4000, retry * 1.6); }
      });
      peer.on('disconnected', () => { diag.service = 'off'; diag.serviceErr = diag.serviceErr || 'disconnected'; try { peer.reconnect(); } catch { } });
      return;
    }
    if (!peer.open) return;
    if (peerHostConn && peerHostConn.open && !peerHostConn.dead) return;
    if (trying) return;
    const c = peer.connect(id || peerId(HOST_ID), { reliable: true });
    trying = c;
    c.heard = Date.now();
    c.on('open', () => { if (trying === c) trying = null; retry = 1000; c.heard = Date.now(); peerHostConn = c; onStatus && onStatus(true); });
    c.on('data', m => {
      if (c.dead) return;
      c.heard = Date.now();
      if (m && m.t === 'pong') { if (diag.pingAt) diag.rtt = Date.now() - diag.pingAt; return; }
      if (m && m.t === 'ack') return api.onAck && api.onAck(m.mid);
      if (m && m.t === 'reply' && pending.has(m.rid)) { pending.get(m.rid)(m); pending.delete(m.rid); }
      else onMsg(m);
    });
    let done = false;
    const lost = () => { if (done) return; done = true; c.dead = true; if (trying === c) trying = null; try { c.close(); } catch { } if (peerHostConn === c) peerHostConn = null; onStatus && onStatus(false); clearTimeout(timer); timer = setTimeout(connect, retry); retry = Math.min(4000, retry * 1.6); };
    c.lost = lost;
    c.on('close', lost); c.on('error', lost);
    // No answer in 10 seconds: the link to the introduction service may have
    // died with the Wi-Fi too, so start over from scratch.
    setTimeout(() => { if (!c.open && !done) { try { peer.destroy(); } catch { } peer = null; lost(); } }, 10000);
  }
  // Heartbeat. A connection made on Wi-Fi can die silently when the phone
  // leaves the Wi-Fi: it still looks open, but nothing gets through. With no
  // word from the computer for 6 seconds, start a fresh one, which finds a
  // way over cellular.
  // Watchdog. When the Wi-Fi drops, the phone also loses the introduction
  // service, and its own attempt to get it back can hang without a word.
  // Not back within 8 seconds: throw that away and start fresh. With the
  // service back but no link, keep asking for one.
  setInterval(() => {
    if (cellOpen()) { downSince = 0; return; }
    if (!peer || peer.destroyed) { downSince = 0; if (!timer) connect(); return; }
    if (peer.open) { downSince = 0; connect(); return; }
    if (!downSince) downSince = Date.now();
    if (Date.now() - downSince > 8000) {
      downSince = 0; diag.service = 'connecting';
      try { peer.destroy(); } catch { }
      peer = null; trying = null; retry = 1000; connect();
    }
  }, 2000);
  setInterval(() => {
    const c = peerHostConn;
    if (!c) return;
    if (Date.now() - c.heard > 6000) { retry = 1000; return c.lost(); }
    try { diag.pingAt = Date.now(); c.send({ t: 'ping' }); } catch { }
  }, 2000);
  connect();
  // Wake up after the phone screen was off.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !cellOpen()) { retry = 1000; connect(); } });
  const api = {
    send(to, msg) { if (to === 'host' && peerHostConn && peerHostConn.open && !peerHostConn.dead) try { peerHostConn.send(msg); } catch { } },
    onAck: null,
    // Test hook: the connection still looks open, but nothing gets through.
    blackhole() { if (peerHostConn) peerHostConn.dead = true; },
    // Test hook: lose the introduction service, and the attempt to get it back hangs.
    hangService() { if (!peer) return; peer.reconnect = () => { }; peer.disconnect(); }
  };
  return api;
}
let rid = 0;
function request(msg, timeout) {
  return new Promise((res, rej) => {
    if (!peerHostConn || !peerHostConn.open) return rej(new Error('The phone is not connected to the computer right now.'));
    const id = ++rid; msg.rid = id;
    const t = setTimeout(() => { pending.delete(id); rej(new Error('The computer did not answer. Try again.')); }, timeout);
    pending.set(id, m => { clearTimeout(t); res(m); });
    peerHostConn.send(msg);
  });
}

// ---------- connection check ----------
// Can this device get through to the relay servers the backup link uses when
// a direct link is blocked? Asks them for an address and waits up to 8 seconds.
// Returns { internet: true when the address server answered, relay: true when a relay did }.
export function relayProbe(ms = 8000) {
  return new Promise(res => {
    let pc, done = false;
    const out = { internet: false, relay: false };
    const end = () => { if (done) return; done = true; try { pc.close(); } catch { } res(out); };
    try {
      // The same servers the backup link itself uses (PeerJS defaults).
      const ice = (window.peerjs && window.peerjs.util && window.peerjs.util.defaultConfig.iceServers) || [];
      pc = new RTCPeerConnection({ iceServers: ice });
      pc.createDataChannel('check');
      pc.onicecandidate = e => {
        if (!e.candidate) return end();
        const c = e.candidate.candidate || '';
        if (/ typ srflx/.test(c)) out.internet = true;
        if (/ typ relay/.test(c)) out.relay = true;
        if (out.internet && out.relay) end();
      };
      pc.createOffer().then(o => pc.setLocalDescription(o)).catch(end);
      setTimeout(end, ms);
    } catch { end(); }
  });
}
// How the backup link travels right now: 'local' (inside the house network),
// 'direct' (over the internet, straight), 'relay' (through a relay server), or null.
async function routeOf(conn) {
  const pc = conn && conn.peerConnection;
  if (!pc || !pc.getStats) return null;
  try {
    const st = await pc.getStats();
    let pair = null; const byId = new Map();
    st.forEach(r => { byId.set(r.id, r); });
    st.forEach(r => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = byId.get(r.selectedCandidatePairId); });
    if (!pair) st.forEach(r => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected) && !pair) pair = r; });
    const loc = pair && byId.get(pair.localCandidateId), rem = pair && byId.get(pair.remoteCandidateId);
    if (!loc) return null;
    const t = [loc.candidateType, rem && rem.candidateType];
    return t.includes('relay') ? 'relay' : t.every(x => x === 'host') ? 'local' : 'direct';
  } catch { return null; }
}
// The state of every step, as this device sees it.
export async function linkReport() {
  const conn = ROLE === 'phone' ? peerHostConn : [...conns].find(c => c.open && !c.dead);
  if (MODE === 'server') return {
    wifi: diag.wifi, service: diag.service, serviceErr: diag.serviceErr,
    backup: ROLE === 'phone' ? cellOpen() : diag.phones > 0,
    rtt: ROLE === 'phone' && cellOpen() ? diag.rtt : null,
    route: ROLE === 'phone' && cellOpen() ? 'gobetween' : null
  };
  return {
    wifi: diag.wifi,
    service: window.Peer ? diag.service : 'missing',
    serviceErr: diag.serviceErr,
    backup: ROLE === 'phone' ? cellOpen() : diag.phones > 0,
    rtt: ROLE === 'phone' && cellOpen() ? diag.rtt : null,
    route: conn && conn.open && !conn.dead ? await routeOf(conn) : null
  };
}
