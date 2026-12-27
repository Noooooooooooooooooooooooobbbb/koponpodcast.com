#!/usr/bin/env node
// Every Premier League player in one position, match by match, with Opta's numbers from the
// Premier League's own match data. Used for the weekly "How they compare" articles.
//
//   node scripts/opta-players.mjs --pos FWD [--min 300] [--out /tmp/fwd.json]
//
//   --pos   GK, DEF, MID or FWD (Fantasy Premier League's positions)
//   --min   only players with at least this many league minutes this season (default 300)
//   --out   where to write the JSON (default /tmp/opta-<pos>.json)
//
// For each player: name, club, position, season minutes, goals, assists and Fantasy Premier League's
// xG and xA, plus `games`: one entry per league game he played, newest last, with the date, the
// opponent, minutes, goals, assists and `opta`, every number Opta records for him in that game
// (totalScoringAtt = shots, ontargetScoringAtt = on target, bigChanceMissed, bigChanceCreated,
// expectedGoals, expectedAssists, totalPass/accuratePass, successfulFinalThirdPasses, totalTackle/
// wonTackle, interception, duelWon/duelLost, aerialWon/aerialLost, ballRecovery, touches,
// wonContest = dribbles completed, saves, goalsConceded, minsPlayed and about 250 more).
// In the sandbox: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node scripts/opta-players.mjs …
import { writeFile } from 'node:fs/promises';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]] : a), []));
const POS = { GK: 1, DEF: 2, MID: 3, FWD: 4 };
const pos = String(args.pos || '').toUpperCase();
if (!POS[pos]) { console.error('Use --pos GK, DEF, MID or FWD'); process.exit(1); }
const minMins = +(args.min ?? 300);
const out = args.out || `/tmp/opta-${pos.toLowerCase()}.json`;

const FPL = { 'user-agent': 'Mozilla/5.0' };
const PL = { 'user-agent': 'Mozilla/5.0', origin: 'https://www.premierleague.com', referer: 'https://www.premierleague.com/' };
async function get(url, headers) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers }); if (r.ok) return JSON.parse(await r.text()); } catch { /* try again */ }
    await new Promise((r) => setTimeout(r, 600 * (i + 1)));
  }
  return null;
}
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

const boot = await get('https://fantasy.premierleague.com/api/bootstrap-static/', FPL);
const fixtures = await get('https://fantasy.premierleague.com/api/fixtures/', FPL);
if (!boot || !fixtures) { console.error('Fantasy Premier League did not answer. Try again in a few minutes.'); process.exit(1); }
const team = Object.fromEntries(boot.teams.map((t) => [t.id, t]));
const fixtureById = new Map(fixtures.map((f) => [f.id, f]));

// this season's finished league matches and their Opta match ids (pages of 40; bigger pages time out)
const seasonStart = Math.min(...fixtures.filter((f) => f.kickoff_time).map((f) => Date.parse(f.kickoff_time))) - 3 * 864e5;
const matches = [];
for (let page = 0; page < 12; page++) {
  const r = await get(`https://footballapi.pulselive.com/football/fixtures?comps=1&page=${page}&pageSize=40&sort=desc&statuses=C&altIds=true`, PL);
  if (!r?.content?.length) break;
  matches.push(...r.content.filter((m) => m.kickoff.millis >= seasonStart));
  if (r.content.at(-1).kickoff.millis < seasonStart) break;
}
const abbr = (t) => t.team.club?.abbr || t.team.shortName;
const optaId = (m) => String(m.altIds?.opta || '').replace(/^g/, '');
const matchFor = (home, away, date) => matches.find((m) => day(m.kickoff.millis) === date && abbr(m.teams[0]) === home && abbr(m.teams[1]) === away)
  || matches.find((m) => day(m.kickoff.millis) === date && (abbr(m.teams[0]) === home || abbr(m.teams[1]) === away));

const players = boot.elements.filter((e) => e.element_type === POS[pos] && e.minutes >= minMins);
console.error(`${players.length} ${pos} players with ${minMins}+ minutes; ${matches.length} finished league matches`);
let missing = 0;
const result = [];
const queue = [...players];
async function worker() {
  for (let e; (e = queue.shift());) {
    const s = await get(`https://fantasy.premierleague.com/api/element-summary/${e.id}/`, FPL);
    const games = [];
    for (const h of s?.history || []) {
      if (!h.minutes) continue;
      const f = fixtureById.get(h.fixture);
      const date = h.kickoff_time.slice(0, 10);
      const m = f ? matchFor(team[f.team_h].short_name, team[f.team_a].short_name, date) : null;
      let opta = null;
      if (m) {
        const r = await get(`https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v1/matches/${optaId(m)}/players/${e.code}/stats`, PL);
        if (r) { opta = {}; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !/^\d+$/.test(k)) opta[k] = v; return v; }); }
      }
      if (!opta) missing++;
      games.push({ gw: h.round, date, opp: `${h.was_home ? 'v' : 'at'} ${team[h.opponent_team].short_name}`, home: h.was_home, mins: h.minutes, goals: h.goals_scored, assists: h.assists, starts: h.starts, xg: +h.expected_goals, xa: +h.expected_assists, opta });
    }
    games.sort((a, b) => a.date.localeCompare(b.date));
    result.push({ id: e.id, code: e.code, name: `${e.first_name} ${e.second_name}`, web: e.web_name, club: team[e.team].short_name, clubName: team[e.team].name, pos, mins: e.minutes, goals: e.goals_scored, assists: e.assists, xg: +e.expected_goals, xa: +e.expected_assists, games });
    process.stderr.write('.');
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
result.sort((a, b) => b.mins - a.mins);
await writeFile(out, JSON.stringify({ made: new Date().toISOString(), pos, minMins, players: result }));
console.error(`\nwrote ${out}: ${result.length} players${missing ? `, ${missing} games without Opta numbers` : ''}`);
