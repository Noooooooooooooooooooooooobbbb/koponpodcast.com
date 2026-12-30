// Live match centre: finds Liverpool's match that's on now (or about to start, or just
// finished) on ESPN and turns ESPN's match data into a small, tidy summary for the page.
//
// Only facts are used (score, clock, who scored, cards, substitutions, stats, line-ups);
// the action feed is written in the site's own words by the browser, not copied from
// ESPN's commentary.
import * as E from './stats/espn.mjs';
import { orderForFormation } from './fans/build.mjs';
import { shotList, momentum } from './match.mjs';
import { sameClub } from './stats/clubs.mjs';
import { formationSlots } from '../src/assets/fans-core.js';

const MIN = 60000;
// show the match from 75 min before kick-off until 2 h after the final whistle (a match is looked for up to 5 h after
// kick-off, which covers extra time and penalties)
export const WINDOW = { before: 75 * MIN, after: 2 * 60 * MIN, max: 5 * 60 * MIN };

// "English Premier League" → "Premier League" (as on the rest of the site)
export const compName = (c) => String(c || '').replace(/^(English|UEFA|Spanish)\s+/i, '').trim();

// "45'+2'" → "45+2'"
const minute = (clock) => String(clock?.displayValue || '').replace(/'\+(\d+)'/, '+$1\'').trim();
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

// What kind of moment a key event is (ESPN's own labels, sorted into a few kinds)
export function eventKind(k) {
  const t = `${k?.type?.type || ''} ${k?.type?.text || ''}`.toLowerCase();
  if (/start-delay|end-delay|\bdelay\b/.test(t)) return null; // injury stoppages: not shown
  // penalty shoot-out kicks are not goals in the match
  const missed = /(miss|saved|save|woodwork|post|crossbar|bar\b|wide|over)/;
  if (k?.shootout) return k.scoringPlay || (/scored|goal/.test(t) && !missed.test(t)) ? 'so-goal' : missed.test(t) ? 'so-miss' : null;
  if (/own.?goal/.test(t)) return 'own-goal';
  if (/penalty/.test(t) && !k?.scoringPlay && !/shootout/.test(t)) return missed.test(t) ? 'pen-miss' : null;
  if (k?.scoringPlay || /\bgoal\b/.test(t)) {
    if (/disallow|cancel|ruled out/.test(t)) return 'var';
    return /penalty/.test(t) ? 'pen-goal' : 'goal';
  }
  if (/second.?yellow|yellow.?red/.test(t)) return 'second-yellow';
  if (/red.?card/.test(t)) return 'red';
  if (/yellow.?card/.test(t)) return 'yellow';
  if (/substitution/.test(t)) return 'sub';
  if (/\bvar\b/.test(t)) return 'var';
  if (/kickoff|kick-off/.test(t)) return 'kickoff';
  // extra time first: "halftime-extra-time" is not the normal half-time
  if (/half.?time.?extra.?time|extra.?time.?half.?time/.test(t)) return 'et-ht';
  if (/start.?2nd.?half.?extra.?time/.test(t)) return 'et-2h';
  if (/start.?extra.?time/.test(t)) return 'et';
  if (/end.?extra.?time/.test(t)) return 'end-et';
  if (/shootout/.test(t)) return /end/.test(t) ? 'end' : 'shootout';
  if (/halftime|half-time/.test(t)) return 'ht';
  if (/start.?2nd.?half|second half begins/.test(t)) return '2h';
  if (/end.?regular.?time/.test(t)) return 'end-90';
  if (/end.?match|full.?time|match.?ends|end-game/.test(t)) return 'end';
  return null;
}

