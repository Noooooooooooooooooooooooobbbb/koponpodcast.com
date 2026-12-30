// /stats/compare/: any two Premier League players, from /data/players.json and /data/shots.json
import { MEASURES, measure, valueOf, fmt, percentilesAgainst, fold, groupOf, keysFor, groupPlural, counterpartOf } from './pro-core.js';
import { radarSvg, halfPitchSvg } from './pro-charts.js';
import { esc } from './fans-ui.js';

const $ = (id) => document.getElementById(id);
const out = $('cmp-out'), form = $('cmp-form');
let D = null, SH = null;
const short = (p) => (p.web && !/\./.test(p.web) ? p.web : String(p.name || '').trim().split(/\s+/).pop());
const label = (p) => `${p.name} (${D.teams[p.team] || ''}, ${p.pos})`;

function findPlayer(text) {
  const t = fold(text);
  if (!t) return null;
  return D.players.find((p) => fold(label(p)) === t) || D.players.find((p) => fold(p.name) === t)
    || D.players.filter((p) => fold(`${p.name} ${p.web}`).includes(t)).sort((a, b) => b.mins - a.mins)[0] || null;
}

function draw(a, b) {
  const keys = keysFor(a);
  const pa = percentilesAgainst(D.players, groupOf(a), keys).of(a);
  const pb = percentilesAgainst(D.players, groupOf(b), keys).of(b);
  const all = [...new Set([...keysFor(a), ...keysFor(b)])];
  const ordered = MEASURES.map((m) => m[0]).filter((k) => all.includes(k));
  const rows = ordered.map((k) => {
    const m = measure(k), va = valueOf(k, a), vb = valueOf(k, b);
    const better = va == null || vb == null || Math.abs(va - vb) < 1e-9 ? 0 : (m[5] ? va > vb : va < vb) ? 1 : -1;
    return `<tr><td${better > 0 ? ' class="cmp-win"' : ''}>${esc(fmt(k, va))}</td><th scope="row"><abbr title="${esc(m[8])}">${esc(m[1])}</abbr>${m[4] ? ' <span class="muted">per 90</span>' : ''}</th><td${better < 0 ? ' class="cmp-win"' : ''}>${esc(fmt(k, vb))}</td></tr>`;
  }).join('');
  const basics = [['Minutes', a.mins, b.mins], ['Starts', a.starts, b.starts], ['Goals', a.g, b.g], ['Assists', a.a, b.a]].map(([l, x, y]) => `<tr><td>${esc(x)}</td><th scope="row">${esc(l)}</th><td>${esc(y)}</td></tr>`).join('');
  const sameish = groupOf(a) === groupOf(b) ? '' : `<p class="fine">They play in different roles, so each is compared with his own: ${esc(short(a))} with ${esc(groupPlural(a))}, ${esc(short(b))} with ${esc(groupPlural(b))}, on ${esc(short(a))}'s measures.</p>`;
  const maps = SH ? `<div class="two"><div><h3 class="h3">${esc(a.name)}</h3>${halfPitchSvg(SH.shots[a.id] || [], { cls: 'mg-us', label: `${a.name}'s shots`, info: (s) => matchInfo(s), who: () => a.name })}</div><div><h3 class="h3">${esc(b.name)}</h3>${halfPitchSvg(SH.shots[b.id] || [], { cls: 'mg-them', label: `${b.name}'s shots`, info: (s) => matchInfo(s), who: () => b.name })}</div></div>` : '<p class="fine">Loading the shot maps…</p>';
  out.innerHTML = `<section class="block first" aria-labelledby="cr-h"><h2 class="h2" id="cr-h">${esc(a.name)} v ${esc(b.name)}</h2>${sameish}
<div class="pro-two"><div>${radarSvg(keys, pa, pb, { nameA: a.name, nameB: b.name })}</div>
<div><table class="duel cmp-table"><thead><tr><th scope="col">${esc(short(a))}</th><th scope="col"><span class="visually-hidden">Measure</span></th><th scope="col">${esc(short(b))}</th></tr></thead><tbody>${basics}${rows}</tbody></table>
<p class="fine">The better number in each row is in white.${a.mins < 450 || b.mins < 450 ? ' One of them has played fewer than 450 minutes, so treat the numbers with care.' : ''}</p></div></div></section>
<section class="block" aria-labelledby="cs-h"><h2 class="h2" id="cs-h">Shot maps</h2>${maps}</section>
<p>${a.slug ? `<a href="/stats/players/${esc(a.slug)}/">${esc(a.name)}'s full profile →</a> ` : ''}${b.slug ? `<a href="/stats/players/${esc(b.slug)}/">${esc(b.name)}'s full profile →</a>` : ''}</p>`;
  try { const u = new URL(location.href); u.searchParams.set('a', a.id); u.searchParams.set('b', b.id); history.replaceState(null, '', u); } catch { /* fine */ }
}
const matchInfo = (s) => { const m = SH?.matches?.[s[7]]; return m ? `${m.h} ${m.hs}–${m.as} ${m.a}, ${m.d}` : ''; };

function update() {
  const a = findPlayer($('cmp-a').value), b = findPlayer($('cmp-b').value);
  if (!a || !b) { out.querySelector('.cmp-miss')?.remove(); out.insertAdjacentHTML('afterbegin', `<p class="fine cmp-miss">Couldn't find ${esc(!a ? $('cmp-a').value : $('cmp-b').value)}. Start typing a name and pick from the list.</p>`); return; }
  draw(a, b);
}

Promise.all([
  fetch('/data/players.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
]).then(([j]) => {
  D = { ...j, players: j.rows.map((row) => Object.fromEntries(j.keys.map((k, i) => [k, row[i]]))) };
  $('cmp-list').innerHTML = D.players.slice().sort((x, y) => y.mins - x.mins).map((p) => `<option value="${esc(label(p))}"></option>`).join('');
  let init = {};
  try { init = JSON.parse($('cmp-data').textContent); } catch { init = {}; }
  const u = new URL(location.href);
  const byId = (id) => D.players.find((p) => String(p.id) === String(id));
  const a = byId(u.searchParams.get('a')) || byId(init.a) || D.players[0];
  // with only one player chosen, start with his natural counterpart (same role, same side), not a fixed player
  const b = byId(u.searchParams.get('b')) || (u.searchParams.get('a') ? null : byId(init.b)) || counterpartOf(a, D.players) || D.players[1];
  $('cmp-a').value = label(a); $('cmp-b').value = label(b);
  form.hidden = false;
  for (const id of ['cmp-a', 'cmp-b']) { $(id).addEventListener('change', update); $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') update(); }); }
  draw(a, b);
  fetch('/data/shots.json').then((r) => (r.ok ? r.json() : null)).then((s) => { if (s) { SH = s; update(); } }).catch(() => {});
}).catch(() => { out.innerHTML = '<p class="stats-empty">The players couldn’t be loaded just now. Please try again in a minute.</p>'; });
