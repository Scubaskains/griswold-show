// Read it to me, and answer by voice (Home `voice`, PPD section 20).
// Every setup question can be read out loud, and answered by saying a
// button's words ("yes", "the top is blue", "next spot") or a number.
// The words part (promptWords, matchAnswer, toNumber) has no browser parts,
// so it is tested in node (test/speak.test.mjs). The rest uses the browser's
// own voices (speechSynthesis) and speech to words (SpeechRecognition).

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const norm = s => String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/'/g, '').replace(/[^a-z0-9.]+/g, ' ').replace(/\s+/g, ' ').trim();

// Number words into digits: "forty two" -> "42", "one hundred and twenty" -> "120",
// "ten and a half" -> "10.5". Other words are kept.
export function wordsToDigits(s) {
  const out = []; let n = null, big = 0;
  const flush = () => { if (n !== null || big) out.push(String(big + (n || 0))); n = null; big = 0; };
  const words = norm(s).split(' ');
  for (let i = 0; i < words.length; i++) {
    const w = words[i], o = ONES.indexOf(w), t = TENS.indexOf(w);
    // A new number starts when the words cannot join ("six eighteen" is 6 and 18).
    const open = n === null || n % 100 === 0, units = n !== null && n % 100 >= 20 && n % 10 === 0;
    if ((o >= 10 || t >= 2) && !open) flush();
    else if (o >= 0 && o < 10 && !open && !units) flush();
    if (o >= 0) n = (n || 0) + o;
    else if (t >= 2) n = (n || 0) + t * 10;
    else if (w === 'hundred') n = (n || 1) * 100;
    else if (w === 'thousand') { big += (n || 1) * 1000; n = 0; }
    else if (w === 'and' && (n !== null || big) && /^(a|zero|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(words[i + 1] || '')) {
      if (words[i + 1] === 'a' && words[i + 2] === 'half') { n = (n || 0) + 0.5; i += 2; }
    } else if (w === 'half' && n === null && !big && words[i - 1] === 'a') { out.pop(); out.push('0.5'); }
    else if (w === 'point' && (n !== null || big) && /^\d$|^(zero|one|two|three|four|five|six|seven|eight|nine)$/.test(words[i + 1] || '')) {
      const d = ONES.indexOf(words[i + 1]); n = (n || 0) + (d >= 0 ? d : +words[i + 1]) / 10; i++;
    } else { flush(); out.push(w); }
  }
  flush();
  return out.join(' ');
}
// The first number heard, or null.
export function toNumber(s) {
  const m = /\d+(\.\d+)?/.exec(wordsToDigits(s));
  return m ? +m[0] : null;
}

// What to say for a question: its title and words, then the choices.
export function promptWords(p, labels = null) {
  if (!p) return '';
  const parts = [p.title];
  for (const line of [].concat(p.text || [])) { const t = typeof line === 'string' ? line : line && line.text; if (t) parts.push(t); }
  const choices = labels || (p.buttons || []).filter(b => !(b.value === 'cancel' && !b.kind)).map(b => b.label);
  if (p.input) parts.push(p.input.numeric ? 'Say the number.' : `Say it, and it goes in the box: ${p.input.label || 'the answer'}.`);
  if (choices.length === 1) parts.push(`Then say: ${choices[0]}.`);
  else if (choices.length) parts.push(`You can say: ${choices.slice(0, -1).join('. ')}. Or, ${choices[choices.length - 1]}.`);
  if (p.canUndo) parts.push('Or say: go back.');
  return parts.map(s => String(s).trim().replace(/[.?!:]?$/, m => m || '.')).join(' ');
}

const SKIP = new Set(['the', 'a', 'an', 'is', 'it', 'its', 'of', 'to', 'on', 'this', 'that', 'thats', 's', 'and', 'i', 'im', 'my', 'are', 'be']);
const YES = /^(yes|yeah|yep|yup|ya|sure|correct|yes it is|thats right|yes please)$/, NO = /^(no|nope|nah|no it isnt|no its not)$/;
const ORD = { first: 0, second: 1, third: 2, fourth: 3, fifth: 4, sixth: 5, 'number one': 0, 'number two': 1, 'number three': 2, 'number four': 3, 'number five': 4, 'option one': 0, 'option two': 1, 'option three': 2, 'option four': 3 };

// Which answer the words heard mean. labels: the buttons' words, in order.
// Returns { index } (press that button), { fill, submit } (type into the box,
// and press the main button when submit), { repeat: true }, or null.
export function matchAnswer(heard, labels, p = {}) {
  const h = norm(heard);
  if (!h) return null;
  if (/^(repeat|say (that|it) again|read (it|that)? ?again|again|what|pardon|huh|read it)$/.test(h)) return { repeat: true };
  const ls = labels.map(norm);
  // A number for a number box.
  if (p.input && p.input.numeric) { const n = toNumber(h); if (n !== null) return { fill: String(n), submit: true }; }
  const exact = ls.indexOf(h); if (exact >= 0) return { index: exact }; // a button's own words win
  if (YES.test(h)) { const i = ls.findIndex(l => /^yes\b/.test(l)); if (i >= 0) return { index: i }; }
  if (NO.test(h)) { const i = ls.findIndex(l => /^no\b/.test(l)); if (i >= 0) return { index: i }; }
  if (/^(go back|back|oops|undo)$/.test(h)) { const i = ls.findIndex(l => /^oops\b|go back one question/.test(l)); if (i >= 0) return { index: i }; }
  if (h in ORD && ORD[h] < ls.length) return { index: ORD[h] };
  // Otherwise the button sharing the most words with what was heard.
  const hw = new Set(wordsToDigits(h).split(' ').filter(w => !SKIP.has(w)));
  const scores = ls.map(l => {
    const lw = wordsToDigits(l).split(' ').filter(w => !SKIP.has(w));
    const hit = lw.filter(w => hw.has(w)).length;
    return lw.length ? hit / lw.length + hit * 0.01 : 0;
  });
  const order = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
  const [best, second] = [order[0] || [0, -1], order[1] || [0, -1]];
  // Words for a text box (a name, or each ring's bulbs), unless they clearly mean a button.
  if (p.input && !(best[0] >= 0.99 && best[0] - second[0] > 0.05)) return { fill: p.input.numeric ? null : wordsToDigits(heard).replace(/\b\w/g, c => c.toUpperCase()), submit: false };
  if (best[0] > 0 && best[0] - second[0] > 0.05) return { index: best[1] };
  return null;
}

// Was this the computer hearing its own reading? (owner, Dec 20: answer while
// it still reads.) heard: what the microphone got; text: what is being read;
// pos: about where the reading is now (a letter count). Echo is words from
// near that spot, or a long piece of the reading.
export function isEcho(heard, text, pos = 0) {
  const h = norm(heard); if (!h) return true;
  const all = norm(text);
  if (h.split(' ').length >= 4 && all.includes(h)) return true;
  const near = norm(String(text).slice(Math.max(0, pos - 140), pos + 60));
  if (near.includes(h)) return true;
  const nw = new Set(near.split(' '));
  return h.split(' ').every(w => nw.has(w));
}

// The voices, friendliest first (owner, Dec 20: the old one sounded like a
// robot). The newer "Natural" voices in Edge sound like a person; the warm,
// cheerful-dad ones come first. list: [{ name, lang, localService }].
const WARM = ['guy', 'davis', 'christopher', 'andrew', 'brian', 'eric', 'roger', 'tony', 'jason', 'steffan', 'aria', 'jenny', 'ava', 'emma'];
export function rankVoices(list) {
  const score = v => {
    const n = String(v.name).toLowerCase(), lang = String(v.lang || '').toLowerCase().replace('_', '-');
    if (!lang.startsWith('en')) return null;
    let s = 0;
    if (/natural|neural/.test(n)) s += 100;
    if (/^google (us|uk) english/.test(n)) s += 60;
    if (/premium|enhanced/.test(n)) s += 50;
    const w = WARM.findIndex(x => new RegExp('\\b' + x + '\\b').test(n));
    if (w >= 0) s += 30 - w;
    if (lang === 'en-us') s += 10;
    if (/david|zira|mark|hazel/.test(n) && !/natural/.test(n)) s -= 20; // the old robot voices
    return s;
  };
  return list.map(v => [score(v), v]).filter(x => x[0] !== null).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

// ---------- In the browser ----------
const KEY = 'griswold.voice';
const store = typeof localStorage !== 'undefined' ? localStorage : null;
// read and talk: the two switches (on at first, owner Dec 16). show: false hides them on
// every question, for anyone who does not want them (the setting brings them back).
export const voiceState = () => { try { return { read: true, talk: true, show: true, ...JSON.parse(store.getItem(KEY) || '{}') }; } catch { return { read: true, talk: true, show: true }; } };
const save = st => { try { store.setItem(KEY, JSON.stringify(st)); } catch { } };
const Rec = () => typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
// Speech to words needs a secure page (the computer at localhost). The phone
// over plain Wi-Fi gets reading out loud only.
export const canTalk = () => !!Rec() && typeof window !== 'undefined' && window.isSecureContext;
export const canRead = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

let rec = null, current = null, lastSaid = '', justHid = false;
// What is being read right now: its words, when it started, and the spot reached.
let speaking = null;
// What was read last and when it ended: the microphone can hand over the end
// of the reading a moment after it stops (owner, Dec 21: it answered by itself).
let lastRead = { text: '', end: 0 };
export const TAIL_MS = 2500;
// Words heard just after the reading ended that are only the reading's own end.
export function isTail(heard, text, sinceEnd) {
  // One word (yes, no) right after is most likely the person answering.
  if (sinceEnd > TAIL_MS || norm(heard).split(' ').length < 2) return false;
  return isEcho(heard, text, String(text).length);
}
function hush() { if (speaking) { speaking.done = true; speaking = null; } if (canRead()) speechSynthesis.cancel(); }
function stopAll() {
  if (rec) { try { rec.onend = null; rec.abort(); } catch { } rec = null; }
  hush();
}
// Phones (owner, Dec 21: "it's not reading on the phone again"): a phone will
// not talk until the page has been tapped once, and drops a reading started
// the instant another was stopped. So a reading the phone refused waits for
// the next tap, and a new reading starts a moment after the old one stops.
let refused = null;
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('pointerdown', () => {
  if (!refused || !canRead()) return;
  const r = refused; refused = null;
  // Inside the tap itself, so the phone allows it.
  say(r.text, r.then, true);
}, true);
function say(text, then, now = false) {
  if (!canRead()) return then && then();
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  hush();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95; u.lang = 'en-US';
  const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; if (/natural|neural/i.test(v.name)) u.rate = 1.05; }
  const talk = speaking = { text, start: Date.now(), at: -1, done: false };
  const next = () => { if (!talk.done) { talk.done = true; lastRead = { text, end: Date.now() }; if (speaking === talk) speaking = null; then && then(); } };
  u.onboundary = e => { talk.at = e.charIndex; };
  u.onstart = () => { talk.start = Date.now(); refused = null; };
  u.onend = next;
  u.onerror = e => {
    // Not allowed yet: read it on the next tap. Stopped on purpose: nothing.
    if (e && e.error === 'not-allowed' && !talk.done) { refused = { text, then }; talk.done = true; if (speaking === talk) speaking = null; return then && then(); }
    next();
  };
  if (busy && !now) setTimeout(() => { if (!talk.done) speechSynthesis.speak(u); }, 120);
  else speechSynthesis.speak(u);
}
// The chosen voice, or the friendliest one this computer has.
const allVoices = () => canRead() ? rankVoices(speechSynthesis.getVoices()) : [];
function pickVoice() {
  const vs = allVoices(), want = voiceState().voice;
  return vs.find(v => v.name === want) || vs[0] || null;
}
// About where the reading is: the voice's own word marker, or a guess from the time.
const spot = t => t.at >= 0 ? t.at : Math.round((Date.now() - t.start) / 1000 * 14);

// Hook a question on screen up to reading and listening. wrap: the question's
// element; p: the question; press(button element), fill(text, submit), and
// redraw() to show the question again after a switch changes.
export function attachVoice(wrap, p, { press, fill, redraw }) {
  // A redraw of the question being read keeps reading (the phone redraws
  // often); a new question stops it.
  const sameQ = p && p.id != null && lastSaid.startsWith(p.id + '|');
  if (sameQ) { if (rec) { try { rec.onend = null; rec.abort(); } catch { } rec = null; } } else stopAll();
  const me = current = { wrap, tries: 0 };
  const st = voiceState();
  // Hidden: no buttons, no reading, no listening.
  if (!st.show) {
    if (justHid) { justHid = false; wrap.prepend(Object.assign(document.createElement('p'), { className: 'small muted voice-note', textContent: 'Read to me and Talk back are hidden. To bring them back, use the Reading out loud setting at the bottom of the page.' })); }
    return false;
  }
  const buttons = () => [...wrap.querySelectorAll('.prompt-buttons > button, .prompt-buttons > label, button.undo:not(.leave)')].filter(b => b.offsetParent !== null || !wrap.isConnected);
  const labels = () => buttons().map(b => b.textContent.replace('Saving photo…', '').trim());
  // The two switches, at the top of the question.
  const bar = document.createElement('div'); bar.className = 'voice-bar';
  const chip = (key, label, icon, ok) => {
    if (!ok) return;
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'voice-chip' + (st[key] ? ' on' : '') });
    b.innerHTML = `<span class="ico" aria-hidden="true">${icon}</span> ${label}`;
    b.setAttribute('aria-pressed', st[key] ? 'true' : 'false');
    b.addEventListener('click', () => { const s = voiceState(); s[key] = !s[key]; save(s); lastSaid = ''; redraw(); });
    bar.appendChild(b);
  };
  chip('read', 'Read to me', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>', canRead());
  chip('talk', 'Talk back', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5"/></svg>', canTalk());
  const status = Object.assign(document.createElement('span'), { className: 'voice-status', role: 'status' });
  bar.appendChild(status);
  const hide = Object.assign(document.createElement('button'), { type: 'button', className: 'voice-hide', textContent: 'Hide these' });
  hide.addEventListener('click', () => { save({ ...voiceState(), show: false, read: false, talk: false }); justHid = true; stopAll(); redraw(); syncBoxes(); });
  bar.appendChild(hide);
  if (bar.children.length > 2) wrap.prepend(bar);

  const listen = () => {
    if (me !== current || !wrap.isConnected || !voiceState().talk || !canTalk()) { if (!speaking) status.textContent = ''; return; }
    if (rec) { if (!speaking) status.textContent = 'Listening…'; return; } // already listening
    if (!speaking && me.tries++ > 30) { status.textContent = 'Tap Talk back to listen again'; return; }
    const R = Rec(); rec = new R(); rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 4;
    status.textContent = speaking ? 'Reading… you can answer any time' : 'Listening…'; status.classList.add('live');
    let got = false;
    rec.onresult = e => {
      const alts = [...e.results[0]].map(a => a.transcript), ls = labels();
      let m = null; for (const a of alts) { m = matchAnswer(a, ls, p); if (m) break; }
      // While it reads, only a clear answer counts, and never its own voice.
      if (speaking) {
        if (!m || m.repeat || m.fill === null || isEcho(alts[0], speaking.text, spot(speaking))) return;
        hush();
      } else if (m && !m.repeat && isTail(alts[0], lastRead.text, Date.now() - lastRead.end)) return;
      got = true; status.classList.remove('live');
      status.textContent = `Heard: "${alts[0]}"`;
      if (!m) return say(`Sorry, I did not catch that. ${promptWords(p, ls).split('. ').filter(s => /^(You can say|Or|Then say|Say)/.test(s)).join('. ') || 'Try again.'}`, listen);
      if (m.repeat) return say(promptWords(p, ls), listen);
      if (m.fill != null) { fill(m.fill, m.submit); if (!m.submit) say(`I wrote ${m.fill}. Say ${ls[0] || 'next'}, or say it again.`, listen); return; }
      if (m.fill === null) return say('Say a number, like forty.', listen);
      const b = buttons()[m.index]; if (b) press(b);
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { me.tries = 99; status.textContent = 'The microphone is blocked. Allow it in the address bar.'; } };
    rec.onend = () => { rec = null; if (!got) setTimeout(listen, 250); };
    try { rec.start(); } catch { setTimeout(listen, 500); }
  };
  // Read the question out (once, not again when the same question redraws), then listen.
  const words = promptWords(p, labels());
  // Listening starts right away too, so an answer can cut the reading short.
  // Each new question is read, even with the same words as the last one (owner,
  // Dec 21: it read about 1 in 6; the find steps ask "Is it lit now?" many times).
  // Only a redraw of the same question (same id) is not read again.
  const said = (p && p.id != null ? p.id + '|' : '') + words;
  if (st.read && canRead() && said !== lastSaid) { lastSaid = said; status.textContent = 'Reading…'; say(words, listen); setTimeout(listen, 300); }
  else setTimeout(listen, 300);
  return true;
}
// The setting that shows or hides the two buttons on every question.
const boxes = new Set();
function syncBoxes() { for (const b of boxes) b.checked = voiceState().show; }
export function voiceSetting(onChange) {
  const label = Object.assign(document.createElement('label'), { className: 'voice-pref' });
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: voiceState().show });
  box.addEventListener('change', () => { save({ ...voiceState(), show: box.checked, read: box.checked, talk: box.checked }); if (!box.checked) stopAll(); syncBoxes(); onChange && onChange(); });
  boxes.add(box);
  label.append(box, ' Show "Read to me" and "Talk back" on every question');
  if (!canRead()) return label;
  // Pick the voice, and hear it.
  const wrap = document.createElement('div'); wrap.className = 'voice-setting';
  const row = document.createElement('div'); row.className = 'voice-choose';
  const sel = Object.assign(document.createElement('select'), { className: 'voice-select' });
  sel.setAttribute('aria-label', 'Voice');
  const fill = () => {
    const vs = allVoices(), now = pickVoice();
    sel.replaceChildren(...vs.slice(0, 25).map(v => Object.assign(document.createElement('option'), {
      value: v.name, selected: now && v.name === now.name,
      textContent: v.name.replace(/^(Microsoft|Google|Apple)\s+/, '').replace(/\s+Online/, '').replace(/\s+-\s+.*$/, '').replace(/\(Natural\)/, '(sounds real)'),
    })));
    row.hidden = !vs.length;
  };
  fill(); speechSynthesis.addEventListener?.('voiceschanged', fill);
  const hear = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Hear it' });
  hear.addEventListener('click', () => say('Hi there! I will read each question to you. Untangle the extension cords, we are lighting up the whole street.'));
  sel.addEventListener('change', () => { save({ ...voiceState(), voice: sel.value }); lastSaid = ''; hear.click(); });
  row.append(Object.assign(document.createElement('span'), { className: 'voice-choose-label', textContent: 'Voice' }), sel, hear);
  wrap.append(label, row);
  return wrap;
}
// No question on screen: stop talking and listening.
export function voiceOff() { current = null; stopAll(); }