const shootout = (c) => num(c?.shootoutScore ?? c?.shootOutScore);
const teamOf = (c) => ({
  id: String(c?.team?.id ?? ''), name: c?.team?.displayName || c?.team?.name || '', short: c?.team?.shortDisplayName || c?.team?.displayName || '',
  abbr: c?.team?.abbreviation || '', logo: c?.team?.logos?.[0]?.href || c?.team?.logo || '', score: num(typeof c?.score === 'object' ? c?.score?.value ?? c?.score?.displayValue : c?.score),
  // the club's colours (ESPN's), for highlighting the better number of each stat
  color: hex(c?.team?.color), alt: hex(c?.team?.alternateColor),
});
const hex = (v) => (/^[0-9a-f]{6}$/i.test(String(v || '')) ? `#${String(v).toLowerCase()}` : '');

// [key, label, unit, which is better (1 more, -1 fewer, 0 neither), decimals]
// xG, big chances and shots in the box are Kop On's own, from ESPN's shot-by-shot commentary
const STAT_ROWS = [
  ['possessionPct', 'Possession', '%', 1], ['xg', 'Expected goals (xG)', '', 1, 2], ['totalShots', 'Shots', '', 1], ['shotsOnTarget', 'Shots on target', '', 1],
  ['big', 'Big chances', '', 1], ['box', 'Shots in the box', '', 1], ['blockedShots', 'Shots blocked', '', 0], ['wonCorners', 'Corners', '', 1],
  ['totalPasses', 'Passes', '', 1], ['passPct', 'Pass accuracy', '%', 1], ['crosses', 'Crosses (completed)', '', 1], ['longBalls', 'Long balls (completed)', '', 0],
  ['totalTackles', 'Tackles', '', 1], ['interceptions', 'Interceptions', '', 1], ['totalClearance', 'Clearances', '', 0], ['saves', 'Saves', '', 0],
  ['foulsCommitted', 'Fouls', '', -1], ['offsides', 'Offsides', '', -1], ['yellowCards', 'Yellow cards', '', -1], ['redCards', 'Red cards', '', -1],
];
export const BIG_CHANCE = 0.3; // a shot worth 0.3 xG or more

export function matchStats(sum, homeId, awayId, shots = []) {
  const teams = sum?.boxscore?.teams || [];
  const of = (id, side) => {
    const t = teams.find((x) => String(x.team?.id ?? '') === String(id));
    const m = Object.fromEntries((t?.statistics || []).map((s) => [s.name, num(s.displayValue ?? s.value)]));
    // ESPN gives pass accuracy as 0.8; work it out properly from the passes
    if (m.totalPasses) m.passPct = Math.round((100 * (m.accuratePasses || 0)) / m.totalPasses);
    else if (m.passPct != null && m.passPct <= 1) m.passPct = Math.round(m.passPct * 100);
    if (m.possessionPct != null) m.possessionPct = Math.round(m.possessionPct);
    if (m.totalCrosses != null) m.crosses = { v: m.accurateCrosses ?? 0, of: m.totalCrosses };
    if (m.totalLongBalls != null) m.longBalls = { v: m.accurateLongBalls ?? 0, of: m.totalLongBalls };
    if (shots.length || m.totalShots != null) {
      const mine = shots.filter((x) => x.side === side);
      m.xg = Math.round(mine.reduce((a, x) => a + (x.xg || 0), 0) * 100) / 100;
      m.big = mine.filter((x) => (x.xg || 0) >= BIG_CHANCE).length;
      m.box = mine.filter((x) => x.x != null && x.x >= 83 && x.y >= 21 && x.y <= 79).length;
    }
    return m;
  };
  const h = of(homeId, 'home'), a = of(awayId, 'away');
  const val = (v) => (v && typeof v === 'object' ? v.v : v);
  return STAT_ROWS.filter(([k]) => h[k] != null && a[k] != null).map(([key, label, unit = '', dir = 0, dp = 0]) => {
    const H = h[key], A = a[key];
    const hv = val(H), av = val(A);
    // the better side: 'home', 'away' or '' (level, or a stat where more isn't better or worse)
    const better = !dir || hv === av ? '' : (dir > 0 ? hv > av : hv < av) ? 'home' : 'away';
    return { key, label, unit, home: hv, away: av, ...(typeof H === 'object' ? { homeOf: H.of, awayOf: A.of } : {}), dp, better };
  })
    // before kick-off everything is 0: nothing worth showing
    .filter((r, _, all) => all.some((x) => x.home || x.away));
}

