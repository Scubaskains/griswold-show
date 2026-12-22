// The phone remote: answers setup questions while you look at the lights,
// takes house photos, and controls the show.
import { markHTML, emptyHTML, fillIcons, showNowbar } from './bulbs.js';
import { ICONS, byCategory, iconOf } from './icons.js';
import { connectLink } from './link.js';
import { detectMode, SERVER_KEY, HOST_ID } from './store.js';
import { renderPrompt, uploadPhoto, buzz, chime } from './prompt.js';
import { voiceOff, voiceSetting } from './speak.js';
import { cropPhoto } from './crop.js';
import { EFFECTS } from './director.js';
import { setupNetcheck, netcheckReply } from './netcheck.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let moreTouched = false, state = null, shownId = null, alive = false, lastState = 0;

const MODE = await detectMode('phone');
const paired = MODE === 'peer' ? !!HOST_ID : !!SERVER_KEY;
if (!paired) {
  $('#statusText').textContent = 'Scan the QR code on your computer to connect.';
  $('#home').hidden = true;
}

const link = connectLink('phone', msg => {
  if (msg.t === 'netcheck') return netcheckReply(msg);
  if (msg.t !== 'state') return;
  state = msg; lastState = Date.now(); render();
}, ok => {
  alive = ok;
  if (ok) link.send('host', { t: 'hello' });
  document.body.classList.toggle('offline', !ok);
  status();
});
// Out of touch for more than a moment: a clear panel that says so and
// counts while it tries again (short blips do not flash it).
let lostSince = 0;
function lostPanel() {
  const out = paired && !alive;
  if (!out) { lostSince = 0; $('#lostLink').hidden = true; return; }
  if (!lostSince) lostSince = Date.now();
  const secs = Math.round((Date.now() - lostSince) / 1000);
  if (secs < 2) return;
  $('#lostLink').hidden = false;
  $('#lostTry').textContent = `Trying to reconnect… ${secs < 60 ? secs + ' seconds' : Math.floor(secs / 60) + ' min ' + (secs % 60) + ' s'}${link && link.queued ? '. Your last answer is saved and sends when it is back.' : ''}`;
}
setInterval(lostPanel, 1000);
function status() {
  lostPanel();
  const fresh = Date.now() - lastState < 60000 && state;
  const cell = link && link.via === 'cell', held = link && link.queued;
  $('#dot').className = 'gw-badge gw-badge--' + (alive && fresh ? 'live' : alive ? 'info' : 'off');
  $('#dotWord').textContent = alive && fresh ? (cell ? 'Cellular' : 'Live') : alive ? 'Waiting' : 'Out of range';
  $('#statusText').textContent = !paired ? 'Scan the QR code on your computer to connect.'
    : !alive ? (MODE === 'peer' ? 'Looking for your computer… Is Griswold open on it?' : MODE === 'far' ? 'Looking for the house… Griswold must be open on that computer, with internet.' : `Can't reach your computer. Walk back toward the house, where the Wi-Fi reaches.${held ? ' Your answer is saved and sends when you reconnect.' : ''}`)
    : !state ? 'Connected. Waiting for the computer page… open Griswold on the computer.'
      : MODE === 'far' ? 'Connected to the house from far away' : cell ? 'Connected to your computer over cellular' : 'Connected to your computer';
}
setInterval(() => { status(); if (alive && (!state || Date.now() - lastState > 20000)) link.send('host', { t: 'hello' }); }, 5000);

// The answer buttons stay at the bottom, under the thumb. A long list (photo
// choices) taller than about half the screen would cover the question, so it
// scrolls with the page instead.
function fitButtons() {
  const bs = document.querySelector('#promptBox .prompt-buttons');
  if (!bs) return;
  bs.classList.toggle('long', bs.scrollHeight > window.innerHeight * 0.5);
  bs.querySelectorAll('img').forEach(i => { if (!i.complete) i.addEventListener('load', fitButtons, { once: true }); });
}
window.addEventListener('resize', fitButtons);
const send = msg => link.send('host', msg);
const cmd = (c, extra) => send({ t: 'cmd', cmd: c, ...extra });

async function addPhoto(file) {
  file = await cropPhoto(file); if (!file) return;
  const r = await uploadPhoto(file);
  await send({ t: 'addView', file: r.file, w: r.w, h: r.h });
}

// The yard map: cropped here, then the computer asks where the street is.
async function addMap(file) {
  file = await cropPhoto(file); if (!file) return;
  const r = await uploadPhoto(file);
  await send({ t: 'setMap', file: r.file });
}

