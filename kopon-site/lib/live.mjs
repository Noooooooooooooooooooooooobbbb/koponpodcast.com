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
export const WINDOW = { before: 75 * MIN, after: 4 * 60 * MIN }; // show the match from 75 min before kick-off to 4 h after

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
});

const STAT_ROWS = [
  ['possessionPct', 'Possession', '%'], ['totalShots', 'Shots'], ['shotsOnTarget', 'Shots on target'], ['wonCorners', 'Corners'],
  ['passPct', 'Pass accuracy', '%'], ['totalPasses', 'Passes'], ['saves', 'Saves'], ['foulsCommitted', 'Fouls'], ['offsides', 'Offsides'],
  ['yellowCards', 'Yellow cards'], ['redCards', 'Red cards'], ['totalTackles', 'Tackles'], ['interceptions', 'Interceptions'],
];

export function matchStats(sum, homeId, awayId) {
  const teams = sum?.boxscore?.teams || [];
  const of = (id) => {
    const t = teams.find((x) => String(x.team?.id ?? '') === String(id));
    const m = Object.fromEntries((t?.statistics || []).map((s) => [s.name, num(s.displayValue ?? s.value)]));
    // ESPN gives pass accuracy as 0.8; work it out properly from the passes
    if (m.totalPasses) m.passPct = Math.round((100 * (m.accuratePasses || 0)) / m.totalPasses);
    else if (m.passPct != null && m.passPct <= 1) m.passPct = Math.round(m.passPct * 100);
    if (m.possessionPct != null) m.possessionPct = Math.round(m.possessionPct);
    return m;
  };
  const h = of(homeId), a = of(awayId);
  return STAT_ROWS.filter(([k]) => h[k] != null && a[k] != null).map(([key, label, unit = '']) => ({ key, label, unit, home: h[key], away: a[key] }))
    // before kick-off everything is 0: nothing worth showing
    .filter((r, _, all) => all.some((x) => x.home || x.away));
}

// Line-ups: starting XI in formation order, substitutes, who came on/off when, and cards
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

export function lineups(sum, side, events) {
  const r = (sum?.rosters || []).find((x) => String(x.team?.id ?? '') === String(side.id)) || (sum?.rosters || []).find((x) => x.homeAway === side.ha);
  if (!r) return null;
  const list = (r.roster || []).filter((p) => p.athlete?.displayName);
  const marks = marksFor(events, side);
  const one = (p) => ({ name: p.athlete.displayName, aid: String(p.athlete.id ?? ''), num: String(p.jersey ?? ''), pos: String(p.position?.abbreviation || '').toUpperCase(), place: +p.formationPlace || 0, ...marks(p.athlete.displayName) });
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

/** The Premier League's line-ups for ESPN's match `ev` (null if it isn't a Premier League match or there are none yet) */
export async function plLineups({ fetchImpl = globalThis.fetch, ev, home, away, events = [], signal = null }) {
  if (!/premier league/i.test(`${ev?.league || ''}`) && !/eng\.1/.test(`${ev?.leagueSlug || ''}`)) return null;
  let id = plFixture?.espnId === ev.id ? plFixture.id : null;
  if (!id) {
    const j = await plJson(fetchImpl, `${PL_API}/fixtures?comps=1&page=0&pageSize=40&sort=asc&statuses=U,L`, signal);
    const k = Date.parse(ev.date);
    const f = (j?.content || []).find((x) => Math.abs((x.kickoff?.millis || 0) - k) <= 3 * 3600e3
      && (x.teams || []).some((t) => sameClub(t.team?.name, home.name)) && (x.teams || []).some((t) => sameClub(t.team?.name, away.name)));
    if (!f) return null;
    id = Math.round(f.id); plFixture = { espnId: ev.id, id };
  }
  const fix = await plJson(fetchImpl, `${PL_API}/fixtures/${id}?altIds=true`, signal);
  const L = plTeamLists(fix, home, away, events);
  return L.home || L.away ? L : null;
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
    stats: matchStats(sum, home.id, away.id),
    lineups: { home: lineups(sum, home, events), away: lineups(sum, away, events) },
    // match graphics: every shot, and who was on top (from ESPN's commentary)
    shots: state === 'pre' ? [] : shotList(sum, home, away),
    momentum: state === 'pre' ? null : momentum(sum, home, away),
  };
}

// Which match to show: one in progress, else the nearest within 75 min before kick-off to 4 h after
export function pickMatch(fx, now = new Date()) {
  const t = now.getTime();
  if (fx.live?.length) return fx.live[0];
  const all = [...(fx.upcoming || []), ...(fx.past || [])].filter((e) => !e.tbc && !e.postponed && Number.isFinite(Date.parse(e.date)));
  const near = all.filter((e) => { const k = Date.parse(e.date); return t >= k - WINDOW.before && t <= k + WINDOW.after; });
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
  // no line-ups from ESPN yet: try the Premier League's (a failure there never stops the live page)
  if (out.state !== 'post' && (!out.lineups.home || !out.lineups.away)) {
    try {
      const pl = await plLineups({ fetchImpl, ev, home: out.home, away: out.away, events: out.events, signal });
      if (pl) out.lineups = { home: out.lineups.home || pl.home, away: out.lineups.away || pl.away };
    } catch { /* ESPN's answer stands */ }
  }
  out.updated = now.toISOString();
  // a finished match stops being "the" match after 4 hours
  if (out.state === 'post' && now.getTime() - Date.parse(ev.date) > WINDOW.after) picked = null;
  return out;
}

export function _resetLiveCache() { picked = null; plFixture = null; }
