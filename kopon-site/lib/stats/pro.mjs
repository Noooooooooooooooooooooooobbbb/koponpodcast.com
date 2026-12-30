// The deep stats: every Premier League player's season (Opta numbers via Fantasy Premier League),
// Liverpool players' match-by-match logs, and every Premier League shot this season (where it was taken,
// by whom, its chance quality and what happened, from ESPN's commentary).
//
//   fplPlayers(json)           → every player who has played: minutes, goals, xG, xA, tackles, recoveries…
//   fplLogs(fetch, ids, …)     → match-by-match numbers for chosen players (kept between builds, per gameweek)
//   compactShots(sum)          → one match's shots in a small form (kept between builds)
//   matchShotsToPlayers(…)     → each player's shots, key passes and big chances, matched by club and name
//   percentiles(players)       → per-90 percentiles against players in the same position (450+ minutes)
//   teamSeason(shotMatches, …) → each team's season: xG for and against by match, goals by time, expected points
import { shotList } from '../match.mjs';
import { sameClub } from './clubs.mjs';
import { BY_POS, percentilesAgainst, groupOf, keysFor, MIN_MINUTES as MIN } from '../../src/assets/pro-core.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const r2 = (v) => Math.round(v * 100) / 100;
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const POS = { 1: 'GK', 2: 'DEF', 3: 'MID', 4: 'FWD' };
export const MIN_MINUTES = MIN;

// ---- Fantasy Premier League (Opta) ---------------------------------------------------------------
/** Every player who has played this season, with the numbers the deep stats use */
export function fplPlayers(j) {
  if (!Array.isArray(j?.elements) || !Array.isArray(j?.teams)) throw new Error('unexpected answer from Fantasy Premier League');
  const teams = j.teams.map((t) => ({ id: t.id, name: t.name, short: t.short_name, code: t.code }));
  const players = j.elements.filter((e) => n(e.minutes) > 0).map((e) => ({
    id: e.id, code: e.code, first: e.first_name || '', second: e.second_name || '', web: e.web_name || '', known: e.known_name || '',
    team: e.team, pos: POS[e.element_type] || '', mins: n(e.minutes), starts: n(e.starts),
    g: n(e.goals_scored), a: n(e.assists), xg: r2(n(e.expected_goals)), xa: r2(n(e.expected_assists)), xgc: r2(n(e.expected_goals_conceded)),
    gc: n(e.goals_conceded), cs: n(e.clean_sheets), sv: n(e.saves), ps: n(e.penalties_saved), pm: n(e.penalties_missed), og: n(e.own_goals),
    tk: n(e.tackles), rec: n(e.recoveries), cbi: n(e.clearances_blocks_interceptions), dc: n(e.defensive_contribution),
    yc: n(e.yellow_cards), rc: n(e.red_cards), bps: n(e.bps), inf: n(e.influence), cre: n(e.creativity), thr: n(e.threat), ict: n(e.ict_index),
    num: e.squad_number ?? null,
  }));
  const done = (j.events || []).filter((ev) => ev.finished);
  return { teams, players, gw: done.length ? done[done.length - 1].id : 0 };
}

export const playerName = (p) => p.known || `${p.first} ${p.second}`.trim() || p.web;

