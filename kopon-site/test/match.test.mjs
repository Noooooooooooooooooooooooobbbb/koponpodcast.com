import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { shotList, momentum, matchTotals, shotOutcome, sideOfPlay } from '../lib/match.mjs';
import { shotPoint, shotMapSvg, xgRaceSvg, momentumSvg, matchGraphics, shotTable } from '../src/assets/match-graphics.js';
import { buildStats, matchReport } from '../lib/stats/index.mjs';
import { playerLines } from '../lib/stats/espn.mjs';
import { liveSummary } from '../lib/live.mjs';
import { statsPage, previewPage } from '../src/stats-templates.mjs';
import { matchPage, xiPitch, pickTeamSection } from '../src/match-templates.mjs';
import { statsFetch, TEST_NOW } from './fixtures/stats-fixtures.mjs';
import siteConfig from '../site.config.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const H = { id: '364', name: 'Liverpool', short: 'Liverpool', abbr: 'LIV' }, A = { id: '366', name: 'Sunderland', short: 'Sunderland', abbr: 'SUN' };
const c = (min, type, text, team, x, y, people = []) => ({ time: { value: parseInt(min, 10) * 60, displayValue: min }, text, play: { type: { type }, text, team: team ? { displayName: team } : undefined, fieldPositionX: x, fieldPositionY: y, participants: people.map((n) => ({ athlete: { displayName: n } })) } });
const SUM = {
  commentary: [
    { text: 'Lineups are announced and players are warming up.' },
    c("3'", 'corner-awarded', 'Corner, Liverpool. Conceded by Kevin Danso.', 'Liverpool', 97, 64),
    c("9'", 'goal', 'Goal! Liverpool 1, Sunderland 0. Florian Wirtz (Liverpool) right footed shot from the right side of the box to the bottom left corner. Assisted by Víctor Muñoz.', 'Liverpool', 92.5, 36.4, ['Florian Wirtz', 'Víctor Muñoz']),
    c("13'", 'shot-off-target', 'Attempt missed. Nordi Mukiele (Sunderland) header from the centre of the box misses to the left. Assisted by Trai Hume with a cross.', 'Sunderland', 90.8, 48.9, ['Nordi Mukiele', 'Trai Hume']),
    c("20'", 'foul', 'Foul by Luke O\'Nien (Sunderland).', 'Sunderland', 20, 50),
    c("25'", 'shot-blocked', 'Attempt blocked. Víctor Muñoz (Liverpool) left footed shot from the centre of the box is blocked.', 'Liverpool', 90.1, 40.5, ['Víctor Muñoz']),
    // no team on the play: the "(Team)" in the text decides
    c("30'", 'shot-on-target', 'Attempt saved. Alexander Isak (Liverpool) header from very close range is saved in the centre of the goal.', null, 96.4, 47),
    c("44'", 'shot-off-target', 'Attempt missed. Dominik Szoboszlai (Liverpool) right footed shot from outside the box hits the left post.', 'Liverpool', 78, 40),
    c("45'+2'", 'shot-off-target', 'Attempt missed. Dominik Szoboszlai (Liverpool) left footed shot from outside the box is high and wide to the left.', 'Liverpool', 78.2, 38.5),
    { time: { value: 4000, displayValue: "67'" }, text: 'Own Goal by Luke O\'Nien, Sunderland. Liverpool 2, Sunderland 0.', play: { type: { type: 'own-goal' }, team: { displayName: 'Sunderland' } } },
    c("80'", 'goal', 'Goal! Liverpool 2, Sunderland 1. Wilson Isidor (Sunderland) converts the penalty with a right footed shot to the bottom left corner.', 'Sunderland', 88.5, 50, ['Wilson Isidor']),
    // a shot with no position: counted, but not drawn on the map
    c("85'", 'shot-off-target', 'Attempt missed. Bradley Barcola (Liverpool) right footed shot from the left side of the box misses to the right.', 'Liverpool'),
  ],
};

