// The Griswold logo (the G whose crossbar is a C9 bulb, plus the wordmark)
// and the strand of bulbs under it, from the Griswold design system.
// The strand chases on when the page opens; one bulb sputters first.
const STRAND = ['red', 'green', 'amber', 'blue'];
export function logoHTML(size = 40) {
  return `<span class="gw-logo" role="img" aria-label="Griswold" style="font-size:${size}px">` +
    `<svg viewBox="16 16 72 66" width="${(size * 72 / 66).toFixed(1)}" height="${size}" class="gw-logo__mark" aria-hidden="true">` +
    '<path d="M68.07 25.71 A30 30 0 1 0 78.00 48.00" fill="none" stroke="var(--gw-logo-ink)" stroke-width="14"/>' +
    '<rect x="61" y="41.5" width="24" height="13" rx="2" fill="var(--gw-logo-ink)"/>' +
    '<path d="M61 39 C55 35 47 35.5 32 48 C47 60.5 55 61 61 57 Z" fill="var(--gw-logo-bulb)"/></svg>' +
    '<span class="gw-logo__word" aria-hidden="true">Griswold</span></span>';
}
export function hangBulbs(el, count = 14) {
  if (!el) return;
  el.className = 'gw-strip';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = Array.from({ length: count }, (_, i) => `<span class="gw-bulb gw-bulb--${STRAND[i % 4]} is-lit${i === 5 ? ' dud' : ''}" style="--i:${i}"></span>`).join('');
}
export function brand(el, size) {
  if (!el) return;
  el.querySelector('.logo-slot').innerHTML = logoHTML(size);
  hangBulbs(el.querySelector('.strand-slot'));
}
// A strand as HTML: lit, chasing (the loader) or dark (empty states).
export function stripHTML(count = 9, { lit = true, chase = false } = {}) {
  return `<div class="gw-strip${chase ? ' gw-strip--chase' : ''}" aria-hidden="true">` +
    Array.from({ length: count }, (_, i) => `<span class="gw-bulb gw-bulb--${STRAND[i % 4]}${lit ? ' is-lit' : ''}"${chase ? ` style="animation-delay:${(i % 3) * 0.4}s"` : ''}></span>`).join('') + '</div>';
}
// The empty state: an unlit strand, a short title and what to do next.
export function emptyHTML(title, text) {
  return `<div class="gw-empty">${stripHTML(9, { lit: false })}<h3 class="gw-empty__title">${title}</h3>${text ? `<p class="gw-empty__text">${text}</p>` : ''}</div>`;
}
// Fills every [data-icon] element with its icon, once.
export function fillIcons(ICONS, root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    if (el.querySelector(':scope > svg') || !ICONS[el.dataset.icon]) return;
    el.insertAdjacentHTML('afterbegin', ICONS[el.dataset.icon]);
  });
}
// The G mark alone (the phone uses it as its masthead).
export function markHTML(size = 40) {
  return `<span class="gw-logo" role="img" aria-label="Griswold">` +
    `<svg viewBox="16 16 72 66" width="${(size * 72 / 66).toFixed(1)}" height="${size}" class="gw-logo__mark" aria-hidden="true">` +
    '<path d="M68.07 25.71 A30 30 0 1 0 78.00 48.00" fill="none" stroke="var(--gw-logo-ink)" stroke-width="14"/>' +
    '<rect x="61" y="41.5" width="24" height="13" rx="2" fill="var(--gw-logo-ink)"/>' +
    '<path d="M61 39 C55 35 47 35.5 32 48 C47 60.5 55 61 61 57 Z" fill="var(--gw-logo-bulb)"/></svg></span>';
}
// The masthead art from the style guide cover: color blocks with a strand of
// bulbs cut out of them, hanging from one sagging wire.
export function mastArtHTML() {
  const blocks = [['amber', 480, -20, 208, 244], ['red', 704, -20, 128, 148], ['green', 848, -20, 140, 228], ['blue', 704, 144, 128, 64], ['hazard', 704, 224, 284, 100]]
    .map(([c, x, y, w, h]) => `<rect class="ma-${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="20"/>`).join('');
  const bulbs = [[500, 70.6], [536, 84.6], [572, 96.2], [608, 105.4], [644, 112.2], [716, 118.6], [752, 118.2], [788, 115.4], [860, 102.5], [896, 92.4], [932, 80]]
    .map(([x, y]) => `<rect x="${x}" y="${y}" width="16" height="26" rx="8"/><rect x="${x + 3}" y="${y - 5}" width="10" height="7" rx="2"/>`).join('');
  return `<svg class="mast-svg" viewBox="480 0 480 300" preserveAspectRatio="xMinYMin slice" aria-hidden="true" focusable="false">${blocks}<path class="ma-wire" d="M480 56 Q720 170 960 70"/><g class="ma-bulbs">${bulbs}</g></svg>`;
}

// The stop bar on the computer and phone pages. r: { text, live } or null.
export function showNowbar(r) {
  document.getElementById('nowbar').hidden = !r; document.body.classList.toggle('hasnowbar', !!r);
  if (!r) return;
  document.getElementById('nowbarText').textContent = r.text;
  document.getElementById('nowbarWord').textContent = r.live ? 'Live' : 'Starting';
  document.getElementById('nowbarBadge').className = 'gw-badge ' + (r.live ? 'gw-badge--live' : 'gw-badge--off');
}