function render() {
  status();
  $('#mapLabel').querySelector('span').textContent = state.hasMap ? 'Replace the yard map' : 'Add the yard map screenshot';
  const p = state.prompt;
  $('#home').hidden = !!p;
  if (!p) { shownId = null; $('#promptBox').innerHTML = ''; voiceOff(); }
  else if (p.id !== shownId) {
    // The next question is ready: two quick taps and a soft chime.
    // iPhones never buzz on their own, so the screen flashes too.
    if (shownId !== null) { buzz(2); chime(); document.body.classList.remove('nextq'); void document.body.offsetWidth; document.body.classList.add('nextq'); }
    shownId = p.id;
    renderPrompt($('#promptBox'), p, { answer: (value, data) => send({ t: 'answer', id: p.id, value, data }), addPhoto, addMap });
    fitButtons();
    window.scrollTo(0, 0);
  }
  const s = state;
  const busy = s.player.playing || s.player.loading || !!s.player.calm || !!s.player.waiting;
  const bulbs = s.strands.reduce((n, x) => n + (x.pixels || 0), 0);
  $('#bulbs').innerHTML = `<b>${bulbs.toLocaleString()}</b><span>${bulbs === 1 ? 'bulb' : 'bulbs'} ${busy ? 'live' : 'ready to go'}</span>`;
  $('#summary').textContent = `${s.views.length} house photo${s.views.length === 1 ? '' : 's'}, ${s.strands.length} prop${s.strands.length === 1 ? '' : 's'}, ${s.songs.length} song${s.songs.length === 1 ? '' : 's'}.` +
    (s.networks ? '' : ' Connect your lights on the computer first, or choose Practice without lights there.');
  const work = !busy && s.player.work;
  $('#play').disabled = !!work;
  $('#play').setAttribute('aria-checked', String(busy));
  $('#play').setAttribute('aria-label', busy ? 'Power down the show' : 'Light it up');
  $('#playWord').textContent = busy ? 'On' : 'Off';
  $('#masterCap').textContent = s.player.calm ? 'Calm lights on' : s.player.needsClick ? 'Waiting for one click on the computer' : work ? 'Getting a song ready' : s.player.playing ? 'Your house is live' : s.player.loading ? 'Warming up' : 'Whole house';
  showNowbar(s.running || null);
  // Viewers pick songs has a problem (no internet on the computer).
  $('#viewersWarn').hidden = !s.viewersWarn; $('#viewersWarn').textContent = s.viewersWarn || '';
  $('#now').textContent = s.player.calm ? `Calm lights: ${s.player.calm}.` : s.player.needsClick ? 'One more step: on the computer, click anywhere on the Griswold page. Chrome needs that once before it can play music.' : s.player.loading ? `Getting "${s.player.song}" ready…` : s.player.playing ? `Now playing: ${s.player.song}` : s.player.waiting ? 'The show is on. Waiting for a viewer to pick a song.' : work ? `${work}. The show can play when it is done.` : 'Nothing playing.';
  // "Show it here": the tree items, while a song plays.
  const th = s.treeHere || [], thKey = th.map(x => x.id + x.name).join();
  $('#treeHere').hidden = !th.length;
  if ($('#treeHereBtns').dataset.key !== thKey) {
    $('#treeHereBtns').dataset.key = thKey; $('#treeHereBtns').innerHTML = '';
    for (const it of th) { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: it.name }); b.addEventListener('click', () => cmd('treeHere', { id: it.id })); $('#treeHereBtns').appendChild(b); }
  }
  $('#treeHereMsg').textContent = th.length ? s.treeHereMsg || '' : '';
  if (document.activeElement !== $('#mood')) $('#mood').value = Math.round(s.settings.mood * 100);
  if (document.activeElement !== $('#bright')) $('#bright').value = Math.round(s.settings.brightness * 100);
  // Before the lights are tested, setting up comes first. After, the remote does.
  const home = $('#home'), order = s.tested ? ['showSec', 'setupSec', 'moreSec'] : ['setupSec', 'moreSec', 'showSec'];
  // Photos and the yard map are needed once. Open only until there is a photo.
  if (!moreTouched) $('#moreSec').open = !s.views.length;
  $('#moreSum').textContent = `(${s.views.length} photo${s.views.length === 1 ? '' : 's'}, ${s.hasMap ? 'map added' : 'no map yet'})`;
  for (const id of order) home.insertBefore($('#' + id), $('#fxSec'));
  if (!$('#fxList').children.length) $('#fxList').innerHTML = EFFECTS.map(([g, list]) => `<h3 class="fxgroup">${g}</h3><div class="fxs">${list.map(([id, n]) => `<button class="fx" data-fx="${id}">${n}</button>`).join('')}</div>`).join('');
  document.querySelectorAll('#fxList .fx').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fx === s.fx)));
  $('#setupTitle').textContent = s.tested ? 'Change your setup' : 'Set up your lights';
  const box = $('#strands'); box.innerHTML = '';
  if (!s.strands.length) box.innerHTML = emptyHTML('No props yet', 'The yard looks suspiciously tasteful. Stand where you can see your lights and tap Add a prop.');
  for (const cat of byCategory(s.strands)) {
    const sec = document.createElement('section'); sec.className = 'gw-group';
    const n = cat.items.reduce((a, x) => a + (x.pixels || 0), 0);
    sec.innerHTML = `<header class="gw-group__head"><span class="gw-group__icon ico32">${ICONS[cat.icon]}</span><h3 class="gw-group__title">${esc(cat.name)}</h3><span class="gw-group__meta">${n.toLocaleString()} bulbs</span></header><ul class="list proprows"></ul>`;
    const ul = sec.querySelector('ul'); box.appendChild(sec);
  for (const st of cat.items) {
    const drawn = Object.keys(st.paths || {}).length;
    const li = document.createElement('li');
    li.className = 'pick';
    li.innerHTML = `<span class="ico">${ICONS[iconOf(st)]}</span><div class="grow"><b>${esc(st.name)}</b><span class="small muted">${st.face ? 'Singing face. ' : ''}${drawn ? '' : 'Not drawn yet. '}Tap to light it up.</span></div><span class="count">${(st.pixels || 0).toLocaleString()}<small>${st.pixels === 1 ? 'bulb' : 'bulbs'}</small></span>`;
    li.addEventListener('click', e => { if (e.target.closest('button')) return; cmd('blink', { id: st.id }); li.classList.add('lit'); setTimeout(() => li.classList.remove('lit'), 4000); });
    // One clear next step at most, plus Edit for everything else.
    if (!drawn) { const d = Object.assign(document.createElement('button'), { className: 'btn primary', textContent: 'Draw it' }); d.addEventListener('click', () => cmd('redraw', { id: st.id })); li.appendChild(d); }
    else if (s.hasMap && !st.onMap) { const m = Object.assign(document.createElement('button'), { className: 'btn primary', textContent: 'Place on map' }); m.addEventListener('click', () => cmd('placeOnMap', { id: st.id })); li.appendChild(m); }
    const e = Object.assign(document.createElement('button'), { className: 'btn' + (!st.face && st.pixels <= 5 ? ' primary' : ''), textContent: 'Edit' });
    e.addEventListener('click', () => cmd('edit', { id: st.id }));
    li.appendChild(e);
    ul.appendChild(li);
  }
  }
}

