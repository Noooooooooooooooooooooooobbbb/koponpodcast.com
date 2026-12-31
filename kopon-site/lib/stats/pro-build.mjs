// Puts the deep stats together for the pages: every Premier League player (with percentiles and
// their shots), Liverpool players' match logs, and every team's season (xG, goals by time, expected points).
import { leagueShots, shotsByPlayer, percentiles, fplLogs, teamSeasons, playerName, fold, RADAR_BY_POS } from './pro.mjs';
import { sameClub } from './clubs.mjs';
import { slugify } from '../text.mjs';
import { fetchLineups, rolesFrom, sidesFrom, fitRole } from './roles.mjs';
import { fetchBirths } from './births.mjs';

export async function buildPro({ espn, api, fetchImpl, fpl, events, team, cache, now = new Date() }) {
  cache.shotlog ||= {};
  const matches = await leagueShots(espn, api, 'eng.1', events, cache.shotlog);
  if (!matches.length) throw new Error('no Premier League shots yet');
  const sp = shotsByPlayer(fpl, matches);
  const teamShort = new Map(fpl.teams.map((t) => [t.id, t.short]));
  const teamName = new Map(fpl.teams.map((t) => [t.id, t.name]));
  const lfc = fpl.teams.find((t) => sameClub(t.name, team.name) || sameClub(t.name, team.shortName));
  if (!lfc) throw new Error(`couldn't find ${team.name} in Fantasy Premier League`);

  const players = fpl.players.map((p) => {
    const s = sp.byId.get(p.id) || { sh: 0, sot: 0, box: 0, head: 0, bc: 0, kp: 0, kg: 0, kxg: 0, ka: 0, kxa: 0 };
    return { ...p, name: playerName(p), club: teamShort.get(p.team) || '', clubName: teamName.get(p.team) || '', sh: s.sh, sot: s.sot, box: s.box, head: s.head, bc: s.bc, kp: s.kp, kg: s.kg, kxg: s.kxg, ka: s.ka, kxa: s.kxa };
  });
  // specialist roles from the Premier League's line-ups (kept between builds; without them, positions are used)
  cache.plroles ||= {};
  let rolesError = null;
  try { await fetchLineups(fetchImpl, cache.plroles); } catch (err) { rolesError = err.message; }
  const roles = rolesFrom(cache.plroles);
  const sides = sidesFrom(cache.plroles, roles);
  for (const p of players) {
    const r = fitRole(roles.get(Number(p.code)), p.pos);
    if (r) p.role = r;
    if ((r === 'FB' || r === 'W') && sides.get(Number(p.code))) p.side = sides.get(Number(p.code));
  }
  // dates of birth from the Premier League's squad lists (kept between builds)
  cache.births ||= {};
  try { await fetchBirths(fetchImpl, fpl.teams.map((t) => t.code), cache.births, { now, want: players.filter((p) => p.mins > 0).map((p) => String(p.code)) }); } catch { /* the kept ones */ }
  for (const p of players) { const d = cache.births.dob?.[String(p.code)]; if (d) p.dob = d; }
  const P = percentiles(players);
  for (const p of players) p.pct = P.of(p.id);

  // a web address for each Liverpool player's page (unique)
  const used = new Set();
  const ours = players.filter((p) => p.team === lfc.id).sort((a, b) => b.mins - a.mins);
  for (const p of ours) {
    let s = slugify(p.name) || `player-${p.id}`;
    while (used.has(s)) s += '-2';
    used.add(s);
    p.slug = s;
  }
  cache.fpllogs ||= {};
  const { logs, failed } = await fplLogs(fetchImpl, ours.map((p) => p.id), fpl.gw, cache.fpllogs);

  // every player's shots (for the shot maps): [x, y, xG, outcome, header, penalty, minute, match]
  const shots = {};
  for (const [id, s] of sp.byId) if (s.shots.length) shots[id] = s.shots.map(([mid, min, x, y, xg, o, head, pen]) => [x, y, xg, o, head, pen, min, mid]);
  // matches, so a shot can say who it was against
  const matchInfo = Object.fromEntries(matches.map((m) => [m.id, { d: String(m.date).slice(0, 10), h: m.h.abbr || m.h.short, a: m.a.abbr || m.a.short, hs: m.hs, as: m.as }]));

  // Liverpool's shots for and against, for the team dashboard
  const lfcEspn = String(team.id);
  const usFor = [], usAgainst = [];
  for (const m of matches) {
    const side = m.h.id === lfcEspn ? 0 : m.a.id === lfcEspn ? 1 : -1;
    if (side < 0) continue;
    for (const s of m.s) (s[0] === side ? usFor : usAgainst).push([s[2], s[3], s[4], s[5], s[8], s[9], s[1], m.id, s[6]]);
  }

  const seasons = teamSeasons(matches);
  // every club's shots for and against, its Fantasy Premier League club and a web address, for the club pages
  const clubShots = {};
  for (const m of matches) {
    for (const [side, t] of [[0, m.h], [1, m.a]]) {
      const c = (clubShots[t.id] ||= { for: [], against: [] });
      for (const s of m.s) (s[0] === side ? c.for : c.against).push([s[2], s[3], s[4], s[5], s[8], s[9], s[1], m.id, s[6]]);
    }
  }
  const clubSlugs = {};
  const usedClub = new Set();
  for (const t of seasons) {
    const f = fpl.teams.find((x) => sameClub(x.name, t.name) || sameClub(x.name, t.short) || sameClub(x.short, t.short));
    if (f) t.fpl = f.id;
    let slug = slugify(t.name) || `club-${t.id}`;
    while (usedClub.has(slug)) slug += '-2';
    usedClub.add(slug);
    clubSlugs[t.id] = slug;
  }
  return {
    updated: now.toISOString(), gw: fpl.gw, lfcTeam: lfc.id, lfcEspn,
    teams: fpl.teams.map((t) => ({ id: t.id, name: t.name, short: t.short, code: t.code })),
    players, pool: P.pool, radar: RADAR_BY_POS,
    logs: Object.fromEntries(ours.map((p) => [p.id, logs[p.id] || []])), logsFailed: failed,
    shots, matchInfo, usFor, usAgainst, seasons, clubShots, clubSlugs,
    roleMatches: Object.keys(cache.plroles.fx || {}).length, rolesError, births: Object.keys(cache.births.dob || {}).length,
    shotMatches: matches.length, matchedShare: sp.total ? sp.matched / sp.total : 0,
  };
}

// Players on a slug-friendly name, for searching (compare page and leaderboards)
export const searchName = (p) => fold(`${p.name} ${p.web}`);
