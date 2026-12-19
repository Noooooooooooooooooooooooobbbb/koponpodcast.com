// A scouting report on the next opponent, for the fan zone:
//   form       — their last five matches: results, xG for and against, who scored
//   style      — how they play: possession, pressing, passing, directness, crossing, set pieces
//                (Premier League clubs: against every Premier League team, with ranks; others: from their last five)
//   performers — their five most dangerous players (Premier League clubs: Opta numbers and percentiles;
//                others: what they did in the last five matches)
import { shotList } from '../match.mjs';
import { playerLines, summary, sameName } from './espn.mjs';
import { sameClub } from './clubs.mjs';
import { valueOf, measure, MIN_MINUTES } from '../../src/assets/pro-core.js';
import { traitsFor } from './traits.mjs';

const r2 = (v) => Math.round(v * 100) / 100;
const sum = (a) => a.reduce((x, y) => x + y, 0);

// One of their matches, small enough to keep (finished matches never change)
function compactGame(s, e, teamId) {
  const comp = s?.header?.competitions?.[0];
  const cs = comp?.competitors || [];
  const H = cs.find((c) => c.homeAway === 'home'), A = cs.find((c) => c.homeAway === 'away');
  if (!H || !A) return null;
  const T = (c) => ({ id: String(c.team?.id ?? c.id ?? ''), name: c.team?.displayName || '', short: c.team?.shortDisplayName || c.team?.displayName || '', abbr: c.team?.abbreviation || '' });
  const h = T(H), a = T(A);
  const side = h.id === String(teamId) ? 'home' : a.id === String(teamId) ? 'away' : null;
  if (!side) return null;
  const shots = shotList(s, h, a);
  const box = (s.boxscore?.teams || []).find((t) => String(t.team?.id) === String(teamId));
  const st = {};
  for (const x of box?.statistics || []) { const v = parseFloat(x.value ?? x.displayValue); if (Number.isFinite(v)) st[x.name] = v; }
  const opp = side === 'home' ? a : h;
  const gf = +(side === 'home' ? H.score : A.score) || 0, ga = +(side === 'home' ? A.score : H.score) || 0;
  return {
    id: String(e.id), date: e.date, comp: e.league || '', at: side === 'home' ? 'H' : 'A', opp: opp.short || opp.name, oppAbbr: opp.abbr, oppLogo: (side === 'home' ? e.away : e.home)?.logo || '',
    gf, ga, r: gf > ga ? 'W' : gf < ga ? 'L' : 'D',
    xgf: r2(sum(shots.filter((x) => x.side === side).map((x) => x.xg))), xga: r2(sum(shots.filter((x) => x.side !== side).map((x) => x.xg))),
    st: { poss: st.possessionPct ?? null, passes: st.totalPasses ?? null, acc: st.accuratePasses ?? null, shots: st.totalShots ?? null, sot: st.shotsOnTarget ?? null, crosses: st.totalCrosses ?? null, long: st.totalLongBalls ?? null, tackles: st.totalTackles ?? null, corners: st.wonCorners ?? null },
    lines: (playerLines(s, teamId) || []).map((x) => ({ n: x.n, pos: x.pos, m: x.m, g: x.g, a: x.a, sh: x.sh, so: x.so, kp: x.kp ?? 0, xg: x.xg ?? 0, xa: x.xa ?? 0 })),
    scorers: shots.filter((x) => x.side === side && x.o === 'goal').map((x) => x.player).filter(Boolean),
  };
}

// The style words, from how a team ranks (1 = most) among the league's 20
const RANKED = [
  ['poss', 'Possession', (v) => `${Math.round(v)}%`, (r, n) => (r <= 5 ? 'Keep the ball' : r > n - 5 ? 'Happy without the ball' : '')],
  ['ppda', 'Pressing (PPDA)', (v) => v.toFixed(1), (r, n) => (r <= 5 ? 'Press high' : r > n - 5 ? 'Sit deep' : ''), 'Opposition passes allowed per defensive action: lower means more pressing'],
  ['passPct', 'Pass accuracy', (v) => `${Math.round(v)}%`, (r) => (r <= 4 ? 'Patient, accurate passing' : '')],
  ['longBalls', 'Long balls per match', (v) => v.toFixed(1), (r, n) => (r <= 5 ? 'Play long balls' : r > n - 4 ? 'Play it short' : '')],
  ['crosses', 'Crosses per match', (v) => v.toFixed(1), (r) => (r <= 5 ? 'Cross a lot' : '')],
  ['shots', 'Shots per match', (v) => v.toFixed(1), (r, n) => (r <= 5 ? 'Take a lot of shots' : r > n - 4 ? 'Take few shots' : '')],
  ['xgShot', 'Chance quality (xG per shot)', (v) => v.toFixed(2), (r) => (r <= 5 ? 'Work good chances' : '')],
  ['xgSp', 'Set-piece xG per match', (v) => v.toFixed(2), (r) => (r <= 5 ? 'Dangerous from set pieces' : '')],
  ['xga', 'xG against per match', (v) => v.toFixed(2), (r, n) => (r <= 5 ? 'Hard to break down' : r > n - 5 ? 'Give chances away' : '')],
  ['tackles', 'Tackles per match', (v) => v.toFixed(1), (r) => (r <= 4 ? 'Tackle a lot' : '')],
];

