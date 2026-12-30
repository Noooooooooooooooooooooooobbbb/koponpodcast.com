import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { fplPlayers, fplLogs, compactShots, playerMatcher, shotsByPlayer, percentiles, matchOdds, teamSeasons } from '../lib/stats/pro.mjs';
import { valueOf, fmt, percentilesAgainst, BY_POS, MEASURES, pctWords, ALL_COMPS_KEYS, ROLES, groupOf, keysFor } from '../src/assets/pro-core.js';
import { slotRoles, slotSides, slimLineups, rolesFrom, sidesFrom, fitRole, roleFromWords } from '../lib/stats/roles.mjs';
import { topThree } from '../src/assets/top3.js';
import { counterpartOf } from '../src/assets/pro-core.js';
import { leaguePage, clubPage } from '../src/club-templates.mjs';
import { pizzaSvg, radarSvg, halfPitchSvg, matchBarsSvg, trendSvg, timeBarsSvg, heatmapSvg, heatZones } from '../src/assets/pro-charts.js';
import { actionSpots, playerLines } from '../lib/stats/espn.mjs';
import { profilePage, playersPage, teamPage, comparePage, playersJson, shotsJson, shortOf, compsFor } from '../src/pro-templates.mjs';
import { statsPage } from '../src/stats-templates.mjs';
import { buildStats } from '../lib/stats/index.mjs';
import { statsFetch, TEST_NOW, fplState } from './fixtures/stats-fixtures.mjs';
import siteConfig from '../site.config.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pl = (o) => ({ id: 1, pos: 'MID', mins: 900, g: 0, xg: 0, sh: 0, a: 0, xa: 0, kp: 0, cre: 0, thr: 0, tk: 0, rec: 0, cbi: 0, dc: 0, xgc: 0, cs: 0, sv: 0, gc: 0, ...o });

// ---- Fantasy Premier League ------------------------------------------------------------------------
test('pro: FPL players who have played, with the numbers the pages use', () => {
  const j = { teams: [{ id: 1, name: 'Liverpool', short_name: 'LIV' }], events: [{ id: 1, finished: true }, { id: 2, finished: true }, { id: 3, finished: false }], elements: [
    { id: 7, code: 1, first_name: 'Florian', second_name: 'Wirtz', web_name: 'Wirtz', team: 1, element_type: 3, minutes: 900, starts: 10, goals_scored: 3, assists: 7, expected_goals: '3.28', expected_assists: '3.73', tackles: 20, recoveries: 67, clearances_blocks_interceptions: 19, defensive_contribution: 106, creativity: '655.7', threat: '300.0' },
    { id: 8, first_name: 'Not', second_name: 'Played', web_name: 'Played', team: 1, element_type: 2, minutes: 0 },
  ] };
  const f = fplPlayers(j);
  assert.equal(f.gw, 2, 'the last finished gameweek');
  assert.equal(f.players.length, 1);
  assert.deepEqual([f.players[0].pos, f.players[0].xg, f.players[0].cre, f.players[0].dc], ['MID', 3.28, 655.7, 106]);
  assert.throws(() => fplPlayers({}), /unexpected/);
});

test('pro: match logs are fetched once per gameweek', async () => {
  let calls = 0;
  const fetchImpl = async (url) => { calls++; return new Response(JSON.stringify({ history: [{ round: 1, minutes: 90, expected_goals: '0.4', goals_scored: 1 }] }), { status: url.includes('/9/') ? 500 : 200 }); };
  const cache = {};
  const a = await fplLogs(fetchImpl, [7, 8, 9], 5, cache);
  assert.equal(calls, 3); assert.equal(a.failed, 1);
  assert.deepEqual([a.logs[7][0].xg, a.logs[7][0].g, a.logs[7][0].m], [0.4, 1, 90]);
  await fplLogs(fetchImpl, [7, 8, 9], 5, cache);
  assert.equal(calls, 4, 'only the one that failed is asked again');
  await fplLogs(fetchImpl, [7], 6, cache);
  assert.equal(calls, 5, 'a new gameweek: fetched again');
  assert.deepEqual(Object.keys(cache.p), ['7'], 'players no longer needed are forgotten');
});

// ---- shots and players ---------------------------------------------------------------------------------
const sumOf = () => ({
  header: { competitions: [{ date: '2026-12-02T20:00Z', competitors: [{ homeAway: 'home', score: '2', team: { id: '364', displayName: 'Liverpool', shortDisplayName: 'Liverpool', abbreviation: 'LIV' } }, { homeAway: 'away', score: '1', team: { id: '366', displayName: 'Sunderland', shortDisplayName: 'Sunderland', abbreviation: 'SUN' } }] }] },
  keyEvents: [{ scoringPlay: true, type: { type: 'goal' }, clock: { displayValue: "9'" }, team: { id: '364' } }, { scoringPlay: true, type: { type: 'penalty---scored' }, clock: { displayValue: "80'" }, team: { id: '366' } }, { scoringPlay: true, type: { type: 'own-goal' }, clock: { displayValue: "90'+3'" }, team: { id: '364' } }, { type: { type: 'yellow-card' }, clock: { displayValue: "50'" }, team: { id: '364' } }],
  commentary: [
    { time: { value: 540, displayValue: "9'" }, text: 'Goal! Liverpool 1, Sunderland 0. Florian Wirtz (Liverpool) right footed shot from the right side of the box to the bottom left corner. Assisted by Víctor Muñoz.', play: { type: { type: 'goal' }, team: { displayName: 'Liverpool' }, fieldPositionX: 92.5, fieldPositionY: 36.4, participants: [{ athlete: { displayName: 'Florian Wirtz' } }, { athlete: { displayName: 'Víctor Muñoz' } }] } },
    { time: { value: 1500, displayValue: "25'" }, text: 'Attempt saved. Mohamed Salah (Liverpool) left footed shot from very close range is saved.', play: { type: { type: 'shot-on-target' }, team: { displayName: 'Liverpool' }, fieldPositionX: 96, fieldPositionY: 50, participants: [{ athlete: { displayName: 'Mohamed Salah' } }] } },
    { time: { value: 4800, displayValue: "80'" }, text: 'Goal! Liverpool 1, Sunderland 1. Wilson Isidor (Sunderland) converts the penalty with a right footed shot.', play: { type: { type: 'goal' }, team: { displayName: 'Sunderland' }, fieldPositionX: 88.5, fieldPositionY: 50, participants: [{ athlete: { displayName: 'Wilson Isidor' } }] } },
  ],
});

