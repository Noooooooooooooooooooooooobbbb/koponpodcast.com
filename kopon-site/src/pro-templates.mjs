// The deep stats pages:
//   /stats/players/          every Premier League player, sortable, plus the Liverpool squad
//   /stats/players/<name>/   a Liverpool player: percentiles, shot map, match by match
//   /stats/team/             Liverpool's season: xG, shots for and against, goals by time, expected table
//   /stats/compare/          any two Premier League players side by side
// Opta numbers come from Fantasy Premier League; shots, key passes and shot maps from ESPN's commentary.
import { esc, jsonForScript } from '../lib/text.mjs';
import { layout } from './templates.mjs';
import { face } from './assets/fans-ui.js';
import { photoFinder } from './match-templates.mjs';
import { MEASURES, BY_POS, POS_NAME, POS_PLURAL, MIN_MINUTES, measure, valueOf, fmt, pctWords } from './assets/pro-core.js';
import { pizzaSvg, halfPitchSvg, matchBarsSvg, trendSvg, timeBarsSvg } from './assets/pro-charts.js';
import { showValue } from '../lib/stats/teams.mjs';

export const profilePath = (p) => `/stats/players/${p.slug}/`;
// "Wirtz", "Alisson" (FPL's short names like "A.Becker" become the surname)
let KNOWN = {};
export const setKnownAs = (m) => { KNOWN = Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k.toLowerCase(), v])); };
export const shortOf = (p) => KNOWN[String(p.name || '').toLowerCase()] || (p.web && !/\./.test(p.web) ? p.web : String(p.name || '').trim().split(/\s+/).pop());
const lowerFirst = (s) => (/^[A-Z][A-Z]/.test(s) || /^x[A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const POSN = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };
const n0 = (v) => (v == null ? '–' : String(Math.round(v)));
const n2 = (v) => (v == null || !Number.isFinite(+v) ? '–' : (+v).toFixed(2));
const signed = (v, d = 2) => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`);
const UK = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o });
const day = (d) => { const t = new Date(d); return Number.isFinite(t.getTime()) ? UK({ day: 'numeric', month: 'short' }).format(t) : ''; };

/** The tabs across the top of every deep stats page */
export function proNav(active) {
  const tabs = [['/stats/', 'Overview'], ['/stats/team/', 'Team'], ['/stats/players/', 'Players'], ['/stats/compare/', 'Compare']];
  return `<nav class="pro-nav" aria-label="Stats sections">${tabs.map(([h, t]) => `<a href="${h}"${h === active ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
}

const credit = (P) => `<p class="sources-note">Premier League only. Goals, xG, xA, tackles, recoveries, clearances, saves, creativity and threat are Opta's numbers, from the Premier League's official Fantasy Premier League data (up to gameweek ${esc(P.gw)}). Shots, key passes and shot maps are worked out by Kop On from ESPN's match commentary. Percentiles compare each player with every Premier League player in the same position who has played at least ${MIN_MINUTES} minutes.</p>`;

function pctBar(k, q) {
  if (q == null) return '–';
  const g = measure(k)[6];
  return `<span class="pct-bar" aria-hidden="true"><span class="pz-${g}" style="width:${Math.max(3, q)}%"></span></span>${q}`;
}

// ---- a Liverpool player --------------------------------------------------------------------------------------------
export function profilePage(ctx, p) {
  setKnownAs(ctx.config?.stats?.knownAs);
  const P = ctx.stats.pro;
  const keys = BY_POS[p.pos] || BY_POS.MID;
  const photo = photoFinder(ctx)(p.name);
  const sq = (ctx.stats?.fans?.squad || []).find((s) => s.name === p.name);
  const pool = P.pool?.[p.pos] || 0;
  const label = `Premier League ${POS_PLURAL[p.pos] || 'players'}`;
  const gk = p.pos === 'GK';
  const tiles = gk
    ? [[p.starts, 'Starts', `${n0(p.mins)} minutes`], [p.cs, 'Clean sheets', ''], [p.sv, 'Saves', `${fmt('svp', valueOf('svp', p))} of shots on target`], [signed(p.xgc - p.gc), 'Goals prevented', `${n2(p.xgc)} xG against, ${p.gc} conceded`]]
    : [[p.starts, 'Starts', `${n0(p.mins)} minutes`], [p.g, 'Goals', `${n2(p.xg)} xG`], [p.a, 'Assists', `${n2(p.xa)} xA`], [p.sh, 'Shots', `${p.sot} on target`], [p.kp, 'Key passes', 'passes that led to a shot'], [p.tk + p.cbi + p.rec, 'Ball-winning', `${p.tk} tackles, ${p.rec} recoveries`]];
  const small = p.mins < MIN_MINUTES;
  const tot = (k) => { const v = valueOf(k, p, { per90: false }); return v == null ? '–' : Number.isInteger(v) ? String(v) : fmt(k, v); };
  const rows = keys.map((k) => { const m = measure(k); return `<tr><th scope="row"><abbr title="${esc(m[8])}"><span class="lbl-l">${esc(m[1])}</span><span class="lbl-s">${esc(m[2])}</span></abbr></th><td class="pct-cell">${pctBar(k, p.pct?.[k])}</td><td>${esc(fmt(k, valueOf(k, p)))}</td><td>${m[4] ? esc(tot(k)) : '–'}</td></tr>`; }).join('');
  const best = keys.filter((k) => (p.pct?.[k] ?? -1) >= 80).sort((a, b) => p.pct[b] - p.pct[a]).slice(0, 3);
  const said = best.length ? `${esc(shortOf(p))} is in the top ${100 - Math.min(...best.map((k) => p.pct[k])) || 1}% of ${esc(label)} for ${best.map((k) => esc(lowerFirst(measure(k)[1]))).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : '';

  // shots
  const shots = P.shots?.[p.id] || [];
  const mi = P.matchInfo || {};
  const shotInfo = (s) => { const m = mi[s[7]]; return m ? `${m.h} ${m.hs}–${m.as} ${m.a}, ${m.d}` : ''; };
  const sxg = shots.reduce((a, s) => a + s[2], 0);
  const shotList = [
    ['Shots', shots.length], ['On target', p.sot], ['From inside the box', shots.length ? `${Math.round((p.box / shots.length) * 100)}%` : '–'], ['Headers', p.head],
    ['Big chances (0.3 xG+)', p.bc], ['Average chance (xG per shot)', fmt('xgsh', valueOf('xgsh', p))],
    ['Goals minus xG (Opta)', signed(p.g - p.xg)],
  ];

  // match by match (Premier League)
  const teams = new Map((P.teams || []).map((t) => [t.id, t.short]));
  const log = (P.logs?.[p.id] || []).slice().sort((a, b) => String(a.ko).localeCompare(String(b.ko)));
  const games = log.map((g) => ({ ...g, opp: teams.get(g.opp) || '?', label: `${g.home ? 'v' : 'at'} ${teams.get(g.opp) || '?'} (GW${g.gw})` }));
  const logRows = games.slice().reverse().map((g) => {
    const gf = g.home ? g.hs : g.as, ga = g.home ? g.as : g.hs, r = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
    return `<tr${g.m ? '' : ' class="mp-sub"'}><th scope="row">GW${esc(g.gw)} ${esc(day(g.ko))}</th><td>${g.home ? 'v' : 'at'} ${esc(g.opp)}</td><td><span class="res res-${r.toLowerCase()}">${r}</span> ${esc(gf)}–${esc(ga)}</td><td>${g.m ? esc(g.m) : 'Did not play'}</td>${gk ? `<td>${g.sv}</td><td>${n2(g.xgc)}</td>` : `<td>${g.g}</td><td>${g.a}</td><td>${n2(g.xg)}</td><td>${n2(g.xa)}</td><td>${g.tk}</td><td>${g.rec}</td><td>${g.cbi}</td>`}<td>${g.bps}</td></tr>`;
  }).join('');

  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / <a href="/stats/players/">Players</a> / ${esc(p.name)}</p>
${proNav('')}
<div class="pro-head">${face({ name: p.name, photo }, { size: 'xl' })}<div>
<p class="kicker">Liverpool · ${esc(POSN[p.pos] || '')}${sq?.num || p.num ? ` · #${esc(sq?.num || p.num)}` : ''}</p>
<h1 class="page-title">${esc(p.name)}</h1>
<p class="lede">His Premier League season in numbers${said ? `. ${said}` : '.'}</p></div></div>
<div class="pro-tiles">${tiles.map(([v, l, s]) => `<div class="pro-tile"><b>${esc(v)}</b><span>${esc(l)}</span>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</div>
</div>
<div class="wrap preview">
<section class="block first" aria-labelledby="pz-h"><h2 class="h2" id="pz-h">Compared with every Premier League ${esc(POS_NAME[p.pos] || 'player')}</h2>
${p.mins < 180 ? `<p class="fine">He hasn't played enough Premier League minutes yet (${n0(p.mins)}) to compare fairly.</p>` : `${small ? `<p class="fine"><strong>Small sample:</strong> ${n0(p.mins)} minutes so far, so treat these with care.</p>` : ''}
<div class="pro-two"><div>${pizzaSvg(p, p.pct || {}, keys, { label: `${pool} ${label}` })}</div>
<div><div class="table-wrap" data-allow-scroll><table class="players pct-table"><thead><tr><th scope="col">Measure</th><th scope="col">Percentile</th><th scope="col">Per 90</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine">Percentile: the share of ${pool} Premier League ${esc(POS_PLURAL[p.pos] || 'players')} (${MIN_MINUTES}+ minutes) he's better than. 90+ is elite, 50 is average. Hover over a measure to see what it means.</p></div></div>`}
<p><a href="/stats/compare/?a=${esc(p.id)}">Compare ${esc(shortOf(p))} with any Premier League player →</a></p></section>
${shots.length ? `<section class="block" aria-labelledby="sm-h"><h2 class="h2" id="sm-h">Shot map</h2>
<div class="pro-two"><div>${halfPitchSvg(shots, { cls: 'mg-us', label: `${p.name}'s Premier League shots`, info: shotInfo })}</div>
<div><table class="duel kv"><tbody>${shotList.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
<p class="fine">Every Premier League shot this season. Chance quality for each shot is Kop On's estimate (total ${n2(sxg)}); the season xG in the tiles above is Opta's.</p></div></div></section>` : ''}
${games.length ? `<section class="block" aria-labelledby="mm-h"><h2 class="h2" id="mm-h">Match by match</h2>
${gk ? '' : matchBarsSvg(games, { name: p.name })}
<details class="mg-table"${gk ? ' open' : ''}><summary>Every Premier League match</summary><div class="table-wrap" data-allow-scroll><table class="players mp-table"><thead><tr><th scope="col" class="c-player">Gameweek</th><th scope="col">Opponent</th><th scope="col">Result</th><th scope="col">Min</th>${gk ? '<th scope="col">Saves</th><th scope="col"><abbr title="xG of the chances against him">xGA</abbr></th>' : '<th scope="col">G</th><th scope="col">A</th><th scope="col">xG</th><th scope="col">xA</th><th scope="col"><abbr title="Tackles">Tk</abbr></th><th scope="col"><abbr title="Recoveries">Rec</abbr></th><th scope="col"><abbr title="Clearances, blocks and interceptions">CBI</abbr></th>'}<th scope="col"><abbr title="The Premier League's bonus points system score: an all-round performance score">BPS</abbr></th></tr></thead><tbody>${logRows}</tbody></table></div></details></section>` : ''}
<p class="fine">For every competition (Champions League and cups too), see the <a href="/stats/#players-h">player table on the Stats page</a>.</p>
${credit(P)}
</div>`;
  const desc = `${p.name}'s Premier League stats: ${p.g} goals (${n2(p.xg)} xG), ${p.a} assists (${n2(p.xa)} xA), percentiles against every Premier League ${POS_NAME[p.pos] || 'player'}, shot map and match-by-match numbers.`;
  const ld = { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name: p.name, affiliation: { '@type': 'SportsTeam', name: 'Liverpool FC' } } };
  return layout(ctx, { path: profilePath(p), active: '/stats/', title: `${p.name} stats`, crumbTitle: p.name, description: desc, stats: true, jsonLd: [ld] }, content);
}

// ---- every Premier League player -------------------------------------------------------------------------------------
export const VIEWS = {
  att: ['Attacking', ['g', 'xg', 'sh', 'xgsh', 'thr']],
  cre: ['Creating', ['a', 'xa', 'kp', 'cre']],
  def: ['Defending', ['tk', 'rec', 'cbi', 'dc', 'xgc']],
  gk: ['Goalkeeping', ['sv', 'svp', 'gp', 'cs', 'xgc']],
};
/** The slim list of players the leaderboards and compare page load (/data/players.json) */
export function playersJson(P) {
  const teams = Object.fromEntries((P.teams || []).map((t) => [t.id, t.short]));
  return JSON.stringify({
    gw: P.gw, lfc: P.lfcTeam, teams,
    keys: ['id', 'name', 'web', 'team', 'pos', 'mins', 'starts', 'g', 'xg', 'sh', 'sot', 'a', 'xa', 'kp', 'cre', 'thr', 'tk', 'rec', 'cbi', 'dc', 'xgc', 'gc', 'cs', 'sv', 'bc', 'box', 'slug', 'code'],
    rows: P.players.map((p) => [p.id, p.name, p.web, p.team, p.pos, p.mins, p.starts, p.g, p.xg, p.sh, p.sot, p.a, p.xa, p.kp, p.cre, p.thr, p.tk, p.rec, p.cbi, p.dc, p.xgc, p.gc, p.cs, p.sv, p.bc, p.box, p.slug || '', p.code ?? null]),
  });
}
export const shotsJson = (P) => JSON.stringify({ shots: P.shots || {}, matches: P.matchInfo || {} });

function leaderTable(P, view, rows, { per90 = true } = {}) {
  const [, keys] = VIEWS[view];
  const teams = new Map((P.teams || []).map((t) => [t.id, t.short]));
  return `<table class="players lb-table" id="lb-table"><thead><tr><th scope="col">#</th><th scope="col" class="c-player">Player</th><th scope="col">Club</th><th scope="col">Pos</th><th scope="col">Min</th>${keys.map((k) => `<th scope="col"><abbr title="${esc(measure(k)[8])}">${esc(measure(k)[2])}</abbr></th>`).join('')}</tr></thead><tbody>${rows.map((p, i) => `<tr${p.team === P.lfcTeam ? ' class="lb-us"' : ''}><td>${i + 1}</td><th scope="row" class="c-player">${p.slug ? `<a href="${profilePath(p)}">${esc(p.name)}</a>` : esc(p.name)}</th><td>${esc(teams.get(p.team) || '')}</td><td>${esc(p.pos)}</td><td>${n0(p.mins)}</td>${keys.map((k) => `<td>${esc(fmt(k, valueOf(k, p, { per90 })))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function playersPage(ctx) {
  const P = ctx.stats.pro;
  const ours = P.players.filter((p) => p.team === P.lfcTeam && p.slug).sort((a, b) => b.mins - a.mins);
  const photo = photoFinder(ctx);
  const top = P.players.filter((p) => p.mins >= MIN_MINUTES).sort((a, b) => valueOf('xg', b) - valueOf('xg', a)).slice(0, 25);
  const clubs = (P.teams || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Players</p>
${proNav('/stats/players/')}
<h1 class="page-title">Player stats</h1>
<p class="lede">Every Premier League player this season: Opta's xG, xA, tackles and more, plus shots and key passes from every match. Pick a Liverpool player for his full profile.</p>
</div>
<div class="wrap">
<section class="block first" aria-labelledby="sq-h"><h2 class="h2" id="sq-h">Liverpool players</h2>
<div class="pro-squad">${ours.map((p) => `<a href="${profilePath(p)}">${face({ name: p.name, photo: photo(p.name) }, { size: 'md' })}<span><b>${esc(p.name)}</b><small>${esc(POSN[p.pos] || '')} · ${n0(p.mins)} min · ${p.g} G, ${p.a} A</small></span></a>`).join('')}</div></section>
<section class="block" aria-labelledby="lb-h"><h2 class="h2" id="lb-h">Premier League leaderboards</h2>
<div class="lb-tools" id="lb-tools" hidden>
<label>Show <select id="lb-view">${Object.entries(VIEWS).map(([k, [t]]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label>
<label>Position <select id="lb-pos"><option value="">All</option>${Object.entries(POSN).map(([k, v]) => `<option value="${k}">${esc(v)}s</option>`).join('')}</select></label>
<label>Club <select id="lb-club"><option value="">All clubs</option>${clubs.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
<label>Numbers <select id="lb-mode"><option value="p90">Per 90 minutes</option><option value="tot">Season totals</option></select></label>
<label>Minutes played <select id="lb-min"><option value="0">Any</option><option value="270">270+</option><option value="${MIN_MINUTES}" selected>${MIN_MINUTES}+</option><option value="900">900+</option></select></label>
<label>Find a player <input id="lb-q" type="search" placeholder="Name" autocomplete="off"></label>
</div>
<p class="lb-count" id="lb-count" aria-live="polite">The top 25 for xG per 90 minutes (${MIN_MINUTES}+ minutes). Click a column heading to sort.</p>
<div class="table-wrap" data-allow-scroll id="lb-wrap">${leaderTable(P, 'att', top)}</div>
</section>
${credit(P)}
</div>`;
  return layout(ctx, { path: '/stats/players/', active: '/stats/', title: 'Premier League player stats', description: "Every Premier League player's season: xG, xA, shots, key passes, tackles, recoveries and more, per 90 minutes or in total, with Liverpool players' full profiles.", stats: true, pro: 'leaders.js' }, content);
}

// ---- Liverpool against the Premier League and Champions League averages, and any team ----------------------------
export function compareTeamsSection(ctx) {
  const C = ctx.stats?.compare;
  const pl = C?.pl;
  if (!pl) return '';
  const ucl = C.ucl;
  const us = pl.teams.find((t) => t.id === C.us);
  if (!us) return '';
  const S = ctx.stats?.pro?.seasons || [];
  const leader = S.find((t) => String(t.id) !== C.us);
  const other = pl.teams.find((t) => leader && t.id === String(leader.id)) || pl.teams.find((t) => t.id !== C.us);
  const better = (m, a, b) => (a == null || b == null || Math.abs(a - b) < 1e-9 ? 0 : (m.dir > 0 ? a > b : a < b) ? 1 : -1);
  const mark = (m, a, b) => { const x = better(m, a, b); return x > 0 ? ' class="cmp-up" title="Better than Liverpool"' : x < 0 ? ' class="cmp-down" title="Worse than Liverpool"' : ''; };
  const vsAvg = (m, v, avg) => { const x = better(m, v, avg); return x > 0 ? '<span class="cmp-ar cmp-up" aria-label="better than the Premier League average">▲</span>' : x < 0 ? '<span class="cmp-ar cmp-down" aria-label="worse than the Premier League average">▼</span>' : ''; };
  let group = '';
  const rows = pl.metrics.map((m) => {
    const head = m.group !== group ? `<tr class="cmp-group"><th scope="rowgroup" colspan="5">${esc(m.group)}</th></tr>` : '';
    group = m.group;
    const v = us.v[m.key];
    return `${head}<tr data-k="${esc(m.key)}"><th scope="row">${esc(m.label)}</th><td class="cmp-us">${esc(showValue(m, v))} ${vsAvg(m, v, pl.avg[m.key])}</td><td>${esc(showValue(m, pl.avg[m.key]))}</td><td>${ucl ? esc(showValue(m, ucl.avg[m.key])) : '–'}</td><td class="cmp-other"${mark(m, other?.v[m.key], v)}>${esc(showValue(m, other?.v[m.key]))}</td></tr>`;
  }).join('');
  const opt = (t, lg) => `<option value="${lg}:${esc(t.id)}"${lg === 'pl' && t.id === other?.id ? ' selected' : ''}>${esc(t.name)}</option>`;
  const data = { metrics: pl.metrics.map((m) => ({ key: m.key, dir: m.dir, unit: m.unit })), us: us.v, pl: Object.fromEntries(pl.teams.map((t) => [t.id, { n: t.name, P: t.P, v: t.v }])), ucl: ucl ? Object.fromEntries(ucl.teams.map((t) => [t.id, { n: t.name, P: t.P, v: t.v }])) : {} };
  return `<section class="block first" aria-labelledby="cmpt-h"><h2 class="h2" id="cmpt-h">How Liverpool compare</h2>
<p class="fine">Liverpool's Premier League numbers per match, against the average Premier League team (${pl.teams.length} clubs, ${pl.matches} matches)${ucl ? ` and the average Champions League team (${ucl.teams.length} clubs, ${ucl.matches} matches)` : ''}. ▲ and ▼ show whether Liverpool are better or worse than the Premier League average.</p>
<label class="cmp-team">Compare with <select id="cmp-team"><optgroup label="Premier League">${pl.teams.filter((t) => t.id !== C.us).map((t) => opt(t, 'pl')).join('')}</optgroup>${ucl ? `<optgroup label="Champions League">${ucl.teams.map((t) => opt(t, 'ucl')).join('')}</optgroup>` : ''}</select></label>
<div class="table-wrap" data-allow-scroll><table class="players cmpt-table" id="cmpt-table"><thead><tr><th scope="col">Per match</th><th scope="col">Liverpool</th><th scope="col">PL average</th><th scope="col">UCL average</th><th scope="col" id="cmpt-name">${esc(other?.name || '')}</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine" id="cmpt-note">The last column is ${esc(other?.name || '')} in the Premier League. Choose a Champions League club to see its Champions League numbers (Liverpool's Champions League numbers are in that list too). Green: better than Liverpool's Premier League numbers; red: worse.</p>
<script type="application/json" id="cmpt-data">${jsonForScript(data)}</script>
</section>`;
}

// ---- Liverpool's season -------------------------------------------------------------------------------------------------
export function teamPage(ctx) {
  const P = ctx.stats.pro;
  const S = P.seasons || [];
  const us = S.find((t) => String(t.id) === String(P.lfcEspn));
  if (!us) return '';
  const lg = (f) => S.reduce((a, t) => a + f(t), 0) / Math.max(1, S.length);
  const pm = (v, t) => (t.P ? v / t.P : 0);
  const games = us.games.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const shotStats = (list) => {
    const np = list.filter((s) => !s[5]);
    return [['Shots per match', (list.length / us.P).toFixed(1)], ['xG per match (Kop On)', (sum(list.map((s) => s[2])) / us.P).toFixed(2)], ['Average chance (xG per shot)', np.length ? (sum(np.map((s) => s[2])) / np.length).toFixed(2) : '–'], ['From inside the box', list.length ? `${Math.round((list.filter((s) => s[0] != null && s[0] >= 83 && s[1] >= 21 && s[1] <= 79).length / list.length) * 100)}%` : '–'], ['Headers', list.filter((s) => s[4]).length]];
  };
  const mi = P.matchInfo || {};
  const info = (s) => { const m = mi[s[7]]; return m ? `${s[8] ? `${s[8]}, ` : ''}${m.h} ${m.hs}–${m.as} ${m.a}` : (s[8] || ''); };
  const st = us.state, stTot = st.lead + st.draw + st.trail || 1;
  const lgSt = { lead: lg((t) => t.state.lead / Math.max(1, t.P)), draw: lg((t) => t.state.draw / Math.max(1, t.P)), trail: lg((t) => t.state.trail / Math.max(1, t.P)) };
  const stateBar = (s, tot) => `<div class="state-bar" role="img" aria-label="${esc(`Winning ${Math.round((s.lead / tot) * 100)}%, drawing ${Math.round((s.draw / tot) * 100)}%, losing ${Math.round((s.trail / tot) * 100)}% of the time`)}">${[['lead', 'Winning'], ['draw', 'Drawing'], ['trail', 'Losing']].map(([k, l]) => `<span class="s-${k}" style="width:${((s[k] / tot) * 100).toFixed(1)}%" title="${l} ${Math.round((s[k] / tot) * 100)}%">${s[k] / tot > 0.12 ? `${l} ${Math.round((s[k] / tot) * 100)}%` : ''}</span>`).join('')}</div>`;
  const avgF = Array.from({ length: 7 }, (_, i) => lg((t) => t.gfBy[i])), avgA = Array.from({ length: 7 }, (_, i) => lg((t) => t.gaBy[i]));
  const ha = [['Home', us.home], ['Away', us.away]].map(([l, h]) => `<tr><th scope="row">${l}</th><td>${h.P}</td><td>${h.pts}</td><td>${h.P ? (h.pts / h.P).toFixed(2) : '–'}</td><td>${h.GF}–${h.GA}</td><td>${h.P ? (h.xgf / h.P).toFixed(2) : '–'}</td><td>${h.P ? (h.xga / h.P).toFixed(2) : '–'}</td></tr>`).join('');
  const xt = S.map((t) => `<tr${t === us ? ' class="us"' : ''}><td>${t.pos}</td><th scope="row">${esc(t.short || t.name)}</th><td>${t.P}</td><td>${t.pts}</td><td>${t.xpts.toFixed(1)}</td><td class="${t.pts - t.xpts >= 0 ? 'diff-up' : 'diff-down'}">${signed(t.pts - t.xpts, 1)}</td><td>${t.xpos}</td><td>${t.GF}–${t.GA}</td><td>${t.xgf.toFixed(1)}</td><td>${t.xga.toFixed(1)}</td><td>${signed(t.xgf - t.xga, 1)}</td></tr>`).join('');
  const rankOf = (f, dir = 1) => [...S].sort((a, b) => dir * (f(b) - f(a))).indexOf(us) + 1;
  const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
  const tiles = [
    [ord(us.pos), 'In the table', `${us.pts} points from ${us.P}`],
    [us.xpts.toFixed(1), 'Expected points', `${ord(us.xpos)} on chances created and allowed`],
    [pm(us.xgf, us).toFixed(2), 'xG per match', `${ord(rankOf((t) => pm(t.xgf, t)))} in the league`],
    [pm(us.xga, us).toFixed(2), 'xG against per match', `${ord(rankOf((t) => pm(t.xga, t), -1))} best`],
    [signed(us.GF - us.xgf, 1), 'Finishing', `${us.GF} goals from ${us.xgf.toFixed(1)} xG`],
    [signed(us.xga - us.GA, 1), 'Goals kept out', `${us.GA} conceded from ${us.xga.toFixed(1)} xG against`],
  ];
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Team</p>
${proNav('/stats/team/')}
<h1 class="page-title">Liverpool's season in numbers</h1>
<p class="lede">How good Liverpool's chances have been, how many they've given away, and where the points should have been: every Premier League match, shot by shot.</p>
<div class="pro-tiles">${tiles.map(([v, l, s]) => `<div class="pro-tile"><b>${esc(v)}</b><span>${esc(l)}</span><small>${esc(s)}</small></div>`).join('')}</div>
</div>
<div class="wrap preview">
${compareTeamsSection(ctx)}
<section class="block${ctx.stats?.compare?.pl ? '' : ' first'}" aria-labelledby="tr-h"><h2 class="h2" id="tr-h">Match by match</h2>${trendSvg(games)}
<p class="fine">Hover over (or tap) a match for the details, including Liverpool's chance of winning it from the quality of the shots on both sides.</p></section>
<section class="block" aria-labelledby="sh-h"><h2 class="h2" id="sh-h">Where the shots come from</h2>
<div class="two"><div><h3 class="h3">Liverpool's shots</h3>${halfPitchSvg(P.usFor, { cls: 'mg-us', label: "Liverpool's Premier League shots", info })}<table class="duel kv"><tbody>${shotStats(P.usFor).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>
<div><h3 class="h3">Shots against Liverpool</h3>${halfPitchSvg(P.usAgainst, { cls: 'mg-them', label: 'Premier League shots against Liverpool', info })}<table class="duel kv"><tbody>${shotStats(P.usAgainst).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div></div></section>
<section class="block" aria-labelledby="tb-h"><h2 class="h2" id="tb-h">When the goals come</h2>${timeBarsSvg(us.gfBy, us.gaBy, { avgF, avgA })}</section>
<section class="block" aria-labelledby="gs-h"><h2 class="h2" id="gs-h">Winning, drawing, losing</h2>
<p class="fine">How much of each match Liverpool spend ahead, level and behind.</p>
<h3 class="h3">Liverpool</h3>${stateBar(st, stTot)}<h3 class="h3">Premier League average</h3>${stateBar(lgSt, lgSt.lead + lgSt.draw + lgSt.trail)}</section>
<section class="block" aria-labelledby="ha-h"><h2 class="h2" id="ha-h">Home and away</h2><div class="table-wrap" data-allow-scroll><table class="players"><thead><tr><th scope="col"></th><th scope="col">P</th><th scope="col">Pts</th><th scope="col">Per match</th><th scope="col">Goals</th><th scope="col">xG</th><th scope="col">xG against</th></tr></thead><tbody>${ha}</tbody></table></div></section>
<section class="block" aria-labelledby="xt-h"><h2 class="h2" id="xt-h">The expected table</h2>
<p class="fine">Every team's points from the quality of their chances: each match is played out from its shots (every shot's xG is its chance of going in), giving each side a chance of winning, drawing and losing. A team with more points than expected has finished well, kept well, or been lucky.</p>
<div class="table-wrap" data-allow-scroll><table class="players xpts-table"><thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">Pts</th><th scope="col"><abbr title="Expected points">xPts</abbr></th><th scope="col"><abbr title="Points minus expected points">+/−</abbr></th><th scope="col"><abbr title="Position on expected points">xPos</abbr></th><th scope="col">Goals</th><th scope="col">xG</th><th scope="col"><abbr title="xG against">xGA</abbr></th><th scope="col"><abbr title="xG difference">xGD</abbr></th></tr></thead><tbody>${xt}</tbody></table></div></section>
<p class="sources-note">Premier League only, from every match's commentary on ESPN: xG for each shot is Kop On's own estimate (from where and how the shot was taken), so it won't match Opta's exactly. Points and goals from ESPN. Updated after each match.</p>
</div>`;
  return layout(ctx, { path: '/stats/team/', active: '/stats/', title: "Liverpool's season stats", description: `Liverpool's Premier League season shot by shot: ${pm(us.xgf, us).toFixed(2)} xG per match, ${pm(us.xga, us).toFixed(2)} against, compared with the Premier League and Champions League averages and any club, plus the expected points table and shot maps.`, stats: true, pro: ctx.stats?.compare?.pl ? 'team.js' : undefined }, content);
}

// ---- compare two players -----------------------------------------------------------------------------------------------------
export function comparePage(ctx) {
  const P = ctx.stats.pro;
  const lfc = P.players.filter((p) => p.team === P.lfcTeam && p.mins >= MIN_MINUTES);
  const a = lfc.slice().sort((x, y) => (valueOf('xg', y) + valueOf('xa', y)) - (valueOf('xg', x) + valueOf('xa', x)))[0] || P.players[0];
  const b = P.players.filter((p) => p.pos === a.pos && p.team !== P.lfcTeam && p.mins >= MIN_MINUTES).sort((x, y) => (valueOf('xg', y) + valueOf('xa', y)) - (valueOf('xg', x) + valueOf('xa', x)))[0] || P.players[1];
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Compare</p>
${proNav('/stats/compare/')}
<h1 class="page-title">Compare players</h1>
<p class="lede">Pick any two Premier League players to see them side by side: percentiles, numbers per 90 minutes and their shot maps.</p>
</div>
<div class="wrap">
<noscript><p class="stats-empty">Comparing players needs JavaScript switched on.</p></noscript>
<form class="cmp-pick" id="cmp-form" hidden onsubmit="return false">
<label class="cmp-a">First player <input id="cmp-a" list="cmp-list" autocomplete="off" value="${esc(a.name)}"></label>
<label class="cmp-b">Second player <input id="cmp-b" list="cmp-list" autocomplete="off" value="${esc(b.name)}"></label>
<datalist id="cmp-list"></datalist>
</form>
<div id="cmp-out" aria-live="polite"><p class="fine">Loading the players…</p></div>
${credit(P)}
</div>
<script type="application/json" id="cmp-data">${jsonForScript({ a: a.id, b: b.id })}</script>`;
  return layout(ctx, { path: '/stats/compare/', active: '/stats/', title: 'Compare Premier League players', description: 'Compare any two Premier League players: percentile radars, xG, xA, shots, key passes, tackles and more per 90 minutes, and their shot maps.', stats: true, pro: 'compare.js' }, content);
}

// The three deep stats sections, on the main Stats page
export function proBand(ctx) {
  setKnownAs(ctx.config?.stats?.knownAs);
  const P = ctx.stats.pro;
  const us = (P.seasons || []).find((t) => String(t.id) === String(P.lfcEspn));
  const ours = P.players.filter((p) => p.team === P.lfcTeam && p.mins >= MIN_MINUTES);
  const topXa = ours.slice().sort((a, b) => b.xa - a.xa)[0];
  const topXg = ours.slice().sort((a, b) => b.xg - a.xg)[0];
  const cards = [
    us && ['/stats/team/', "Liverpool's season", `${us.xpts.toFixed(1)} expected points (${us.pts} won). xG, shot maps, when the goals come and the expected table.`],
    ['/stats/players/', 'Player stats', `${topXg ? `${shortOf(topXg)} leads the squad with ${topXg.xg.toFixed(1)} xG, ${shortOf(topXa)} with ${topXa.xa.toFixed(1)} xA. ` : ''}Every Premier League player, sortable.`],
    ['/stats/compare/', 'Compare players', 'Any two Premier League players side by side: radars, per-90 numbers and shot maps.'],
  ].filter(Boolean);
  return `<section class="block first" aria-labelledby="deep-h"><div class="section-head"><h2 id="deep-h">Deep stats</h2></div><div class="rooms">${cards.map(([h, t, d]) => `<article class="room"><a href="${h}"><h3>${esc(t)}</h3><p>${esc(d)}</p><span class="go">Open →</span></a></article>`).join('')}</div></section>`;
}

export { MEASURES };