export function styleFromRanks(ranks, team) {
  const t = ranks?.teams?.find((x) => String(x.id) === String(team.id)) || ranks?.teams?.find((x) => sameClub(x.name, team.name));
  if (!t) return null;
  const n = ranks.teams.length;
  const rows = [], tags = [];
  for (const [k, label, show, tag, note] of RANKED) {
    const v = t.v[k], r = t.rank[k];
    if (v == null || !r) continue;
    rows.push({ k, label, value: show(v), rank: r, of: n, note: note || '' });
    const w = tag(r, n); if (w && !tags.includes(w)) tags.push(w);
  }
  return { from: 'league', league: 'Premier League', matches: t.P, rows, tags: tags.slice(0, 5) };
}

// Without league numbers: what their last five matches say
export function styleFromGames(games) {
  const avg = (f) => { const v = games.map(f).filter((x) => x != null && Number.isFinite(x)); return v.length ? sum(v) / v.length : null; };
  const poss = avg((g) => g.st.poss), passPct = avg((g) => (g.st.passes ? (g.st.acc / g.st.passes) * 100 : null));
  const long = avg((g) => g.st.long), crosses = avg((g) => g.st.crosses), shots = avg((g) => g.st.shots), tackles = avg((g) => g.st.tackles), corners = avg((g) => g.st.corners);
  const xgShot = (() => { const s = sum(games.map((g) => g.st.shots || 0)); return s ? sum(games.map((g) => g.xgf)) / s : null; })();
  const xga = avg((g) => g.xga);
  const rows = [
    poss != null && { k: 'poss', label: 'Possession', value: `${Math.round(poss)}%` },
    passPct != null && { k: 'passPct', label: 'Pass accuracy', value: `${Math.round(passPct)}%` },
    long != null && { k: 'longBalls', label: 'Long balls per match', value: long.toFixed(1) },
    crosses != null && { k: 'crosses', label: 'Crosses per match', value: crosses.toFixed(1) },
    shots != null && { k: 'shots', label: 'Shots per match', value: shots.toFixed(1) },
    xgShot != null && { k: 'xgShot', label: 'Chance quality (xG per shot)', value: xgShot.toFixed(2) },
    xga != null && { k: 'xga', label: 'xG against per match', value: xga.toFixed(2) },
    tackles != null && { k: 'tackles', label: 'Tackles per match', value: tackles.toFixed(1) },
    corners != null && { k: 'corners', label: 'Corners won per match', value: corners.toFixed(1) },
  ].filter(Boolean);
  const tags = [];
  if (poss != null) tags.push(poss >= 56 ? 'Keep the ball' : poss <= 44 ? 'Happy without the ball' : 'Share the ball');
  if (long != null && long >= 60) tags.push('Play long balls'); else if (long != null && long <= 40) tags.push('Play it short');
  if (crosses != null && crosses >= 20) tags.push('Cross a lot');
  if (xgShot != null && xgShot >= 0.13) tags.push('Work good chances');
  if (xga != null) { if (xga <= 0.9) tags.push('Hard to break down'); else if (xga >= 1.7) tags.push('Give chances away'); }
  return rows.length ? { from: 'games', matches: games.length, rows, tags: tags.slice(0, 5) } : null;
}

// Their five most dangerous players
export function performersFromPro(pro, team, out = []) {
  const ft = pro?.teams?.find((t) => sameClub(t.name, team.name) || sameClub(t.name, team.shortName) || sameClub(t.short, team.short));
  if (!ft) return null;
  const doubt = (name) => out.find((o) => sameName(o.name, name));
  const list = pro.players.filter((p) => p.team === ft.id && p.mins >= 270 && p.pos !== 'GK')
    .map((p) => ({ p, score: (p.xg + p.xa) / Math.max(p.mins, 450) * 90 * 0.6 + (p.g + p.a) / Math.max(p.mins, 450) * 90 * 0.4 }))
    .sort((a, b) => b.score - a.score).slice(0, 5);
  return {
    from: 'pro', gw: pro.gw,
    list: list.map(({ p }) => {
      // his two best measures against his position
      const best = Object.entries(p.pct || {}).filter(([, q]) => q != null && q >= 70).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, q]) => ({ k, label: measure(k)[1], q, v: valueOf(k, p) }));
      const o = doubt(p.name);
      return { name: p.name, pos: p.pos, mins: p.mins, starts: p.starts, g: p.g, a: p.a, xg: p.xg, xa: p.xa, sh: p.sh, kp: p.kp, xgi90: r2(((p.xg + p.xa) * 90) / p.mins), small: p.mins < MIN_MINUTES, best, out: o ? (o.chance != null ? `${o.chance}% chance of playing` : o.why || 'Doubtful') : '' };
    }),
  };
}