// ---- the facts from the commentary ---------------------------------------------------------
test('match: shots are read from the commentary, with side, outcome and chance quality', () => {
  const s = shotList(SUM, H, A);
  assert.deepEqual(s.map((x) => [x.min, x.side, x.o, x.player]), [
    ["9'", 'home', 'goal', 'Florian Wirtz'], ["13'", 'away', 'missed', 'Nordi Mukiele'], ["25'", 'home', 'blocked', 'Víctor Muñoz'], ["30'", 'home', 'saved', 'Alexander Isak'],
    ["44'", 'home', 'post', 'Dominik Szoboszlai'], ["45+2'", 'home', 'missed', 'Dominik Szoboszlai'], ["80'", 'away', 'goal', 'Wilson Isidor'], ["85'", 'home', 'missed', 'Bradley Barcola'],
  ]);
  assert.equal(s[0].assist, 'Víctor Muñoz');
  assert.equal(s[1].assist, 'Trai Hume', '"with a cross" is not part of the name');
  assert.equal(s[1].head, true);
  assert.equal(s[6].pen, true);
  assert.equal(s[6].xg, 0.76, 'a penalty is worth 0.76');
  assert.equal(s[3].xg, 0.35, 'a header from very close range');
  assert.equal(s[5].n, 45.2, 'stoppage time sorts after 45');
  assert.equal(s[7].x, null);
  assert.ok(!s.some((x) => /own goal/i.test(x.player)), 'own goals are not shots');
  const t = matchTotals(s);
  assert.deepEqual([t.home.shots, t.home.onTarget, t.home.goals, t.home.big], [6, 2, 1, 1]);
  assert.deepEqual([t.away.shots, t.away.goals, t.away.big], [2, 1, 1]);
  assert.equal(t.home.xg, Math.round(s.filter((x) => x.side === 'home').reduce((a, x) => a + x.xg, 0) * 100) / 100);
  assert.deepEqual(shotList({}, H, A), []);
  assert.deepEqual(shotList({ commentary: [c("5'", 'shot-off-target', 'Attempt missed. X (Everton) shot.', 'Everton', 80, 50)] }, H, A), [], 'a shot by neither side is ignored');
});

test('match: which side a line belongs to, and what happened to a shot', () => {
  assert.equal(sideOfPlay({ play: { team: { displayName: 'Sunderland AFC' } } }, H, A), 'away');
  assert.equal(sideOfPlay({ text: 'Attempt saved. Mo (LIV) shot.' }, H, A), 'home');
  assert.equal(sideOfPlay({ text: 'Corner.' }, H, A), null);
  // two clubs that share a word are never confused
  assert.equal(sideOfPlay({ play: { team: { displayName: 'Manchester City' } } }, { name: 'Manchester United', short: 'Man United' }, { name: 'Manchester City', short: 'Man City' }), 'away');
  assert.equal(shotOutcome('shot-off-target', 'Attempt missed. X hits the bar.'), 'post');
  assert.equal(shotOutcome('', 'Penalty saved! X (Liverpool) fails to capitalise.'), 'saved');
  assert.equal(shotOutcome('', 'Penalty missed! Bad penalty by X.'), 'missed');
});

test('match: momentum in five-minute spells, scaled to the busiest one', () => {
  const mo = momentum(SUM, H, A);
  assert.equal(mo.step, 5);
  assert.equal(mo.buckets.length, 18);
  assert.equal(Math.max(...mo.buckets.flat()), 1);
  assert.ok(mo.buckets.every(([h, a]) => h >= 0 && a >= 0 && h <= 1 && a <= 1));
  // a foul deep in Sunderland's own half is Liverpool pressure
  const only = momentum({ commentary: [c("21'", 'foul', 'Foul by X (Sunderland).', 'Sunderland', 15, 50)] }, H, A);
  assert.ok(only.buckets[4][0] > 0 && only.buckets[4][1] === 0);
  assert.equal(momentum({}, H, A), null);
  // extra time makes the chart longer
  assert.equal(momentum({ commentary: [c("118'", 'shot-off-target', 'Attempt missed. X (Liverpool) shot from outside the box.', 'Liverpool', 80, 50)] }, H, A).buckets.length, 24);
});

