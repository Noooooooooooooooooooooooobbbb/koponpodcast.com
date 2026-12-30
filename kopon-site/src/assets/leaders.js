// /stats/players/: every Premier League player, filtered and sorted in the browser (from /data/players.json)
import { measure, valueOf, fmt, MIN_MINUTES, fold } from './pro-core.js';
import { esc } from './fans-ui.js';

const VIEWS = {
  att: ['g', 'xg', 'sh', 'xgsh', 'thr'],
  cre: ['a', 'xa', 'kp', 'cre'],
  def: ['tk', 'rec', 'cbi', 'dc', 'xgc'],
  gk: ['sv', 'svp', 'gp', 'cs', 'xgc'],
};
const DEFAULT_SORT = { att: 'xg', cre: 'xa', def: 'dc', gk: 'gp' };
const $ = (id) => document.getElementById(id);
const tools = $('lb-tools'), wrap = $('lb-wrap'), count = $('lb-count');

let D = null, sortKey = 'xg', sortDir = -1, shown = 50;
const state = () => ({ view: $('lb-view').value, pos: $('lb-pos').value, club: $('lb-club').value, per90: $('lb-mode').value === 'p90', min: +$('lb-min').value, q: fold($('lb-q').value) });

function render() {
  const S = state(), keys = VIEWS[S.view];
  if (!keys.includes(sortKey) && !['mins', 'name', 'pos'].includes(sortKey)) sortKey = DEFAULT_SORT[S.view];
  const POS_ORDER = { GK: 1, DEF: 2, MID: 3, FWD: 4 };
  const val = (p, k) => (k === 'mins' ? p.mins : k === 'name' ? p.name : k === 'pos' ? POS_ORDER[p.pos] || 9 : valueOf(k, p, { per90: S.per90 }));
  let list = D.players.filter((p) => (!S.pos || p.pos === S.pos) && (!S.club || String(p.team) === S.club) && p.mins >= S.min && (!S.q || fold(`${p.name} ${p.web}`).includes(S.q)));
  if (S.view === 'gk' && !S.pos) list = list.filter((p) => p.pos === 'GK');
  list.sort((a, b) => {
    const x = val(a, sortKey), y = val(b, sortKey);
    if (sortKey === 'name') return sortDir * String(x).localeCompare(String(y));
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    return sortDir * (x - y) || b.mins - a.mins;
  });
  const total = list.length;
  const rows = list.slice(0, shown);
  const th = (k, label, title) => `<th scope="col"${k === 'name' ? ' class="c-player"' : ''} aria-sort="${sortKey === k ? (sortDir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" class="sort" data-sort="${k}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button></th>`;
  wrap.innerHTML = `<table class="players lb-table" id="lb-table"><thead><tr><th scope="col">#</th>${th('name', 'Player')}<th scope="col">Club</th>${th('pos', 'Pos', 'Position: goalkeepers, defenders, midfielders, forwards')}${th('mins', 'Min')}${keys.map((k) => th(k, measure(k)[2], measure(k)[8])).join('')}</tr></thead><tbody>${rows.map((p, i) => `<tr${p.team === D.lfc ? ' class="lb-us"' : ''}><td>${i + 1}</td><th scope="row" class="c-player">${p.slug ? `<a href="/stats/players/${esc(p.slug)}/#wheel">${esc(p.name)}</a>` : `<button type="button" class="pl-link" data-pl="${esc(JSON.stringify({ name: p.name, opta: p.code ?? '', club: D.teams[p.team] || '', abbr: D.teams[p.team] || '', team: 'opp' }))}">${esc(p.name)}</button>`}</th><td>${esc(D.teams[p.team] || '')}</td><td>${esc(p.pos)}</td><td>${p.mins}</td>${keys.map((k) => `<td>${esc(fmt(k, valueOf(k, p, { per90: S.per90 })))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${5 + keys.length}">No players match.</td></tr>`}</tbody></table>${total > shown ? `<p><button type="button" class="btn btn-ghost" id="lb-more">Show more (${total - shown} left)</button></p>` : ''}`;
  count.textContent = `${total} player${total === 1 ? '' : 's'}${S.per90 ? ', per 90 minutes' : ', season totals'}. Sorted by ${{ name: 'name', mins: 'minutes', pos: 'position' }[sortKey] || measure(sortKey)[1]}.`;
  // keep the view in the address, so it can be shared
  try { const u = new URL(location.href); for (const [k, v] of Object.entries({ view: S.view, pos: S.pos, club: S.club, mode: S.per90 ? '' : 'tot', min: S.min === MIN_MINUTES ? '' : S.min, sort: sortKey === DEFAULT_SORT[S.view] ? '' : sortKey })) { if (v === '' || v == null) u.searchParams.delete(k); else u.searchParams.set(k, v); } history.replaceState(null, '', u); } catch { /* fine */ }
}

wrap.addEventListener('click', (e) => {
  const b = e.target.closest('button.sort');
  if (b) { const k = b.dataset.sort; if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = ['name', 'pos'].includes(k) || (measure(k) && !measure(k)[5]) ? 1 : -1; } render(); wrap.querySelector(`button.sort[data-sort="${k}"]`)?.focus(); return; }
  if (e.target.id === 'lb-more') { shown += 100; render(); }
});

fetch('/data/players.json', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((j) => {
  D = { ...j, players: j.rows.map((row) => Object.fromEntries(j.keys.map((k, i) => [k, row[i]]))) };
  // start from the address (a shared link), if it says how
  const u = new URL(location.href);
  const set = (id, v) => { if (v != null && [...$(id).options].some((o) => o.value === v)) $(id).value = v; };
  set('lb-view', u.searchParams.get('view')); set('lb-pos', u.searchParams.get('pos')); set('lb-club', u.searchParams.get('club'));
  if (u.searchParams.get('mode') === 'tot') $('lb-mode').value = 'tot';
  set('lb-min', u.searchParams.get('min'));
  sortKey = u.searchParams.get('sort') || DEFAULT_SORT[$('lb-view').value];
  sortDir = measure(sortKey) && !measure(sortKey)[5] ? 1 : -1;
  tools.hidden = false;
  for (const id of ['lb-view', 'lb-pos', 'lb-club', 'lb-mode', 'lb-min']) $(id).addEventListener('change', () => { if (id === 'lb-view') { sortKey = DEFAULT_SORT[$('lb-view').value]; sortDir = measure(sortKey)[5] ? -1 : 1; } shown = 50; render(); });
  let t; $('lb-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { shown = 50; render(); }, 150); });
  render();
}).catch(() => { count.textContent += ' (The full list couldn’t be loaded just now.)'; });
