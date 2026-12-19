import { test } from 'node:test';
import assert from 'node:assert/strict';
import { styleFromRanks, styleFromGames, performersFromGames, performersFromPro } from '../lib/stats/scout.mjs';
import { competition, showValue } from '../lib/stats/teams.mjs';
import { scoutSection } from '../src/scout-templates.mjs';
import { fansHub } from '../src/fans-templates.mjs';
import { teamPage, compareTeamsSection } from '../src/pro-templates.mjs';
import { buildStats } from '../lib/stats/index.mjs';
import { statsFetch, TEST_NOW } from './fixtures/stats-fixtures.mjs';
import siteConfig from '../site.config.mjs';

const ranksOf = (n = 20) => {
  const teams = Array.from({ length: n }, (_, i) => ({ id: String(i + 1), name: `Team ${i + 1}`, short: `T${i + 1}`, P: 10, v: { poss: 65 - i, ppda: 8 + i * 0.5, passPct: 90 - i, longBalls: 30 + i, crosses: 25 - i, shots: 18 - i * 0.3, xgShot: 0.14 - i * 0.002, xgSp: 0.4 - i * 0.01, xga: 0.9 + i * 0.05, tackles: 20 - i * 0.2, xg: 2 - i * 0.05, goals: 2 - i * 0.05 } }));
  const rank = {};
  for (const k of Object.keys(teams[0].v)) {
    const dir = ['ppda', 'xga'].includes(k) ? -1 : 1;
    [...teams].sort((a, b) => dir * (b.v[k] - a.v[k])).forEach((t, j) => { (rank[t.id] ||= {})[k] = j + 1; });
  }
  teams.forEach((t) => { t.rank = rank[t.id]; });
  return { teams, counted: 100, metrics: [{ key: 'goals', label: 'Goals scored', dir: 1, unit: 'pg', group: 'Attack' }, { key: 'xg', label: 'xG', dir: 1, unit: 'pg', group: 'Attack' }, { key: 'xga', label: 'xG against', dir: -1, unit: 'pg', group: 'Defence' }, { key: 'poss', label: 'Possession', dir: 1, unit: 'pct', group: 'Style' }, { key: 'ppda', label: 'Pressing (PPDA)', dir: -1, unit: 'num', group: 'Style' }] };
};

test('scout: style words come from where a team ranks', () => {
  const R = ranksOf();
  const top = styleFromRanks(R, { id: '1', name: 'Team 1' });
  assert.deepEqual(top.tags.slice(0, 3), ['Keep the ball', 'Press high', 'Patient, accurate passing']);
  assert.equal(top.rows.find((r) => r.k === 'poss').rank, 1);
  assert.equal(top.rows.find((r) => r.k === 'poss').value, '65%');
  const bottom = styleFromRanks(R, { id: '20', name: 'Team 20' });
  assert.ok(bottom.tags.includes('Happy without the ball') && bottom.tags.includes('Sit deep') && bottom.tags.includes('Play long balls'));
  assert.ok(bottom.tags.length <= 5);
  assert.equal(styleFromRanks(R, { id: '99', name: 'Nobody' }), null);
});

const game = (o) => ({ r: 'W', gf: 2, ga: 0, xgf: 1.6, xga: 0.5, st: { poss: 60, passes: 500, acc: 440, shots: 15, crosses: 22, long: 35, tackles: 15, corners: 6 }, scorers: [], lines: [], ...o });
test('scout: without league numbers, style from their last matches', () => {
  const s = styleFromGames([game(), game({ st: { poss: 58, passes: 400, acc: 340, shots: 11, crosses: 24, long: 38, tackles: 18, corners: 4 } })]);
  assert.equal(s.from, 'games');
  assert.deepEqual(s.tags, ['Keep the ball', 'Play it short', 'Cross a lot', 'Hard to break down']);
  assert.equal(s.rows.find((r) => r.k === 'poss').value, '59%');
  assert.equal(styleFromGames([]), null);
});

test('scout: top five from their last matches, goalkeepers left out, injuries flagged', () => {
  const lines = (k) => [
    { n: 'Striker', pos: 'Forward', m: 90, g: k ? 1 : 0, a: 0, sh: 4, so: 2, kp: 0, xg: 0.8, xa: 0 },
    { n: 'Keeper', pos: 'Goalkeeper', m: 90, g: 0, a: 0, sh: 0, so: 0, kp: 0, xg: 0, xa: 0 },
    { n: 'Winger', pos: 'Midfielder', m: 90, g: 0, a: 1, sh: 2, so: 1, kp: 3, xg: 0.2, xa: 0.6 },
    { n: 'Sub', pos: 'Midfielder', m: 10, g: 1, a: 0, sh: 1, so: 1, kp: 0, xg: 0.5, xa: 0 },
  ];
  const P = performersFromGames([game({ lines: lines(1) }), game({ lines: lines(0) })], [{ name: 'Winger', why: 'Injured' }]);
  assert.deepEqual(P.list.map((p) => p.name), ['Winger', 'Striker'], 'two assists outrank one goal; keeper and the 20-minute sub left out');
  const st = P.list.find((p) => p.name === 'Striker');
  assert.deepEqual([st.g, st.apps, st.mins, st.xg], [1, 2, 180, 1.6]);
  assert.equal(P.list[0].out, 'Injured');
});