// Line-ups: starting XI in formation order, substitutes, who came on/off when, and cards
// One player's numbers in this match: ESPN's (goals, shots, fouls, cards, saves) and, from the
// shot-by-shot commentary, his xG, the chances he set up (key passes) and their xG (xA)
export function playerLine(p, side, shots = []) {
  const st = Object.fromEntries((p?.stats || []).map((x) => [x.name, num(x.value ?? x.displayValue)]));
  const name = p?.athlete?.displayName || '';
  const mine = shots.filter((x) => x.side === side.ha);
  const by = mine.filter((x) => x.player === name), set = mine.filter((x) => x.assist === name);
  if (!p?.stats?.length && !shots.length) return {};
  const r2 = (v) => Math.round(v * 100) / 100;
  const line = {
    g: st.totalGoals ?? by.filter((x) => x.o === 'goal').length, a: st.goalAssists ?? 0,
    sh: st.totalShots ?? by.length, sot: st.shotsOnTarget ?? 0,
    xg: r2(by.reduce((a, x) => a + (x.xg || 0), 0)), kp: set.length, xa: r2(set.reduce((a, x) => a + (x.xg || 0), 0)),
    fc: st.foulsCommitted ?? 0, fs: st.foulsSuffered ?? 0, off: st.offsides ?? 0,
  };
  if (/^G/.test(String(p?.position?.abbreviation || '').toUpperCase()) || st.saves > 0) { line.sv = st.saves ?? 0; line.gc = st.goalsConceded ?? 0; }
  return { st: line };
}

// goals, cards and substitutions for one player, from the match events
function marksFor(events, side) {
  const mine = events.filter((e) => e.team === side.ha);
  return (name) => {
    const m = {};
    for (const e of mine) {
      if (['goal', 'pen-goal'].includes(e.kind) && e.player === name) (m.goals ||= []).push(e.min);
      if (e.kind === 'own-goal' && e.player === name) (m.ownGoals ||= []).push(e.min);
      if (e.kind === 'yellow' && e.player === name) m.yellow = e.min;
      if ((e.kind === 'red' || e.kind === 'second-yellow') && e.player === name) m.red = e.min;
      if (e.kind === 'sub' && e.off === name) m.off = e.min;
      if (e.kind === 'sub' && e.on === name) m.on = e.min;
    }
    // own goals are credited to the other side in ESPN's events
    for (const e of events) if (e.kind === 'own-goal' && e.team !== side.ha && e.player === name) (m.ownGoals ||= []).push(e.min);
    return m;
  };
}

export function lineups(sum, side, events, shots = []) {
  const r = (sum?.rosters || []).find((x) => String(x.team?.id ?? '') === String(side.id)) || (sum?.rosters || []).find((x) => x.homeAway === side.ha);
  if (!r) return null;
  const list = (r.roster || []).filter((p) => p.athlete?.displayName);
  const marks = marksFor(events, side);
  const one = (p) => ({ name: p.athlete.displayName, aid: String(p.athlete.id ?? ''), num: String(p.jersey ?? ''), pos: String(p.position?.abbreviation || '').toUpperCase(), place: +p.formationPlace || 0, ...marks(p.athlete.displayName), ...playerLine(p, side, shots) });
  const formation = /^\d(-\d){2,4}$/.test(r.formation || '') ? r.formation : '';
  const sorted = list.filter((p) => p.starter).map(one).sort((a, b) => (a.place || 99) - (b.place || 99));
  if (!sorted.length) return null;
  // in the same order as the site's pitch positions for that formation (keeper first)
  const xi = sorted.length === 11 ? orderForFormation(sorted, formation || '4-3-3') : sorted;
  const subs = list.filter((p) => !p.starter).map(one).sort((a, b) => (a.on ? 0 : 1) - (b.on ? 0 : 1) || (+a.num || 99) - (+b.num || 99));
  return { formation, xi, subs };
}

