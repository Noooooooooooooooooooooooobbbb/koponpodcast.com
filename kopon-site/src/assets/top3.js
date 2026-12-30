// Tap a stats-wheel slice or a percentile-table row: the top three Premier League players in his group (role, or
// position) for that measure, and where he ranks. Wheels and tables opt in with data-top-group and data-top-pid.
import { measure, valueOf, fmt, MIN_MINUTES, groupOf, ROLES, POS_PLURAL, ALL_COMPS_KEYS } from './pro-core.js';

let D = null, loading = null;
const load = () => (D ? Promise.resolve(D) : (loading ||= fetch('/data/players.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => {
  D = { ...j, players: j.rows.map((row) => Object.fromEntries(j.keys.map((k, i) => [k, row[i]]))) };
  return D;
})));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (g) => (ROLES[g] || [])[1] || POS_PLURAL[g] || 'players';
const ord = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/** The top three for a measure in a group, and where a value would rank (he himself left out of the pool) */
export function topThree(players, group, k, { pid = null, v = null, side = '' } = {}) {
  const m = measure(k);
  if (!m) return null;
  const hi = m[5] !== false;
  // full backs against full backs on the same side (left backs with left backs), when we know his side
  const sided = group === 'FB' && (side === 'L' || side === 'R');
  const pool = players.filter((p) => groupOf(p) === group && p.mins >= MIN_MINUTES && (!sided || p.side === side))
    .map((p) => ({ p, v: valueOf(k, p) }))
    .filter((x) => x.v != null && Number.isFinite(x.v));
  pool.sort((x, y) => (hi ? y.v - x.v : x.v - y.v) || y.p.mins - x.p.mins);
  const top = pool.slice(0, 3);
  let rank = null;
  const others = pool.filter((x) => String(x.p.id) !== String(pid));
  if (v != null && Number.isFinite(v)) rank = { n: others.filter((x) => (hi ? x.v > v + 1e-9 : x.v < v - 1e-9)).length + 1, of: others.length + 1 };
  return { m, top, rank, size: pool.length, sided };
}

let card = null, opener = null;
function close() {
  if (!card) return;
  card.remove(); card = null;
  if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
  opener = null;
}

async function open(el) {
  const box = el.closest('[data-top-group]');
  const k = el.dataset.k;
  if (!box || !k) return;
  close();
  opener = el;
  const group = box.dataset.topGroup, pid = box.dataset.topPid || null, side = box.dataset.topSide || '';
  const v = el.dataset.v === '' || el.dataset.v == null ? null : Number(el.dataset.v);
  const host = el.closest('dialog') || document.body;
  card = document.createElement('div');
  card.className = 't3';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Top three');
  card.innerHTML = '<p class="fine">Loading…</p>';
  host.appendChild(card);
  let data;
  try { data = await load(); } catch { card.innerHTML = '<p class="fine">The players couldn’t be loaded just now.</p><button type="button" class="t3-x" aria-label="Close">×</button>'; return; }
  if (!card) return;
  const r = topThree(data.players, group, k, { pid, v, side });
  if (!r) { close(); return; }
  const team = (id) => data.teams?.[id] || '';
  const allComps = ALL_COMPS_KEYS.includes(k);
  const per = r.m[4] ? ' per 90 minutes' : '';
  const rows = r.top.map((x, i) => `<li${String(x.p.id) === String(pid) && !allComps ? ' class="t3-me"' : ''}><span class="t3-n">${i + 1}</span><button type="button" class="t3-who" data-pid="${esc(x.p.id)}" aria-label="${esc(`${x.p.name} (${team(x.p.team)}): open his stats`)}">${esc(x.p.web || x.p.name)} <small>${esc(team(x.p.team))}</small></button><b>${esc(fmt(k, x.v))}</b></li>`).join('');
  const me = r.rank ? `<p class="t3-rank">He's <b>${ord(r.rank.n)}</b> of ${r.rank.of}${allComps ? ', with his numbers in every competition' : ''}.</p>` : '';
  card.innerHTML = `<button type="button" class="t3-x" aria-label="Close">×</button>
<h3 class="t3-h">Top 3: ${esc(r.m[1])}${esc(per)}</h3>
<p class="fine">Premier League ${esc(r.sided ? (side === 'L' ? 'left backs and left wing-backs' : 'right backs and right wing-backs') : plural(group))} with ${MIN_MINUTES}+ minutes${allComps ? ' (their league numbers)' : ''}${r.m[5] === false ? '. Lower is better here' : ''}.</p>
${r.top.length ? `<ol class="t3-list">${rows}</ol>` : '<p class="fine">Nobody has enough minutes yet.</p>'}${me}`;
  card.querySelector('.t3-x').focus({ preventScroll: true });
}

/** Tap a name in the list: close the card and open that player's pop-up (stats wheel, season, Compare) */
function openFromList(id) {
  const p = D?.players.find((x) => String(x.id) === String(id));
  if (!p) return;
  const back = opener;
  opener = null;
  close();
  const club = D.teams?.[p.team] || '';
  // pitch-tap.js opens the pop-up (this file can't load player-card.js itself: that one loads this one)
  document.dispatchEvent(new CustomEvent('kopon:open-player', { detail: { who: { name: p.name, opta: p.code ?? '', club, abbr: club, team: p.team === D.lfc ? 'us' : 'opp', pl: true }, el: back } }));
}

export function initTop3() {
  if (window.__top3) return;
  window.__top3 = true;
  const target = (e) => e.target.closest?.('[data-top-group] [data-k]');
  document.addEventListener('click', (e) => {
    if (card && e.target.closest('.t3-x')) { close(); return; }
    const who = card && e.target.closest('.t3-who[data-pid]');
    if (who) { e.preventDefault(); openFromList(who.dataset.pid); return; }
    const el = target(e);
    if (el) { e.preventDefault(); open(el); return; }
    if (card && !card.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && card) { e.preventDefault(); e.stopPropagation(); close(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && target(e)) { e.preventDefault(); open(target(e)); }
  }, true);
}

if (typeof document !== 'undefined') initTop3();