/** Match-by-match numbers for the chosen players, fetched again only when a gameweek finishes */
export async function fplLogs(fetchImpl, ids, gw, cache = {}, { concurrency = 6 } = {}) {
  if (cache.gw !== gw) { cache.gw = gw; cache.p = {}; }
  cache.p ||= {};
  for (const k of Object.keys(cache.p)) if (!ids.includes(+k)) delete cache.p[k];
  const todo = ids.filter((id) => !cache.p[id]);
  let failed = 0;
  for (let i = 0; i < todo.length; i += concurrency) {
    await Promise.all(todo.slice(i, i + concurrency).map(async (id) => {
      try {
        const r = await fetchImpl(`https://fantasy.premierleague.com/api/element-summary/${id}/`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        cache.p[id] = (j.history || []).map((h) => ({
          gw: h.round, ko: h.kickoff_time, opp: h.opponent_team, home: !!h.was_home, hs: h.team_h_score, as: h.team_a_score,
          m: n(h.minutes), st: n(h.starts), g: n(h.goals_scored), a: n(h.assists), xg: r2(n(h.expected_goals)), xa: r2(n(h.expected_assists)), xgc: r2(n(h.expected_goals_conceded)),
          tk: n(h.tackles), rec: n(h.recoveries), cbi: n(h.clearances_blocks_interceptions), dc: n(h.defensive_contribution), sv: n(h.saves), bps: n(h.bps), yc: n(h.yellow_cards), rc: n(h.red_cards),
        }));
      } catch { failed++; }
    }));
  }
  return { logs: cache.p, failed };
}

// ---- Every Premier League shot (ESPN commentary) ------------------------------------------------------
const OUT = { goal: 'g', saved: 's', missed: 'm', blocked: 'b', post: 'p' };
export const OUTCOME = { g: 'goal', s: 'saved', m: 'missed', b: 'blocked', p: 'post' };

/** One match's shots and goals, small enough to keep for the whole season */
export function compactShots(sum) {
  const comp = sum?.header?.competitions?.[0];
  const cs = comp?.competitors || [];
  const H = cs.find((c) => c.homeAway === 'home'), A = cs.find((c) => c.homeAway === 'away');
  if (!H || !A) return null;
  const team = (c) => ({ id: String(c.team?.id ?? c.id ?? ''), name: c.team?.displayName || '', short: c.team?.shortDisplayName || c.team?.displayName || '', abbr: c.team?.abbreviation || '' });
  const h = team(H), a = team(A);
  const shots = shotList(sum, h, a);
  // goals with their minute (own goals too), from ESPN's key events
  const goals = (sum.keyEvents || []).filter((e) => e.scoringPlay || /goal/i.test(e.type?.type || '')).filter((e) => !/disallow|missed|saved/i.test(`${e.type?.type} ${e.type?.text}`)).map((e) => {
    const tid = String(e.team?.id ?? '');
    const m = String(e.clock?.displayValue || '').match(/^(\d+)'(?:\+(\d+)')?/);
    return [tid === h.id ? 0 : tid === a.id ? 1 : -1, m ? +m[1] + (m[2] ? Math.min(+m[2], 9) / 10 : 0) : null];
  }).filter(([s, m]) => s >= 0 && m != null);
  return {
    date: comp.date || sum.header?.competitions?.[0]?.date || '', h, a, hs: n(H.score?.value ?? H.score), as: n(A.score?.value ?? A.score),
    // [side 0 home / 1 away, minute, x, y, xG, outcome, player, assister, header, penalty]
    s: shots.map((x) => [x.side === 'home' ? 0 : 1, x.n, x.x, x.y, x.xg, OUT[x.o] || 'm', x.player, x.assist || '', x.head ? 1 : 0, x.pen ? 1 : 0]),
    goals,
  };
}

/** Each match's shots, kept between builds (finished matches never change) */
export async function leagueShots(espn, api, slug, finished, cache = {}, { maxNew = 150 } = {}) {
  if (cache.v !== 1) { cache.v = 1; cache.ev = {}; }
  const keep = new Set(finished.map((e) => String(e.id)));
  for (const id of Object.keys(cache.ev)) if (!keep.has(id)) delete cache.ev[id];
  const todo = finished.filter((e) => !cache.ev[e.id]).slice(0, maxNew);
  await Promise.all(todo.map(async (e) => {
    try { const c = compactShots(await espn.get(`${api}${slug}/summary?event=${e.id}`)); if (c && c.s.length) cache.ev[e.id] = c; } catch { /* next build */ }
  }));
  return Object.entries(cache.ev).map(([id, m]) => ({ id, ...m })).sort((x, y) => String(x.date).localeCompare(String(y.date)));
}