test('scout: top five from the Opta numbers for a Premier League club', () => {
  const pro = { gw: 8, teams: [{ id: 5, name: 'Brighton', short: 'BHA' }], players: [
    { id: 1, team: 5, name: 'Kaoru Mitoma', pos: 'MID', mins: 900, starts: 10, g: 5, a: 3, xg: 4, xa: 2.5, sh: 30, kp: 20, pct: { g: 95, xa: 90, tk: 20 } },
    { id: 2, team: 5, name: 'Lewis Dunk', pos: 'DEF', mins: 900, starts: 10, g: 0, a: 0, xg: 0.3, xa: 0.1, sh: 4, kp: 2, pct: {} },
    { id: 3, team: 5, name: 'Bart Verbruggen', pos: 'GK', mins: 900, starts: 10, g: 0, a: 0, xg: 0, xa: 2, sh: 0, kp: 0, pct: {} },
    { id: 4, team: 5, name: 'Rare Sub', pos: 'FWD', mins: 100, starts: 0, g: 2, a: 0, xg: 1, xa: 0, sh: 3, kp: 0, pct: {} },
  ] };
  const P = performersFromPro(pro, { name: 'Brighton & Hove Albion', shortName: 'Brighton', short: 'BHA' }, [{ name: 'Kaoru Mitoma', chance: 25 }]);
  assert.deepEqual(P.list.map((p) => p.name), ['Kaoru Mitoma', 'Lewis Dunk'], 'no keeper, nobody under 270 minutes');
  assert.deepEqual(P.list[0].best.map((b) => [b.k, b.q]), [['g', 95], ['xa', 90]]);
  assert.equal(P.list[0].out, '25% chance of playing');
  assert.equal(performersFromPro(pro, { name: 'Real Madrid', shortName: 'Real Madrid', short: 'RMA' }), null);
});

test('teams: a competition\u2019s averages, with points per match from the results', () => {
  const R = ranksOf(4);
  const ev = { a: [{ id: '1', goals: 2 }, { id: '2', goals: 0 }], b: [{ id: '1', goals: 1 }, { id: '3', goals: 1 }], c: [{ id: '4', goals: 0 }, { id: '2', goals: 3 }] };
  const C = competition(R, ev, { name: 'Premier League', short: 'PL' });
  assert.equal(C.teams.length, 4);
  assert.equal(C.teams.find((t) => t.id === '1').v.ppg, 2);
  assert.equal(C.teams.find((t) => t.id === '2').v.ppg, 1.5);
  assert.equal(C.avg.poss, (65 + 64 + 63 + 62) / 4);
  assert.equal(C.metrics[0].key, 'ppg');
  assert.equal(showValue({ key: 'poss', unit: 'pct' }, 55.4), '55%');
  assert.equal(showValue({ key: 'xg', unit: 'pg' }, 1.844), '1.84');
  assert.equal(showValue({ key: 'shots', unit: 'pg' }, 13.84), '13.8');
  assert.equal(competition(null, {}), null);
});

const ctxOf = (data) => ({ config: { ...siteConfig, siteUrl: 'https://koponpodcast.com' }, assets: new Proxy({}, { get: (_, k) => `/assets/${String(k)}` }), comments: { provider: 'none' }, stats: data, builtAt: TEST_NOW, features: [] });

test('pages: the fan zone shows the next match preview under Pick your XI', async () => {
  const { data } = await buildStats({ fetchImpl: statsFetch(), env: {}, config: siteConfig, now: TEST_NOW, cache: {} });
  assert.equal(data.scout.opp.short, 'Brighton');
  assert.equal(data.scout.form.games.length, 5);
  const html = fansHub(ctxOf(data));
  const xi = html.indexOf('class="fz-card fz-xi"'), sc = html.indexOf('class="fz-card fz-scout"'), rate = html.indexOf('class="fz-card fz-rate"');
  assert.ok(xi > 0 && sc > xi && rate > sc, 'Pick your XI, then the preview, then ratings');
  assert.match(html, /Liverpool v Brighton: know the opposition/);
  assert.match(html, /Form: last 5/);
  assert.equal((html.match(/<li class="sc-p">/g) || []).length, 5);
  assert.match(html, /How they play[\s\S]*Rank \(of 20\)/);
  assert.match(html, /href="\/stats\/2026-10-25-brighton\/"/);
  assert.doesNotMatch(html, /undefined|NaN|\[object Object\]|matchs/);
  // once the match has been played, it goes
  assert.equal(scoutSection({ ...ctxOf(data), builtAt: new Date(Date.parse(data.scout.kickoff) + 4 * 3600000) }), '');
  assert.equal(scoutSection(ctxOf({ ...data, scout: null })), '');
});

