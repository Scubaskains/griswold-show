// The phone's connection check: shows each step the phone needs to reach the
// computer, which ones work, and what to do about the first one that does not.
// The backup goes through Griswold's own go-between (owner, Dec 21, 2026).
import { linkReport } from './store.js';

const $ = s => document.querySelector(s);
let link = null, open = false, timer = null, asked = 0;
let computer = null, computerAt = 0;

const STEPS = [
  ['wifi', 'Wi-Fi to your computer', 'The main link, inside your house.'],
  ['pservice', 'Phone to the Griswold go-between', 'The Griswold server on the internet. It passes messages when Wi-Fi does not reach.'],
  ['cservice', 'Computer to the Griswold go-between', 'The computer has to check in there too.'],
  ['backup', 'Backup link to your computer', 'Works without Wi-Fi, over cellular.']
];
const WORD = { ok: ['live', 'Working'], bad: ['overload', 'Not working'], wait: ['info', 'Checking'], unknown: ['off', 'Unknown'] };

export function setupNetcheck(l) {
  link = l;
  document.querySelectorAll('[data-netcheck]').forEach(b => b.addEventListener('click', show));
  $('#ncDone').addEventListener('click', hide);
  $('#ncAgain').addEventListener('click', () => { computer = null; computerAt = 0; ask(); tick(); });
  $('#ncCopy').addEventListener('click', copy);
}
// The computer's answer (arrives over whichever link works).
export function netcheckReply(msg) { computer = msg.computer; computerAt = Date.now(); if (open) tick(); }

function show() {
  open = true; $('#netcheck').hidden = false; document.body.classList.add('checking');
  ask(); tick();
  clearInterval(timer); timer = setInterval(tick, 1000);
  $('#ncDone').focus();
}
function hide() { open = false; $('#netcheck').hidden = true; document.body.classList.remove('checking'); clearInterval(timer); }
function ask() { asked = Date.now(); link.send('host', { t: 'netcheck' }); }


// Works out each step and the one plain sentence at the top.
async function read() {
  const p = await linkReport();
  // The computer's report goes stale; ask again every 10 seconds.
  if (Date.now() - asked > 10000) ask();
  const c = computer && Date.now() - computerAt < 30000 ? computer : null;
  const waitingC = !c && Date.now() - asked < 9000;
  const st = {
    wifi: p.wifi ? 'ok' : 'bad',
    pservice: p.service === 'on' ? 'ok' : p.service === 'connecting' ? 'wait' : 'bad',
    cservice: c ? (c.service === 'on' ? 'ok' : c.service === 'connecting' ? 'wait' : 'bad') : waitingC ? 'wait' : 'unknown',
    backup: p.backup ? 'ok' : p.service === 'on' && (!c || c.service === 'on') ? 'wait' : 'bad'
  };
  const detail = {};
  if (p.backup) detail.backup = (p.route === 'gobetween' ? 'Going through the Griswold go-between.' : p.route === 'relay' ? 'Going through the relay server.' : p.route === 'local' ? 'Going through your home network right now.' : p.route === 'direct' ? 'Going straight over the internet.' : 'Open.') + (p.rtt != null ? ` Answers in ${p.rtt} ms.` : '');
  if (st.pservice === 'bad') detail.pservice = `Problem: ${p.serviceErr || 'no answer'}.`;
  if (c && st.cservice === 'bad') detail.cservice = `Problem: ${c.serviceErr || 'no answer'}.${c.online === false ? ' The computer says it is offline.' : ''}`;

  return { p, c, st, detail, verdict: verdict(p, c, st) };
}

function verdict(p, c, st) {
  if (p.backup) {
    const how = p.route === 'relay' ? ' It goes through the relay server, so it may be a little slower.' : '';
    return [true, p.wifi ? `The backup link works.${how} To be sure it works without Wi-Fi, try the test below.` : `The backup link works, without Wi-Fi.${how}`];
  }
  if (!navigator.onLine) return [false, 'This phone has no internet right now. Turn on cellular data or Wi-Fi.'];
  if (p.service === 'missing') return [false, 'The backup link did not load on the phone. Get back on Wi-Fi and reload this page.'];
  if (st.pservice === 'bad') return [false, p.wifi
    ? 'Your phone cannot reach the Griswold go-between through your home Wi-Fi. It tries again every few seconds.'
    : 'Your phone cannot reach the Griswold go-between over cellular. On the iPhone, open Settings, then Cellular, and make sure Safari is switched on.'];
  if (st.cservice === 'bad') return [false, 'Your computer cannot reach the Griswold go-between. Check that the computer is on the internet, then check again.'];
  if (st.cservice === 'unknown') return [false, 'The phone cannot reach the computer at all right now, so it cannot ask how the computer is doing. Get back on Wi-Fi and check again.'];
  if (p.serviceErr === 'computer-not-found') return [false, 'The go-between cannot find your computer. Make sure Griswold is open on the computer.'];
  if (Object.values(st).includes('wait')) return [null, 'Checking each step…'];
  return [false, 'Everything answers, but the backup link has not opened yet. Wait 20 seconds and check again.'];
}

async function tick() {
  if (!open) return;
  const r = await read();
  const [good, text] = r.verdict;
  const v = $('#ncVerdict');
  v.textContent = text;
  v.className = 'ncverdict ' + (good === true ? 'good' : good === false ? 'bad' : '');
  $('#ncSteps').innerHTML = STEPS.map(([k, name, what]) => {
    const [cls, word] = WORD[r.st[k]];
    return `<li><span class="gw-badge gw-badge--${cls}"><span class="gw-badge__shape" aria-hidden="true"></span>${word}</span><div><b>${name}</b><span class="small muted">${r.detail[k] || what}</span></div></li>`;
  }).join('');
  tick.last = r;
}

// Plain text the owner can paste into a message, so the problem can be found.
function report(r) {
  const lines = [`Griswold connection check, ${new Date().toLocaleString()}`, r.verdict[1], ''];
  for (const [k, name] of STEPS) lines.push(`${name}: ${WORD[r.st[k]][1]}${r.detail[k] ? ' (' + r.detail[k] + ')' : ''}`);
  lines.push('', `Phone: ${JSON.stringify({ ...r.p, online: navigator.onLine })}`);
  lines.push(`Computer: ${r.c ? JSON.stringify(r.c) : 'no answer'}`);
  return lines.join('\n');
}
async function copy() {
  const r = tick.last || await read(), text = report(r), b = $('#ncCopy');
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { }
  if (!ok) {
    // The phone page is not a secure page, so the clipboard needs the old way.
    const t = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
    try { ok = document.execCommand('copy'); } catch { }
    t.remove();
  }
  b.textContent = ok ? 'Copied. Paste it into a message.' : 'Could not copy. Take a screenshot instead.';
  setTimeout(() => { b.textContent = 'Copy the results'; }, 4000);
}