// ---- line-ups from the Premier League's own match data ------------------------------------------
// The clubs announce their teams about 75 minutes before kick-off and the Premier League publishes
// them straight away; ESPN sometimes adds them much later. So when ESPN has no line-up yet, the live
// centre takes it from the Premier League. Its formation lists each row from right to left, keeper
// first, which is the order of the site's pitch positions. Each player also carries his Opta code,
// which is the same as Fantasy Premier League's player code (used for his stats wheel).
const PL_API = 'https://footballapi.pulselive.com/football';
let plFixture = null; // { espnId, id }

async function plJson(fetchImpl, url, signal) {
  const r = await fetchImpl(url, { headers: { accept: 'application/json' }, signal });
  if (!r.ok) throw new Error(`Premier League data: HTTP ${r.status}`);
  return r.json();
}

export function plTeamLists(fix, home, away, events = []) {
  const teams = fix?.teams || [], lists = fix?.teamLists || [];
  const out = { home: null, away: null };
  for (const side of [home, away]) {
    const t = teams.find((x) => sameClub(x.team?.name, side.name) || sameClub(x.team?.shortName, side.short) || sameClub(x.team?.name, side.short));
    const tl = t && lists.find((l) => String(l.teamId) === String(t.team.id));
    if (!tl?.lineup?.length) continue;
    const marks = marksFor(events, side);
    const one = (p) => ({ name: p.name?.display || `${p.name?.first || ''} ${p.name?.last || ''}`.trim(), aid: '', opta: String(p.altIds?.opta || '').replace(/^p/, ''), num: String(p.matchShirtNumber ?? p.info?.shirtNum ?? ''), pos: '', place: 0, ...marks(p.name?.display || '') });
    const byId = new Map(tl.lineup.map((p) => [p.id, p]));
    const rows = tl.formation?.players || [];
    const formation = /^\d(-\d){2,4}$/.test(tl.formation?.label || '') ? tl.formation.label : '';
    let xi = rows.flat().map((id) => byId.get(id)).filter(Boolean);
    if (xi.length !== 11 || !formation) xi = tl.lineup.slice().sort((a, b) => 'GDMF'.indexOf(a.matchPosition) - 'GDMF'.indexOf(b.matchPosition));
    xi = xi.map(one);
    if (xi.length === 11 && formation) { const roles = formationSlots(formation); xi.forEach((p, i) => { p.pos = roles[i]?.role || ''; p.place = i + 1; }); }
    const subs = (tl.substitutes || []).map(one).sort((a, b) => (a.on ? 0 : 1) - (b.on ? 0 : 1) || (+a.num || 99) - (+b.num || 99));
    out[side.ha] = { formation: xi.length === 11 ? formation : '', xi, subs, from: 'Premier League' };
  }
  return out;
}

/** The Premier League's own record of ESPN's match `ev` (null if it isn't a Premier League match) */
export async function plFixtureFor({ fetchImpl = globalThis.fetch, ev, home, away, signal = null, now = new Date() }) {
  if (!/premier league/i.test(`${ev?.league || ''}`) && !/eng\.1/.test(`${ev?.leagueSlug || ''}`)) return null;
  let id = plFixture?.espnId === ev.id ? plFixture.id : null;
  if (!id) {
    const k = Date.parse(ev.date);
    const hit = (j) => (j?.content || []).find((x) => Math.abs((x.kickoff?.millis || 0) - k) <= 3 * 3600e3
      && (x.teams || []).some((t) => sameClub(t.team?.name, home.name)) && (x.teams || []).some((t) => sameClub(t.team?.name, away.name)));
    // upcoming and live matches first; a finished one is among the most recent results
    let f = hit(await plJson(fetchImpl, `${PL_API}/fixtures?comps=1&page=0&pageSize=40&sort=asc&statuses=U,L`, signal));
    if (!f && now.getTime() > k) f = hit(await plJson(fetchImpl, `${PL_API}/fixtures?comps=1&page=0&pageSize=100&sort=desc&statuses=C`, signal));
    if (!f) return null;
    id = Math.round(f.id); plFixture = { espnId: ev.id, id };
  }
  return plJson(fetchImpl, `${PL_API}/fixtures/${id}?altIds=true`, signal);
}

