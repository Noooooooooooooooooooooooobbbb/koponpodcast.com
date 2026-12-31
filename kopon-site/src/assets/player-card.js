// A player's stats wheel in a pop-up, opened from the line-ups on the live match centre:
// his Premier League season against every player in his position, and a "Compare with…" box
// to put any other Premier League player beside him. Loaded only when someone taps a player.
import { MEASURES, MIN_MINUTES, measure, valueOf, fmt, percentilesAgainst, groupOf, keysFor, groupName, groupPlural, ageOn, longDate } from './pro-core.js';
import { initTop3 } from './top3.js';
import { pizzaSvg, radarSvg } from './pro-charts.js';
import { findPlayer, unpack, fold } from './player-find.js';
import { face, esc } from './fans-ui.js';

let D = null, loading = null;
const load = () => (D ? Promise.resolve(D) : (loading ||= fetch('/data/players.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((j) => (D = unpack(j)))));

const label = (p) => `${p.name} (${D.teams[p.team] || ''}, ${p.pos})`;
const n0 = (v) => (v == null ? '–' : Number(v).toLocaleString('en-GB'));
const short = (p) => (p.web && !/\./.test(p.web) ? p.web : String(p.name || '').trim().split(/\s+/).pop());

let dlg = null, opener = null;
function dialog() {
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.className = 'pc-dlg';
  dlg.setAttribute('aria-labelledby', 'pc-h');
  dlg.innerHTML = '<div class="pc-in"><button type="button" class="pc-x" aria-label="Close">×</button><div id="pc-body"></div></div>';
  document.body.appendChild(dlg);
  dlg.querySelector('.pc-x').addEventListener('click', () => dlg.close());
  // a tap outside the card closes it
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  // back to the player it was opened from, unless focus has already moved on (the browser usually
  // puts it back itself, and a late second move would pull it away from wherever the user went next)
  dlg.addEventListener('close', () => {
    document.documentElement.classList.remove('pc-open');
    const at = document.activeElement;
    if (!at || at === document.body || dlg.contains(at)) opener?.focus?.({ preventScroll: true });
  });
  return dlg;
}

function seasonTable(p, keys, pct) {
  return `<table class="players pct-table pc-table" data-top-group="${esc(groupOf(p))}" data-top-pid="${esc(p.id)}" data-top-side="${esc(p.side || '')}"><thead><tr><th scope="col">Measure</th><th scope="col">Percentile</th><th scope="col">Per 90</th></tr></thead><tbody>${keys.map((k) => {
    const m = measure(k), q = pct[k];
    return `<tr class="t3-row" tabindex="0" data-k="${k}" data-v="${valueOf(k, p) ?? ''}"><th scope="row"><abbr title="${esc(m[8])}">${esc(m[2])}</abbr></th><td>${q == null ? '–' : `<span class="pc-bar" style="--w:${Math.round(q)}%"></span>${Math.round(q)}`}</td><td>${esc(fmt(k, valueOf(k, p)))}</td></tr>`;
  }).join('')}</tbody></table>`;
}

function oneView(p, who) {
  const keys = keysFor(p);
  const P = percentilesAgainst(D.players, groupOf(p), keys);
  const pct = P.of(p);
  const few = p.mins < MIN_MINUTES;
  const basics = [['Minutes', n0(p.mins)], ['Starts', n0(p.starts)], ['Goals', n0(p.g)], ['Assists', n0(p.a)], ['xG', (p.xg ?? 0).toFixed(1)], ['xA', (p.xa ?? 0).toFixed(1)]];
  return `<div class="pc-tiles">${basics.map(([l, v]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
${p.mins < 90 ? `<p class="fine">He has played only ${n0(p.mins)} Premier League minutes this season, too few for a stats wheel.</p>` : `${few ? `<p class="fine"><strong>Small sample:</strong> ${n0(p.mins)} minutes so far, so treat these with care.</p>` : ''}
<div class="pc-two"><div class="pc-wheel">${pizzaSvg(p, pct, keys, { label: `${who}: percentiles against ${P.size} Premier League ${groupPlural(p)}`, top: { group: groupOf(p), pid: p.id, side: p.side } })}</div>
<div>${seasonTable(p, keys, pct)}<p class="fine">Percentile: the share of Premier League ${esc(groupPlural(p))} (${MIN_MINUTES}+ minutes) he's better than, per 90 minutes. 90+ is elite, 50 is average.</p></div></div>`}`;
}

function compareView(a, b) {
  const keys = keysFor(a);
  const pa = percentilesAgainst(D.players, groupOf(a), keys).of(a);
  const pb = percentilesAgainst(D.players, groupOf(b), keys).of(b);
  const rows = MEASURES.map((m) => m[0]).filter((k) => keys.includes(k)).map((k) => {
    const m = measure(k), va = valueOf(k, a), vb = valueOf(k, b);
    const better = va == null || vb == null || Math.abs(va - vb) < 1e-9 ? 0 : (m[5] ? va > vb : va < vb) ? 1 : -1;
    return `<tr><td${better > 0 ? ' class="cmp-win"' : ''}>${esc(fmt(k, va))}</td><th scope="row"><abbr title="${esc(m[8])}">${esc(m[2])}</abbr></th><td${better < 0 ? ' class="cmp-win"' : ''}>${esc(fmt(k, vb))}</td></tr>`;
  }).join('');
  const basics = [['Minutes', a.mins, b.mins], ['Goals', a.g, b.g], ['Assists', a.a, b.a]].map(([l, x, y]) => `<tr><td>${esc(n0(x))}</td><th scope="row">${esc(l)}</th><td>${esc(n0(y))}</td></tr>`).join('');
  const diff = groupOf(a) === groupOf(b) ? '' : `<p class="fine">Different roles, so each is compared with his own: ${esc(short(a))} with ${esc(groupPlural(a))}, ${esc(short(b))} with ${esc(groupPlural(b))}, on ${esc(short(a))}'s measures.</p>`;
  return `<h3 class="h3 pc-vs">${esc(a.name)} v ${esc(b.name)}</h3>${diff}
<div class="pc-two"><div class="pc-wheel">${radarSvg(keys, pa, pb, { nameA: a.name, nameB: b.name })}</div>
<div><table class="duel cmp-table pc-table"><thead><tr><th scope="col">${esc(short(a))}</th><th scope="col"><span class="visually-hidden">Measure</span></th><th scope="col">${esc(short(b))}</th></tr></thead><tbody><tr class="pc-sep"><th colspan="3" scope="colgroup">This season</th></tr>${basics}<tr class="pc-sep"><th colspan="3" scope="colgroup">Per 90 minutes</th></tr>${rows}</tbody></table>
<p class="fine">The better number in each row is in white.${a.mins < MIN_MINUTES || b.mins < MIN_MINUTES ? ' One of them has played fewer than 450 minutes, so treat this with care.' : ''}</p></div></div>
<p class="pc-links"><a href="/stats/compare/?a=${esc(a.id)}&amp;b=${esc(b.id)}">Shot maps and more on the compare page →</a></p>`;
}

/**
 * Open the pop-up for a line-up player: { name, opta, abbr (his club's three letters), club, photo, team ('us' or 'opp') }.
 * `el` is what was tapped, to give focus back when it closes.
 */
export async function openPlayer(who, el = null) {
  opener = el;
  const d = dialog(), body = d.querySelector('#pc-body');
  const head = (p) => `<div class="pc-head">${face({ name: who.name, photo: who.photo }, { size: 'lg', team: who.team || 'us' })}<div><p class="kicker">${esc(who.club || '')}${p ? ` · ${esc(groupName(p))}` : ''}${who.num ? ` · #${esc(who.num)}` : ''}${p?.dob && ageOn(p.dob) ? ` · <abbr title="${esc(`Born ${longDate(p.dob)}`)}">age ${ageOn(p.dob)}</abbr>` : ''}</p><h2 class="h2" id="pc-h">${esc(who.name)}</h2>${p ? `<p class="fine">Premier League ${esc(seasonWord())}</p>` : ''}</div></div>`;
  body.innerHTML = `${head(null)}<p class="fine">Loading his numbers…</p>`;
  document.documentElement.classList.add('pc-open');
  if (!d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
  try { await load(); } catch {
    body.innerHTML = `${head(null)}<p class="fine">His numbers couldn't be loaded just now. Try again in a moment.</p>`; return;
  }
  const p = findPlayer(D, who);
  if (!p) {
    body.innerHTML = `${head(null)}${thisMatch(who)}<p class="fine">No Premier League numbers for ${esc(who.name)} this season${who.team === 'opp' && who.pl === false ? ': his club isn\u2019t in the Premier League' : ' (he hasn\u2019t played in the league yet)'}.</p>`;
    fillMatch(who, body);
    return;
  }
  const opts = D.players.slice().sort((x, y) => y.mins - x.mins).map((x) => `<option value="${esc(label(x))}"></option>`).join('');
  body.innerHTML = `${head(p)}${thisMatch(who)}<div id="pc-view">${oneView(p, who.name)}</div>
<form class="pc-cmp" id="pc-form" autocomplete="off"><label for="pc-b">Compare ${esc(short(p))} with any Premier League player</label>
<div class="pc-row"><input id="pc-b" list="pc-list" placeholder="Start typing a name" enterkeyhint="go"><button type="submit" class="btn btn-sm">Compare</button></div><datalist id="pc-list">${opts}</datalist>
<p class="fine pc-miss" id="pc-miss" hidden></p></form>
${p.slug ? `<p class="pc-links"><a href="/stats/players/${esc(p.slug)}/">${esc(p.name)}'s full profile →</a></p>` : ''}`;
  fillMatch(who, body);
  const form = body.querySelector('#pc-form'), input = body.querySelector('#pc-b'), miss = body.querySelector('#pc-miss');
  const pick = (text) => {
    const t = fold(text);
    if (!t) return null;
    return D.players.find((x) => fold(label(x)) === t) || D.players.find((x) => fold(x.name) === t)
      || D.players.filter((x) => fold(`${x.name} ${x.web}`).includes(t)).sort((x, y) => y.mins - x.mins)[0] || null;
  };
  const go = () => {
    const b = pick(input.value);
    if (!b) { miss.hidden = false; miss.textContent = `Couldn't find "${input.value}". Start typing a name and pick from the list.`; return; }
    miss.hidden = true;
    if (b.id === p.id) { body.querySelector('#pc-view').innerHTML = oneView(p, who.name); return; }
    body.querySelector('#pc-view').innerHTML = compareView(p, b) + `<p><button type="button" class="btn btn-sm" id="pc-back">Back to ${esc(short(p))} alone</button></p>`;
    body.querySelector('#pc-back').addEventListener('click', () => { body.querySelector('#pc-view').innerHTML = oneView(p, who.name); input.value = ''; });
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
  // picking from the list compares straight away
  input.addEventListener('change', () => { if (pick(input.value) && D.players.some((x) => label(x) === input.value)) go(); });
}

// his numbers in the match being played: the Premier League's full set (Opta's) when we have his
// code, grouped into attack, passing, defending and running with the ball; otherwise ESPN's basics
const ICONS = { attack: '⚽', passing: '🎯', defence: '🛡️', running: '🏃', keeping: '🧤' };
function basicTiles(who) {
  const st = who.st || {};
  const two = (v) => Number(v || 0).toFixed(2);
  const items = [['Minutes', who.mins ?? '–'], ['Goals', st.g ?? 0], ['Assists', st.a ?? 0], ['Shots', `${st.sh ?? 0}/${st.sot ?? 0}`], ['xG', two(st.xg)], ['Key passes', st.kp ?? 0], ['xA', two(st.xa)], ['Fouls', `${st.fc ?? 0}/${st.fs ?? 0}`]];
  if (st.sv != null) items.push(['Saves', st.sv]);
  return `<div class="pc-tiles pc-tiles-now">${items.map(([l, v]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div><p class="fine">Shots: total/on target. Fouls: committed/won.</p>`;
}
function fullStats(who, S) {
  const xg = who.st?.xg;
  const groups = S.groups.map((g) => {
    const items = g.key === 'attack' && xg != null ? [g.items[0], g.items[1], { label: 'Expected goals (xG)', v: xg, dp: 2, hint: "Kop On's own measure of how good his chances were" }, ...g.items.slice(2)] : g.items;
    return `<section class="ms-grp ms-grp-${esc(g.key)}" aria-label="${esc(g.title)}"><h4 class="ms-gh"><span aria-hidden="true">${ICONS[g.key] || ''}</span> ${esc(g.title)}</h4><div class="ms-grid">${items.map((x) => {
      const v = x.dp ? Number(x.v).toFixed(x.dp) : String(x.v);
      return `<div class="ms-t" title="${esc(x.hint || '')}"><b>${esc(v)}${x.of != null ? `<small>/${esc(x.of)}</small>` : ''}</b><span>${esc(x.label)}</span>${x.pct != null && x.of ? `<span class="ms-pr"><i class="ms-pc" style="--w:${x.pct}%"></i><em>${x.pct}%</em></span>` : ''}</div>`;
    }).join('')}</div></section>`;
  }).join('');
  return `<p class="fine ms-mins">${S.mins != null ? `${esc(S.mins)} minutes played` : ''}${who.live ? ' · updates as the match goes on' : ''}</p>${groups}
<p class="fine">From the Premier League's match data (Opta), except xG. Running data (distance covered, sprints) isn't published, so "running" here is running with the ball. Hover or long-press a number to see what it means.</p>`;
}
function thisMatch(who) {
  if (!who.st && !(who.optaMatch && who.opta)) return '';
  const body = who.optaMatch && who.opta ? '<div id="pc-match"><p class="fine">Loading his match numbers…</p></div>' : basicTiles(who);
  return `<section class="pc-now" aria-label="This match"><h3 class="h3">This match${who.vs ? ` v ${esc(who.vs)}` : ''}</h3>${body}</section><h3 class="h3 pc-season">This season</h3>`;
}
async function fillMatch(who, body) {
  const box = body.querySelector('#pc-match');
  if (!box) return;
  try {
    const r = await fetch(`/api/player-match?m=${encodeURIComponent(who.optaMatch)}&p=${encodeURIComponent(who.opta)}`, { headers: { Accept: 'application/json' } });
    const S = r.ok ? await r.json() : null;
    if (!body.isConnected || body.querySelector('#pc-match') !== box) return;
    box.innerHTML = S?.groups?.length ? fullStats(who, S) : (who.st ? basicTiles(who) : '<p class="fine">No match numbers for him yet.</p>');
  } catch {
    if (body.querySelector('#pc-match') === box) box.innerHTML = who.st ? basicTiles(who) : '<p class="fine">His match numbers can’t be loaded just now.</p>';
  }
}

function seasonWord() {
  const gw = D?.gw;
  return gw ? `season so far (${gw} gameweek${gw === 1 ? '' : 's'})` : 'season so far';
}

initTop3();
