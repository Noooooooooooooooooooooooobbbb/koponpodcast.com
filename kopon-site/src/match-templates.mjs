// Match pages (/stats/matches/<slug>/) for recent results, and the line-up pieces of the
// match previews: both teams' last XI, and Pick Your Team with the fans' XI so far.
// Everything from an API is escaped.
import { esc, jsonForScript } from '../lib/text.mjs';
import { layout } from './templates.mjs';
import { compName } from './stats-templates.mjs';
import { face } from './assets/fans-ui.js';
import { formationSlots, pitchPos, PITCH_LINES } from './assets/fans-core.js';
import { feedHtml, withHalfTimeScore, statsRowsHtml } from './assets/live-core.js';
import { matchGraphics } from './assets/match-graphics.js';
import { ratingsBlock } from './fans-templates.mjs';

const UK = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...opts });
const safe = (opts) => (d) => { const t = new Date(d); return d && Number.isFinite(t.getTime()) ? UK(opts).format(t) : ''; };
const fmtDay = safe({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = safe({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const crest = (url, size = 24) => (url && /^https:\/\//.test(url) ? `<img class="crest" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">` : `<span class="crest crest-blank" style="width:${size}px;height:${size}px" aria-hidden="true"></span>`);
const PARTICLES = /^(van|von|de|da|di|del|der|dos|le|la|el|al|ten|ter|mac|mc)$/i;
const shortName = (name) => { const w = String(name || '').trim().split(/\s+/); return w.length > 2 && PARTICLES.test(w[w.length - 2]) ? w.slice(-2).join(' ') : w[w.length - 1] || ''; };
export const reportPath = (r) => `/stats/matches/${r.slug}/`;

// Liverpool's squad photos (from the fan zone), found by name
export function photoFinder(ctx) {
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const squad = (ctx.stats?.fans?.squad || []).filter((p) => p.photo);
  const exact = new Map(squad.map((p) => [fold(p.name), p]));
  return (name) => {
    const f = fold(name);
    if (exact.has(f)) return exact.get(f).photo;
    const w = f.split(' '), last = w[w.length - 1];
    const hit = squad.find((p) => { const k = fold(p.name).split(' '); return k[k.length - 1] === last && k[0][0] === w[0]?.[0]; });
    return hit?.photo || '';
  };
}

// Tapping a player on any pitch opens his pop-up (pitch-tap.js): his numbers in that match where we
// have them, his stats wheel and his season. Each player carries what the pop-up needs; the club
// and the match are on the pitch itself.
const minsOf = (p, starter) => {
  const at = (v) => parseInt(String(v || '').replace(/\D.*$/, ''), 10);
  if (starter) return p.off ? Math.min(90, at(p.off)) : 90;
  return p.on ? Math.max(1, (p.off ? at(p.off) : 90) - at(p.on)) : 0;
};
export function tapObj(p, { starter = true, photo = '', withMatch = true } = {}) {
  const d = { name: p.name, num: p.num || '', opta: p.opta || '', photo: photo || '' };
  if (withMatch && p.st) { d.st = p.st; d.mins = p.stMins ?? minsOf(p, starter); }
  return d;
}
export function tapData(p, opts = {}) { return esc(JSON.stringify(tapObj(p, opts))); }
// matches saved before each player's line was kept: take it from the match's player stats table
export function withLines(lu, rows) {
  if (!rows?.length) return;
  const by = new Map(rows.map((x) => [x.n, x]));
  for (const p of [...(lu.xi || []), ...(lu.subs || [])]) {
    const x = by.get(p.name);
    if (p.st || !x) continue;
    p.st = { g: x.g || 0, a: x.a || 0, sh: x.sh || 0, sot: x.so || 0, xg: x.xg || 0, kp: x.kp || 0, xa: x.xa || 0, fc: x.fc || 0, fs: x.fd || 0, off: x.of || 0, ...(/goal/i.test(x.pos || '') ? { sv: x.sv || 0 } : {}) };
    p.stMins = x.m;
  }
}
/** what a pitch tells the pop-up about its club and match */
export function tapContext({ club = '', abbr = '', team = 'us', vs = '', optaMatch = '', pl = null } = {}) {
  return esc(JSON.stringify({ club, abbr, team, vs, optaMatch, pl }));
}

/** A starting XI on a small pitch. `team` is 'us' or 'opp' (for the face colours). `tap`: tapContext() to make the players tappable */
export function xiPitch(lu, { team = 'us', label = '', photo = () => '', tap = '', withMatch = true } = {}) {
  if (!lu?.xi?.length) return '';
  const said = (p) => [p.goals?.length ? `${p.goals.length} goal${p.goals.length > 1 ? 's' : ''}` : '', p.red ? 'sent off' : p.yellow ? 'booked' : '', p.off ? `substituted ${p.off}` : ''].filter(Boolean).join(', ');
  const listText = `<p class="visually-hidden">${esc(label)}: ${esc(lu.xi.map((p) => `${p.name}${said(p) ? ` (${said(p)})` : ''}`).join('; '))}.</p>`;
  if (lu.xi.length !== 11) return `<ol class="xi-list">${lu.xi.map((p) => `<li>${esc(p.num ? `${p.num} ` : '')}${esc(p.name)}</li>`).join('')}</ol>`;
  const slots = formationSlots(lu.formation || '4-3-3');
  const marks = (p) => {
    const b = [];
    for (let i = 0; i < (p.goals || []).length; i++) b.push('<span class="lv-m-goal">⚽</span>');
    if (p.red) b.push('<span class="lv-card lv-card-r"></span>'); else if (p.yellow) b.push('<span class="lv-card lv-card-y"></span>');
    if (p.off) b.push(`<span class="lv-m-off">↓${esc(String(p.off).replace(/'$/, ''))}</span>`);
    return b.length ? `<span class="lv-marks" aria-hidden="true">${b.join('')}</span>` : '';
  };
  if (tap) {
    return `<div class="pitch pitch-mini pitch-tap" aria-label="${esc(label)}: tap a player for his stats" data-pl-ctx="${tap}">${PITCH_LINES}<ol class="spots">${lu.xi.map((p, i) => { const ph = team === 'us' ? photo(p.name) : ''; return `<li class="spot spot-ro lv-tap${p.off ? ' lv-was' : ''}" style="${pitchPos(slots[i] || { x: 0.5, y: 0.5 })}" data-pl="${tapData(p, { photo: ph, withMatch })}" tabindex="0" role="button" aria-label="${esc(p.name)}${said(p) ? ` (${esc(said(p))})` : ''}: stats">${face({ name: p.name, photo: ph }, { size: 'sm', team })}${p.num ? `<span class="spot-num" aria-hidden="true">${esc(p.num)}</span>` : ''}<span class="spot-name" aria-hidden="true">${esc(p.short || shortName(p.name))}</span>${marks(p)}</li>`; }).join('')}</ol></div>`;
  }
  return `<div class="pitch pitch-mini" role="img" aria-label="${esc(label)}">${PITCH_LINES}<ol class="spots" aria-hidden="true">${lu.xi.map((p, i) => `<li class="spot spot-ro${p.off ? ' lv-was' : ''}" style="${pitchPos(slots[i] || { x: 0.5, y: 0.5 })}">${face({ name: p.name, photo: team === 'us' ? photo(p.name) : '' }, { size: 'sm', team })}${p.num ? `<span class="spot-num">${esc(p.num)}</span>` : ''}<span class="spot-name">${esc(p.short || shortName(p.name))}</span>${marks(p)}</li>`).join('')}</ol></div>${listText}`;
}

// ---- match previews ---------------------------------------------------------------------
/** Both teams' line-ups from their last match */
export function lastXISection(ctx, p) {
  const L = p.lastXI;
  if (!L?.home && !L?.away) return '';
  const usId = String(ctx.stats?.team?.id || '364');
  const photo = photoFinder(ctx);
  const one = (side) => {
    const x = L[side], t = p[side], name = t.shortName || t.name;
    if (!x) return `<div><h3 class="h3">${esc(name)}</h3><p class="fine">Not available.</p></div>`;
    const b = x.basedOn, res = { W: 'won', L: 'lost', D: 'drew' }[b.r] || '';
    return `<div><h3 class="h3">${esc(name)} <span class="muted">${esc(x.formation)}</span></h3>
<p class="fine xi-based">${esc(res ? `${res[0].toUpperCase()}${res.slice(1)} ${b.gs[0]}–${b.gs[1]}` : '')} ${b.at === 'H' ? 'v' : 'at'} ${esc(b.opp)}, ${esc(compName(b.comp))}, ${esc(fmtDay(b.date))}</p>
${xiPitch(x, { team: String(t.id) === usId ? 'us' : 'opp', label: `${name} starting line-up v ${b.opp}`, photo, withMatch: false, tap: tapContext({ club: name, abbr: t.abbreviation || t.abbr || '', team: String(t.id) === usId ? 'us' : 'opp', pl: /premier league/i.test(p.comp || '') || null }) })}
${x.subsOn?.length ? `<p class="fine">Came on: ${esc(x.subsOn.join(', '))}.</p>` : ''}</div>`;
  };
  return `<section class="block" aria-labelledby="xi-h"><h2 class="h2" id="xi-h">Last time out: the line-ups</h2><p class="fine">How each side started their last match.</p>
<div class="two">${one('home')}${one('away')}</div></section>`;
}

/** Pick Your Team: a link to the picker, and the fans' XI so far (filled in by preview.js) */
export function pickTeamSection(ctx, p) {
  const L = ctx.stats?.fans?.lineup;
  if (!L || L.matchId !== p.id) return '';
  const squad = Object.fromEntries((ctx.stats.fans.squad || []).map((s) => [s.id, { name: s.name, short: s.short, num: s.num, photo: s.photo || '' }]));
  return `<section class="block pick-team" id="pick-team" aria-labelledby="pick-h"><h2 class="h2" id="pick-h">Pick your team</h2>
<div class="pick-row">
<div class="pick-cta"><p>Who should start ${L.isHome ? 'against' : 'at'} ${esc(L.opp.shortName)}? Choose your formation and your eleven, then see how your team compares with everyone else's.</p>
<p><a class="btn" href="/fans/lineup/">Pick your XI →</a></p>
<p class="fine" id="pick-count" aria-live="polite"></p></div>
<div class="pick-fans"><h3 class="h3">The fans' XI so far</h3><div id="fans-xi"><p class="fine">Loading the fans' picks…</p></div></div>
</div>
<script type="application/json" id="pick-data">${jsonForScript({ match: L.matchId, squad })}</script>
</section>`;
}

// ---- match pages ------------------------------------------------------------------------------
function keyNumbers(r, colours = {}) {
  const T = r.totals || {}, S = Object.fromEntries((r.stats || []).map((s) => [s.key, s]));
  const rows = [];
  const add = (key, label, h, a, unit = '', dp = 0) => { if (h != null && a != null) rows.push({ key, label, home: h, away: a, unit, dp }); };
  add('possessionPct', 'Possession', S.possessionPct?.home, S.possessionPct?.away, '%');
  if (T.home?.shots) add('xg', 'Chance quality (xG)', T.home.xg, T.away.xg, '', 2);
  add('totalShots', 'Shots', S.totalShots?.home, S.totalShots?.away);
  add('shotsOnTarget', 'Shots on target', S.shotsOnTarget?.home, S.shotsOnTarget?.away);
  if (T.home?.shots) add('big', 'Big chances', T.home.big, T.away.big);
  for (const k of ['wonCorners', 'passPct', 'totalPasses', 'totalTackles', 'saves', 'foulsCommitted', 'offsides', 'yellowCards', 'redCards']) if (S[k]) add(k, S[k].label, S[k].home, S[k].away, S[k].unit);
  if (!rows.length) return '';
  // the clubs' colours: from the match itself, or ESPN's list of every club's colours
  const club = (t) => ({ ...t, color: t.color || colours[t.id]?.color || '', alt: t.alt || colours[t.id]?.alt || '' });
  return statsRowsHtml({ home: club(r.home), away: club(r.away), stats: rows });
}

const goalsFor = (r, side) => (r.events || []).filter((e) => ['goal', 'pen-goal', 'own-goal'].includes(e.kind) && (e.for || e.team) === side);
function scorerLine(r, side) {
  const g = goalsFor(r, side);
  return g.length ? `<ul class="lv-scorers">${g.map((e) => `<li>${esc(shortName(e.player))} ${esc(e.min)}${e.kind === 'pen-goal' ? ' (pen)' : e.kind === 'own-goal' ? ' (og)' : ''}</li>`).join('')}</ul>` : '';
}

function subsList(lu, tap = '', photo = () => '', team = 'us') {
  const on = (lu?.subs || []).filter((p) => p.on);
  if (!on.length) return '';
  const txt = (p) => `${esc(p.name)} (${esc(p.on)}${p.goals?.length ? `, ${p.goals.length} goal${p.goals.length > 1 ? 's' : ''}` : ''})`;
  if (!tap) return `<p class="fine">Substitutes used: ${on.map(txt).join(', ')}.</p>`;
  return `<p class="fine subs-tap" data-pl-ctx="${tap}">Substitutes used: ${on.map((p) => `<button type="button" class="pl-link" data-pl="${tapData(p, { starter: false, photo: team === 'us' ? photo(p.name) : '' })}">${txt(p)}</button>`).join(', ')}.</p>`;
}

// Each player's numbers in the match: one table per team (columns only where there's something to show)
const PCOLS = [
  ['m', 'Min', 'Minutes played (estimated from substitution times)'], ['g', 'G', 'Goals'], ['a', 'A', 'Assists'],
  ['xg', 'xG', 'Expected goals: the chance quality of his shots'], ['xa', 'xA', 'Expected assists: the chance quality of the shots he set up'],
  ['sh', 'Sh', 'Shots'], ['so', 'SoT', 'Shots on target'], ['kp', 'KP', 'Key passes (passes that led to a shot)'], ['sv', 'Sv', 'Saves'],
  ['fd', 'FW', 'Fouls won'], ['fc', 'FC', 'Fouls committed'], ['of', 'Off', 'Offside'], ['rt', 'Rating', "Kop On's automatic rating out of 10, from the match stats"],
];
const POSN = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Attacker: 'FWD', Forward: 'FWD' };
const LETTER = { G: 'GK', D: 'DEF', M: 'MID', F: 'FWD' };
function playerTable(lines, label, sideClass, posOf = () => '') {
  const cols = PCOLS.filter(([k]) => k === 'm' || k === 'rt' || lines.some((p) => p[k] != null && +p[k] !== 0));
  const val = (p, k) => {
    const v = p[k];
    if (v == null) return '–';
    if (k === 'xg' || k === 'xa') return (+v).toFixed(2);
    if (k === 'rt') return (+v).toFixed(1);
    return String(v);
  };
  const cards = (p) => `${p.r ? '<span class="lv-card lv-card-r" role="img" aria-label="sent off"></span>' : p.y ? '<span class="lv-card lv-card-y" role="img" aria-label="booked"></span>' : ''}`;
  const sub = (p) => (!p.st ? `<span class="muted"> (on ${esc(p.on != null ? `${p.on}'` : 'as sub')})</span>` : p.off != null ? `<span class="muted"> (off ${esc(`${p.off}'`)})</span>` : '');
  return `<div class="table-wrap" data-allow-scroll><table class="players mp-table ${sideClass}"><caption class="visually-hidden">${esc(label)}</caption><thead><tr><th scope="col" class="c-player">Player</th><th scope="col">Pos</th>${cols.map(([k, h, t]) => `<th scope="col"><abbr title="${esc(t)}">${esc(h)}</abbr></th>`).join('')}</tr></thead><tbody>${lines.map((p) => `<tr${p.st ? '' : ' class="mp-sub"'}><th scope="row" class="c-player">${esc(p.n)}${cards(p)}${sub(p)}</th><td>${esc(POSN[p.pos] || posOf(p.n) || (p.st ? '–' : 'Sub'))}</td>${cols.map(([k]) => `<td${k === 'rt' ? ` class="mp-rt" style="--rt:${Math.max(0, Math.min(1, ((+p.rt || 6) - 4) / 5)).toFixed(2)}"` : ''}>${val(p, k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export function playerStatsSection(r, { squad = [] } = {}) {
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, '').trim();
  const letters = new Map(squad.map((p) => [fold(p.name), LETTER[p.letter] || '']));
  const ourPos = (name) => letters.get(fold(name)) || '';
  const P = r.players || {};
  if (!P.home?.length && !P.away?.length) return '';
  const order = r.ours === 'away' ? ['away', 'home'] : ['home', 'away'];
  return `<section class="block" aria-labelledby="ps-h"><h2 class="h2" id="ps-h">Player stats</h2>
${order.map((s) => (P[s]?.length ? `<h3 class="h3">${esc(r[s].short || r[s].name)}</h3>${playerTable(P[s], `${r[s].short || r[s].name} player stats`, s === r.ours ? 'mp-us' : 'mp-them', s === r.ours ? ourPos : undefined)}` : '')).join('')}
<p class="fine">Goals, assists, shots, saves, fouls, offsides and cards from ESPN. Minutes are estimated from substitution times. xG, xA, key passes and the rating are Kop On's own, worked out from the match commentary and stats. Hover over (or tap) a column heading to see what it means.</p></section>`;
}

export function matchPage(ctx, r) {
  const { config } = ctx;
  const path = reportPath(r);
  const hn = r.home.short || r.home.name, an = r.away.short || r.away.name;
  const score = `${r.home.score}–${r.away.score}`;
  const title = `${hn} ${score} ${an}`;
  const verdict = { W: 'win', L: 'defeat', D: 'draw' }[r.r] || 'result';
  const xgLine = r.totals?.home?.shots ? ` Chance quality (xG): ${r.home.short} ${(+r.totals.home.xg).toFixed(2)}, ${r.away.short} ${(+r.totals.away.xg).toFixed(2)}.` : '';
  const desc = `${title} (${compName(r.comp)}, ${fmtDay(r.date)}): shot map, chance quality, momentum, stats and line-ups.${xgLine}`;
  const m = withHalfTimeScore({ ...r, events: (r.events || []).map((e) => ({ ...e })), state: 'post' });
  // the key moments, in order (feedHtml lists newest first, so it gets them reversed)
  const moments = feedHtml({ ...m, events: [...m.events].reverse() }, { ours: r.ours });
  const photo = photoFinder(ctx);
  const rate = (ctx.stats?.fans?.rate || []).find((x) => String(x.matchId) === String(r.id));
  const rateOpen = !!rate && Date.parse(rate.closes) > new Date(ctx.builtAt || Date.now()).getTime();
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Match</p>
<p class="kicker">${esc(compName(r.comp))} · ${esc(fmtLong(r.date))}</p>
<div class="sb">
<h1 class="page-title sb-row"><span class="sb-team">${crest(r.home.logo, 80)}<span class="sb-name">${esc(hn)}</span></span><span class="sb-mid"><span class="sb-score">${esc(score)}</span><span class="sb-ft">${r.pens ? 'Penalties' : /aet|extra/i.test(r.detail || '') ? 'After extra time' : 'Full time'}</span></span><span class="sb-team">${crest(r.away.logo, 80)}<span class="sb-name">${esc(an)}</span></span></h1>
<div class="sb-row sb-scorers"><div>${scorerLine(r, 'home')}</div><div></div><div>${scorerLine(r, 'away')}</div></div>
</div>
<p class="match-meta sb-meta">${[r.pens ? `${r.pens[0]}–${r.pens[1]} on penalties` : '', r.venue, r.referee ? `Referee: ${r.referee}` : '', r.attendance ? `Attendance: ${(+r.attendance).toLocaleString('en-GB')}` : ''].filter(Boolean).map(esc).join(' · ')}</p>
</div>
<div class="wrap preview">
${rate ? `<p class="fz-band fz-inline"><span class="kicker">Fan zone</span><a href="#ratings">${rateOpen ? `Rate the players from this ${esc(verdict)}` : 'Player ratings'} ↓</a></p>` : ''}
<section class="block first" aria-labelledby="nums-h"><h2 class="h2" id="nums-h">Key numbers</h2>${keyNumbers(r, ctx.stats?.colours || {})}</section>
${(r.shots?.length || r.momentum) ? `<section class="block" aria-labelledby="g-h"><h2 class="h2" id="g-h">Match graphics</h2>${matchGraphics({ home: r.home, away: r.away }, { ours: r.ours, shots: r.shots || [], momentum: r.momentum })}</section>` : ''}
<section class="block" aria-labelledby="mo-h"><h2 class="h2" id="mo-h">Key moments</h2>${moments}</section>
${r.lineups?.home || r.lineups?.away ? `<section class="block" aria-labelledby="lu-h"><h2 class="h2" id="lu-h">Line-ups</h2><div class="two">${['home', 'away'].map((s) => { const lu = r.lineups[s], t = r[s]; return `<div><h3 class="h3">${esc(t.short)} <span class="muted">${esc(lu?.formation || '')}</span></h3>${lu ? (() => { const tm = s === r.ours ? 'us' : 'opp', o = r[s === 'home' ? 'away' : 'home']; withLines(lu, r.players?.[s]); const tap = tapContext({ club: t.short, abbr: t.abbr || '', team: tm, vs: o.short, optaMatch: r.optaMatch || '', pl: /premier league/i.test(r.comp || '') }); return `${xiPitch(lu, { team: tm, label: `${t.short} starting line-up`, photo, tap })}${subsList(lu, tap, photo, tm)}`; })() : '<p class="fine">Not available.</p>'}</div>`; }).join('')}</div></section>` : ''}
${playerStatsSection(r, { squad: ctx.stats?.fans?.squad || [] })}
${rate ? `<section class="block" id="ratings" aria-labelledby="rate-h"><h2 class="h2" id="rate-h">${rateOpen ? 'Rate the players' : 'Player ratings'}</h2><p class="fine">${rateOpen ? `Give every Liverpool player a mark out of 10 and pick your player of the match, then see what the other fans think. Ratings close ${esc(fmtLong(rate.closes))}.` : "Ratings for this match have closed. Here's what the fans thought."} Your ratings also count on the <a href="/fans/ratings/${esc(rate.slug)}/">fan zone ratings page</a>.</p>${ratingsBlock(ctx, rate, { embed: true })}</section>` : ''}
<p class="sources-note">Match data from ESPN. Chance quality, momentum and the descriptions are Kop On's own. <a href="/stats/">← All stats and fixtures</a></p>
</div>`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'SportsEvent', name: `${r.home.name} v ${r.away.name}`, startDate: r.date, url: config.siteUrl + path, sport: 'Football',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', homeTeam: { '@type': 'SportsTeam', name: r.home.name }, awayTeam: { '@type': 'SportsTeam', name: r.away.name },
    competitor: [{ '@type': 'SportsTeam', name: r.home.name }, { '@type': 'SportsTeam', name: r.away.name }],
    ...(r.venue ? { location: { '@type': 'Place', name: r.venue, address: r.venue } } : {}),
  };
  return layout(ctx, { path, active: '/stats/', title: `${title}: shot map and stats`, crumbTitle: title, description: desc, stats: true, fans: rate ? 'ratings' : undefined, jsonLd: [ld] }, content);
}