/** The Premier League's line-ups for ESPN's match `ev` (null if it isn't a Premier League match or there are none yet) */
export async function plLineups({ fetchImpl = globalThis.fetch, ev, home, away, events = [], signal = null }) {
  const fix = await plFixtureFor({ fetchImpl, ev, home, away, signal });
  if (!fix) return null;
  const L = plTeamLists(fix, home, away, events);
  return L.home || L.away ? L : null;
}

// Each line-up player's Opta code, from the Premier League's team lists, matched by name
// (ESPN's line-ups have no Opta codes). Opta codes open a player's full match stats.
const foldName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** For Premier League matches, put each XI in the Premier League's own formation order (each row right to left),
 *  which is where the players actually stand, when every starter is matched to it by Opta code */
export function usePlFormation(lineups, fix, home, away) {
  const pl = plTeamLists(fix, home, away, []);
  for (const side of ['home', 'away']) {
    const ours = lineups?.[side], theirs = pl?.[side];
    if (!ours?.xi || ours.xi.length !== 11 || !theirs?.formation || theirs.xi.length !== 11 || ours.from === 'Premier League') continue;
    const byOpta = new Map(ours.xi.filter((p) => p.opta).map((p) => [p.opta, p]));
    const xi = theirs.xi.map((q) => byOpta.get(q.opta));
    if (xi.some((p) => !p) || new Set(xi).size !== 11) continue;
    xi.forEach((p, i) => { p.place = i + 1; if (theirs.xi[i].pos) p.pos = theirs.xi[i].pos; });
    ours.xi = xi;
    ours.formation = theirs.formation;
  }
  return lineups;
}

export function addOptaCodes(lineups, fix, home, away) {
  const pl = plTeamLists(fix, home, away, []);
  for (const side of ['home', 'away']) {
    const ours = lineups?.[side], theirs = pl?.[side];
    if (!ours || !theirs) continue;
    const pool = [...theirs.xi, ...theirs.subs].filter((p) => p.opta);
    for (const p of [...(ours.xi || []), ...(ours.subs || [])]) {
      if (p.opta) continue;
      const f = foldName(p.name), w = f.split(' '), last = w[w.length - 1];
      const exact = pool.filter((q) => foldName(q.name) === f);
      const near = exact.length ? exact : pool.filter((q) => { const k = foldName(q.name).split(' '); return k.includes(last) && k[0][0] === w[0]?.[0]; });
      const byNum = near.length > 1 ? near.filter((q) => q.num && q.num === p.num) : near;
      if (byNum.length === 1) p.opta = byNum[0].opta;
      else if (!near.length && p.num) { const n = pool.filter((q) => q.num === p.num); if (n.length === 1 && foldName(n[0].name).split(' ').includes(last)) p.opta = n[0].opta; }
    }
  }
  return lineups;
}