// ---- the drawings ----------------------------------------------------------------------------
test('graphics: shots land on the right half, the right way round', () => {
  assert.deepEqual(shotPoint({ side: 'home', x: 100, y: 50 }), [105, 34], 'home shoot at the right-hand goal');
  assert.deepEqual(shotPoint({ side: 'away', x: 100, y: 50 }), [0, 34], 'away shoot at the left-hand goal');
  // the attacker's left is the top of the pitch for the home side, the bottom for the away side
  assert.ok(shotPoint({ side: 'home', x: 90, y: 70 })[1] < 34);
  assert.ok(shotPoint({ side: 'away', x: 90, y: 70 })[1] > 34);
  assert.equal(shotPoint({ side: 'home', x: null, y: 50 }), null);
});

test('graphics: SVGs are well formed, labelled, Liverpool always red, and names are escaped', () => {
  const evil = { home: { short: '<b>Home</b>', abbr: 'H"' }, away: { short: 'Away & Co', abbr: 'A' } };
  const shots = shotList(SUM, H, A).map((s) => ({ ...s, player: s.player === 'Florian Wirtz' ? '<script>x</script>' : s.player }));
  const mo = momentum(SUM, H, A);
  for (const svg of [shotMapSvg(evil, shots), xgRaceSvg(evil, shots), momentumSvg(evil, mo, { goals: shots.filter((s) => s.o === 'goal') }), shotTable(evil, shots)]) {
    assert.doesNotMatch(svg, /<script|<b>/);
    assert.match(svg, /&lt;b&gt;Home&lt;\/b&gt;|&lt;script&gt;|Away &amp; Co/);
    if (svg.includes('<svg')) {
      assert.match(svg, /role="img" aria-label="[^"]+"/);
      assert.equal((svg.match(/<svg/g) || []).length, (svg.match(/<\/svg>/g) || []).length);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    }
  }
  // Liverpool away: the away side gets the Liverpool colour
  const map = shotMapSvg({ home: { short: 'Everton' }, away: { short: 'Liverpool' } }, [{ side: 'away', x: 90, y: 50, o: 'goal', xg: 0.3, min: "5'", n: 5, player: 'Salah' }], { ours: 'away' });
  assert.match(map, /mg-shot mg-us mg-goal/);
  // tap a shot: who, when, what happened, who set it up
  const d = JSON.parse(map.match(/data-shot="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  assert.deepEqual(d, { who: 'Salah', team: 'Liverpool', min: "5'", what: 'Goal', xg: '0.30', by: '' });
  assert.match(map, /data-shot="[^"]*" tabindex="0" role="button"/);
  assert.match(map, /<circle class="mg-hit"/);
  // only shots with a position are drawn; a shot without one still counts for xG
  assert.equal((shotMapSvg(evil, shots).match(/class="mg-shot /g) || []).length, shots.filter((s) => s.x != null).length);
  assert.match(xgRaceSvg(evil, []), /0\.00/);
  assert.equal(momentumSvg(evil, null), '');
  assert.equal(matchGraphics(evil, { shots: [], momentum: null }), '');
  assert.match(matchGraphics(evil, { shots, momentum: mo }), /Shot map[\s\S]*Chance quality[\s\S]*Momentum[\s\S]*All 8 shots/);
});

test('graphics: the xG end labels never overlap', () => {
  const shots = [{ side: 'home', n: 10, xg: 0.5, o: 'missed', min: "10'" }, { side: 'away', n: 20, xg: 0.52, o: 'missed', min: "20'" }];
  const ys = [...xgRaceSvg({}, shots).matchAll(/class="mg-end" x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1]);
  assert.equal(ys.length, 2);
  assert.ok(Math.abs(ys[0] - ys[1]) >= 12, ys.join(' '));
});

// ---- live match centre ------------------------------------------------------------------------
test('live: the live summary carries the shots and momentum once the match is on', () => {
  const sum = { ...SUM, header: { competitions: [{ status: { type: { state: 'in' } }, competitors: [{ homeAway: 'home', team: { id: '364', displayName: 'Liverpool', shortDisplayName: 'Liverpool', abbreviation: 'LIV' }, score: '2' }, { homeAway: 'away', team: { id: '366', displayName: 'Sunderland', shortDisplayName: 'Sunderland', abbreviation: 'SUN' }, score: '1' }] }] } };
  const m = liveSummary(sum, { id: '1' });
  assert.equal(m.shots.length, 8);
  assert.ok(m.momentum.buckets.length >= 18);
  const pre = liveSummary({ ...sum, header: { competitions: [{ ...sum.header.competitions[0], status: { type: { state: 'pre' } } }] } }, { id: '1' });
  assert.deepEqual(pre.shots, []);
  assert.equal(pre.momentum, null);
});

// ---- the stats build: match pages, last line-ups, player numbers ------------------------------------
const runStats = async (cache = {}) => {
  const made = [];
  const f = statsFetch();
  const r = await buildStats({ fetchImpl: async (u, i) => { made.push(String(u)); return f(u, i); }, env: {}, config: siteConfig, now: TEST_NOW, cache });
  return { ...r, made };
};

test('stats: a match page for each recent result, linked from the results list', async () => {
  const { data, cache } = await runStats();
  assert.equal(data.reports.length, 8);
  assert.ok(data.results.every((r) => r.report && data.reports.some((x) => x.slug === r.report)));
  const r = data.reports[0];
  assert.match(r.slug, /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/);
  assert.ok(r.shots.length > 10 && r.momentum && r.stats.length && r.lineups[r.ours]);
  assert.equal(r.ours, r.home.id === '364' ? 'home' : 'away');
  assert.equal(r.totals.home.goals, r.home.score, 'every goal is a shot on the map');
  // finished, older matches are remembered: a second build fetches none of them again
  const again = await runStats(JSON.parse(JSON.stringify(cache)));
  assert.deepEqual(again.data.reports.map((x) => x.slug), data.reports.map((x) => x.slug));
  for (const x of data.reports) assert.ok(!again.made.some((u) => u.endsWith(`event=${x.id}`)), `${x.slug} not fetched again`);
});

test('stats: a match only a few hours old is shown but not remembered yet', async () => {
  const f = statsFetch();
  const now = new Date(Date.parse('2026-10-21T19:00Z') + 3 * 3600000); // just after the Villarreal match
  const { data, cache } = await buildStats({ fetchImpl: f, env: {}, config: siteConfig, now, cache: {} });
  const v = data.reports.find((x) => /villarreal/.test(x.slug));
  assert.ok(v, data.reports.map((x) => x.slug).join());
  assert.equal(cache.reports.ev[v.id], undefined);
});

test('stats: each preview has both sides’ last line-ups, remembered between builds', async () => {
  const { data, cache } = await runStats();
  const p = data.previews.find((x) => x.slug === '2026-10-25-brighton');
  for (const side of ['home', 'away']) {
    const x = p.lastXI[side];
    assert.equal(x.xi.length, 11);
    assert.match(x.formation, /^\d(-\d){2,3}$/);
    assert.equal(x.xi[0].pos, 'G', 'keeper first');
    assert.ok(['W', 'D', 'L'].includes(x.basedOn.r) && x.basedOn.gs.length === 2);
    assert.ok(Date.parse(x.basedOn.date) < Date.parse(p.date));
  }
  assert.equal(p.lastXI.away.formation, '4-2-3-1');
  // teams with no line-up data: remembered as "none" (not asked again), and the page still builds
  const missing = data.previews.find((x) => !x.lastXI.home || !x.lastXI.away);
  assert.ok(missing);
  assert.ok(Object.values(cache.lastxi).includes(false));
  const again = await runStats(JSON.parse(JSON.stringify(cache)));
  assert.deepEqual(again.data.previews.map((x) => x.lastXI), data.previews.map((x) => x.lastXI));
});

test('stats: player numbers include xG, xA, key passes and each competition', async () => {
  const { data } = await runStats();
  assert.equal(data.playersSource, 'ESPN');
  assert.ok(data.players.some((p) => p.xg > 0) && data.players.some((p) => p.keyPasses >= 0));
  assert.ok(data.playerComps.length >= 2);
  assert.equal(data.playerComps[0].name, 'Premier League', 'the competition with the most matches first');
  // the competitions add up to the season
  for (const k of ['apps', 'mins', 'goals', 'shots']) {
    const all = data.players.reduce((a, p) => a + p[k], 0);
    const parts = data.playerComps.reduce((a, c) => a + c.players.reduce((b, p) => b + p[k], 0), 0);
    assert.equal(parts, all, k);
  }
  const xgAll = data.players.reduce((a, p) => a + (p.xg || 0), 0);
  const xgParts = data.playerComps.reduce((a, c) => a + c.players.reduce((b, p) => b + (p.xg || 0), 0), 0);
  assert.ok(Math.abs(xgAll - xgParts) < 0.05);
});

test('stats: playerLines credits shots and set-ups to the right players', () => {
  const sum = {
    ...SUM,
    header: { competitions: [{ competitors: [{ homeAway: 'home', id: '364', team: { id: '364', displayName: 'Liverpool', shortDisplayName: 'Liverpool', abbreviation: 'LIV' } }, { homeAway: 'away', id: '366', team: { id: '366', displayName: 'Sunderland', shortDisplayName: 'Sunderland', abbreviation: 'SUN' } }] }] },
    rosters: [{ team: { id: '364' }, roster: ['Florian Wirtz', 'Víctor Muñoz', 'Dominik Szoboszlai', 'Alisson Becker'].map((n, i) => ({ athlete: { displayName: n }, starter: true, position: { abbreviation: i === 3 ? 'G' : 'AM' }, stats: [] })) }],
  };
  const lines = Object.fromEntries(playerLines(sum, '364').map((l) => [l.n, l]));
  assert.equal(lines['Florian Wirtz'].xg, 0.07);
  assert.equal(lines['Víctor Muñoz'].xa, 0.07, 'set up the goal');
  assert.equal(lines['Víctor Muñoz'].kp, 1);
  assert.equal(lines['Dominik Szoboszlai'].xg, 0.08, 'two shots from outside the box, 0.04 each');
  assert.equal(lines['Alisson Becker'].xg, 0);
  assert.equal(lines['Alisson Becker'].kp, 0);
});

// ---- pages ------------------------------------------------------------------------------------
test('pages: the match page, the preview line-ups and Pick your team, and the player filters', async () => {
  const { data } = await runStats();
  const assets = new Proxy({}, { get: (_, k) => `/assets/${String(k)}` });
  const ctx = { config: { ...siteConfig, siteUrl: 'https://koponpodcast.com' }, assets, comments: { provider: 'none' }, stats: data, builtAt: TEST_NOW };
  const r = data.reports[0];
  const html = matchPage(ctx, r);
  for (const bit of ['Key numbers', 'Match graphics', 'Shot map', 'Chance quality (xG)', 'Momentum', 'Line-ups', '"@type":"SportsEvent"']) assert.ok(html.includes(bit), bit);
  assert.doesNotMatch(html, /Key moments|id="mo-h"/, 'no key moments section');
  assert.match(html, new RegExp(`<link rel="canonical" href="https://koponpodcast.com/stats/matches/${r.slug}/">`));
  assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/);
  // key numbers: number, label, number with a split bar, the better side in its club colour
  const kn = html.slice(html.indexOf('id="nums-h"'), html.indexOf('</section>', html.indexOf('id="nums-h"')));
  assert.match(kn, /<div class="ms" style="--ms-h:#[0-9a-f]{6};--ms-a:#[0-9a-f]{6}">/);
  assert.ok((kn.match(/class="ms-row"/g) || []).length >= 10 && /ms-best/.test(kn) && /class="ms-bar"/.test(kn));
  assert.doesNotMatch(kn, /<table class="duel/);
  // with ESPN's list of club colours, an older match without its own colours gets them
  const html2 = matchPage({ ...ctx, stats: { ...data, colours: { [r.home.id]: { color: '#123456', alt: '' }, [r.away.id]: { color: '#ffffff', alt: '' } } } }, { ...r, home: { ...r.home, color: '' }, away: { ...r.away, color: '' } });
  assert.match(html2, /--ms-a:#ffffff/);
  // the moments are in match order, kick-off first
  const mins = [...html.matchAll(/<span class="lv-min">(\d+)/g)].map((m) => +m[1]);
  assert.deepEqual(mins, [...mins].sort((a, b) => a - b));

  const stats = statsPage(ctx);
  assert.match(stats, /<a href="\/stats\/matches\/[a-z0-9-]+\/">/);
  assert.match(stats, /data-comp="1"[^>]*>Premier League</);
  assert.match(stats, /data-sort="xg"/);
  assert.match(stats, /<tr [^>]*data-comp="1" hidden>/);

  const p = data.previews.find((x) => x.slug === '2026-10-25-brighton');
  const prev = previewPage(ctx, p);
  assert.match(prev, /Last time out: the line-ups/);
  assert.equal((prev.match(/class="pitch pitch-mini pitch-tap"/g) || []).length, 2);
  // every player on those pitches can be tapped for his stats
  assert.equal((prev.match(/class="spot spot-ro lv-tap[^"]*"[^>]*data-pl="/g) || []).length, 22);
  assert.match(prev, /\/assets\/pitch-tap\.js/);
  const tap = JSON.parse(prev.match(/data-pl="([^"]+)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  assert.ok(tap.name && !('st' in tap), 'a preview pitch has no match numbers, just the season');
  // the match page: players carry their numbers from the match; substitutes are tappable too
  const mp = matchPage(ctx, r);
  assert.ok((mp.match(/class="spot spot-ro lv-tap/g) || []).length >= 11);
  const one = JSON.parse(mp.match(/<li class="spot spot-ro lv-tap[^"]*"[^>]*data-pl="([^"]+)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  assert.ok(one.st && one.mins > 0, JSON.stringify(one));
  if (mp.includes('Substitutes used')) assert.match(mp, /class="fine subs-tap" data-pl-ctx="[^"]+">Substitutes used: <button type="button" class="pl-link" data-pl=/);
  assert.match(mp, /data-pl-ctx="\{&quot;club&quot;:&quot;Liverpool&quot;/);
  if (data.fans?.lineup?.matchId === p.id) {
    assert.match(prev, /id="pick-team"/);
    assert.match(prev, /\/assets\/preview\.js/);
    assert.match(prev, /<script type="application\/json" id="pick-data">/);
  }
  const other = previewPage(ctx, data.previews[4]);
  assert.doesNotMatch(other, /id="pick-team"|preview\.js/, 'only the next match can be picked');
  assert.equal(pickTeamSection({ stats: { fans: null } }, p), '');
  assert.equal(xiPitch(null), '');
});

test('build: match pages are written, in the sitemap, and the menu says Live match centre', async () => {
  const out = await mkdtemp(join(tmpdir(), 'kopon-match-'));
  execFileSync(process.execPath, [join(here, 'build-fixture-site.mjs'), '--out', out], { encoding: 'utf8', stdio: 'pipe' });
  const pages = await readdir(join(out, 'stats/matches'));
  assert.equal(pages.length, 8);
  const sitemap = await readFile(join(out, 'sitemap.xml'), 'utf8');
  for (const s of pages) assert.ok(sitemap.includes(`/stats/matches/${s}/`), s);
  const home = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(home, />Live match centre</);
  const live = await readFile(join(out, 'live/index.html'), 'utf8');
  assert.match(live, /id="lv-graphics"/);
  const js = await readFile(join(out, 'assets/live.js'), 'utf8');
  assert.match(js, /from '\/assets\/match-graphics\.js\?v=[0-9a-f]{10}'/, 'the module import points at the versioned file');
  const mg = await readFile(join(out, 'assets/match-graphics.js'), 'utf8');
  assert.match(mg, /from '\/assets\/fans-ui\.js\?v=/);
  const pv = await readFile(join(out, 'assets/preview.js'), 'utf8');
  assert.match(pv, /from '\/assets\/fans-core\.js\?v=/);
});

// ---- each player's numbers, and the ratings on the match page -----------------------------------
test('match pages: every player’s numbers for both teams, starters first, with a rating', async () => {
  const { data } = await runStats();
  const r = data.reports[0];
  const us = r.players[r.ours];
  assert.ok(us.length >= 11);
  assert.ok(us.slice(0, 11).every((p) => p.st === 1) && us.slice(11).every((p) => p.st === 0), 'starters, then subs');
  assert.ok(us.every((p) => p.rt >= 3 && p.rt <= 10 && typeof p.m === 'number'));
  // every Liverpool goal is credited to a Liverpool player (own goals aside)
  const ourGoals = r[r.ours].score;
  const og = (r.events || []).filter((e) => e.kind === 'own-goal' && (e.for || e.team) === r.ours).length;
  assert.equal(us.reduce((a, p) => a + p.g, 0), ourGoals - og);
});

test('match pages: the player stats tables and the ratings block (only when the match can be rated)', async () => {
  const { data } = await runStats();
  const assets = new Proxy({}, { get: (_, k) => `/assets/${String(k)}` });
  const ctx = { config: { ...siteConfig, siteUrl: 'https://koponpodcast.com' }, assets, comments: { provider: 'none' }, stats: data, builtAt: TEST_NOW };
  const rated = data.reports.find((r) => (data.fans?.rate || []).some((m) => String(m.matchId) === String(r.id)));
  assert.ok(rated, 'at least one recent match has ratings');
  const html = matchPage(ctx, rated);
  assert.match(html, /<h2 class="h2" id="ps-h">Player stats<\/h2>/);
  assert.match(html, /<table class="players mp-table mp-us">/);
  assert.match(html, /id="ratings"[\s\S]*id="rate-app"[\s\S]*<script type="application\/json" id="ratings-data">/);
  assert.match(html, /\/assets\/ratings\.js/);
  assert.match(html, /href="#ratings"/);
  assert.ok(html.indexOf('id="ps-h"') < html.indexOf('id="ratings"'), 'player stats, then ratings, at the bottom');
  assert.equal((html.match(/id="rate-app"/g) || []).length, 1);
  assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/);
  const plain = data.reports.find((r) => !(data.fans?.rate || []).some((m) => String(m.matchId) === String(r.id)));
  if (plain) {
    const h = matchPage(ctx, plain);
    assert.doesNotMatch(h, /id="rate-app"|ratings\.js/);
    assert.match(h, /id="ps-h"/);
  }
  // and the fan zone ratings page links back to the match page
  const { ratingsPage } = await import('../src/fans-templates.mjs');
  const m = data.fans.rate.find((x) => String(x.matchId) === String(rated.id));
  assert.match(ratingsPage(ctx, m), new RegExp(`href="/stats/matches/${rated.slug}/"`));
  // each rated player carries his numbers from this match, for his pop-up
  const rp = ratingsPage(ctx, m);
  const D = JSON.parse(rp.match(/<script type="application\/json" id="ratings-data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(D.players.length, m.players.length);
  assert.ok(D.players.every((p) => p.tap && p.tap.name === p.name), 'every player can be tapped');
  assert.ok(D.players.filter((p) => p.tap.st && p.tap.mins > 0).length >= 11, `match numbers: ${D.players.filter((p) => p.tap.st).length}`);
  const c = JSON.parse(rp.match(/data-ratings data-pl-ctx="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  assert.equal(c.team, 'us');
  assert.equal(c.vs, rated[rated.ours === 'home' ? 'away' : 'home'].short);
  assert.match(rp, /\/assets\/pitch-tap[.\w-]*\.js/);
});
