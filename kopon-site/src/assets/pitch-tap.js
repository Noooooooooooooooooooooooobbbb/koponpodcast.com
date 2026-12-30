// Tap a player on any pitch (match pages, previews, the fan zone's opposition XI) for his pop-up:
// his numbers in that match where we have them, his stats wheel and his season.
// The player's details are on him (data-pl); his club and the match are on the pitch (data-pl-ctx).
function read(el, attr) { try { return JSON.parse(el?.getAttribute(attr) || 'null'); } catch { return null; } }

function open(el) {
  const p = read(el, 'data-pl');
  if (!p) return;
  const c = read(el.closest('[data-pl-ctx]'), 'data-pl-ctx') || {};
  import('./player-card.js').then(({ openPlayer }) => openPlayer({
    name: p.name, opta: p.opta || '', num: p.num || '', photo: p.photo || '',
    abbr: p.abbr || c.abbr || '', club: p.club || c.club || '', team: p.team || c.team || 'us', pl: c.pl ?? null,
    st: p.st || null, mins: p.mins ?? null, vs: p.st || p.opta ? c.vs || '' : '', optaMatch: c.optaMatch || '', live: false,
  }, el)).catch(() => {});
}

// the top three (top3.js) asks for a player's pop-up this way
document.addEventListener('kopon:open-player', (e) => {
  const { who, el } = e.detail || {};
  if (!who?.name || e.detail.handled) return;
  e.detail.handled = true;
  import('./player-card.js').then(({ openPlayer }) => openPlayer({ opta: '', num: '', photo: '', abbr: '', club: '', team: 'opp', pl: null, st: null, mins: null, vs: '', optaMatch: '', live: false, ...who }, el)).catch(() => {});
});

document.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-pl]');
  if (el) { e.preventDefault(); open(el); }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest?.('[data-pl]');
  if (el && el.tagName !== 'BUTTON') { e.preventDefault(); open(el); }
});