/** ESPN's match summary → what the live page shows */
export function liveSummary(sum, ev = {}) {
  const comp = sum?.header?.competitions?.[0] || {};
  const cs = comp.competitors || [];
  const H = cs.find((c) => c.homeAway === 'home') || cs[0], A = cs.find((c) => c.homeAway === 'away') || cs[1];
  const home = { ...teamOf(H), ha: 'home' }, away = { ...teamOf(A), ha: 'away' };
  const st = comp.status?.type || {};
  const state = st.state || 'pre';
  const sideOf = (k) => (String(k.team?.id ?? '') === home.id ? 'home' : String(k.team?.id ?? '') === away.id ? 'away' : null);

  const events = [];
  for (const k of sum?.keyEvents || []) {
    const kind = eventKind(k);
    if (!kind) continue;
    const ps = (k.participants || []).map((p) => p.athlete?.displayName).filter(Boolean);
    const e = { id: String(k.id ?? `${kind}-${events.length}`), kind, min: minute(k.clock), period: k.period?.number || null, team: sideOf(k) };
    if (['goal', 'pen-goal', 'own-goal', 'pen-miss', 'yellow', 'second-yellow', 'red', 'so-goal', 'so-miss'].includes(kind)) e.player = ps[0] || '';
    if (kind === 'goal' && ps[1]) e.assist = ps[1];
    if (kind === 'sub') { e.on = ps[0] || ''; e.off = ps[1] || ''; }
    if (kind === 'var') e.note = String(k.type?.text || '').replace(/^var\s*[-–:]\s*/i, '');
    events.push(e);
  }
  // the score after each goal (only if it adds up to the real score). ESPN may list an own goal
  // under either team, so both readings are tried.
  const tally = (ogForTeam) => {
    let h = 0, a = 0;
    const marks = [];
    for (const e of events) {
      if (!['goal', 'pen-goal', 'own-goal'].includes(e.kind) || !e.team) continue;
      const scorer = e.kind === 'own-goal' && !ogForTeam ? (e.team === 'home' ? 'away' : 'home') : e.team;
      if (scorer === 'home') h++; else a++;
      marks.push([e, [h, a], scorer]);
    }
    return { h, a, marks };
  };
  const scoreKnown = home.score != null && away.score != null;
  const fits = [tally(true), tally(false)].find((x) => !scoreKnown || (x.h === home.score && x.a === away.score));
  if (fits) for (const [e, sc, scorer] of fits.marks) { e.score = sc; e.for = scorer; }
  const postponed = /postpon|cancel|abandon|suspend/i.test(`${st.name || ''} ${st.description || ''}`);
  if (!scoreKnown && state !== 'pre' && !postponed) { home.score = fits.h; away.score = fits.a; }
  if (postponed && !events.some((e) => e.kind === 'kickoff')) { home.score = null; away.score = null; }

  const status = comp.status || {};
  const shots = state === 'pre' ? [] : shotList(sum, home, away);
  return {
    id: String(ev.id || sum?.header?.id || ''), comp: compName(ev.league || sum?.header?.league?.name || ''), kickoff: comp.date || ev.date || '',
    state, // pre | in | post
    detail: st.shortDetail || st.detail || '', // "34'", "HT", "FT", "Postponed"
    clock: status.displayClock || '', period: status.period || null,
    halftime: /half.?time/i.test(`${st.name || ''} ${st.description || ''}`),
    // the break before the second half of extra time
    etBreak: /half.?time/i.test(`${st.name || ''} ${st.description || ''}`) && ((status.period || 0) >= 3 || /extra|_et\b|overtime/i.test(`${st.name || ''} ${st.description || ''}`)),
    postponed,
    venue: sum?.gameInfo?.venue?.fullName || ev.venue || '',
    home, away, events,
    pens: shootout(H) != null && shootout(A) != null && (shootout(H) || shootout(A)) ? [shootout(H), shootout(A)] : null,
    stats: matchStats(sum, home.id, away.id, shots),
    lineups: { home: lineups(sum, home, events, shots), away: lineups(sum, away, events, shots) },
    // match graphics: every shot, and who was on top (from ESPN's commentary)
    shots,
    momentum: state === 'pre' ? null : momentum(sum, home, away),
  };
}

/** When the final whistle went: the latest timestamp in ESPN's match events and commentary (full time, or the end of
 *  extra time or penalties), else about 115 minutes after kick-off */
export function finalWhistle(sum, ev) {
  let last = 0;
  for (const x of [...(sum?.keyEvents || []), ...(sum?.commentary || [])]) {
    const t = Date.parse(x?.wallclock || x?.play?.wallclock || '');
    if (Number.isFinite(t) && t > last) last = t;
  }
  const ko = Date.parse(ev?.date || '');
  return last && (!Number.isFinite(ko) || last > ko) ? last : Number.isFinite(ko) ? ko + 115 * MIN : null;
}