$('#addStrand').addEventListener('click', () => cmd('addStrand'));
$('#moreSec summary').addEventListener('click', () => { moreTouched = true; });
$('#addFace').addEventListener('click', () => cmd('addFace'));
$('#fxList').addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b) cmd('fx', { id: b.dataset.fx }); });
$('#testWave').addEventListener('click', () => cmd('testWave'));
$('#testEach').addEventListener('click', () => cmd('testEach'));
$('#walkYard').addEventListener('click', () => cmd('walkYard'));
// Two ways to add a house photo: the camera now, or one already taken
// (handy when the best spot is across the street).
document.querySelectorAll('.photoIn').forEach(inp => inp.addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  const lbl = e.target.parentElement; lbl.classList.add('busy');
  for (const f of files) { try { await addPhoto(f); } catch (err) { alert(err.message); break; } }
  lbl.classList.remove('busy');
}));
// The yard map: a Google Maps satellite screenshot, easy to take on the phone.
$('#mapIn').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const lbl = e.target.parentElement; lbl.classList.add('busy');
  try { await addMap(f); } catch (err) { alert(err.message); }
  lbl.classList.remove('busy');
});
$('#play').addEventListener('click', () => cmd('play'));
$('#next').addEventListener('click', () => cmd('next'));
$('#stop').addEventListener('click', () => cmd('stop'));
$('#nowbarStop').addEventListener('click', () => cmd('stop'));
$('#testAll').addEventListener('click', () => cmd('testAll'));
$('#allOff').addEventListener('click', () => cmd('allOff'));
$('#fixColors').addEventListener('click', () => cmd('fixColors'));
$('#mood').addEventListener('change', e => send({ t: 'set', key: 'mood', value: e.target.value / 100 }));
$('#bright').addEventListener('change', e => send({ t: 'set', key: 'brightness', value: e.target.value / 100 }));
setupNetcheck(link);
document.getElementById('phoneMark').innerHTML = markHTML(36);
fillIcons(ICONS);
// Reading out loud: the setting that shows or hides it on every question.
document.getElementById('voicePref')?.append(voiceSetting(() => { shownId = null; if (state) render(); }));
