// A player's stats wheel in a pop-up, opened from the line-ups on the live match centre:
// his Premier League season against every player in his position, and a "Compare with…" box
// to put any other Premier League player beside him. Loaded only when someone taps a player.
import { BY_POS, MEASURES, POS_NAME, POS_PLURAL, MIN_MINUTES, measure, valueOf, fmt, percentilesAgainst } from './pro-core.js';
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
  dlg.addEventListener('close', () => { document.documentElement.classList.remove('pc-open'); opener?.focus?.(); });
  return dlg;
}

function seasonTable(p, keys, pct) {
  return `<table class="players pct-table pc-table"><thead><tr><th scope="col">Measure</th><th scope="col">Percentile</th><th scope="col">Per 90</th></tr></thead><tbody>${keys.map((k) => {
    const m = measure(k), q = pct[k];
    return `<tr><th scope="row"><abbr title="${esc(m[8])}">${esc(m[2])}</abbr></th><td>${q == null ? '–' : `<span class="pc-bar" style="--w:${Math.round(q)}%"></span>${Math.round(q)}`}</td><td>${esc(fmt(k, valueOf(k, p)))}</td></tr>`;
  }).join('')}</tbody></table>`;
}

function oneView(p, who) {
  const keys = BY_POS[p.pos] || BY_POS.MID;
  const P = percentilesAgainst(D.players, p.pos, keys);
  const pct = P.of(p);
  const few = p.mins < MIN_MINUTES;
  const basics = [['Minutes', n0(p.mins)], ['Starts', n0(p.starts)], ['Goals', n0(p.g)], ['Assists', n0(p.a)], ['xG', (p.xg ?? 0).toFixed(1)], ['xA', (p.xa ?? 0).toFixed(1)]];
  return `<div class="pc-tiles">${basics.map(([l, v]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
${p.mins < 90 ? `<p class="fine">He has played only ${n0(p.mins)} Premier League minutes this season, too few for a stats wheel.</p>` : `${few ? `<p class="fine"><strong>Small sample:</strong> ${n0(p.mins)} minutes so far, so treat these with care.</p>` : ''}
<div class="pc-two"><div class="pc-wheel">${pizzaSvg(p, pct, keys, { label: `${who}: percentiles against ${P.size} Premier League ${POS_PLURAL[p.pos] || 'players'}` })}</div>
<div>${seasonTable(p, keys, pct)}<p class="fine">Percentile: the share of Premier League ${esc(POS_PLURAL[p.pos] || 'players')} (${MIN_MINUTES}+ minutes) he's better than, per 90 minutes. 90+ is elite, 50 is average.</p></div></div>`}`;
}

function compareView(a, b) {
  const keys = BY_POS[a.pos] || BY_POS.MID;
  const pa = percentilesAgainst(D.players, a.pos, keys).of(a);
  const pb = percentilesAgainst(D.players, b.pos, keys).of(b);
  const rows = MEASURES.map((m) => m[0]).filter((k) => keys.includes(k)).map((k) => {
    const m = measure(k), va = valueOf(k, a), vb = valueOf(k, b);
    const better = va == null || vb == null || Math.abs(va - vb) < 1e-9 ? 0 : (m[5] ? va > vb : va < vb) ? 1 : -1;
    return `<tr><td${better > 0 ? ' class="cmp-win"' : ''}>${esc(fmt(k, va))}</td><th scope="row"><abbr title="${esc(m[8])}">${esc(m[2])}</abbr></th><td${better < 0 ? ' class="cmp-win"' : ''}>${esc(fmt(k, vb))}</td></tr>`;
  }).join('');
  const basics = [['Minutes', a.mins, b.mins], ['Goals', a.g, b.g], ['Assists', a.a, b.a]].map(([l, x, y]) => `<tr><td>${esc(n0(x))}</td><th scope="row">${esc(l)}</th><td>${esc(n0(y))}</td></tr>`).join('');
  const diff = a.pos === b.pos ? '' : `<p class="fine">Different positions, so each is compared with his own (${esc(POS_PLURAL[a.pos])} and ${esc(POS_PLURAL[b.pos])}) on ${esc(short(a))}'s measures.</p>`;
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
  const head = (p) => `<div class="pc-head">${face({ name: who.name, photo: who.photo }, { size: 'lg', team: who.team || 'us' })}<div><p class="kicker">${esc(who.club || '')}${p ? ` · ${esc(POS_NAME[p.pos] || '')}` : ''}${who.num ? ` · #${esc(who.num)}` : ''}</p><h2 class="h2" id="pc-h">${esc(who.name)}</h2>${p ? `<p class="fine">Premier League ${esc(seasonWord())}</p>` : ''}</div></div>`;
  body.innerHTML = `${head(null)}<p class="fine">Loading his numbers…</p>`;
  document.documentElement.classList.add('pc-open');
  if (!d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
  try { await load(); } catch {
    body.innerHTML = `${head(null)}<p class="fine">His numbers couldn't be loaded just now. Try again in a moment.</p>`; return;
  }
  const p = findPlayer(D, who);
  if (!p) {
    body.innerHTML = `${head(null)}${thisMatch(who)}<p class="fine">No Premier League numbers for ${esc(who.name)} this season${who.team === 'opp' && who.pl === false ? ': his club isn\u2019t in the Premier League' : ' (he hasn\u2019t played in the league yet)'}.</p>`;
    return;
  }
  const opts = D.players.slice().sort((x, y) => y.mins - x.mins).map((x) => `<option value="${esc(label(x))}"></option>`).join('');
  body.innerHTML = `${head(p)}${thisMatch(who)}<div id="pc-view">${oneView(p, who.name)}</div>
<form class="pc-cmp" id="pc-form" autocomplete="off"><label for="pc-b">Compare ${esc(short(p))} with any Premier League player</label>
<div class="pc-row"><input id="pc-b" list="pc-list" placeholder="Start typing a name" enterkeyhint="go"><button type="submit" class="btn btn-sm">Compare</button></div><datalist id="pc-list">${opts}</datalist>
<p class="fine pc-miss" id="pc-miss" hidden></p></form>
${p.slug ? `<p class="pc-links"><a href="/stats/players/${esc(p.slug)}/">${esc(p.name)}'s full profile →</a></p>` : ''}`;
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

// his numbers in the match being played, when there are any
function thisMatch(who) {
  const st = who.st;
  if (!st) return '';
  const two = (v) => Number(v || 0).toFixed(2);
  const items = [['Minutes', who.mins ?? '–'], ['Goals', st.g ?? 0], ['Assists', st.a ?? 0], ['Shots', `${st.sh ?? 0}/${st.sot ?? 0}`], ['xG', two(st.xg)], ['Key passes', st.kp ?? 0], ['xA', two(st.xa)], ['Fouls', `${st.fc ?? 0}/${st.fs ?? 0}`]];
  if (st.sv != null) items.push(['Saves', st.sv]);
  return `<section class="pc-now" aria-label="This match"><h3 class="h3">This match${who.vs ? ` v ${esc(who.vs)}` : ''}</h3><div class="pc-tiles pc-tiles-now">${items.map(([l, v]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div><p class="fine">Shots: total/on target. Fouls: committed/won.</p></section><h3 class="h3 pc-season">This season</h3>`;
}

function seasonWord() {
  const gw = D?.gw;
  return gw ? `season so far (${gw} gameweek${gw === 1 ? '' : 's'})` : 'season so far';
}
