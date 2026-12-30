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
import { MEASURES, BY_POS, POS_NAME, POS_PLURAL, MIN_MINUTES, measure, valueOf, fmt, pctWords, ALL_COMPS_KEYS, percentilesAgainst, groupOf, keysFor, groupName, groupPlural } from './assets/pro-core.js';
import { pizzaSvg, halfPitchSvg, matchBarsSvg, trendSvg, timeBarsSvg, heatmapSvg, heatZones } from './assets/pro-charts.js';
import { sameName } from '../lib/stats/espn.mjs';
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
  const tabs = [['/stats/', 'Stats'], ['/stats/team/', 'Team'], ['/stats/premier-league/', 'Premier League'], ['/stats/players/', 'Players'], ['/stats/compare/', 'Compare']];
  return `<nav class="pro-nav" aria-label="Stats sections">${tabs.map(([h, t]) => `<a href="${h}"${h === active ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
}

const credit = (P) => `<p class="sources-note">Premier League only. Goals, xG, xA, tackles, recoveries, clearances, saves, creativity and threat are Opta's numbers, from the Premier League's official Fantasy Premier League data (up to gameweek ${esc(P.gw)}). Shots, key passes and shot maps are worked out by Kop On from ESPN's match commentary. Percentiles compare each player with every Premier League player in the same position who has played at least ${MIN_MINUTES} minutes.</p>`;

function pctBar(k, q) {
  if (q == null) return '–';
  const g = measure(k)[6];
  return `<span class="pct-bar" aria-hidden="true"><span class="pz-${g}" style="width:${Math.max(3, q)}%"></span></span>${q}`;
}