export function performersFromGames(games, out = []) {
  const P = new Map();
  for (const g of games) for (const x of g.lines) {
    const p = P.get(x.n) || { name: x.n, pos: x.pos, m: 0, apps: 0, g: 0, a: 0, sh: 0, so: 0, kp: 0, xg: 0, xa: 0 };
    p.apps++; p.m += x.m; p.g += x.g; p.a += x.a; p.sh += x.sh; p.so += x.so; p.kp += x.kp; p.xg += x.xg; p.xa += x.xa; p.pos ||= x.pos;
    P.set(x.n, p);
  }
  const list = [...P.values()].filter((p) => p.m >= 90 && !/goal/i.test(p.pos || ''))
    .map((p) => ({ ...p, score: p.g * 3 + p.a * 2 + p.xg * 2 + p.xa * 2 + p.so * 0.5 + p.kp * 0.3 }))
    .sort((a, b) => b.score - a.score).slice(0, 5);
  return { from: 'games', matches: games.length, list: list.map((p) => { const o = out.find((x) => sameName(x.name, p.name)); return { name: p.name, pos: p.pos, mins: p.m, apps: p.apps, g: p.g, a: p.a, sh: p.sh, sot: p.so, kp: p.kp, xg: r2(p.xg), xa: r2(p.xa), out: o ? (o.chance != null ? `${o.chance}% chance of playing` : o.why || 'Doubtful') : '' }; }) };
}

/** The whole report for the next match against `opp` */
export async function buildScout({ espn, ev, opp, oppFix, ranks, uclRanks = null, pro, out = [], cache = {}, now = new Date() }) {
  cache.ev ||= {};
  const before = Date.parse(ev.date);
  const last = (oppFix?.past || []).filter((e) => e.done && e.hs != null && Date.parse(e.date) < before).slice(0, 5);
  const keep = new Set(last.map((e) => String(e.id)));
  for (const id of Object.keys(cache.ev)) if (!keep.has(id)) delete cache.ev[id];
  await Promise.all(last.filter((e) => !cache.ev[e.id]).map(async (e) => {
    try {
      const s = await summary(espn, e);
      const g = compactGame(s, e, opp.id);
      if (g && now.getTime() - Date.parse(e.date) > 6 * 3600000) cache.ev[e.id] = g;
      else if (g) cache.fresh = { ...(cache.fresh || {}), [e.id]: g };
    } catch { /* the rest of the report still works */ }
  }));
  const games = last.map((e) => cache.ev[e.id] || cache.fresh?.[e.id]).filter(Boolean);
  delete cache.fresh;
  const pl = /premier league/i.test(ev.league || '') || !!ranks?.teams?.some((t) => String(t.id) === String(opp.id));
  const style = (pl && styleFromRanks(ranks, opp)) || styleFromGames(games);
  // strengths, weaknesses and style: against the Premier League if they're in it, otherwise the Champions League
  const team = { id: opp.id, name: opp.name };
  const inUcl = uclRanks?.teams?.some((t) => String(t.id) === String(opp.id));
  let traits = null;
  try {
    traits = (pl && traitsFor({ ranks, team, seasons: pro?.seasons, pro, league: 'Premier League' }))
      || (inUcl && traitsFor({ ranks: uclRanks, team, league: 'Champions League' })) || null;
  } catch { traits = null; }
  const performers = (pro && performersFromPro(pro, opp, out)) || (games.length ? performersFromGames(games, out) : null);
  const W = games.filter((g) => g.r === 'W').length, D = games.filter((g) => g.r === 'D').length;
  const scorers = {};
  for (const g of games) for (const n of g.scorers) scorers[n] = (scorers[n] || 0) + 1;
  return {
    matchId: String(ev.id), kickoff: ev.date, comp: ev.league || '', home: ev.home.id !== String(opp.id) ? 'H' : 'A',
    opp: { id: String(opp.id), name: opp.name, short: opp.shortName || opp.name, abbr: opp.short || '', logo: opp.logo || '' },
    form: {
      games, W, D, L: games.length - W - D, GF: sum(games.map((g) => g.gf)), GA: sum(games.map((g) => g.ga)),
      xgf: r2(sum(games.map((g) => g.xgf))), xga: r2(sum(games.map((g) => g.xga))), cs: games.filter((g) => g.ga === 0).length, blanks: games.filter((g) => g.gf === 0).length,
      scorers: Object.entries(scorers).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, n]) => ({ name, n })),
    },
    style, traits, performers,
  };
}