test('pro: one match\u2019s shots and goals, small', () => {
  const c = compactShots(sumOf());
  assert.deepEqual([c.h.id, c.a.id, c.hs, c.as], ['364', '366', 2, 1]);
  assert.equal(c.s.length, 3);
  assert.deepEqual(c.s[0].slice(0, 8), [0, 9, 92.5, 36.4, 0.07, 'g', 'Florian Wirtz', 'Víctor Muñoz']);
  assert.equal(c.s[2][9], 1, 'the penalty is marked');
  assert.deepEqual(c.goals, [[0, 9], [1, 80], [0, 90.3]], 'goals with their minute, the own goal too, not the card');
  assert.equal(compactShots({}), null);
});

const FPLX = {
  teams: [{ id: 14, name: 'Liverpool', short: 'LIV' }, { id: 20, name: 'Sunderland', short: 'SUN' }, { id: 1, name: 'Arsenal', short: 'ARS' }],
  players: [
    pl({ id: 7, team: 14, first: 'Florian', second: 'Wirtz', web: 'Wirtz' }),
    pl({ id: 8, team: 14, first: 'Mohamed', second: 'Salah', web: 'M.Salah' }),
    pl({ id: 9, team: 14, first: 'Víctor', second: 'Muñoz', web: 'Muñoz' }),
    pl({ id: 30, team: 20, first: 'Wilson', second: 'Isidor', web: 'Isidor' }),
    pl({ id: 40, team: 1, first: 'Ben', second: 'Wirtz', web: 'B.Wirtz' }),
  ],
};
test('pro: ESPN names are matched to FPL players by club and name', () => {
  const find = playerMatcher(FPLX);
  const LIV = { id: '364', name: 'Liverpool', short: 'Liverpool', abbr: 'LIV' }, ARS = { id: '359', name: 'Arsenal', short: 'Arsenal', abbr: 'ARS' };
  assert.equal(find(LIV, 'Florian Wirtz').id, 7);
  assert.equal(find(LIV, 'Mohamed Salah').id, 8, "FPL's short name M.Salah");
  assert.equal(find(LIV, 'Victor Munoz').id, 9, 'accents ignored');
  assert.equal(find(ARS, 'Florian Wirtz')?.id ?? 40, 40, 'same surname at another club is not mixed up with ours');
  assert.equal(find(LIV, 'Somebody Else'), null);
  const sp = shotsByPlayer(FPLX, [{ id: 'm1', ...compactShots(sumOf()) }]);
  assert.equal(sp.matched, 3); assert.equal(sp.total, 3);
  assert.deepEqual([sp.byId.get(7).sh, sp.byId.get(7).sot, sp.byId.get(7).box], [1, 1, 1]);
  assert.equal(sp.byId.get(9).kp, 1, 'Muñoz set it up: a key pass');
  assert.equal(sp.byId.get(30).bc, 0, "a penalty isn't counted as a big chance");
});

// ---- percentiles --------------------------------------------------------------------------------------
test('pro: percentiles per 90 within a position, ties halved, lower-is-better turned round', () => {
  const ps = [pl({ id: 1, g: 10 }), pl({ id: 2, g: 5 }), pl({ id: 3, g: 5 }), pl({ id: 4, g: 0 }), pl({ id: 5, g: 9, mins: 100 }), pl({ id: 6, pos: 'FWD', g: 50 })];
  const P = percentilesAgainst(ps, 'MID', ['g', 'xgc']);
  assert.equal(P.size, 4, 'only 450+ minutes and the same position count');
  assert.equal(P.of(ps[0]).g, 88); // beats 3 of 4, ties itself: (3 + 0.5)/4
  assert.equal(P.of(ps[1]).g, 50);
  assert.equal(P.of(ps[3]).g, 13);
  assert.equal(P.of(ps[4]).g, 100, 'a small-minutes player can still be placed (per 90: 8.1)');
  const Q = percentilesAgainst([pl({ id: 1, xgc: 5 }), pl({ id: 2, xgc: 15 })], 'MID', ['xgc']);
  assert.ok(Q.of(pl({ xgc: 5 })).xgc > Q.of(pl({ xgc: 15 })).xgc, 'fewer xG conceded is better');
  assert.equal(valueOf('g', pl({ g: 3, mins: 0 })), null, 'no minutes, no per-90');
  assert.equal(fmt('svp', 73.4), '73%'); assert.equal(fmt('xg', null), '–');
  assert.equal(pctWords(95), 'elite'); assert.equal(pctWords(10), 'poor');
  for (const keys of Object.values(BY_POS)) for (const k of keys) assert.ok(MEASURES.some((m) => m[0] === k), k);
  const all = percentiles(ps);
  assert.equal(all.pool.MID, 4);
  assert.deepEqual(Object.keys(all.of(1)), BY_POS.MID);
});

// ---- expected points and team seasons ------------------------------------------------------------------------
test('pro: match odds from the shots', () => {
  const o = matchOdds([0.5, 0.5], [0.5, 0.5]);
  assert.ok(Math.abs(o.w + o.d + o.l - 1) < 1e-9);
  assert.ok(Math.abs(o.w - o.l) < 1e-9, 'level chances: level odds');
  assert.deepEqual(matchOdds([], []), { w: 0, d: 1, l: 0 });
  assert.ok(matchOdds([0.8, 0.6, 0.4], [0.05]).w > 0.8);
});