// ---- Matching ESPN's shots to FPL's players (by club and name) ------------------------------------------------
export function playerMatcher(fpl) {
  const byTeam = new Map();
  for (const p of fpl.players) {
    const list = byTeam.get(p.team) || []; list.push(p); byTeam.set(p.team, list);
  }
  const teamOf = (espnTeam) => fpl.teams.find((t) => sameClub(t.name, espnTeam.name) || sameClub(t.name, espnTeam.short) || sameClub(t.short, espnTeam.abbr));
  const memo = new Map();
  return (espnTeam, name) => {
    const key = `${espnTeam.id}|${name}`;
    if (memo.has(key)) return memo.get(key);
    const t = teamOf(espnTeam);
    const f = fold(name), w = f.split(' '), last = w[w.length - 1], first = w[0];
    let hit = null;
    if (t) {
      const list = byTeam.get(t.id) || [];
      const names = (p) => [fold(playerName(p)), fold(`${p.first} ${p.second}`), fold(p.web)];
      hit = list.find((p) => names(p).includes(f))
        || list.find((p) => { const s = fold(p.second).split(' '); return s.includes(last) && (fold(p.first)[0] === first[0] || fold(p.web) === last); })
        || list.find((p) => fold(p.web) === last || fold(p.web) === f)
        || list.find((p) => fold(p.second).split(' ').includes(last));
    }
    memo.set(key, hit || null);
    return hit || null;
  };
}

/** Each player's shots (with where they were taken), key passes and big chances, from every Premier League match */
export function shotsByPlayer(fpl, matches) {
  const find = playerMatcher(fpl);
  const out = new Map(); // fpl id → { sh, sot, box, head, bc, kp, npxg, shots: [...] }
  // kg, kxg, ka, kxa: goals, xG, assists and xA worked out from the commentary the same way as for Liverpool's cup and
  // European games, so the All comps stats wheel compares like with like
  const get = (id) => { if (!out.has(id)) out.set(id, { sh: 0, sot: 0, box: 0, head: 0, bc: 0, kp: 0, own: 0, kg: 0, kxg: 0, ka: 0, kxa: 0, shots: [] }); return out.get(id); };
  let matched = 0, total = 0;
  for (const m of matches) {
    for (const s of m.s) {
      const [side, min, x, y, xg, o, player, assist, head, pen] = s;
      const team = side ? m.a : m.h;
      total++;
      const p = player && find(team, player);
      if (p) {
        matched++;
        const P = get(p.id);
        P.sh++; if (o === 'g' || o === 's') P.sot++;
        if (x != null && x >= 83 && y >= 21 && y <= 79) P.box++;
        if (head) P.head++;
        if (xg >= 0.3 && !pen) P.bc++;
        if (!pen) P.own += xg;
        P.kxg += xg || 0; if (o === 'g') P.kg++;
        P.shots.push([m.id, min, x, y, xg, o, head, pen]);
      }
      const q = assist && find(team, assist);
      if (q) { const Q = get(q.id); Q.kp++; Q.kxa += xg || 0; if (o === 'g') Q.ka++; }
    }
  }
  for (const P of out.values()) { P.own = r2(P.own); P.kxg = r2(P.kxg); P.kxa = r2(P.kxa); }
  return { byId: out, matched, total };
}

// ---- Percentiles (the measures live in src/assets/pro-core.js, shared with the browser) -----------------------------
/** Percentile (0–100) of each player's per-90 numbers against everyone in his position with 450+ minutes */
export function percentiles(players) {
  // each player against his specialist role (or, with no role yet, his position)
  const groups = {};
  for (const p of players) { const g = groupOf(p); groups[g] ||= percentilesAgainst(players, g, keysFor(p)); }
  const out = new Map();
  for (const p of players) out.set(p.id, groups[groupOf(p)].of(p));
  return { of: (id) => out.get(id) || {}, pool: Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, g.size])) };
}
export const RADAR_BY_POS = BY_POS;

// ---- Team seasons (Premier League): xG for and against, goals by time, expected points ---------------------------------
// Chance of each score from the shots' xG (every shot is its own chance of a goal)
function goalDist(xgs) {
  let d = [1];
  for (const q0 of xgs) {
    const q = Math.min(0.99, Math.max(0, q0));
    const nd = new Array(d.length + 1).fill(0);
    for (let i = 0; i < d.length; i++) { nd[i] += d[i] * (1 - q); nd[i + 1] += d[i] * q; }
    d = nd;
  }
  return d;
}
export function matchOdds(hXg, aXg) {
  const H = goalDist(hXg), A = goalDist(aXg);
  let w = 0, dr = 0, l = 0;
  for (let i = 0; i < H.length; i++) for (let j = 0; j < A.length; j++) { const p = H[i] * A[j]; if (i > j) w += p; else if (i === j) dr += p; else l += p; }
  return { w, d: dr, l };
}