const over = new Set(); // matches whose 2 hours after the final whistle are up (while the function stays warm)

// Which match to show: one in progress, else the nearest from 75 min before kick-off (up to 5 h after it)
export function pickMatch(fx, now = new Date(), skip = over) {
  const t = now.getTime();
  if (fx.live?.length) return fx.live[0];
  const all = [...(fx.upcoming || []), ...(fx.past || [])].filter((e) => !e.tbc && !e.postponed && Number.isFinite(Date.parse(e.date)));
  const near = all.filter((e) => { const k = Date.parse(e.date); return !skip.has(e.id) && t >= k - WINDOW.before && t <= k + WINDOW.max; });
  near.sort((x, y) => Math.abs(Date.parse(x.date) - t) - Math.abs(Date.parse(y.date) - t));
  return near[0] || null;
}

const brief = (e) => e && { id: e.id, date: e.date, tbc: !!e.tbc, comp: compName(e.league), home: { name: e.home?.name, short: e.home?.shortName || e.home?.name, logo: e.home?.logo || '' }, away: { name: e.away?.name, short: e.away?.shortName || e.away?.name, logo: e.away?.logo || '' }, hs: e.hs ?? null, as: e.as ?? null };

// Remembered between requests while the function stays warm, so the schedule isn't looked up every time
let picked = null; // { ev, until }

/** Everything /api/live returns */
export async function liveNow({ fetchImpl = globalThis.fetch, teamId = '364', now = new Date(), signal = null, fresh = false } = {}) {
  const espn = E.espnClient(fetchImpl, { signal, timeoutMs: 8000 });
  let ev = !fresh && picked && picked.until > now.getTime() && picked.team === teamId ? picked.ev : null;
  let fx = null;
  if (!ev) {
    fx = await E.teamFixtures(espn, teamId, now);
    ev = pickMatch(fx, now);
    picked = ev ? { ev, team: teamId, until: now.getTime() + 10 * MIN } : null;
  }
  if (!ev) {
    return { state: 'none', next: brief(fx?.upcoming?.[0]), last: brief(fx?.past?.[0]), updated: now.toISOString() };
  }
  const sum = await E.summary(espn, ev);
  const out = liveSummary(sum, ev);
  if (out.state === 'post') {
    const fw = finalWhistle(sum, ev);
    if (fw) out.finalWhistle = new Date(fw).toISOString();
    // two hours after the final whistle, the live centre moves on to the next match
    if (fw && now.getTime() - fw > WINDOW.after) {
      over.add(ev.id);
      picked = null;
      return liveNow({ fetchImpl, teamId, now, signal, fresh: true });
    }
  }
  // the Premier League's own record of the match: line-ups if ESPN has none yet, each player's
  // Opta code, and the match's Opta number for the player pop-up (a failure here never stops the page)
  try {
    const fix = await plFixtureFor({ fetchImpl, ev, home: out.home, away: out.away, signal, now });
    if (fix) {
      const om = String(fix.altIds?.opta || '').replace(/^g/, '');
      if (/^\d+$/.test(om)) out.optaMatch = om;
      if (out.optaMatch && out.state !== 'pre') { try { useOptaBig(out, await optaBigChances(fetchImpl, out.optaMatch, { signal })); } catch { /* Kop On's count stands */ } }
      if (out.state !== 'post' && (!out.lineups.home || !out.lineups.away)) {
        const pl = plTeamLists(fix, out.home, out.away, out.events);
        out.lineups = { home: out.lineups.home || pl.home, away: out.lineups.away || pl.away };
      }
      addOptaCodes(out.lineups, fix, out.home, out.away);
      usePlFormation(out.lineups, fix, out.home, out.away);
    }
  } catch { /* ESPN's answer stands */ }
  out.updated = now.toISOString();
  return out;
}