test('pro: team seasons: points, expected points, goals by time and time spent ahead', () => {
  const m = { id: 'm1', ...compactShots(sumOf()) };
  const T = teamSeasons([m]);
  const liv = T.find((t) => t.id === '364'), sun = T.find((t) => t.id === '366');
  assert.deepEqual([liv.pts, liv.W, sun.pts, sun.L], [3, 1, 0, 1]);
  assert.ok(liv.xpts > 0 && liv.xpts < 3 && Math.abs(liv.xpts + sun.xpts - (3 - matchOdds([0.07, 0.35], [0.76]).d)) < 0.11);
  assert.deepEqual(liv.gfBy, [1, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(sun.gfBy, [0, 0, 0, 0, 0, 1, 0]);
  const t = liv.state;
  assert.ok(Math.abs(t.lead + t.draw + t.trail - 90) < 1e-6, 'every minute counted once');
  assert.deepEqual([Math.round(t.draw), Math.round(t.lead)], [19, 71]); // 0–9 and 80–90 level, 9–80 ahead
  assert.equal(liv.pos, 1); assert.equal(sun.xpos, 1, 'Sunderland had the better chances (a penalty)');
});

// ---- drawings ----------------------------------------------------------------------------------------------
test('pro: the drawings are well formed, labelled, and escape names', () => {
  const p = pl({ g: 3, xg: 3.2, sh: 30, a: 7, xa: 3.7, kp: 47, cre: 650, tk: 20, rec: 67, cbi: 19, dc: 106 });
  const pct = { g: 68, xg: 72, sh: 80, a: 97, xa: 96, kp: 100, cre: 97, tk: 34, rec: 66, cbi: 30, dc: null };
  const svgs = [
    pizzaSvg(p, pct, BY_POS.MID, { label: '<b>mids</b>' }),
    radarSvg(BY_POS.MID, pct, { ...pct, g: 10 }, { nameA: 'A <x>', nameB: 'B' }),
    halfPitchSvg([[92, 36, 0.4, 'g', 0, 0, 9, 'm1'], [80, 50, 0.05, 'm', 1, 0, 30, 'm1'], [null, null, 0.1, 's', 0, 0, 40, 'm1']], { info: () => '<i>v Sunderland</i>' }),
    matchBarsSvg([{ label: 'v SUN', opp: 'SUN', home: true, m: 90, xg: 0.4, xa: 0.2, g: 1, a: 1 }, { label: 'at ARS', opp: 'ARS', home: false, m: 0, xg: 0, xa: 0, g: 0, a: 0 }]),
    trendSvg([{ opp: 'Sunderland', oppAbbr: 'SUN', home: true, gf: 2, ga: 1, xgf: 1.8, xga: 0.9, win: 0.6 }]),
    timeBarsSvg([1, 0, 0, 2, 0, 1, 0], [0, 1, 0, 0, 1, 0, 0], { avgF: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.2], avgA: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.2] }),
  ];
  for (const s of svgs) {
    assert.match(s, /<svg[^>]*role="img" aria-label="[^"]+"/);
    assert.equal((s.match(/<svg/g) || []).length, (s.match(/<\/svg>/g) || []).length);
    assert.doesNotMatch(s, /NaN|undefined|Infinity|<b>|<x>|<i>/);
  }
  assert.equal((svgs[0].match(/class="pz-slice /g) || []).length, BY_POS.MID.length, 'one slice per measure');
  assert.equal((svgs[2].match(/class="mg-shot /g) || []).length, 2, 'a shot without a position is left off the map');
  assert.match(svgs[2], /mg-shot mg-us mg-goal/);
  const hp = halfPitchSvg([[92, 36, 0.4, 'g', 1, 0, 9.4, 'm1']], { info: () => 'v Sunderland', who: () => 'Hugo Ekitiké' });
  const d = JSON.parse(hp.match(/data-shot="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  assert.deepEqual(d, { who: 'Hugo Ekitiké', min: "9'", what: 'Goal (header)', xg: '0.40', extra: 'v Sunderland' });
  assert.match(hp, /<title>Hugo Ekitiké: Goal \(header\)/);
  assert.match(hp, /tabindex="0" role="button"/);
  assert.equal(matchBarsSvg([]), '');
});

// ---- the stats build and the pages ---------------------------------------------------------------------------------
const run = (cache = {}, now = TEST_NOW) => buildStats({ fetchImpl: statsFetch(), env: {}, config: siteConfig, now, cache });
const ctxOf = (data) => ({ config: { ...siteConfig, siteUrl: 'https://koponpodcast.com' }, assets: new Proxy({}, { get: (_, k) => `/assets/${String(k)}` }), comments: { provider: 'none' }, stats: data, builtAt: TEST_NOW, features: [] });

test('pro: the stats build gathers the deep stats, and remembers them', async () => {
  const { data, cache } = await run();
  const P = data.pro;
  assert.ok(P, data.sources.map((s) => `${s.name}: ${s.detail}`).join('\n'));
  assert.equal(P.gw, 8);
  assert.ok(P.players.length >= 28);
  const ours = P.players.filter((p) => p.team === P.lfcTeam);
  assert.ok(ours.length >= 14 && ours.every((p) => p.slug), 'every Liverpool player gets a page');
  assert.equal(new Set(ours.map((p) => p.slug)).size, ours.length, 'addresses are unique');
  assert.ok(ours.some((p) => p.sh > 0), 'shots matched from the commentary');
  assert.ok(Object.keys(P.logs).length === ours.length && Object.values(P.logs).every((l) => l.length === 8), 'eight gameweeks of logs each');
  assert.equal(P.seasons.length, 20);
  assert.ok(P.usFor.length > 0 && P.usAgainst.length > 0);
  // a second build fetches no match summaries or logs again
  const made = [];
  const f = statsFetch();
  await buildStats({ fetchImpl: async (u, i) => { made.push(String(u)); return f(u, i); }, env: {}, config: siteConfig, now: TEST_NOW, cache: JSON.parse(JSON.stringify(cache)) });
  assert.equal(made.filter((u) => u.includes('element-summary')).length, 0);
});

test('pro: when FPL is down, the last numbers (up to 3 days old) are used', async () => {
  const { cache } = await run();
  fplState.mode = 'down';
  try {
    const { data } = await run(JSON.parse(JSON.stringify(cache)), new Date(TEST_NOW.getTime() + 86400000));
    assert.ok(data.pro?.players.length, 'kept');
    const { data: old } = await run(JSON.parse(JSON.stringify(cache)), new Date(TEST_NOW.getTime() + 4 * 86400000));
    assert.equal(old.pro, null, 'too old: left out');
  } finally { fplState.mode = 'ok'; }
});

test('pro: the pages', async () => {
  const { data } = await run();
  const ctx = ctxOf(data);
  const P = data.pro;
  const wirtz = P.players.find((p) => p.slug === 'florian-wirtz');
  const keeper = P.players.find((p) => p.team === P.lfcTeam && p.pos === 'GK' && p.mins >= 450);
  for (const [name, html] of [['profile', profilePage(ctx, wirtz)], ['keeper', profilePage(ctx, keeper)], ['players', playersPage(ctx)], ['team', teamPage(ctx)], ['compare', comparePage(ctx)], ['stats', statsPage(ctx)]]) {
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]|Infinity/, name);
    assert.match(html, name === 'stats' ? /<nav class="st-nav"/ : /<nav class="pro-nav"/, name);
  }
  const prof = profilePage(ctx, wirtz);
  assert.match(prof, /<link rel="canonical" href="https:\/\/koponpodcast.com\/stats\/players\/florian-wirtz\/">/);
  assert.match(prof, /Compared with every Premier League midfielder/);
  const plPanel = prof.slice(prof.indexOf('id="comp-pl"'));
  assert.equal((plPanel.slice(0, plPanel.indexOf('id="comp-cl"')).match(/class="pz-slice /g) || []).length, BY_POS.MID.length);
  assert.match(prof, /Shot map[\s\S]*Match by match/);
  assert.match(prof, /href="\/stats\/compare\/\?a=\d+"/);
  assert.match(profilePage(ctx, keeper), /Goals prevented/);
  const team = teamPage(ctx);
  assert.match(team, /The expected table/);
  assert.equal((team.match(/<tr( class="us")?><td>\d+<\/td><th scope="row">/g) || []).length, 20, 'all 20 teams');
  assert.equal((team.match(/<tr class="us">/g) || []).length, 1, 'Liverpool highlighted once');
  const players = playersPage(ctx);
  assert.match(players, /\/assets\/leaders\.js/);
  assert.match(players, /href="\/stats\/players\/florian-wirtz\/#wheel"/);
  assert.match(comparePage(ctx), /\/assets\/compare\.js[\s\S]*|id="cmp-data"/);
  // the Stats page: three sections linked from the top, the deep stats linked from Season stats
  const sp = statsPage(ctx);
  assert.match(sp, /<nav class="st-nav" aria-label="Stats sections"><a href="#season"><b>Season stats<\/b>[\s\S]*<a href="#previous"><b>Previous matches<\/b>[\s\S]*<a href="#next"><b>Next matches<\/b>/);
  assert.ok(sp.indexOf('id="season"') < sp.indexOf('id="previous"') && sp.indexOf('id="previous"') < sp.indexOf('id="next"'));
  const season = sp.slice(sp.indexOf('id="season"'), sp.indexOf('id="previous"'));
  for (const h of ['/stats/team/', '/stats/players/', '/stats/compare/']) assert.ok(season.includes(`href="${h}"`), h);
  assert.doesNotMatch(sp, /Deep stats|id="deep-h"|class="lede"/);
  // the data files
  const J = JSON.parse(playersJson(P));
  assert.equal(J.rows.length, P.players.length);
  assert.equal(J.rows[0].length, J.keys.length);
  const S = JSON.parse(shotsJson(P));
  assert.ok(Object.keys(S.shots).length > 0 && Object.keys(S.matches).length > 0);
  assert.equal(shortOf({ web: 'A.Becker', name: 'Alisson Becker' }), 'Alisson', 'the known-as list in site.config.mjs');
  assert.equal(shortOf({ web: 'M.Salah', name: 'Mohamed Salah' }), 'Salah', "FPL's initial-dot names become the surname");
  assert.equal(shortOf({ web: 'Wirtz', name: 'Florian Wirtz' }), 'Wirtz');
  // every Premier League club gets a page: how it compares, shot maps, and its squad (tap a name for the pop-up)
  assert.equal(Object.keys(P.clubSlugs).length, P.seasons.length);
  assert.ok(P.seasons.filter((t) => t.fpl).length >= 17, 'clubs matched to their Fantasy Premier League club (the test results are from an older season, with three clubs not in this one)');
  const idx = leaguePage(ctx);
  // Premier League stats: the table first, then Clubs and Players tabs (every player in the leaderboard opens the pop-up)
  assert.match(idx, /<h1 class="page-title">Premier League stats<\/h1>/);
  assert.ok(idx.indexOf('id="lt-h"') < idx.indexOf('data-comp-tabs'), 'the table comes first');
  assert.match(idx, /role="tab" id="tab-clubs"[\s\S]*role="tab" id="tab-players"/);
  assert.match(idx, /id="comp-players" role="tabpanel"[^>]*hidden>[\s\S]*id="lb-tools"/);
  assert.match(idx, /\/assets\/leaders\.js/);
  assert.match(idx, /class="pl-link" data-pl="[^"]*opta/);
  assert.doesNotMatch(idx, /undefined|NaN|\[object Object\]|Infinity/);
  assert.ok((idx.match(/href="\/stats\/clubs\/[a-z0-9-]+\/"/g) || []).length >= P.seasons.length, 'every club linked');
  for (const t of P.seasons) {
    const html = clubPage(ctx, t);
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]|Infinity/, t.name);
    assert.ok(html.includes(`<h1 class="page-title">${t.name.replace(/&/g, '&amp;')} in numbers</h1>`), t.name);
    const squad = P.players.filter((p) => p.team === t.fpl && p.mins > 0);
    assert.equal((html.match(/class="pl-link" data-pl=/g) || []).length, squad.length, `${t.name}: every player who has played`);
    assert.match(html, /Where the shots come from[\s\S]*When the goals come[\s\S]*The squad/);
    if (squad.length) assert.match(html, /data-pl-ctx="/); else assert.match(html, /squad isn't available/);
    if (ctx.stats.compare?.pl) assert.match(html, /How [^<]+ compare<\/h2>[\s\S]*<th scope="col">Rank<\/th>/);
  }
  const lfcSeason = P.seasons.find((t) => String(t.id) === String(P.lfcEspn));
  assert.match(clubPage(ctx, lfcSeason), /href="\/stats\/team\/"/);
  assert.match(clubPage(ctx, lfcSeason), /class="pl-page" href="\/stats\/players\/florian-wirtz\/#wheel"/);
  assert.match(teamPage(ctx), /<a href="\/stats\/clubs\/[a-z0-9-]+\/">/, 'the expected table links to the club pages');
  assert.match(sp, /<a href="\/stats\/premier-league\/"><b>Premier League stats<\/b>/);
  assert.match(prof, /<a href="\/stats\/premier-league\/">Premier League<\/a>/, 'in the stats tabs');
});

test('pro: the built site has the pages, the data files and the sitemap entries', async () => {
  const out = await mkdtemp(join(tmpdir(), 'kopon-pro-'));
  execFileSync(process.execPath, [join(here, 'build-fixture-site.mjs'), '--out', out], { encoding: 'utf8', stdio: 'pipe' });
  const dirs = await readdir(join(out, 'stats/players'));
  assert.ok(dirs.includes('index.html') && dirs.includes('florian-wirtz'), dirs.join());
  for (const f of ['stats/team/index.html', 'stats/compare/index.html', 'data/players.json', 'data/shots.json', 'assets/leaders.js', 'assets/compare.js', 'assets/pro-core.js', 'assets/pro-charts.js']) await readFile(join(out, f));
  const sm = await readFile(join(out, 'sitemap.xml'), 'utf8');
  for (const p of ['/stats/team/', '/stats/players/', '/stats/compare/', '/stats/players/florian-wirtz/', '/stats/premier-league/', '/stats/clubs/liverpool/']) assert.ok(sm.includes(p), p);
  await readFile(join(out, 'stats/premier-league/index.html'));
  await readFile(join(out, 'stats/clubs/liverpool/index.html'));
  const js = await readFile(join(out, 'assets/compare.js'), 'utf8');
  assert.match(js, /from '\/assets\/pro-charts\.js\?v=[0-9a-f]{10}'/);
});

// ---- season heatmaps and competitions ------------------------------------------------------------------
test('heatmap: where each player did things, as he faces the other goal, each play once', () => {
  const home = { name: 'Liverpool', short: 'Liverpool', abbr: 'LIV' }, away = { name: 'Tottenham Hotspur', short: 'Spurs', abbr: 'TOT' };
  const roster = { homeAway: 'home', roster: [{ athlete: { displayName: 'Milos Kerkez' } }, { athlete: { displayName: 'Mohamed Salah' } }, { athlete: { displayName: 'Cody Gakpo' } }] };
  const foul = { id: 'p1', type: { type: 'foul' }, team: { displayName: 'Tottenham Hotspur' }, participants: [{ athlete: { displayName: 'Mateus Fernandes' } }, { athlete: { displayName: 'Milos Kerkez' } }], fieldPositionX: 30.8, fieldPositionY: 25.4 };
  const sum = { commentary: [
    { text: 'Foul by Mateus Fernandes (Tottenham Hotspur).', play: foul },
    { text: 'Milos Kerkez (Liverpool) wins a free kick in the attacking half.', play: foul }, // the same play again
    { text: 'Attempt missed. Mohamed Salah (Liverpool) left footed shot.', play: { id: 'p2', type: { type: 'shot-off-target' }, team: { displayName: 'Liverpool' }, fieldPositionX: 88, fieldPositionY: 30 } },
    { text: 'Offside, Liverpool. Kerkez tries a through ball, but Cody Gakpo is caught offside.', play: { id: 'p3', type: { type: 'offside' }, team: { displayName: 'Liverpool' }, participants: [{ athlete: { displayName: 'Cody Gakpo' } }], fieldPositionX: 60, fieldPositionY: 70, fieldPosition2X: 85, fieldPosition2Y: 75 } },
    { text: 'Foul by Milos Kerkez (Liverpool).', play: { id: 'p4', type: { type: 'foul' }, team: { displayName: 'Liverpool' }, participants: [{ athlete: { displayName: 'M. Kerkez' } }, { athlete: { displayName: 'Pedro Porro' } }], fieldPositionX: 40, fieldPositionY: 80 } },
    { text: 'Substitution', play: { id: 'p5', type: { type: 'substitution' }, participants: [{ athlete: { displayName: 'Cody Gakpo' } }] } },
  ] };
  const S = actionSpots(sum, home, away, roster);
  // fouled by a Spurs player: flipped to Liverpool's view (attacking half, left side); counted once
  assert.deepEqual(S.get('Milos Kerkez'), [[69, 75, 'w'], [40, 80, 'f']]);
  assert.deepEqual(S.get('Mohamed Salah'), [[88, 30, 's']], 'shooter from the text when the play has no names');
  assert.deepEqual(S.get('Cody Gakpo'), [[85, 75, 'o']], 'offside: where he was, not where the pass came from');
  assert.equal(S.has('Mateus Fernandes'), false, 'only this team');
  // seen from the away side, the same foul is Spurs' view
  const S2 = actionSpots(sum, home, away, { homeAway: 'away', roster: [{ athlete: { displayName: 'Mateus Fernandes' } }] });
  assert.deepEqual(S2.get('Mateus Fernandes'), [[31, 25, 'f']]);
});

test('heatmap: zones, the drawing and its words', () => {
  const spots = [[90, 90, 's'], [80, 80, 'w'], [70, 85, 'f'], [50, 50, 'w'], [10, 10, 'f']];
  const Z = heatZones(spots);
  assert.equal(Z.n, 5);
  assert.deepEqual(Z.third, [1, 1, 3]);
  assert.deepEqual(Z.lane, [1, 1, 3], 'right, centre, left');
  const svg = heatmapSvg(spots, { label: 'A <b> heatmap', id: 'hm-x' });
  assert.match(svg, /role="img" aria-label="A &lt;b&gt; heatmap: 5 moments\. Defensive third 20%, Middle third 20%, Attacking third 60%\."/);
  assert.equal((svg.match(/class="hm-zone"/g) || []).length, 9, 'nine areas to hover');
  assert.match(svg, /Attacking third, left: 3 of 5 \(60%\)/);
  assert.match(svg, /class="hm-5"/, 'the busiest area is the strongest colour');
  assert.match(svg, /filter="url\(#hm-x-blur\)"/);
  // his left wing is drawn at the top: a spot at y 90 (left) is in the top third of the drawing
  const top = [...svg.matchAll(/<rect class="hm-5" x="([\d.]+)" y="([\d.]+)"/g)].map((m) => +m[2]);
  assert.ok(top.every((y) => y < 68 / 2), String(top));
  assert.doesNotMatch(heatmapSvg([]), /NaN|undefined/);
});

test('player pages: Premier League, Champions League and cups, each with a heatmap', async () => {
  const { data } = await run();
  const ctx = ctxOf(data);
  const P = data.pro;
  const wirtz = P.players.find((p) => p.slug === 'florian-wirtz');
  const C = compsFor(ctx, wirtz);
  assert.ok(C.pl && C.cl, 'he has played in both');
  assert.ok(C.pl.hx.length >= 3 && C.cl.hx.length >= 1, `spots: ${C.pl.hx.length}, ${C.cl.hx?.length}`);
  assert.ok(C.pl.games.every((g) => g.opp && g.d && g.m > 0));
  const html = profilePage(ctx, wirtz);
  assert.doesNotMatch(html, /undefined|NaN|\[object Object\]|Infinity/);
  assert.match(html, /<div class="comp-tabs" role="tablist" aria-label="Competition" data-comp-tabs>/);
  assert.match(html, /id="tab-pl"[^>]*aria-selected="true"[\s\S]*id="tab-cl"[^>]*aria-selected="false"/);
  assert.match(html, /id="tab-cups"[^>]*aria-disabled="true"/, 'no cup games in the test data');
  // All comps: every game in one place, listed first, but the page still opens on the Premier League
  assert.match(html, /role="tablist"[^>]*>\s*<button[^>]*id="tab-all"[^>]*aria-selected="false"/);
  assert.equal(C.all.apps, C.pl.apps + C.cl.apps);
  assert.equal(C.all.games.length, C.pl.games.length + C.cl.games.length);
  const all = html.slice(html.indexOf('id="comp-all"'), html.indexOf('id="comp-pl"'));
  assert.match(all, /Season heatmap[\s\S]*Match by match/);
  assert.match(all, /across all competitions/);
  const mm = all.slice(all.indexOf('id="mm-h-all"'));
  assert.equal((mm.match(/<tr[^>]*><th scope="row">/g) || []).length, C.all.games.length, 'one row per game');
  assert.match(all, /\(Champions League\)/, 'each game says which competition');
  // All comps has its own stats wheel, on measures worked out the same way in every competition
  assert.match(all, /id="wheel-all"[\s\S]*Compared with every Premier League midfielder/);
  assert.equal((all.match(/class="pz-slice /g) || []).length, ALL_COMPS_KEYS.length);
  assert.match(all, /His numbers in every competition, per 90 minutes/);
  assert.match(all, /no defending numbers for cup and European games/);
  assert.match(html, /<div class="comp-panel" role="tabpanel" id="comp-pl"[^>]*data-comp-panel="pl">/);
  assert.match(html, /<div class="comp-panel" role="tabpanel" id="comp-cl"[^>]*hidden>/);
  assert.match(html, /\/assets\/comp-tabs[.\w-]*\.js/);
  const pl = html.slice(html.indexOf('id="comp-pl"'), html.indexOf('id="comp-cl"'));
  const cl = html.slice(html.indexOf('id="comp-cl"'), html.indexOf('id="comp-cups"'));
  assert.match(pl, /Compared with every Premier League midfielder[\s\S]*Season heatmap[\s\S]*Shot map[\s\S]*Match by match/);
  assert.match(pl, /class="mg hm"/);
  assert.match(cl, /Season heatmap/);
  assert.match(cl, /Match by match[\s\S]*<tbody><tr/);
  assert.doesNotMatch(cl, /Compared with every Premier League/);
  // ids are unique across the panels
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, ids.filter((x, i) => ids.indexOf(x) !== i).join(','));
  // the stats page keeps its competition filter
  assert.match(statsPage(ctx), /aria-label="Competition"/);
});

test('articles in the How they compare series: on the Stats page and labelled on the article', async () => {
  const { articlePage } = await import('../src/article-templates.mjs');
  const { data } = await run();
  const base = { slug: 'isak-24-shots', file: '2026-12-27-isak-24-shots.md', title: 'Isak has gone 24 shots without a league goal', date: '2026-12-27', summary: 'How it compares.', author: 'Claude Hankerman, Staff Writer', status: 'published', preview: '0123456789abcdef', sources: [{ name: 'Opta', url: 'https://www.premierleague.com/' }], body: 'Words.\n\n| A | B |\n|---|---:|\n| x | 1 |' };
  const other = { ...base, slug: 'transfer-news', title: 'Transfer news', series: '', date: '2026-12-28' };
  const ctx = { ...ctxOf(data), articles: [other, { ...base, series: 'how-they-compare' }] };
  const html = statsPage(ctx);
  assert.match(html, /<a href="#how-they-compare"><b>How they compare<\/b><span>Latest: Isak has gone 24 shots without a league goal<\/span><\/a>/, 'a fourth card at the top');
  assert.match(html, /<section class="st-sec" id="how-they-compare" aria-labelledby="how-they-compare-h"><h2 class="st-h" id="how-they-compare-h">How they compare<\/h2>/);
  const sec = html.slice(html.indexOf('id="how-they-compare"'));
  assert.match(sec, /href="\/articles\/isak-24-shots\/"/);
  assert.doesNotMatch(sec.slice(0, sec.indexOf('</section>')), /Transfer news/, 'only the series is listed');
  // no series articles yet: no section and no card
  const none = statsPage({ ...ctx, articles: [other] });
  assert.doesNotMatch(none, /how-they-compare/);
  // the article says which series it's in, and has its table
  const page = articlePage(ctx, { ...base, series: 'how-they-compare' });
  assert.match(page, /<p class="kicker art-series"><a href="\/stats\/#how-they-compare">How they compare<\/a><\/p>/);
  assert.match(page, /Part of <a href="\/stats\/#how-they-compare">How they compare<\/a>\./);
  assert.match(page, /<td class="num">1<\/td>/);
  assert.doesNotMatch(articlePage(ctx, other), /art-series|Part of/);
});

test('Stats page: a Player stats button under Season stats, and every player opens at his stats wheel', async () => {
  const { data } = await run();
  const ctx = ctxOf(data);
  const html = statsPage(ctx);
  const nav = html.match(/<nav class="st-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
  const order = [...nav.matchAll(/<a href="([^"]+)"><b>([^<]+)<\/b>/g)].map((m) => m[2]);
  assert.deepEqual(order.slice(0, 2), ['Season stats', 'Player stats'], order.join(', '));
  assert.match(nav, /<a href="#player-stats"><b>Player stats<\/b><span>\d+ players this season\. Tap one for his stats wheel<\/span><\/a>/);
  assert.match(html, /<section class="block" id="player-stats" aria-labelledby="players-h">/);
  const table = html.slice(html.indexOf('id="players-table"'), html.indexOf('</table>', html.indexOf('id="players-table"')));
  const links = [...table.matchAll(/href="(\/stats\/players\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.length > 5 && links.every((h) => h.endsWith('/#wheel')), links.slice(0, 3).join(' '));
  // every player with Premier League minutes gets his wheel, with a warning when there are very few
  const P = data.pro;
  const few = { ...P.players.find((p) => p.slug === 'florian-wirtz'), mins: 40 };
  const page = profilePage(ctx, few);
  assert.match(page, /<section class="block first" id="wheel" aria-labelledby="pz-h">/);
  assert.match(page, /Very small sample:<\/strong> only 40 Premier League minutes/);
  assert.match(page.slice(page.indexOf('id="wheel"')), /<figure class="pz"[^>]*><svg/);
  assert.doesNotMatch(page, /hasn't played enough Premier League minutes/);
});

test('specialist roles: from where each player lined up, and players are compared only within their role', () => {
  const r = (rows) => Object.fromEntries(slotRoles(rows));
  // 4-3-3: full backs on the ends of the back four, wingers on the ends of the front three
  assert.deepEqual(r([[1], [2, 3, 4, 5], [6, 7, 8], [9, 10, 11]]), { 1: 'GK', 2: 'FB', 3: 'CB', 4: 'CB', 5: 'FB', 6: 'CM', 7: 'CM', 8: 'CM', 9: 'W', 10: 'ST', 11: 'W' });
  // 4-2-3-1: wide men and a number 10 behind the striker
  assert.deepEqual(r([[1], [2, 3, 4, 5], [6, 7], [8, 9, 10], [11]]), { 1: 'GK', 2: 'FB', 3: 'CB', 4: 'CB', 5: 'FB', 6: 'CM', 7: 'CM', 8: 'W', 9: 'AM', 10: 'W', 11: 'ST' });
  // 3-5-2: a back three is all centre backs, and the ends of the five are wing-backs
  assert.deepEqual(r([[1], [2, 3, 4], [5, 6, 7, 8, 9], [10, 11]]), { 1: 'GK', 2: 'CB', 3: 'CB', 4: 'CB', 5: 'FB', 6: 'CM', 7: 'CM', 8: 'CM', 9: 'FB', 10: 'ST', 11: 'ST' });
  // 4-4-2: wide midfielders count as wingers
  assert.deepEqual(r([[1], [2, 3, 4, 5], [6, 7, 8, 9], [10, 11]]), { 1: 'GK', 2: 'FB', 3: 'CB', 4: 'CB', 5: 'FB', 6: 'W', 7: 'CM', 8: 'CM', 9: 'W', 10: 'ST', 11: 'ST' });
  // 3-4-2-1: wing-backs, two behind the striker
  assert.deepEqual(r([[1], [2, 3, 4], [5, 6, 7, 8], [9, 10], [11]]), { 1: 'GK', 2: 'CB', 3: 'CB', 4: 'CB', 5: 'FB', 6: 'CM', 7: 'CM', 8: 'FB', 9: 'AM', 10: 'AM', 11: 'ST' });
  assert.equal(slotRoles(null).size, 0);
  assert.equal(roleFromWords('Left/Right Winger'), 'W');
  assert.equal(roleFromWords('Right Full Back'), 'FB');
  assert.equal(roleFromWords('Centre Central Defender'), 'CB');
  assert.equal(roleFromWords('Defender'), null, 'too vague');
  // a match: starters from the formation, substitutes from their position words
  const fx = { teamLists: [{ formation: { players: [[10], [11, 12, 13, 14], [15, 16, 17], [18, 19, 20]] }, lineup: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((id) => ({ id, altIds: { opta: `p${id + 1000}` }, info: { positionInfo: 'Midfielder' } })), substitutes: [{ id: 30, altIds: { opta: 'p1030' }, info: { positionInfo: 'Left Winger' } }] }] };
  const slim = slimLineups(fx);
  assert.deepEqual(slim.find((x) => x[0] === 1011), [1011, 'FB', 1, 'R'], 'first in the row = right side');
  assert.deepEqual(slim.find((x) => x[0] === 1014), [1014, 'FB', 1, 'L'], 'last in the row = left side');
  assert.deepEqual(slim.find((x) => x[0] === 1030), [1030, 'W', 0]);
  // his role is the one he has started in most
  const roles = rolesFrom({ fx: { a: [[7, 'CM', 1], [8, 'W', 0]], b: [[7, 'FB', 1]], c: [[7, 'CM', 1]] } });
  assert.equal(roles.get(7), 'CM');
  assert.equal(roles.get(8), 'W', 'only on the bench: from his position words');
  assert.equal(fitRole('W', 'GK'), 'GK');
  assert.equal(fitRole('GK', 'DEF'), null);
  // full backs are only compared with full backs
  const mk = (id, pos, role, tk) => ({ id, pos, role, mins: 900, tk, xg: 0, xa: 0, kp: 0, cre: 0, cbi: 0, rec: 0, dc: 0, xgc: 0, cs: 0 });
  const players = [mk(1, 'DEF', 'FB', 10), mk(2, 'DEF', 'FB', 20), mk(3, 'DEF', 'CB', 100), mk(4, 'DEF', 'CB', 200), mk(5, 'DEF', undefined, 5)];
  assert.equal(groupOf(players[0]), 'FB');
  assert.equal(groupOf(players[4]), 'DEF', 'no role yet: his position');
  assert.deepEqual(keysFor(players[0]), BY_POS.DEF);
  const fb = percentilesAgainst(players, 'FB', ['tk']);
  assert.equal(fb.size, 2);
  assert.equal(fb.of(players[1]).tk, 75, 'the better of two full backs, not judged against centre backs');
  const P = percentiles(players);
  assert.equal(P.pool.FB, 2);
  assert.equal(P.pool.CB, 2);
  assert.ok(P.of(2).tk > 50);
  for (const k of Object.keys(ROLES)) assert.ok(ROLES[k][2].length >= 6, k);
});

test('sides, the natural Compare partner and the top three for a measure', () => {
  assert.deepEqual(Object.fromEntries(slotSides([[1], [2, 3, 4, 5], [6, 7, 8], [9, 10, 11]])), { 2: 'R', 5: 'L', 6: 'R', 8: 'L', 9: 'R', 11: 'L' });
  assert.deepEqual(Object.fromEntries(slotSides([[1], [2, 3], [4]])), {}, 'no sides in rows of two');
  const cache = { fx: { a: [[7, 'FB', 1, 'L'], [8, 'FB', 1, 'R']], b: [[7, 'FB', 1, 'L'], [8, 'FB', 1, 'L']], c: [[7, 'FB', 1, 'L'], [8, 'CB', 1, ''], [9, 'W', 0, '']] } };
  const roles = rolesFrom(cache), sides = sidesFrom(cache, roles);
  assert.equal(sides.get(7), 'L');
  assert.equal(sides.has(8), false, 'one left, one right: no clear side');
  // Kerkez (a left back) is paired with another left back from another club, not a striker
  const mk = (id, team, pos, role, side, mins, extra = {}) => ({ id, team, pos, role, side, mins, g: 0, xg: 0, a: 0, xa: 0, kp: 0, tk: 0, ...extra });
  const P = [mk(1, 'LIV', 'DEF', 'FB', 'L', 1200), mk(2, 'CRY', 'FWD', 'ST', '', 1500), mk(3, 'ARS', 'DEF', 'FB', 'R', 1400), mk(4, 'EVE', 'DEF', 'FB', 'L', 1100), mk(5, 'LIV', 'DEF', 'FB', 'L', 1300), mk(6, 'BOU', 'DEF', 'FB', 'L', 900)];
  assert.equal(counterpartOf(P[0], P).id, 4, 'left back, another club, most minutes');
  assert.equal(counterpartOf(P[2], P).id, 5, 'no other right back: the full back from another club with most minutes');
  assert.equal(counterpartOf(P[1], P).id, 1, 'no other striker: anyone');
  // top three, with ties broken by minutes, his own rank, and lower-is-better measures
  const T = [mk(1, 'LIV', 'DEF', 'FB', 'L', 900, { tk: 18, xgc: 10 }), mk(2, 'ARS', 'DEF', 'FB', 'R', 900, { tk: 36, xgc: 20 }), mk(3, 'EVE', 'DEF', 'FB', 'L', 1800, { tk: 36, xgc: 5 }), mk(4, 'BOU', 'DEF', 'FB', 'L', 900, { tk: 9, xgc: 30 }), mk(5, 'CHE', 'DEF', 'CB', '', 900, { tk: 99 }), mk(6, 'MUN', 'DEF', 'FB', 'L', 300, { tk: 99 })];
  const t = topThree(T, 'FB', 'tk', { pid: 1, v: 1.8 });
  assert.deepEqual(t.top.map((x) => x.p.id), [2, 3, 1], 'only full backs with 450+ minutes');
  assert.equal(t.top[0].v, 3.6);
  assert.deepEqual(t.rank, { n: 2, of: 4 }, 'level with the 1.80 from Everton, so joint second');
  const lo = topThree(T, 'FB', 'xgc', {});
  assert.deepEqual(lo.top.map((x) => x.p.id), [3, 1, 2], 'fewest xG against first');
  assert.equal(topThree(T, 'FB', 'nope'), null);
  const left = topThree(T, 'FB', 'tk', { pid: 1, v: 1.8, side: 'L' });
  assert.deepEqual(left.top.map((x) => x.p.id), [3, 1, 4], 'a left back against left backs only');
  assert.equal(left.sided, true);
  assert.deepEqual(left.rank, { n: 1, of: 3 }, 'level with the best left back: joint first');
  assert.deepEqual(topThree(T, 'W', 'tk', { side: 'L' }).top, [], 'only full backs are split by side');
});