export function teamSeasons(matches) {
  const T = new Map();
  const get = (t) => { if (!T.has(t.id)) T.set(t.id, { id: t.id, name: t.name, short: t.short, abbr: t.abbr, P: 0, W: 0, D: 0, L: 0, GF: 0, GA: 0, xgf: 0, xga: 0, xpts: 0, pts: 0, games: [], gfBy: Array(7).fill(0), gaBy: Array(7).fill(0), home: { P: 0, pts: 0, xgf: 0, xga: 0, GF: 0, GA: 0 }, away: { P: 0, pts: 0, xgf: 0, xga: 0, GF: 0, GA: 0 }, state: { lead: 0, draw: 0, trail: 0 }, led: 0, leadDrop: 0, trailed: 0, trailPts: 0 }); return T.get(t.id); };
  const band = (min) => Math.min(6, Math.floor(Math.min(min, 95) / 15)); // 0–15, 15–30 … 75–90, 90+
  for (const m of matches) {
    const hx = m.s.filter((s) => s[0] === 0).map((s) => s[4]), ax = m.s.filter((s) => s[0] === 1).map((s) => s[4]);
    const o = matchOdds(hx, ax);
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    for (const [me, side, gf, ga, xf, xa, win, draw] of [[m.h, 0, m.hs, m.as, sum(hx), sum(ax), o.w, o.d], [m.a, 1, m.as, m.hs, sum(ax), sum(hx), o.l, o.d]]) {
      const t = get(me), opp = side ? m.h : m.a;
      const pts = gf > ga ? 3 : gf === ga ? 1 : 0, xp = 3 * win + draw;
      t.P++; t.GF += gf; t.GA += ga; t.xgf += xf; t.xga += xa; t.xpts += xp; t.pts += pts;
      if (pts === 3) t.W++; else if (pts === 1) t.D++; else t.L++;
      const where = side ? t.away : t.home;
      where.P++; where.pts += pts; where.xgf += xf; where.xga += xa; where.GF += gf; where.GA += ga;
      for (const [gs, min] of m.goals) (gs === side ? t.gfBy : t.gaBy)[band(min)]++;
      // minutes spent winning, drawing and losing (from the goal times)
      const ev = m.goals.map(([gs, min]) => [Math.min(min, 90), gs === side ? 1 : -1]).sort((a, b) => a[0] - b[0]);
      let diff = 0, at = 0;
      for (const [min, d] of ev) { const span = Math.max(0, min - at); t.state[diff > 0 ? 'lead' : diff < 0 ? 'trail' : 'draw'] += span; at = Math.max(at, min); diff += d; }
      t.state[diff > 0 ? 'lead' : diff < 0 ? 'trail' : 'draw'] += Math.max(0, 90 - at);
      // points dropped from winning positions, and won from losing ones
      let d2 = 0, wasUp = false, wasDown = false;
      for (const [, d] of ev) { d2 += d; if (d2 > 0) wasUp = true; if (d2 < 0) wasDown = true; }
      if (wasUp) { t.led++; t.leadDrop += 3 - pts; }
      if (wasDown) { t.trailed++; t.trailPts += pts; }
      t.games.push({ id: m.id, date: m.date, opp: opp.short || opp.name, oppAbbr: opp.abbr, home: !side, gf, ga, xgf: r2(xf), xga: r2(xa), xp: r2(xp), win: r2(win), draw: r2(draw) });
    }
  }
  const teams = [...T.values()].map((t) => ({ ...t, xgf: r2(t.xgf), xga: r2(t.xga), xpts: Math.round(t.xpts * 10) / 10 }));
  teams.sort((a, b) => b.pts - a.pts || (b.GF - b.GA) - (a.GF - a.GA) || b.GF - a.GF);
  const xOrder = [...teams].sort((a, b) => b.xpts - a.xpts);
  teams.forEach((t, i) => { t.pos = i + 1; t.xpos = xOrder.indexOf(t) + 1; });
  return teams;
}