// ---- starting positions -------------------------------------------------------------------------------------
// After the final whistle, ESPN and the Premier League both show where players ended the match (a midfielder who
// dropped to full back when the full back came off is shown starting there). So the live centre records each team's
// starting positions once the line-ups are out and before the first substitution, and match pages use that record.
/** Each team's starting formation and XI in position order, or null if it can't be trusted (a substitute has come on) */
export function startShape(out) {
  if (!out || !['pre', 'in'].includes(out.state)) return null;
  if ((out.events || []).some((e) => e.kind === 'sub')) return null;
  const side = (lu) => (lu?.formation && lu.xi?.length === 11 ? { formation: lu.formation, xi: lu.xi.map((p) => ({ name: p.name, opta: p.opta || '', num: p.num || '' })) } : null);
  const home = side(out.lineups?.home), away = side(out.lineups?.away);
  return home && away ? { id: String(out.id), date: out.date || null, home, away } : null;
}

/** Put a line-up's starters back into their recorded starting positions (matched by Opta code, else by name) */
export function applyStartShape(lineups, shape) {
  for (const side of ['home', 'away']) {
    const ours = lineups?.[side], rec = shape?.[side];
    if (!ours?.xi || ours.xi.length !== 11 || !rec?.xi || rec.xi.length !== 11 || !rec.formation) continue;
    const left = [...ours.xi];
    const take = (q) => {
      const f = foldName(q.name), last = f.split(' ').pop();
      const i = [left.findIndex((p) => q.opta && p.opta === q.opta), left.findIndex((p) => foldName(p.name) === f), left.findIndex((p) => foldName(p.name).split(' ').pop() === last)].find((x) => x >= 0);
      return i == null || i < 0 ? null : left.splice(i, 1)[0];
    };
    const xi = rec.xi.map(take);
    if (xi.some((p) => !p)) continue;
    xi.forEach((p, i) => { p.place = i + 1; });
    ours.xi = xi;
    ours.formation = rec.formation;
  }
  return lineups;
}

// ---- Opta's team numbers (Premier League matches) ------------------------------------------------------------
// Big chances are Opta's (as in each player's pop-up: "big chances created"), so the team's total and the players'
// add up. Kop On's own count from ESPN's commentary (shots worth 0.3 xG or more) is only used when Opta's isn't there.
const SDP_MATCH = 'https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v1/matches';
/** Opta's big chances for each side of a Premier League match: { home: n, away: n }, or null */
export async function optaBigChances(fetchImpl, optaMatch, { signal = null, ms = 6000 } = {}) {
  if (!/^\d+$/.test(String(optaMatch || ''))) return null;
  const r = await fetchImpl(`${SDP_MATCH}/${optaMatch}/stats`, { headers: { Accept: 'application/json', Origin: 'https://www.premierleague.com', Referer: 'https://www.premierleague.com/' }, signal: signal || AbortSignal.timeout(ms) });
  if (!r.ok) return null;
  const j = await r.json();
  const out = {};
  for (const t of Array.isArray(j) ? j : []) {
    const side = /home/i.test(t?.side || '') ? 'home' : /away/i.test(t?.side || '') ? 'away' : null;
    const s = t?.stats || {};
    if (side && (s.bigChanceScored != null || s.bigChanceMissed != null)) out[side] = (+s.bigChanceScored || 0) + (+s.bigChanceMissed || 0);
  }
  return out.home != null && out.away != null ? out : null;
}

/** Put Opta's big chances into a match's stats rows (and its totals, on match pages) */
export function useOptaBig(m, big) {
  if (!m || !big) return m;
  const row = (m.stats || []).find((s) => s.key === 'big');
  if (row) { row.home = big.home; row.away = big.away; row.opta = true; }
  if (m.totals?.home && m.totals?.away) { m.totals.home.big = big.home; m.totals.away.big = big.away; m.totals.optaBig = true; }
  m.optaBig = big;
  return m;
}

export function _resetLiveCache() { picked = null; plFixture = null; over.clear(); }