test('pages: the team page compares with the Premier League and Champions League averages and any club', async () => {
  const { data } = await buildStats({ fetchImpl: statsFetch(), env: {}, config: siteConfig, now: TEST_NOW, cache: {} });
  const ctx = ctxOf(data);
  const sec = compareTeamsSection(ctx);
  assert.match(sec, /<th scope="col">PL average<\/th><th scope="col">UCL average<\/th>/);
  assert.match(sec, /<optgroup label="Premier League">[\s\S]*<optgroup label="Champions League">/);
  assert.doesNotMatch(sec, /<option value="pl:364"/, 'Liverpool is not in its own Premier League list');
  assert.match(sec, /<script type="application\/json" id="cmpt-data">/);
  const rows = (sec.match(/<tr data-k="/g) || []).length;
  assert.equal(rows, data.compare.pl.metrics.length);
  const page = teamPage(ctx);
  assert.ok(page.indexOf('id="cmpt-h"') < page.indexOf('id="tr-h"'), 'the comparison comes first');
  assert.match(page, /\/assets\/team\.js/);
  assert.doesNotMatch(page, /undefined|NaN|\[object Object\]/);
  // with no Champions League numbers, the table still works
  assert.match(compareTeamsSection(ctxOf({ ...data, compare: { ...data.compare, ucl: null } })), /UCL average<\/th>[\s\S]*<td>–<\/td>/);
});

test('scout: the fan zone shows the badge, strengths, weaknesses and style (in their own words)', async () => {
  const { scoutSection } = await import('../src/scout-templates.mjs');
  const S = {
    matchId: '1', kickoff: '2026-12-19T17:30:00Z', comp: 'Premier League', home: 'H',
    opp: { id: '367', name: 'Tottenham Hotspur', short: 'Spurs', abbr: 'TOT', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/367.png' },
    form: { games: [], W: 0, D: 0, L: 0, GF: 0, GA: 0, xgf: 0, xga: 0, cs: 0, blanks: 0, scorers: [] },
    style: { from: 'league', matches: 15, rows: [{ k: 'poss', label: 'Possession', value: '63%', rank: 1, of: 20 }], tags: [] },
    traits: { league: 'Premier League', of: 20, matches: 15, strengths: [{ k: 'xga', label: 'Keeping chances down', kind: 'def', level: 'Strong', rank: 4, of: 20, detail: '1.24 xG against a match' }], weaknesses: [{ k: 'shCnt', label: 'Counter-attacks', kind: 'att', level: 'Very weak', rank: 20, of: 20, detail: '4 shots on the break' }], style: [{ label: 'Press high', why: 'Let opponents make 8.9 passes per defensive action (the most pressing in the league)' }] },
    performers: null,
  };
  const h = scoutSection({ stats: { scout: S }, builtAt: new Date('2026-12-19T09:00:00Z') });
  assert.match(h, /class="sc-club"><img class="crest" src="https:\/\/a\.espncdn\.com\/i\/teamlogos\/soccer\/500\/367\.png"[^>]*width="72"/);
  assert.match(h, /<b>Spurs<\/b><small>Tottenham Hotspur<\/small>/);
  assert.match(h, /Strengths<\/h4><ul class="sc-trs"><li class="sc-tr">[\s\S]*Keeping chances down[\s\S]*1\.24 xG against a match · 4th of 20[\s\S]*lv-s">Strong</);
  assert.match(h, /Weaknesses<\/h4><ul class="sc-trs">[\s\S]*Counter-attacks[\s\S]*lv-vw">Very weak</);
  assert.match(h, /Style of play[\s\S]*<b>Press high<\/b>/);
  assert.match(h, /<details class="sc-more"><summary>All the numbers/);
  // a different opponent next time: the badge and name follow the data
  const h2 = scoutSection({ stats: { scout: { ...S, opp: { id: '359', name: 'Arsenal', short: 'Arsenal', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/359.png' } } }, builtAt: new Date('2026-12-19T09:00:00Z') });
  assert.match(h2, /500\/359\.png/); assert.match(h2, /<b>Arsenal<\/b><\/span>/); assert.ok(!/Spurs|367\.png/.test(h2));
  // a badge address that isn't https is left out
  assert.ok(!/<img/.test(scoutSection({ stats: { scout: { ...S, opp: { ...S.opp, logo: 'javascript:alert(1)' } } }, builtAt: new Date('2026-12-19T09:00:00Z') }).split('sc-club')[1].split('</div>')[0]));
});