// ---- his season in each competition, from ESPN's line-ups and commentary ----------------------------------------------
const SUM = ['apps', 'starts', 'mins', 'goals', 'assists', 'shots', 'shotsOn', 'saves', 'fouled', 'fouls', 'yellow', 'red'];
const SUM_OPT = ['xg', 'xa', 'keyPasses', 'bc'];
function mergeLines(list) {
  if (!list.length) return null;
  const m = { ...list[0], hx: [], shx: [], games: [] };
  for (const k of SUM) m[k] = list.reduce((a, x) => a + (x[k] || 0), 0);
  for (const k of SUM_OPT) { const v = list.filter((x) => x[k] != null); m[k] = v.length ? Math.round(v.reduce((a, x) => a + x[k], 0) * 100) / 100 : null; }
  const rated = list.filter((x) => x.rating != null);
  m.rating = rated.length ? Math.round((rated.reduce((a, x) => a + x.rating * x.apps, 0) / rated.reduce((a, x) => a + x.apps, 0)) * 100) / 100 : null;
  for (const x of list) { m.hx.push(...(x.hx || [])); m.shx.push(...(x.shx || [])); m.games.push(...(x.games || [])); }
  m.games.sort((a, b) => String(a.d).localeCompare(String(b.d)));
  return m;
}
/** This player's lines in the Premier League, the Champions League and the cups (null where he hasn't played) */
export function compsFor(ctx, p) {
  const names = [p.name, `${p.first || ''} ${p.second || ''}`.trim(), p.web].filter(Boolean);
  const mine = (c) => (c.players || []).find((x) => x.mins > 0 && names.some((n) => x.name === n)) || (c.players || []).find((x) => x.mins > 0 && names.some((n) => sameName(x.name, n)));
  const out = { pl: [], cl: [], cups: [], cupNames: [] };
  for (const c of ctx.stats?.playerComps || []) {
    const line = mine(c); if (!line) continue;
    const k = /premier league/i.test(c.name) ? 'pl' : /champions league/i.test(c.name) ? 'cl' : 'cups';
    out[k].push(line);
    if (k === 'cups') out.cupNames.push(c.name);
  }
  const cups = mergeLines(out.cups);
  if (cups) cups.names = out.cupNames;
  return { pl: mergeLines(out.pl), cl: mergeLines(out.cl), cups, all: mergeLines([...out.pl, ...out.cl, ...out.cups]) };
}
const KIND = { s: ['shot', 'shots'], w: ['foul won', 'fouls won'], f: ['foul committed', 'fouls committed'], o: ['offside', 'offsides'], h: ['handball', 'handballs'] };
const THIRDS = ['defensive third', 'middle third', 'attacking third'];
const LANES = ['right', 'centre', 'left'];
/** The season heatmap, with what it shows in words and as a table */
const inComp = (key, compName) => (key === 'all' ? 'across all competitions' : `in the ${compName}`);
export function heatSection(line, p, key, compName) {
  const hx = line?.hx || [];
  if (!line) return '';
  const head = `<section class="block" aria-labelledby="hm-h-${key}"><h2 class="h2" id="hm-h-${key}">Season heatmap</h2>`;
  if (hx.length < 3) return `${head}<p class="fine">Not enough to draw yet: ESPN's commentary has put ${esc(shortOf(p))} on the pitch only ${hx.length} time${hx.length === 1 ? '' : 's'} ${esc(inComp(key, compName))} so far.</p></section>`;
  const Z = heatZones(hx), pc = (v) => Math.round((v / Z.n) * 100);
  const t = Z.third.indexOf(Math.max(...Z.third)), l = Z.lane.indexOf(Math.max(...Z.lane));
  const lean = pc(Z.lane[l]) >= 45 ? (l === 1 ? `mostly through the middle (${pc(Z.lane[1])}%)` : `leaning to the ${LANES[l]} (${pc(Z.lane[l])}%, against ${pc(Z.lane[2 - l])}% on the ${LANES[2 - l]})`) : `spread across the width (left ${pc(Z.lane[2])}%, centre ${pc(Z.lane[1])}%, right ${pc(Z.lane[0])}%)`;
  const counts = {}; for (const [, , k] of hx) counts[k] = (counts[k] || 0) + 1;
  const kinds = ['s', 'w', 'f', 'o', 'h'].filter((k) => counts[k]).map((k) => `${counts[k]} ${KIND[k][counts[k] === 1 ? 0 : 1]}`);
  const games = (line.games || []).length;
  const table = `<table class="duel hm-zones"><caption class="visually-hidden">Share of his moments in each part of the pitch</caption><thead><tr><th scope="col"></th><th scope="col">Left</th><th scope="col">Centre</th><th scope="col">Right</th></tr></thead><tbody>${[2, 1, 0].map((ti) => `<tr><th scope="row">${esc(THIRDS[ti].replace(/^./, (c) => c.toUpperCase()))}</th>${[2, 1, 0].map((li) => `<td>${pc(Z.z[ti][li])}%</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `${head}
<div class="pro-two"><div>${heatmapSvg(hx, { label: `${p.name}'s ${key === 'all' ? 'all competitions' : compName} heatmap`, id: `hm-${key}` })}</div>
<div><p>Most of what ${esc(shortOf(p))} does ${esc(inComp(key, compName))} happens in the <strong>${esc(THIRDS[t])}</strong> (${pc(Z.third[t])}%), ${esc(lean)}.</p>
${table}
${Z.n < 20 ? `<p class="fine"><strong>Small sample:</strong> only ${Z.n} moments so far, so treat it as a rough guide.</p>` : ''}
<p class="fine">Liverpool attack from left to right, so his left wing is at the top. Built from the ${Z.n} moments ESPN's match commentary puts on the pitch for him in ${games} game${games === 1 ? '' : 's'}: ${esc(kinds.join(', '))}. It isn't every touch (nobody publishes those for free), so it shows where he gets involved rather than everywhere he goes. Hover over or tap an area for its numbers.</p></div></div></section>`;
}
const res = (gf, ga) => (gf > ga ? 'W' : gf < ga ? 'L' : 'D');
/** A Champions League or cups panel: his numbers, heatmap, shot map and every match */
/** The All comps stats wheel: his numbers in every competition against every Premier League player in his position */
export function allCompsWheel(line, p, pool) {
  const head = `<section class="block" id="wheel-all" aria-labelledby="pz-h-all"><h2 class="h2" id="pz-h-all">Compared with every Premier League ${esc(groupName(p))}</h2>`;
  if (p.pos === 'GK') return `${head}<p class="fine">A goalkeeper's wheel needs saves and goals-against numbers that are only kept for the Premier League, so it's on the Premier League tab.</p></section>`;
  if (!(line?.mins > 0)) return '';
  const me = { mins: line.mins, kg: line.goals, kxg: line.xg, sh: line.shots, ka: line.assists, kxa: line.xa, kp: line.keyPasses };
  const g = percentilesAgainst(pool || [], groupOf(p), ALL_COMPS_KEYS);
  if (!g.size) return '';
  const pct = g.of(me);
  const label = groupPlural(p);
  const rows = ALL_COMPS_KEYS.map((k) => { const m = measure(k); return `<tr class="t3-row" tabindex="0" data-k="${k}" data-v="${valueOf(k, me) ?? ''}"><th scope="row"><abbr title="${esc(m[8])}">${esc(m[1])}</abbr></th><td class="pct-cell">${pctBar(k, pct[k])}</td><td>${esc(fmt(k, valueOf(k, me)))}</td><td>${esc(k === 'ecxg' || k === 'ecxa' ? (me[k === 'ecxg' ? 'kxg' : 'kxa'] ?? 0).toFixed(2) : String(me[{ ecg: 'kg', sh: 'sh', eca: 'ka', kp: 'kp' }[k]] ?? 0))}</td></tr>`; }).join('');
  const warn = line.mins < 180 ? `<p class="fine"><strong>Very small sample:</strong> only ${n0(line.mins)} minutes so far, so take this wheel with a big pinch of salt.</p>` : line.mins < MIN_MINUTES ? `<p class="fine"><strong>Small sample:</strong> ${n0(line.mins)} minutes so far, so treat these with care.</p>` : '';
  return `${head}
${warn}
<div class="pro-two"><div>${pizzaSvg(me, pct, ALL_COMPS_KEYS, { label: `${g.size} Premier League ${label}`, top: { group: groupOf(p), pid: p.id, side: p.side } })}</div>
<div><div class="table-wrap" data-allow-scroll><table class="players pct-table" data-top-group="${esc(groupOf(p))}" data-top-pid="${esc(p.id)}" data-top-side="${esc(p.side || '')}"><thead><tr><th scope="col">Measure</th><th scope="col">Percentile</th><th scope="col">Per 90</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine">His numbers in every competition, per 90 minutes, against the league numbers of the ${g.size} Premier League ${esc(label)} with ${MIN_MINUTES}+ league minutes. Cup and European games can be easier or harder than league ones, so read it as a guide. Everything here comes from the match commentary, worked out the same way for everyone, so xG and xA are Kop On's own estimates and differ a little from Opta's on the Premier League tab. There are no defending numbers for cup and European games, so this wheel covers attacking and creating only.</p></div></div></section>`;
}

export function otherBody(line, p, key, compName, { pool = null } = {}) {
  const gk = p.pos === 'GK';
  const games = line.games || [];
  const starts = games.filter((g) => g.st);
  const tiles = gk
    ? [[line.apps, 'Games', `${line.starts} starts, ${n0(line.mins)} minutes`], [line.saves, 'Saves', ''], [starts.filter((g) => g.ga === 0).length, 'Clean sheets', 'in his starts'], [starts.reduce((a, g) => a + g.ga, 0), 'Goals conceded', 'in his starts'], [line.rating == null ? '–' : line.rating.toFixed(1), 'Kop On rating', 'average, out of 10']]
    : [[line.apps, 'Games', `${line.starts} starts, ${n0(line.mins)} minutes`], [line.goals, 'Goals', line.xg != null ? `${n2(line.xg)} xG` : ''], [line.assists, 'Assists', line.xa != null ? `${n2(line.xa)} xA` : ''], [line.shots, 'Shots', `${line.shotsOn} on target`], [line.keyPasses ?? '–', 'Key passes', 'passes that led to a shot'], [line.rating == null ? '–' : line.rating.toFixed(1), 'Kop On rating', 'average, out of 10']];
  const byId = new Map(games.map((g) => [g.id, g]));
  const label = (g) => `${g.home ? 'v' : 'at'} ${g.opp}, ${day(g.d)}`;
  const shots = line.shx || [];
  const sxg = shots.reduce((a, s) => a + (s[2] || 0), 0);
  const cups = key === 'cups' || key === 'all';
  const rows = games.slice().reverse().map((g) => { const r = res(g.gf, g.ga); return `<tr${g.st ? '' : ' class="mp-sub"'}><th scope="row">${esc(day(g.d))}</th><td>${g.home ? 'v' : 'at'} ${esc(g.opp)}${cups ? ` <span class="muted">(${esc(String(g.comp).replace(/^(English|UEFA)\s+/i, ''))})</span>` : ''}</td><td><span class="res res-${r.toLowerCase()}">${r}</span> ${esc(g.gf)}–${esc(g.ga)}</td><td>${esc(g.m)}${g.st ? '' : ' <span class="muted">(sub)</span>'}</td>${gk ? `<td>${esc(g.sv)}</td>` : `<td>${esc(g.g)}</td><td>${esc(g.a)}</td><td>${esc(g.sh)}</td><td>${g.xg == null ? '–' : n2(g.xg)}</td>`}<td>${g.rt == null ? '–' : esc(g.rt.toFixed(1))}</td></tr>`; }).join('');
  return `<div class="pro-tiles">${tiles.map(([v, l, s]) => `<div class="pro-tile"><b>${esc(v)}</b><span>${esc(l)}</span>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</div>
<p class="fine">${esc(key === 'all' ? 'Every competition' : compName)} this season, from ESPN's line-ups, match stats and commentary. xG, xA and key passes are Kop On's own estimates from where each shot was taken and who set it up, and the rating is Kop On's own (goals, assists, shots, saves, clean sheets, results and cards). Minutes are estimated from substitution times. The percentile comparison is Premier League only: see the Premier League tab.</p>
${key === 'all' ? allCompsWheel(line, p, pool) : ''}
${heatSection(line, p, key, compName)}
${shots.length ? `<section class="block" aria-labelledby="sm-h-${key}"><h2 class="h2" id="sm-h-${key}">Shot map</h2>
<div class="pro-two"><div>${halfPitchSvg(shots, { cls: 'mg-us', label: `${p.name}'s ${key === 'all' ? '' : `${compName} `}shots`, info: (s) => (byId.get(s[7]) ? label(byId.get(s[7])) : ''), who: () => p.name })}</div>
<div><table class="duel kv"><tbody>${[['Shots', shots.length], ['On target', shots.filter((s) => s[3] === 'g' || s[3] === 's').length], ['Goals', shots.filter((s) => s[3] === 'g').length], ['Headers', shots.filter((s) => s[4]).length], ['Big chances (0.3 xG+)', shots.filter((s) => s[2] >= 0.3 && !s[5]).length], ['Chance quality (xG)', n2(sxg)]].map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
<p class="fine">Every ${esc(key === 'all' ? '' : `${compName} `)}shot this season that ESPN's commentary placed on the pitch.</p></div></div></section>` : ''}
${games.length ? `<section class="block" aria-labelledby="mm-h-${key}"><h2 class="h2" id="mm-h-${key}">Match by match</h2>
<div class="table-wrap" data-allow-scroll><table class="players mp-table"><thead><tr><th scope="col" class="c-player">Date</th><th scope="col">Opponent</th><th scope="col">Result</th><th scope="col">Min</th>${gk ? '<th scope="col">Saves</th>' : '<th scope="col">G</th><th scope="col">A</th><th scope="col">Shots</th><th scope="col">xG</th>'}<th scope="col"><abbr title="Kop On's own match rating, out of 10">Rating</abbr></th></tr></thead><tbody>${rows}</tbody></table></div></section>` : ''}`;
}

/** Which group he's compared with, and why */
function roleLine(p) {
  if (p.pos === 'GK') return '';
  return p.role ? `<p class="fine">He's compared with players in the role he has started in most in the Premier League this season.</p>` : '';
}

// ---- a Liverpool player --------------------------------------------------------------------------------------------
export function profilePage(ctx, p) {
  setKnownAs(ctx.config?.stats?.knownAs);
  const P = ctx.stats.pro;
  const keys = keysFor(p);
  const photo = photoFinder(ctx)(p.name);
  const sq = (ctx.stats?.fans?.squad || []).find((s) => s.name === p.name);
  const pool = P.pool?.[groupOf(p)] || 0;
  const label = `Premier League ${groupPlural(p)}`;
  const gk = p.pos === 'GK';
  const tiles = gk
    ? [[p.starts, 'Starts', `${n0(p.mins)} minutes`], [p.cs, 'Clean sheets', ''], [p.sv, 'Saves', `${fmt('svp', valueOf('svp', p))} of shots on target`], [signed(p.xgc - p.gc), 'Goals prevented', `${n2(p.xgc)} xG against, ${p.gc} conceded`]]
    : [[p.starts, 'Starts', `${n0(p.mins)} minutes`], [p.g, 'Goals', `${n2(p.xg)} xG`], [p.a, 'Assists', `${n2(p.xa)} xA`], [p.sh, 'Shots', `${p.sot} on target`], [p.kp, 'Key passes', 'passes that led to a shot'], [p.tk + p.cbi + p.rec, 'Ball-winning', `${p.tk} tackles, ${p.rec} recoveries`]];
  const small = p.mins < MIN_MINUTES;
  const tot = (k) => { const v = valueOf(k, p, { per90: false }); return v == null ? '–' : Number.isInteger(v) ? String(v) : fmt(k, v); };
  const rows = keys.map((k) => { const m = measure(k); return `<tr class="t3-row" tabindex="0" data-k="${k}" data-v="${valueOf(k, p) ?? ''}"><th scope="row"><abbr title="${esc(m[8])}"><span class="lbl-l">${esc(m[1])}</span><span class="lbl-s">${esc(m[2])}</span></abbr></th><td class="pct-cell">${pctBar(k, p.pct?.[k])}</td><td>${esc(fmt(k, valueOf(k, p)))}</td><td>${m[4] ? esc(tot(k)) : '–'}</td></tr>`; }).join('');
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

  // ---- his season in each competition (ESPN line-ups and commentary), and where he did things --------------------
  const C = compsFor(ctx, p);
  const plHeat = heatSection(C.pl, p, 'pl', 'Premier League');
  const plBody = `<div class="pro-tiles">${tiles.map(([v, l, s]) => `<div class="pro-tile"><b>${esc(v)}</b><span>${esc(l)}</span>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</div>
${said ? `<p class="lede">${said}</p>` : ''}
<section class="block first" id="wheel" aria-labelledby="pz-h"><h2 class="h2" id="pz-h">Compared with every Premier League ${esc(groupName(p))}</h2>
${roleLine(p)}
${!(p.mins > 0) ? `<p class="fine">He hasn't played in the Premier League yet this season, so there's no stats wheel.</p>` : `${p.mins < 180 ? `<p class="fine"><strong>Very small sample:</strong> only ${n0(p.mins)} Premier League minutes so far. Per-90 numbers jump about a lot over so few minutes, so take this wheel with a big pinch of salt.</p>` : small ? `<p class="fine"><strong>Small sample:</strong> ${n0(p.mins)} minutes so far, so treat these with care.</p>` : ''}
<div class="pro-two"><div>${pizzaSvg(p, p.pct || {}, keys, { label: `${pool} ${label}`, top: { group: groupOf(p), pid: p.id, side: p.side } })}</div>
<div><div class="table-wrap" data-allow-scroll><table class="players pct-table" data-top-group="${esc(groupOf(p))}" data-top-pid="${esc(p.id)}" data-top-side="${esc(p.side || '')}"><thead><tr><th scope="col">Measure</th><th scope="col">Percentile</th><th scope="col">Per 90</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine">Percentile: the share of ${pool} Premier League ${esc(groupPlural(p))} (${MIN_MINUTES}+ minutes) he's better than. 90+ is elite, 50 is average. Hover over a measure to see what it means.</p></div></div>`}
<p><a href="/stats/compare/?a=${esc(p.id)}">Compare ${esc(shortOf(p))} with any Premier League player →</a></p></section>
${plHeat}
${shots.length ? `<section class="block" aria-labelledby="sm-h"><h2 class="h2" id="sm-h">Shot map</h2>
<div class="pro-two"><div>${halfPitchSvg(shots, { cls: 'mg-us', label: `${p.name}'s Premier League shots`, info: shotInfo, who: () => p.name })}</div>
<div><table class="duel kv"><tbody>${shotList.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
<p class="fine">Every Premier League shot this season. Chance quality for each shot is Kop On's estimate (total ${n2(sxg)}); the season xG in the tiles above is Opta's.</p></div></div></section>` : ''}
${games.length ? `<section class="block" aria-labelledby="mm-h"><h2 class="h2" id="mm-h">Match by match</h2>
${gk ? '' : matchBarsSvg(games, { name: p.name })}
<details class="mg-table"${gk ? ' open' : ''}><summary>Every Premier League match</summary><div class="table-wrap" data-allow-scroll><table class="players mp-table"><thead><tr><th scope="col" class="c-player">Gameweek</th><th scope="col">Opponent</th><th scope="col">Result</th><th scope="col">Min</th>${gk ? '<th scope="col">Saves</th><th scope="col"><abbr title="xG of the chances against him">xGA</abbr></th>' : '<th scope="col">G</th><th scope="col">A</th><th scope="col">xG</th><th scope="col">xA</th><th scope="col"><abbr title="Tackles">Tk</abbr></th><th scope="col"><abbr title="Recoveries">Rec</abbr></th><th scope="col"><abbr title="Clearances, blocks and interceptions">CBI</abbr></th>'}<th scope="col"><abbr title="The Premier League's bonus points system score: an all-round performance score">BPS</abbr></th></tr></thead><tbody>${logRows}</tbody></table></div></details></section>` : ''}
${credit(P)}`;
  const panels = [
    ['all', 'All comps', C.all ? otherBody(C.all, p, 'all', 'All competitions', { pool: P.players }) : ''],
    ['pl', 'Premier League', p.mins > 0 || C.pl ? plBody : ''],
    ['cl', 'Champions League', C.cl ? otherBody(C.cl, p, 'cl', 'Champions League') : ''],
    ['cups', 'Cups', C.cups ? otherBody(C.cups, p, 'cups', C.cups.names.join(' and ')) : ''],
  ];
  const appsOf = { all: C.all?.apps || 0, pl: C.pl?.apps ?? log.filter((g) => g.m > 0).length, cl: C.cl?.apps || 0, cups: C.cups?.apps || 0 };
  const first = (panels.find(([k, , b]) => k === 'pl' && b) || panels.find(([, , b]) => b))?.[0] || 'pl';
  const tabs = `<div class="comp-tabs" role="tablist" aria-label="Competition" data-comp-tabs>${panels.map(([k, name, b]) => `<button type="button" class="chip" role="tab" id="tab-${k}" aria-controls="comp-${k}" aria-selected="${k === first}" data-comp="${k}"${b ? '' : ' aria-disabled="true" title="He hasn\'t played in it this season"'}${k === first ? '' : ' tabindex="-1"'}>${esc(name)}<small>${b ? `${appsOf[k]} ${appsOf[k] === 1 ? 'game' : 'games'}` : 'none'}</small></button>`).join('')}</div>`;
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / <a href="/stats/players/">Players</a> / ${esc(p.name)}</p>
${proNav('')}
<div class="pro-head">${face({ name: p.name, photo }, { size: 'xl' })}<div>
<p class="kicker">Liverpool · ${esc(POSN[p.pos] || '')}${sq?.num || p.num ? ` · #${esc(sq?.num || p.num)}` : ''}</p>
<h1 class="page-title">${esc(p.name)}</h1>
<p class="lede">His season in numbers. Pick a competition.</p></div></div>
${tabs}
</div>
<div class="wrap preview">
${panels.map(([k, name, b]) => `<div class="comp-panel" role="tabpanel" id="comp-${k}" aria-labelledby="tab-${k}" data-comp-panel="${k}"${k === first ? '' : ' hidden'}>
<h2 class="visually-hidden">${esc(name)}</h2>
${b || `<p class="fine">${esc(shortOf(p))} hasn't played in the ${esc(name === 'Cups' ? 'cups' : name)} this season.</p>`}</div>`).join('\n')}
</div>`;
  const desc = `${p.name}'s stats: ${p.g} Premier League goals (${n2(p.xg)} xG), ${p.a} assists (${n2(p.xa)} xA), percentiles, a season heatmap, shot maps and match-by-match numbers in the Premier League, Champions League and cups.`;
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
    keys: ['id', 'name', 'web', 'team', 'pos', 'role', 'side', 'mins', 'starts', 'g', 'xg', 'sh', 'sot', 'a', 'xa', 'kp', 'cre', 'thr', 'tk', 'rec', 'cbi', 'dc', 'xgc', 'gc', 'cs', 'sv', 'bc', 'box', 'slug', 'code', 'kg', 'kxg', 'ka', 'kxa'],
    rows: P.players.map((p) => [p.id, p.name, p.web, p.team, p.pos, p.role || '', p.side || '', p.mins, p.starts, p.g, p.xg, p.sh, p.sot, p.a, p.xa, p.kp, p.cre, p.thr, p.tk, p.rec, p.cbi, p.dc, p.xgc, p.gc, p.cs, p.sv, p.bc, p.box, p.slug || '', p.code ?? null, p.kg ?? 0, p.kxg ?? 0, p.ka ?? 0, p.kxa ?? 0]),
  });
}
export const shotsJson = (P) => JSON.stringify({ shots: P.shots || {}, matches: P.matchInfo || {} });

function leaderTable(P, view, rows, { per90 = true } = {}) {
  const [, keys] = VIEWS[view];
  const teams = new Map((P.teams || []).map((t) => [t.id, t.short]));
  return `<table class="players lb-table" id="lb-table"><thead><tr><th scope="col">#</th><th scope="col" class="c-player">Player</th><th scope="col">Club</th><th scope="col">Pos</th><th scope="col">Min</th>${keys.map((k) => `<th scope="col"><abbr title="${esc(measure(k)[8])}">${esc(measure(k)[2])}</abbr></th>`).join('')}</tr></thead><tbody>${rows.map((p, i) => `<tr${p.team === P.lfcTeam ? ' class="lb-us"' : ''}><td>${i + 1}</td><th scope="row" class="c-player">${p.slug ? `<a href="${profilePath(p)}#wheel">${esc(p.name)}</a>` : `<button type="button" class="pl-link" data-pl="${esc(JSON.stringify({ name: p.name, opta: p.code ?? '', club: teams.get(p.team) || '', abbr: teams.get(p.team) || '', team: 'opp' }))}">${esc(p.name)}</button>`}</th><td>${esc(teams.get(p.team) || '')}</td><td>${esc(p.pos)}</td><td>${n0(p.mins)}</td>${keys.map((k) => `<td>${esc(fmt(k, valueOf(k, p, { per90 })))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/** The leaderboard of every Premier League player (filled in and sorted by leaders.js) */
export function leaderboardSection(P, { first = false, heading = 'Premier League leaderboards' } = {}) {
  const top = P.players.filter((p) => p.mins >= MIN_MINUTES).sort((a, b) => valueOf('xg', b) - valueOf('xg', a)).slice(0, 25);
  const clubs = (P.teams || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  return `<section class="block${first ? ' first' : ''}" aria-labelledby="lb-h"><h2 class="h2" id="lb-h">${esc(heading)}</h2>
<p class="fine">Tap any player for his stats wheel, season and Compare.</p>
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
</section>`;
}

export function playersPage(ctx) {
  const P = ctx.stats.pro;
  const ours = P.players.filter((p) => p.team === P.lfcTeam && p.slug).sort((a, b) => b.mins - a.mins);
  const photo = photoFinder(ctx);
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Players</p>
${proNav('/stats/players/')}
<h1 class="page-title">Player stats</h1>
<p class="lede">Every Premier League player this season: Opta's xG, xA, tackles and more, plus shots and key passes from every match. Pick a Liverpool player for his full profile.</p>
</div>
<div class="wrap">
<section class="block first" aria-labelledby="sq-h"><h2 class="h2" id="sq-h">Liverpool players</h2>
<div class="pro-squad">${ours.map((p) => `<a href="${profilePath(p)}#wheel">${face({ name: p.name, photo: photo(p.name) }, { size: 'md' })}<span><b>${esc(p.name)}</b><small>${esc(POSN[p.pos] || '')} · ${n0(p.mins)} min · ${p.g} G, ${p.a} A</small></span></a>`).join('')}</div></section>
${leaderboardSection(P)}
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

// ---- a club's season (Liverpool's team page and every club page) ----------------------------------------------------------
/** The season sections for one club: tiles, match by match, shot maps, goal timings, game states, home and away */
export function seasonParts(ctx, us, { name, forShots = [], againstShots = [] }) {
  const P = ctx.stats.pro;
  const S = P.seasons || [];
  const lg = (f) => S.reduce((a, t) => a + f(t), 0) / Math.max(1, S.length);
  const pm = (v, t) => (t.P ? v / t.P : 0);
  const games = us.games.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const shotStats = (list) => {
    const np = list.filter((s) => !s[5]);
    return [['Shots per match', (list.length / Math.max(1, us.P)).toFixed(1)], ['xG per match (Kop On)', (sum(list.map((s) => s[2])) / Math.max(1, us.P)).toFixed(2)], ['Average chance (xG per shot)', np.length ? (sum(np.map((s) => s[2])) / np.length).toFixed(2) : '–'], ['From inside the box', list.length ? `${Math.round((list.filter((s) => s[0] != null && s[0] >= 83 && s[1] >= 21 && s[1] <= 79).length / list.length) * 100)}%` : '–'], ['Headers', list.filter((s) => s[4]).length]];
  };
  const mi = P.matchInfo || {};
  const info = (s) => { const m = mi[s[7]]; return m ? `${m.h} ${m.hs}–${m.as} ${m.a}, ${m.d}` : ''; };
  const who = (s) => s[8] || '';
  const st = us.state, stTot = st.lead + st.draw + st.trail || 1;
  const lgSt = { lead: lg((t) => t.state.lead / Math.max(1, t.P)), draw: lg((t) => t.state.draw / Math.max(1, t.P)), trail: lg((t) => t.state.trail / Math.max(1, t.P)) };
  const stateBar = (s, tot) => `<div class="state-bar" role="img" aria-label="${esc(`Winning ${Math.round((s.lead / tot) * 100)}%, drawing ${Math.round((s.draw / tot) * 100)}%, losing ${Math.round((s.trail / tot) * 100)}% of the time`)}">${[['lead', 'Winning'], ['draw', 'Drawing'], ['trail', 'Losing']].map(([k, l]) => `<span class="s-${k}" style="width:${((s[k] / tot) * 100).toFixed(1)}%" title="${l} ${Math.round((s[k] / tot) * 100)}%">${s[k] / tot > 0.12 ? `${l} ${Math.round((s[k] / tot) * 100)}%` : ''}</span>`).join('')}</div>`;
  const avgF = Array.from({ length: 7 }, (_, i) => lg((t) => t.gfBy[i])), avgA = Array.from({ length: 7 }, (_, i) => lg((t) => t.gaBy[i]));
  const ha = [['Home', us.home], ['Away', us.away]].map(([l, h]) => `<tr><th scope="row">${l}</th><td>${h.P}</td><td>${h.pts}</td><td>${h.P ? (h.pts / h.P).toFixed(2) : '–'}</td><td>${h.GF}–${h.GA}</td><td>${h.P ? (h.xgf / h.P).toFixed(2) : '–'}</td><td>${h.P ? (h.xga / h.P).toFixed(2) : '–'}</td></tr>`).join('');
  const rankOf = (f, dir = 1) => [...S].sort((a, b) => dir * (f(b) - f(a))).indexOf(us) + 1;
  const tiles = [
    [ordinal(us.pos), 'In the table', `${us.pts} points from ${us.P}`],
    [us.xpts.toFixed(1), 'Expected points', `${ordinal(us.xpos)} on chances created and allowed`],
    [pm(us.xgf, us).toFixed(2), 'xG per match', `${ordinal(rankOf((t) => pm(t.xgf, t)))} in the league`],
    [pm(us.xga, us).toFixed(2), 'xG against per match', `${ordinal(rankOf((t) => pm(t.xga, t), -1))} best`],
    [signed(us.GF - us.xgf, 1), 'Finishing', `${us.GF} goals from ${us.xgf.toFixed(1)} xG`],
    [signed(us.xga - us.GA, 1), 'Goals kept out', `${us.GA} conceded from ${us.xga.toFixed(1)} xG against`],
  ];
  const poss = /s$/.test(name) ? `${name}'` : `${name}'s`;
  return {
    pm,
    tiles: `<div class="pro-tiles">${tiles.map(([v, l, s]) => `<div class="pro-tile"><b>${esc(v)}</b><span>${esc(l)}</span><small>${esc(s)}</small></div>`).join('')}</div>`,
    trend: `<section class="block" aria-labelledby="tr-h"><h2 class="h2" id="tr-h">Match by match</h2>${trendSvg(games)}
<p class="fine">Hover over (or tap) a match for the details, including ${esc(poss)} chance of winning it from the quality of the shots on both sides.</p></section>`,
    shots: `<section class="block" aria-labelledby="sh-h"><h2 class="h2" id="sh-h">Where the shots come from</h2>
<div class="two"><div><h3 class="h3">${esc(poss)} shots</h3>${halfPitchSvg(forShots, { cls: 'mg-us', label: `${poss} Premier League shots`, info, who })}<table class="duel kv"><tbody>${shotStats(forShots).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>
<div><h3 class="h3">Shots against ${esc(name)}</h3>${halfPitchSvg(againstShots, { cls: 'mg-them', label: `Premier League shots against ${name}`, info, who })}<table class="duel kv"><tbody>${shotStats(againstShots).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div></div></section>`,
    timing: `<section class="block" aria-labelledby="tb-h"><h2 class="h2" id="tb-h">When the goals come</h2>${timeBarsSvg(us.gfBy, us.gaBy, { avgF, avgA })}</section>`,
    state: `<section class="block" aria-labelledby="gs-h"><h2 class="h2" id="gs-h">Winning, drawing, losing</h2>
<p class="fine">How much of each match ${esc(name)} spend ahead, level and behind.</p>
<h3 class="h3">${esc(name)}</h3>${stateBar(st, stTot)}<h3 class="h3">Premier League average</h3>${stateBar(lgSt, lgSt.lead + lgSt.draw + lgSt.trail)}</section>`,
    homeAway: `<section class="block" aria-labelledby="ha-h"><h2 class="h2" id="ha-h">Home and away</h2><div class="table-wrap" data-allow-scroll><table class="players"><thead><tr><th scope="col"></th><th scope="col">P</th><th scope="col">Pts</th><th scope="col">Per match</th><th scope="col">Goals</th><th scope="col">xG</th><th scope="col">xG against</th></tr></thead><tbody>${ha}</tbody></table></div></section>`,
  };
}
export const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

/** The expected table (team page and the clubs index) */
export function expectedTable(S, us = null, href = null) {
  const xt = S.map((t) => `<tr${t === us ? ' class="us"' : ''}><td>${t.pos}</td><th scope="row">${href ? `<a href="${esc(href(t))}">${esc(t.short || t.name)}</a>` : esc(t.short || t.name)}</th><td>${t.P}</td><td>${t.pts}</td><td>${t.xpts.toFixed(1)}</td><td class="${t.pts - t.xpts >= 0 ? 'diff-up' : 'diff-down'}">${signed(t.pts - t.xpts, 1)}</td><td>${t.xpos}</td><td>${t.GF}–${t.GA}</td><td>${t.xgf.toFixed(1)}</td><td>${t.xga.toFixed(1)}</td><td>${signed(t.xgf - t.xga, 1)}</td></tr>`).join('');
  return `<div class="table-wrap" data-allow-scroll><table class="players xpts-table"><thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">Pts</th><th scope="col"><abbr title="Expected points">xPts</abbr></th><th scope="col"><abbr title="Points minus expected points">+/−</abbr></th><th scope="col"><abbr title="Position on expected points">xPos</abbr></th><th scope="col">Goals</th><th scope="col">xG</th><th scope="col"><abbr title="xG against">xGA</abbr></th><th scope="col"><abbr title="xG difference">xGD</abbr></th></tr></thead><tbody>${xt}</tbody></table></div>`;
}

export function teamPage(ctx) {
  const P = ctx.stats.pro;
  const S = P.seasons || [];
  const us = S.find((t) => String(t.id) === String(P.lfcEspn));
  if (!us) return '';
  const X = seasonParts(ctx, us, { name: 'Liverpool', forShots: P.usFor, againstShots: P.usAgainst });
  const pm = X.pm;
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Team</p>
${proNav('/stats/team/')}
<h1 class="page-title">Liverpool's season in numbers</h1>
<p class="lede">How good Liverpool's chances have been, how many they've given away, and where the points should have been: every Premier League match, shot by shot.</p>
${X.tiles}
</div>
<div class="wrap preview">
${compareTeamsSection(ctx)}
${X.trend.replace('<section class="block"', `<section class="block${ctx.stats?.compare?.pl ? '' : ' first'}"`)}
${X.shots}
${X.timing}
${X.state}
${X.homeAway}
<section class="block" aria-labelledby="xt-h"><h2 class="h2" id="xt-h">The expected table</h2>
<p class="fine">Every team's points from the quality of their chances: each match is played out from its shots (every shot's xG is its chance of going in), giving each side a chance of winning, drawing and losing. A team with more points than expected has finished well, kept well, or been lucky.</p>
${expectedTable(S, us, P.clubSlugs ? (t) => `/stats/clubs/${P.clubSlugs[t.id]}/` : null)}</section>
<p class="sources-note">Premier League only, from every match's commentary on ESPN: xG for each shot is Kop On's own estimate (from where and how the shot was taken), so it won't match Opta's exactly. Points and goals from ESPN. Updated after each match.</p>
</div>`;
  return layout(ctx, { path: '/stats/team/', active: '/stats/', title: "Liverpool's season stats", description: `Liverpool's Premier League season shot by shot: ${pm(us.xgf, us).toFixed(2)} xG per match, ${pm(us.xga, us).toFixed(2)} against, compared with the Premier League and Champions League averages and any club, plus the expected points table and shot maps.`, stats: true, pro: ctx.stats?.compare?.pl ? 'team.js' : undefined }, content);
}

// ---- compare two players -----------------------------------------------------------------------------------------------------
export function comparePage(ctx) {
  const P = ctx.stats.pro;
  const lfc = P.players.filter((p) => p.team === P.lfcTeam && p.mins >= MIN_MINUTES);
  const a = lfc.slice().sort((x, y) => (valueOf('xg', y) + valueOf('xa', y)) - (valueOf('xg', x) + valueOf('xa', x)))[0] || P.players[0];
  const b = P.players.filter((p) => groupOf(p) === groupOf(a) && p.team !== P.lfcTeam && p.mins >= MIN_MINUTES).sort((x, y) => (valueOf('xg', y) + valueOf('xa', y)) - (valueOf('xg', x) + valueOf('xa', x)))[0] || P.players[1];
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
    P.clubSlugs && ['/stats/premier-league/', 'Premier League stats', 'The table, every club in numbers and every player, each with his stats wheel.'],
    ['/stats/compare/', 'Compare players', 'Any two Premier League players side by side: radars, per-90 numbers and shot maps.'],
  ].filter(Boolean);
  return `<section class="block first" aria-labelledby="deep-h"><div class="section-head"><h2 id="deep-h">Deep stats</h2></div><div class="rooms">${cards.map(([h, t, d]) => `<article class="room"><a href="${h}"><h3>${esc(t)}</h3><p>${esc(d)}</p><span class="go">Open →</span></a></article>`).join('')}</div></section>`;
}

export { MEASURES };
