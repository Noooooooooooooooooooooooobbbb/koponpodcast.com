// The live match centre: reading ESPN's match data, choosing the match, wording, timing
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventKind, liveSummary, pickMatch, liveNow, matchStats, _resetLiveCache, compName, finalWhistle } from '../lib/live.mjs';
import { handleLive, cacheSeconds } from '../netlify/functions/live.mjs';
import { describe as say, feedHtml, withHalfTimeScore, pollSeconds, parseKickoffs, inMatchWindow, clockLabel } from '../src/assets/live-core.js';
import { FULL, snapshot, liveFetch, LIVE_EVENT, LIVE_KICKOFF } from './fixtures/live-fixtures.mjs';
import { formationSlots } from '../src/assets/fans-core.js';

const MIN = 60000;
const K = (type, text, extra = {}) => ({ type: { type, text }, ...extra });

test('live: every kind of moment is recognised; injury stoppages are left out', () => {
  assert.equal(eventKind(K('goal', 'Goal', { scoringPlay: true })), 'goal');
  assert.equal(eventKind(K('goal---header', 'Goal - Header', { scoringPlay: true })), 'goal');
  assert.equal(eventKind(K('penalty---scored', 'Penalty - Scored', { scoringPlay: true })), 'pen-goal');
  assert.equal(eventKind(K('own-goal', 'Own Goal', { scoringPlay: true })), 'own-goal');
  assert.equal(eventKind(K('penalty---saved', 'Penalty - Saved')), 'pen-miss');
  assert.equal(eventKind(K('penalty---missed', 'Penalty - Missed')), 'pen-miss');
  assert.equal(eventKind(K('yellow-card', 'Yellow Card')), 'yellow');
  assert.equal(eventKind(K('red-card', 'Red Card')), 'red');
  assert.equal(eventKind(K('yellow-red-card', 'Second Yellow Card')), 'second-yellow');
  assert.equal(eventKind(K('substitution', 'Substitution')), 'sub');
  assert.equal(eventKind(K('var', 'VAR - Goal Disallowed')), 'var');
  assert.equal(eventKind(K('kickoff', 'Kickoff')), 'kickoff');
  assert.equal(eventKind(K('halftime', 'Halftime')), 'ht');
  assert.equal(eventKind(K('start-2nd-half', 'Start 2nd Half')), '2h');
  assert.equal(eventKind(K('end-regular-time', 'End Regular Time')), 'end-90');
  assert.equal(eventKind(K('start-extra-time', 'Start Extra Time')), 'et');
  assert.equal(eventKind(K('halftime-extra-time', 'Halftime Extra Time')), 'et-ht');
  assert.equal(eventKind(K('start-2nd-half-extra-time', 'Start 2nd Half Extra Time')), 'et-2h');
  assert.equal(eventKind(K('end-extra-time', 'End Extra Time')), 'end-et');
  assert.equal(eventKind(K('start-shootout', 'Start Shootout')), 'shootout');
  assert.equal(eventKind(K('end-match', 'End Match')), 'end');
  assert.equal(eventKind(K('penalty---hit-woodwork', 'Penalty - Hit Woodwork')), 'pen-miss');
  assert.equal(eventKind(K('start-delay', 'Start Delay')), null);
  assert.equal(eventKind(K('end-delay', 'End Delay')), null);
  assert.equal(eventKind(K('something-new', 'Something New')), null, 'unknown kinds are skipped, not shown wrongly');
  assert.equal(compName('English Premier League'), 'Premier League');
  assert.equal(compName('UEFA Champions League'), 'Champions League');
});

test('live: the real Liverpool 0–1 Arsenal, as the page receives it', () => {
  const L = liveSummary(FULL, { id: '1', league: 'English Premier League' });
  assert.equal(L.state, 'post'); assert.equal(L.detail, 'FT'); assert.equal(L.comp, 'Premier League'); assert.equal(L.venue, 'Anfield');
  assert.deepEqual([L.home.name, L.home.score, L.away.score, L.away.name], ['Liverpool', 0, 1, 'Arsenal']);
  const goal = L.events.find((e) => e.kind === 'goal');
  assert.deepEqual([goal.min, goal.team, goal.player, goal.assist, goal.score], ["16'", 'away', 'Kai Havertz', 'Declan Rice', [0, 1]]);
  assert.equal(L.events.filter((e) => e.kind === 'sub').length, 9);
  const s = L.events.find((e) => e.kind === 'sub');
  assert.deepEqual([s.min, s.on, s.off, s.team], ["59'", 'Dominik Szoboszlai', 'Trey Nyoni', 'home']);
  assert.equal(L.events.filter((e) => e.kind === 'yellow').length, 8);
  assert.ok(L.events.some((e) => e.min === "45+2'"), 'added time shown as 45+2\'');
  assert.ok(!L.events.some((e) => e.kind == null), 'injury stoppages left out');
  const st = Object.fromEntries(L.stats.map((r) => [r.key, [r.home, r.away]]));
  assert.deepEqual(st.possessionPct, [56, 44]); assert.deepEqual(st.passPct, [82, 73], 'pass accuracy from the passes, not ESPN\'s rounded 0.8');
  assert.deepEqual(st.shotsOnTarget, [0, 3]);
  // line-ups: in the pitch's position order for the formation
  const lu = L.lineups.home;
  assert.equal(lu.formation, '4-2-3-1'); assert.equal(lu.xi.length, 11); assert.equal(lu.subs.length, 9);
  const slots = formationSlots(lu.formation);
  assert.deepEqual([slots[0].role, lu.xi[0].name], ['GK', 'Alisson Becker']);
  assert.deepEqual([slots[10].role, lu.xi[10].name], ['ST', 'Alexander Isak']);
  const kerkez = lu.xi.find((p) => p.name === 'Milos Kerkez');
  assert.deepEqual([kerkez.yellow, kerkez.off], ["67'", "81'"], 'booked and substituted');
  assert.equal(lu.subs[0].name, 'Dominik Szoboszlai'); assert.equal(lu.subs[0].on, "59'");
  assert.ok(lu.subs.slice(-4).every((p) => !p.on), 'unused subs listed last');
  assert.deepEqual(L.lineups.away.xi.find((p) => p.name === 'Kai Havertz').goals, ["16'"]);
});

test('live: own goals and scores that don\'t add up', () => {
  const mk = (ogTeam, scoreH, scoreA) => ({
    header: { competitions: [{ status: { type: { state: 'in', shortDetail: "50'" } }, competitors: [{ homeAway: 'home', score: String(scoreH), team: { id: '1', displayName: 'Liverpool' } }, { homeAway: 'away', score: String(scoreA), team: { id: '2', displayName: 'Everton' } }] }] },
    keyEvents: [
      { id: 'a', type: { type: 'goal', text: 'Goal' }, scoringPlay: true, clock: { displayValue: "10'" }, team: { id: '1' }, participants: [{ athlete: { displayName: 'Mo Salah' } }] },
      { id: 'b', type: { type: 'own-goal', text: 'Own Goal' }, scoringPlay: true, clock: { displayValue: "30'" }, team: { id: ogTeam }, participants: [{ athlete: { displayName: 'James Tarkowski' } }] },
    ],
  });
  // ESPN lists the own goal under the team that benefits…
  let L = liveSummary(mk('1', 2, 0));
  assert.deepEqual(L.events.map((e) => e.score), [[1, 0], [2, 0]]); assert.equal(L.events[1].for, 'home');
  // …or under the player's own team: both read correctly
  L = liveSummary(mk('2', 2, 0));
  assert.deepEqual(L.events.map((e) => e.score), [[1, 0], [2, 0]]); assert.equal(L.events[1].for, 'home');
  // the goals don't match the score (a goal missing from the feed): no running scores shown
  L = liveSummary(mk('1', 3, 0));
  assert.ok(L.events.every((e) => e.score === undefined));
  assert.equal(L.home.score, 3, 'the real score still shows');
});

test('live: before kick-off nothing is invented; stats appear once they mean something', () => {
  const pre = liveSummary(snapshot(-30 * MIN), LIVE_EVENT);
  assert.equal(pre.state, 'pre'); assert.equal(pre.events.length, 0); assert.deepEqual(pre.stats, []);
  assert.equal(pre.home.score, null, 'no 0–0 before kick-off');
  assert.equal(pre.lineups.home.xi.length, 11, 'line-ups are in an hour before');
  assert.ok(pre.lineups.home.subs.every((p) => !p.on));
  assert.deepEqual(matchStats({}, '1', '2'), []);
});

test('live: the replayed match, minute by minute', () => {
  const at = (m) => liveSummary(snapshot(m * MIN), LIVE_EVENT);
  let L = at(20.5);
  assert.deepEqual([L.state, L.detail, L.home.score, L.away.score], ['in', "21'", 0, 1]);
  assert.equal(clockLabel(L), "21'");
  L = at(55);
  assert.equal(clockLabel(L), 'HT'); assert.ok(L.halftime);
  L = at(47.5);
  assert.equal(clockLabel(L), "45+3'");
  L = at(100);
  assert.equal(clockLabel(L), "82'");
  assert.equal(L.lineups.home.subs.filter((p) => p.on).length, 5);
  L = at(130);
  assert.deepEqual([L.state, clockLabel(L)], ['post', 'FT']);
});

test('live: which match to show', () => {
  const now = new Date('2026-11-08T17:00:00Z');
  const e = (id, date, extra = {}) => ({ id, date, ...extra });
  assert.equal(pickMatch({ live: [e('L', '2026-11-08T16:00Z')], upcoming: [e('U', '2026-11-08T17:30Z')] }, now).id, 'L', 'one in progress comes first');
  assert.equal(pickMatch({ upcoming: [e('U', '2026-11-08T17:30Z')] }, now).id, 'U', '30 min before');
  assert.equal(pickMatch({ upcoming: [e('U', '2026-11-08T18:30Z')] }, now), null, 'more than 75 min before: not yet');
  assert.equal(pickMatch({ past: [e('P', '2026-11-08T13:30Z')] }, now).id, 'P', '3½ h after kick-off: still the latest result');
  assert.equal(pickMatch({ past: [e('P', '2026-11-08T12:30Z')] }, now).id, 'P', '4½ h after kick-off: looked at (it may have gone to extra time); /api/live decides from the final whistle');
  assert.equal(pickMatch({ past: [e('P', '2026-11-08T11:30Z')] }, now), null, 'over 5 h after kick-off: done');
  assert.equal(pickMatch({ past: [e('P', '2026-11-08T13:30Z')] }, now, new Set(['P'])), null, 'its 2 hours after the final whistle are up');
  assert.equal(pickMatch({ upcoming: [e('T', '2026-11-08T17:30Z', { tbc: true })] }, now), null, 'time not confirmed: never guessed');
  assert.equal(pickMatch({ upcoming: [e('X', '2026-11-08T17:30Z', { postponed: true })] }, now), null);
});

test('live: /api/live through a whole match, cached for everyone, and calm when ESPN is down', async () => {
  const call = async (mins) => {
    _resetLiveCache();
    const now = new Date(LIVE_KICKOFF + mins * MIN);
    const r = await handleLive(new Request('http://x/api/live'), { fetchImpl: liveFetch(() => now), now });
    return { j: await r.json(), cdn: r.headers.get('netlify-cdn-cache-control'), cc: r.headers.get('cache-control') };
  };
  let r = await call(-200);
  assert.equal(r.j.state, 'none'); assert.equal(r.j.next.away.short, 'Arsenal'); assert.match(r.cdn, /s-maxage=300/);
  r = await call(-30);
  assert.equal(r.j.state, 'pre'); assert.match(r.cdn, /durable, s-maxage=60/);
  r = await call(20.5);
  assert.deepEqual([r.j.state, r.j.away.score], ['in', 1]); assert.match(r.cdn, /s-maxage=20/); assert.match(r.cc, /max-age=0/);
  assert.equal(r.j.comp, 'Premier League');
  r = await call(130);
  assert.equal(r.j.state, 'post'); assert.match(r.cdn, /s-maxage=120/);
  // up for 2 hours after the final whistle (ESPN's timestamp), then the live centre moves on
  const fw = Date.parse(r.j.finalWhistle);
  assert.ok(fw > LIVE_KICKOFF + 90 * MIN && fw < LIVE_KICKOFF + 130 * MIN, r.j.finalWhistle);
  const at = async (ms) => { _resetLiveCache(); const now = new Date(ms); return (await handleLive(new Request('http://x/api/live'), { fetchImpl: liveFetch(() => now), now })).json(); };
  assert.equal((await at(fw + 115 * MIN)).state, 'post', '1 h 55 after the final whistle: still up');
  const gone = await at(fw + 125 * MIN);
  assert.equal(gone.state, 'none', '2 h 5 after: the next match instead');
  assert.equal(gone.last.away.short, 'Arsenal');
  // ESPN down: a calm message, cached briefly
  _resetLiveCache();
  const down = await handleLive(new Request('http://x/api/live'), { fetchImpl: async () => new Response('nope', { status: 503 }), now: new Date() });
  const dj = await down.json();
  assert.equal(dj.state, 'error'); assert.match(down.headers.get('netlify-cdn-cache-control'), /s-maxage=30/);
  assert.equal(down.status, 200);
  assert.equal(cacheSeconds({ state: 'in' }), 20);
});

test('live: the match is remembered for 10 minutes, so ESPN\'s schedule isn\'t asked every time', async () => {
  _resetLiveCache();
  const urls = [];
  const base = liveFetch(() => now);
  const spy = async (u, i) => { urls.push(String(u)); return base(u, i); };
  let now = new Date(LIVE_KICKOFF + 20 * MIN);
  await liveNow({ fetchImpl: spy, now });
  const first = urls.filter((u) => /schedule/.test(u)).length;
  now = new Date(LIVE_KICKOFF + 25 * MIN);
  await liveNow({ fetchImpl: spy, now });
  assert.equal(urls.filter((u) => /schedule/.test(u)).length, first, 'no new schedule lookups');
  assert.equal(urls.filter((u) => /summary/.test(u)).length, 2);
});

test('live: the action in our own words, newest first, safe from odd names', () => {
  const m = withHalfTimeScore(liveSummary(FULL, LIVE_EVENT));
  const by = (k) => m.events.find((e) => e.kind === k);
  assert.deepEqual(say(by('goal'), m), { title: 'GOAL!', text: 'Kai Havertz (Arsenal), set up by Declan Rice. Liverpool 0–1 Arsenal' });
  assert.deepEqual(say(by('sub'), m), { title: 'Substitution, Liverpool', text: 'Dominik Szoboszlai comes on for Trey Nyoni.' });
  assert.deepEqual(say(by('yellow'), m), { title: 'Yellow card', text: 'Bradley Barcola (Liverpool)' });
  assert.deepEqual(say(by('ht'), m), { title: 'Half-time', text: 'Liverpool 0–1 Arsenal' });
  assert.deepEqual(say(by('end-90'), m), { title: 'Full time', text: 'Liverpool 0–1 Arsenal' });
  assert.equal(say({ kind: 'red', team: 'home', player: 'X' }, m).text, 'X (Liverpool) is sent off.');
  assert.equal(say({ kind: 'var', note: 'goal disallowed' }, m).text, 'Goal disallowed.');
  const html = feedHtml(m, { ours: 'home', fresh: new Set([by('goal').id]) });
  assert.ok(html.indexOf('Full time') < html.indexOf('Kick-off'), 'newest first');
  assert.match(html, /class="lv-ev lv-goal lv-big is-new"/, 'the new goal is highlighted (not ours: no red)');
  const evil = { ...m, events: [{ id: '1', kind: 'goal', team: 'home', player: '<img src=x onerror=alert(1)>', min: "1'" }] };
  assert.ok(!feedHtml(evil).includes('<img src=x'), 'names are escaped');
  assert.match(feedHtml({ ...m, events: [], state: 'pre' }), /from kick-off/);
});

test('live: when to check, and the LIVE strip\'s match windows (UK dates)', () => {
  assert.deepEqual([pollSeconds('in'), pollSeconds('pre'), pollSeconds('post'), pollSeconds('none'), pollSeconds('error')], [30, 60, 120, 300, 45]);
  const ks = parseKickoffs('2026-11-08T17:30Z, d:2026-11-12, junk');
  assert.equal(ks.length, 2);
  const t = Date.parse('2026-11-08T17:30Z');
  assert.ok(!inMatchWindow(ks, t - 80 * MIN)); assert.ok(inMatchWindow(ks, t - 70 * MIN)); assert.ok(inMatchWindow(ks, t + 4.9 * 3600000)); assert.ok(!inMatchWindow(ks, t + 5.1 * 3600000));
  assert.ok(inMatchWindow(ks, Date.parse('2026-11-12T23:30:00Z')), 'a date-only fixture: all of that UK day');
  assert.ok(!inMatchWindow(ks, Date.parse('2026-11-13T00:30:00Z')));
  assert.ok(inMatchWindow(parseKickoffs('d:2026-07-12'), Date.parse('2026-07-11T23:30:00Z')), 'UK summer time: 00:30 BST is already the 12th');
});

test('live: a penalty shoot-out is shown, but its kicks are not counted as goals', () => {
  const sum = {
    header: { competitions: [{ status: { type: { state: 'post', shortDetail: 'FT-Pens' } }, competitors: [{ homeAway: 'home', score: '1', shootoutScore: 4, team: { id: '1', displayName: 'Liverpool' } }, { homeAway: 'away', score: '1', shootoutScore: 3, team: { id: '2', displayName: 'Chelsea' } }] }] },
    keyEvents: [
      { id: 'g1', type: { type: 'goal', text: 'Goal' }, scoringPlay: true, clock: { displayValue: "10'" }, team: { id: '1' }, participants: [{ athlete: { displayName: 'Mo Salah' } }] },
      { id: 'g2', type: { type: 'goal', text: 'Goal' }, scoringPlay: true, clock: { displayValue: "80'" }, team: { id: '2' }, participants: [{ athlete: { displayName: 'Cole Palmer' } }] },
      { id: 's1', type: { type: 'penalty---scored', text: 'Penalty - Scored' }, scoringPlay: true, shootout: true, team: { id: '1' }, participants: [{ athlete: { displayName: 'Mo Salah' } }] },
      { id: 's2', type: { type: 'penalty---saved', text: 'Penalty - Saved' }, shootout: true, team: { id: '2' }, participants: [{ athlete: { displayName: 'Cole Palmer' } }] },
    ],
  };
  const L = liveSummary(sum);
  assert.deepEqual(L.events.map((e) => e.kind), ['goal', 'goal', 'so-goal', 'so-miss']);
  assert.deepEqual(L.events[1].score, [1, 1], 'running score still adds up (shoot-out kicks not counted)');
  assert.deepEqual(L.pens, [4, 3]);
  assert.equal(say(L.events[3], L).text, 'Cole Palmer (Chelsea) misses.');
});

// Real matches with the awkward cases (trimmed ESPN data, facts only)
import { readFileSync as _rf } from 'node:fs';
import { clockWords } from '../src/assets/live-core.js';
const CASES = JSON.parse(_rf(new URL('./fixtures/live-cases.json', import.meta.url), 'utf8'));
const lines = (m) => m.events.filter((e) => !['sub', 'yellow'].includes(e.kind)).map((e) => { const d = say(e, m); return `${e.min} ${d.title}: ${d.text}`.trim(); });

test('live (real matches): an own goal names the player\'s own club; the woodwork penalty is shown', () => {
  let m = withHalfTimeScore(liveSummary(CASES.ownGoal));
  assert.ok(lines(m).includes("82' Own goal: Axel Disasi (West Ham) puts it into his own net. Liverpool 5–2 West Ham"));
  assert.deepEqual(m.lineups.away, null, 'no line-ups in this trimmed copy: handled');
  m = withHalfTimeScore(liveSummary(CASES.woodwork));
  assert.ok(lines(m).includes("32' Penalty missed: Dominik Szoboszlai (Liverpool) fails to score from the spot."));
  assert.equal(eventKind({ type: { type: 'penalty---awarded', text: 'Penalty - Awarded' } }), null, 'an awarded penalty is not a miss');
});

test('live (real matches): extra time, with the score at each whistle', () => {
  const m = withHalfTimeScore(liveSummary(CASES.et));
  const L = lines(m);
  assert.ok(L.includes("90+5' End of normal time: West Ham 1–1 QPR"), 'the score then, not the final score');
  assert.ok(L.includes("105+3' Extra-time break: West Ham 2–1 QPR"));
  assert.ok(L.includes("105' Extra time: The second half of extra time is under way."));
  assert.ok(L.includes("120+2' Full time, after extra time: West Ham 2–1 QPR"));
  assert.equal(L.filter((x) => /Full time/.test(x)).length, 1, 'one full-time line');
  assert.equal(L.filter((x) => /Half-time/.test(x)).length, 1);
  assert.deepEqual([clockLabel(m), clockWords(m)], ['AET', 'After extra time']);
});

test('live (real matches): Liverpool win on penalties', () => {
  const m = withHalfTimeScore(liveSummary(CASES.pens));
  const L = lines(m);
  assert.deepEqual(m.pens, [6, 5]);
  assert.ok(L.includes("90+4' End of normal time: Liverpool 1–1 Chelsea"));
  assert.ok(L.includes("104' Full time, after penalties: Liverpool 1–1 Chelsea. Liverpool win 6–5 on penalties."));
  assert.deepEqual([clockLabel(m), clockWords(m)], ['Pens', 'After penalties']);
});

test('live: an abandoned or postponed match is never shown as a 0–0 result', () => {
  const sum = { header: { competitions: [{ status: { type: { name: 'STATUS_POSTPONED', state: 'post', description: 'Postponed', shortDetail: 'Postponed' } }, competitors: [{ homeAway: 'home', team: { id: '364', displayName: 'Liverpool' } }, { homeAway: 'away', team: { id: '2', displayName: 'Everton' } }] }] }, keyEvents: [] };
  const m = liveSummary(sum);
  assert.equal(m.postponed, true); assert.equal(m.home.score, null); assert.equal(clockLabel(m), 'Postponed');
  // extra-time break while it's happening
  const et = liveSummary({ header: { competitions: [{ status: { period: 3, displayClock: "105'", type: { name: 'STATUS_HALFTIME_ET', state: 'in', description: 'Halftime Extra Time', shortDetail: 'HT-ET' } }, competitors: [{ homeAway: 'home', score: '1', team: { id: '1' } }, { homeAway: 'away', score: '1', team: { id: '2' } }] }] } });
  assert.deepEqual([clockLabel(et), clockWords(et)], ['ET HT', 'Extra-time break']);
});

test('live: pages built during or just after a match still carry its kick-off (the LIVE strip stays)', async () => {
  const { layout } = await import('../src/templates.mjs');
  const { default: config } = await import('../site.config.mjs');
  const assets = new Proxy({}, { get: (_, k) => `/assets/${String(k)}` });
  const ctx = (builtAt, stats) => ({ config, assets, comments: { provider: 'none' }, builtAt: new Date(builtAt), stats });
  const meta = (html) => (html.match(/name="kopon-kickoffs" content="([^"]*)"/) || [])[1] || '';
  const next = [{ date: '2026-11-12T19:45Z' }, { date: '2026-11-15T15:00Z', tbc: true }];
  // built at 18:15, 45 min into a match: it's no longer "upcoming"
  let html = layout(ctx('2026-11-08T18:15:00Z', { inPlay: '2026-11-08T17:30Z', results: [], next }), { path: '/x/', title: 'X' }, '');
  assert.equal(meta(html), '2026-11-08T17:30Z,2026-11-12T19:45Z,d:2026-11-15');
  assert.match(html, /live-strip\.js/);
  // built after the final whistle: the result stays in the list for 4 hours after kick-off
  html = layout(ctx('2026-11-08T19:45:00Z', { results: [{ date: '2026-11-08T17:30Z' }, { date: '2026-11-01T16:30Z' }], next: [] }), { path: '/x/', title: 'X' }, '');
  assert.equal(meta(html), '2026-11-08T17:30Z', 'the result, but not last week\'s');
  html = layout(ctx('2026-11-08T22:00:00Z', { results: [{ date: '2026-11-08T17:30Z' }], next: [] }), { path: '/x/', title: 'X' }, '');
  assert.equal(meta(html), '', 'over 4 hours later: no strip at all');
  assert.doesNotMatch(html, /live-strip\.js/);
});

// ---- line-ups from the Premier League when ESPN hasn't got them yet ----------------------------
function plFixture() {
  const p = (id, name, num, opta) => ({ id, matchShirtNumber: num, name: { display: name }, altIds: { opta: `p${opta}` } });
  const us = [p(1, 'Alisson Becker', 1, 116535), p(2, 'Conor Bradley', 12, 2), p(3, 'Ibrahima Konaté', 5, 3), p(4, 'Virgil van Dijk', 4, 4), p(5, 'Milos Kerkez', 6, 5), p(6, 'Ryan Gravenberch', 38, 6), p(7, 'Alexis Mac Allister', 10, 7), p(8, 'Mohamed Salah', 11, 8), p(9, 'Florian Wirtz', 7, 9), p(10, 'Cody Gakpo', 18, 10), p(11, 'Alexander Isak', 9, 11)];
  const them = us.map((x, i) => ({ ...x, id: 100 + i, name: { display: `Arsenal Player ${i + 1}` }, altIds: { opta: `p${900 + i}` } }));
  return {
    id: 129001, altIds: { opta: 'g2645351' }, teams: [{ team: { id: 10, name: 'Liverpool', shortName: 'Liverpool' } }, { team: { id: 1, name: 'Arsenal', shortName: 'Arsenal' } }],
    teamLists: [
      // a row of the formation is listed right to left, keeper first
      { teamId: 10, lineup: us.slice().reverse(), substitutes: [p(20, 'Joe Gomez', 2, 20), p(21, 'Federico Chiesa', 14, 21)], formation: { label: '4-2-3-1', players: [[1], [2, 3, 4, 5], [6, 7], [8, 9, 10], [11]] } },
      { teamId: 1, lineup: them, substitutes: [], formation: { label: '4-2-3-1', players: [[100], [101, 102, 103, 104], [105, 106], [107, 108, 109], [110]] } },
    ],
  };
}
function plFetch(now, { pl = true, espnLineups = false } = {}) {
  const base = liveFetch(now);
  const urls = [];
  const f = async (url, init) => {
    const u = new URL(url); urls.push(String(url));
    if (u.host === 'footballapi.pulselive.com') {
      if (!pl) return new Response('down', { status: 503 });
      if (u.pathname === '/football/fixtures') return Response.json({ content: [{ id: 129001.0, kickoff: { millis: LIVE_KICKOFF }, teams: plFixture().teams }, { id: 5.0, kickoff: { millis: LIVE_KICKOFF }, teams: [{ team: { name: 'Leeds United' } }, { team: { name: 'Fulham' } }] }] });
      if (u.pathname === '/football/fixtures/129001') return Response.json(plFixture());
      return new Response('?', { status: 404 });
    }
    const r = await base(url, init);
    if (u.host === 'site.api.espn.com' && /\/summary$/.test(u.pathname) && !espnLineups) {
      const j = await r.json(); for (const ro of j.rosters || []) ro.roster = []; return Response.json(j);
    }
    return r;
  };
  f.urls = urls;
  return f;
}

test('live: line-ups come from the Premier League as soon as it has them, in pitch order, with Opta codes', async () => {
  _resetLiveCache();
  const now = new Date(LIVE_KICKOFF - 60 * MIN);
  const f = plFetch(() => now);
  const d = await liveNow({ fetchImpl: f, now });
  assert.equal(d.state, 'pre');
  const L = d.lineups.home;
  assert.equal(L.from, 'Premier League'); assert.equal(L.formation, '4-2-3-1');
  assert.deepEqual(L.xi.map((p) => p.name).slice(0, 5), ['Alisson Becker', 'Conor Bradley', 'Ibrahima Konaté', 'Virgil van Dijk', 'Milos Kerkez']);
  assert.deepEqual(L.xi.map((p) => p.pos), formationSlots('4-2-3-1').map((s) => s.role));
  assert.deepEqual([L.xi[0].num, L.xi[0].opta, L.xi[10].name], ['1', '116535', 'Alexander Isak']);
  assert.deepEqual(L.subs.map((p) => p.name), ['Joe Gomez', 'Federico Chiesa']);
  assert.equal(d.lineups.away.xi.length, 11); assert.equal(d.lineups.away.xi[0].name, 'Arsenal Player 1');
  // the Premier League's match number is remembered: the next call only asks for the line-ups
  f.urls.length = 0;
  await liveNow({ fetchImpl: f, now: new Date(now.getTime() + MIN) });
  assert.deepEqual(f.urls.filter((u) => /pulselive/.test(u)).map((u) => new URL(u).pathname), ['/football/fixtures/129001']);
});

test('live: ESPN\'s line-ups win once it has them; the Premier League being down changes nothing', async () => {
  _resetLiveCache();
  const now = new Date(LIVE_KICKOFF - 60 * MIN);
  let f = plFetch(() => now, { espnLineups: true });
  let d = await liveNow({ fetchImpl: f, now });
  assert.ok(d.lineups.home && !d.lineups.home.from, 'from ESPN');
  // but each player gets his Opta code from the Premier League's team lists (by name), for his match stats
  const code = (n) => [...d.lineups.home.xi, ...d.lineups.home.subs].find((p) => p.name === n)?.opta;
  assert.deepEqual([code('Alisson Becker'), code('Virgil van Dijk'), code('Florian Wirtz'), code('Alexander Isak')], ['116535', '4', '9', '11']);
  assert.equal(code('Wataru Endo'), undefined, 'nobody gets someone else\'s code');
  assert.equal(d.optaMatch, '2645351');
  _resetLiveCache();
  f = plFetch(() => now, { pl: false });
  d = await liveNow({ fetchImpl: f, now });
  assert.equal(d.state, 'pre'); assert.deepEqual([d.lineups.home, d.lineups.away], [null, null]);
  _resetLiveCache();
  const late = new Date(LIVE_KICKOFF + 130 * MIN);
  f = plFetch(() => late, { espnLineups: true });
  d = await liveNow({ fetchImpl: f, now: late });
  // after the match the line-ups stay ESPN's, but the codes are still there for the player pop-up
  assert.equal(d.state, 'post'); assert.ok(!d.lineups.home.from); assert.equal(d.optaMatch, '2645351'); assert.equal(d.lineups.home.xi.find((p) => p.name === 'Florian Wirtz').opta, '9');
});

test('live stats: xG, big chances and shots in the box from the commentary; the better side of each', () => {
  const L = liveSummary(snapshot(130 * MIN), LIVE_EVENT);
  const row = (k) => L.stats.find((r) => r.key === k);
  // Liverpool 0–1 Arsenal: Liverpool had more of the ball and more shots
  assert.equal(row('possessionPct').better, 'home');
  assert.equal(row('totalShots').better, 'home');
  const xg = row('xg');
  const shotsXg = (side) => Math.round(L.shots.filter((s) => s.side === side).reduce((a, s) => a + s.xg, 0) * 100) / 100;
  assert.deepEqual([xg.home, xg.away, xg.dp], [shotsXg('home'), shotsXg('away'), 2]);
  assert.equal(row('big').home, L.shots.filter((s) => s.side === 'home' && s.xg >= 0.3).length);
  assert.ok(row('box').home <= row('totalShots').home);
  // fewer is better for fouls and cards; saves and clearances are nobody's "better"
  assert.equal(row('foulsCommitted').better, row('foulsCommitted').home < row('foulsCommitted').away ? 'home' : row('foulsCommitted').home > row('foulsCommitted').away ? 'away' : '');
  assert.equal(row('saves').better, ''); assert.equal(row('totalClearance').better, '');
  // crosses and long balls: completed out of total
  assert.deepEqual([row('crosses').home, row('crosses').homeOf], [5, 33]);
  // club colours come through for the highlighting
  assert.deepEqual([L.home.color, L.away.color], ['#d11317', '#e20520']);
});

test('live stats: every player\'s numbers in the match', () => {
  const L = liveSummary(snapshot(130 * MIN), LIVE_EVENT);
  const hv = L.lineups.away.xi.find((p) => p.name === 'Kai Havertz');
  assert.equal(hv.st.g, L.events.filter((e) => e.kind === 'goal' && e.player === 'Kai Havertz').length);
  assert.ok(hv.st.xg > 0 && hv.st.sh >= 1);
  const rice = L.lineups.away.xi.find((p) => p.name === 'Declan Rice');
  assert.ok(rice.st.kp >= 1 && rice.st.xa > 0, 'Rice set up the goal');
  // only goalkeepers have saves
  assert.ok('sv' in L.lineups.home.xi[0].st); assert.ok(!('sv' in L.lineups.home.xi.find((p) => p.name === 'Florian Wirtz').st));
});

test('live stats: club colours readable on the dark page and never two alike', async () => {
  const { teamInks, contrast, readable } = await import('../src/assets/live-core.js');
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const bg = [11, 11, 15];
  for (const c of ['#d11317', '#0b1426', '#000000', '#132257', '#ffffff', '#e20520']) assert.ok(contrast(rgb(readable(c)), bg) >= 4.5, c);
  const lt = teamInks({ color: '#d11317' }, { color: '#ffffff', alt: '#0b1426' });
  assert.equal(lt.away, '#ffffff');
  // Liverpool v Arsenal: both red, so Arsenal get their second colour (white)
  const la = teamInks({ color: '#d11317' }, { color: '#e20520', alt: '#ffffff' });
  assert.equal(la.away, '#ffffff');
  // both red and no usable second colour: a neutral blue
  const lx = teamInks({ color: '#d11317' }, { color: '#c8102e', alt: '#b00000' });
  assert.ok(!/^#[c-f]/.test(lx.away) || lx.away === '#7fb2ff', lx.away);
});


test('player match stats: grouped into attack, passing, defending, running with the ball (and keeping for keepers)', async () => {
  const { groupStats, playerMatch } = await import('../lib/playermatch.mjs');
  const { handlePlayerMatch } = await import('../netlify/functions/player-match.mjs');
  const st = { minsPlayed: 77, goals: 0, totalScoringAtt: 4, ontargetScoringAtt: 3, attemptsIbox: 4, bigChanceMissed: 1, touchesInOppBox: 8, accuratePass: 6, totalPass: 12, totalAttAssist: 0, goalAssist: 0, expectedAssists: 0.0123, bigChanceCreated: 0, successfulFinalThirdPasses: 3, totalFinalThirdPasses: 8, wonTackle: 0, totalTackle: 0, interception: 0, totalClearance: 0, ballRecovery: 1, duelWon: 1, duelLost: 5, aerialWon: 0, aerialLost: 2, fouls: 0, touches: 21, wonContest: 1, totalContest: 2, finalThirdEntries: 1, penAreaEntries: 3, wasFouled: 1, dispossessed: 1, possLostAll: 10, hitWoodwork: 0, totalCross: 0, accurateCross: 0 };
  const G = groupStats(st, { position: 'Forward' });
  assert.deepEqual(G.groups.map((g) => g.key), ['attack', 'passing', 'defence', 'running']);
  const item = (g, l) => G.groups.find((x) => x.key === g).items.find((i) => i.label === l);
  assert.deepEqual([item('attack', 'Shots on target').v, item('attack', 'Shots on target').of, item('attack', 'Shots on target').pct], [3, 4, 75]);
  assert.deepEqual([item('passing', 'Passes completed').v, item('passing', 'Passes completed').of, item('passing', 'Passes completed').pct], [6, 12, 50]);
  assert.equal(item('passing', 'Expected assists (xA)').v, 0.01);
  assert.deepEqual([item('defence', 'Duels won').v, item('defence', 'Duels won').of], [1, 6], 'duels: won out of won + lost');
  assert.equal(item('attack', 'Hit the woodwork'), undefined, 'rare ones only when they happened');
  assert.equal(item('passing', 'Crosses completed'), undefined);
  assert.equal(G.mins, 77);
  // a keeper gets goalkeeping first
  const K = groupStats({ saves: 3, goalsConceded: 1, goodHighClaim: 2, touches: 30 }, { position: 'Goalkeeper' });
  assert.equal(K.groups[0].key, 'keeping'); assert.ok(K.keeper);
  // the service: only numbers, and a clear answer when there's nothing yet
  assert.equal((await playerMatch({ m: '12; rm', p: '1' })).status, 400);
  const calls = [];
  const fake = async (u) => { calls.push(String(u)); return /\/players\/219168\//.test(String(u)) ? Response.json({ playerMetadata: { name: 'Alexander Isak', position: 'Forward' }, stats: st }) : new Response('{}', { status: 400 }); };
  let r = await handlePlayerMatch(new Request('http://x/api/player-match?m=2645351&p=219168'), { fetchImpl: fake });
  const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.player, 'Alexander Isak'); assert.equal(j.groups.length, 4);
  assert.match(calls[0], /^https:\/\/sdp-prem-prod\.premier-league-prod\.pulselive\.com\/api\/v1\/matches\/2645351\/players\/219168\/stats$/);
  assert.match(r.headers.get('netlify-cdn-cache-control'), /s-maxage=30/);
  r = await handlePlayerMatch(new Request('http://x/api/player-match?m=2645351&p=1'), { fetchImpl: fake });
  assert.equal(r.status, 404);
  r = await handlePlayerMatch(new Request('http://x/api/player-match?m=abc&p=1'), { fetchImpl: fake });
  assert.equal(r.status, 400);
  r = await handlePlayerMatch(new Request('http://x/api/player-match?m=1&p=1'), { fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(r.status, 502);
});

test('line-ups: players stand where they really play (Aston Villa v Liverpool, 30 Dec 2026, checked against the Premier League and Google)', async () => {
  const { orderForFormation, refinePos } = await import('../lib/fans/build.mjs');
  const { usePlFormation } = await import('../lib/live.mjs');
  const { formationSlots } = await import('../src/assets/fans-core.js');
  // ESPN: only G/D/M/F, plus each player's formation place
  const espn = [['Alisson Becker', 'G', 1, 1], ['Jeremie Frimpong', 'D', 2, 30], ['Kostas Tsimikas', 'D', 3, 21], ['Ronald Araujo', 'D', 5, 33], ['Jarell Jacquet', 'D', 6, 5], ['Alexis Mac Allister', 'M', 4, 10], ['Dominik Szoboszlai', 'M', 7, 8], ['Bradley Barcola', 'M', 11, 29], ['Trey Nyoni', 'M', 8, 42], ['Florian Wirtz', 'M', 10, 7], ['Alexander Isak', 'F', 9, 9]]
    .map(([name, pos, place, num]) => ({ name, pos, place, num: String(num) }));
  const slots = formationSlots('4-2-3-1');
  const at = (xi) => Object.fromEntries(xi.map((p, i) => [slots[i].role, p.name.split(' ').pop()]));
  const want = { GK: 'Becker', RB: 'Frimpong', RCB: 'Araujo', LCB: 'Jacquet', LB: 'Tsimikas', RDM: 'Nyoni', LDM: 'Allister', RW: 'Szoboszlai', AM: 'Wirtz', LW: 'Barcola', ST: 'Isak' };
  assert.deepEqual(at(orderForFormation(espn, '4-2-3-1')), want, 'from ESPN alone (cup and European matches, match pages)');
  assert.equal(refinePos({ pos: 'M', place: 4 }).pos, 'DM-L');
  assert.equal(refinePos({ pos: 'CD-L', place: 6 }).pos, 'CD-L', 'a detailed position is kept');
  // Premier League matches: the Premier League's own formation (each row right to left) decides
  const scrambled = [...espn].reverse().map((p, i) => ({ ...p, opta: String(1000 + espn.indexOf(p)) }));
  const lineups = { away: { formation: '4-2-3-1', xi: scrambled, subs: [] } };
  const pl = (id) => ({ id, name: { display: espn[id - 1000].name }, altIds: { opta: `p${id}` }, matchShirtNumber: espn[id - 1000].num });
  const rows = [[1000], [1001, 1003, 1004, 1002], [1008, 1005], [1006, 1009, 1007], [1010]];
  const fix = { teams: [{ team: { id: 10, name: 'Liverpool', shortName: 'Liverpool' } }], teamLists: [{ teamId: 10, formation: { label: '4-2-3-1', players: rows }, lineup: rows.flat().map(pl), substitutes: [] }] };
  usePlFormation(lineups, fix, { ha: 'home', name: 'Aston Villa', short: 'Aston Villa' }, { ha: 'away', name: 'Liverpool', short: 'Liverpool' });
  assert.deepEqual(at(lineups.away.xi), want);
  // if a starter can't be matched, ESPN's order stands
  const partial = { away: { formation: '4-2-3-1', xi: scrambled.map((p, i) => (i ? p : { ...p, opta: '' })), subs: [] } };
  usePlFormation(partial, fix, { ha: 'home', name: 'Aston Villa', short: 'Aston Villa' }, { ha: 'away', name: 'Liverpool', short: 'Liverpool' });
  assert.equal(partial.away.xi[0].name, 'Alexander Isak');
});

test('live: the final whistle comes from ESPN\'s timestamps', () => {
  const ev = { date: '2026-12-30T20:15Z' };
  // Aston Villa v Liverpool: "End Regular Time" at 22:17:45
  assert.equal(new Date(finalWhistle({ keyEvents: [{ wallclock: '2026-12-30T22:09:21Z' }, { wallclock: '2026-12-30T22:17:45Z' }], commentary: [{ play: { wallclock: '2026-12-30T22:17:40Z' } }, {}] }, ev)).toISOString(), '2026-12-30T22:17:45.000Z');
  assert.equal(new Date(finalWhistle({}, ev)).toISOString(), '2026-12-30T22:10:00.000Z', 'no timestamps: about 115 minutes after kick-off');
});

test('starting positions: recorded before the first substitution, and put back after the match', async () => {
  const { startShape, applyStartShape } = await import('../lib/live.mjs');
  const { fileStore } = await import('../lib/fans/store.mjs');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const names = ['Becker', 'Frimpong', 'Araujo', 'Jacquet', 'Tsimikas', 'Nyoni', 'Mac Allister', 'Szoboszlai', 'Wirtz', 'Barcola', 'Isak'];
  const xi = (order) => order.map((n, i) => ({ name: `A ${n}`, opta: String(100 + names.indexOf(n)), num: String(i + 1) }));
  const lu = (order) => ({ formation: '4-2-3-1', xi: xi(order), subs: [] });
  const live = { id: '401879194', state: 'in', events: [{ kind: 'goal' }], lineups: { home: lu(names), away: lu(names) } };
  const shape = startShape(live);
  assert.equal(shape.away.xi[1].name, 'A Frimpong');
  assert.equal(startShape({ ...live, events: [{ kind: 'sub' }] }), null, 'after a substitution the shape may have changed');
  assert.equal(startShape({ ...live, state: 'post' }), null);
  // after the match: Szoboszlai shown at right back, Frimpong on the right wing (the shape at the end)
  const end = ['Becker', 'Szoboszlai', 'Araujo', 'Jacquet', 'Tsimikas', 'Nyoni', 'Mac Allister', 'Frimpong', 'Wirtz', 'Barcola', 'Isak'];
  const after = { home: lu(end), away: lu(end) };
  applyStartShape(after, shape);
  assert.deepEqual(after.away.xi.map((p) => p.name.slice(2)), names);
  // by name when there are no Opta codes (the hand-written record for Aston Villa v Liverpool)
  const byName = { away: { formation: '4-2-3-1', xi: end.map((n) => ({ name: `A ${n}` })) } };
  applyStartShape(byName, { away: { formation: '4-2-3-1', xi: names.map((n) => ({ name: n })) } });
  assert.deepEqual(byName.away.xi.map((p) => p.name.slice(2)), names);
  // a record that doesn't fit (a different XI) changes nothing
  const other = { away: { formation: '4-3-3', xi: end.map((n) => ({ name: `A ${n}` })) } };
  applyStartShape(other, { away: { formation: '4-2-3-1', xi: [...names.slice(0, 10), 'Salah'].map((n) => ({ name: n })) } });
  assert.equal(other.away.formation, '4-3-3');
  // the live function keeps the record and hands it to the build
  const store = fileStore(mkdtempSync(join(tmpdir(), 'starts-')), 'match-starts');
  await store.setJSON('401879194', shape);
  const r = await handleLive(new Request('http://x/api/live?start=401879194'), { store });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).away.xi[1].name, 'A Frimpong');
  assert.equal((await handleLive(new Request('http://x/api/live?start=123'), { store })).status, 404);
  assert.equal((await handleLive(new Request('http://x/api/live?start=../x'), { store })).status, 404);
});

test('big chances: Opta\'s for Premier League matches, so the team adds up with the players (Aston Villa 2-5 Liverpool)', async () => {
  const { optaBigChances, useOptaBig } = await import('../lib/live.mjs');
  const { statsRowsHtml } = await import('../src/assets/live-core.js');
  const opta = [{ side: 'Away', teamId: '14', stats: { bigChanceScored: 5, bigChanceMissed: 1, bigChanceCreated: 5 } }, { side: 'Home', teamId: '7', stats: { bigChanceScored: 2, bigChanceMissed: 1, bigChanceCreated: 1 } }];
  let asked = '';
  const big = await optaBigChances(async (u) => { asked = String(u); return new Response(JSON.stringify(opta)); }, '2645365');
  assert.match(asked, /\/matches\/2645365\/stats$/);
  assert.deepEqual(big, { home: 3, away: 6 }, 'scored plus missed');
  assert.equal(await optaBigChances(async () => new Response('[]'), '2645365'), null);
  assert.equal(await optaBigChances(async () => { throw new Error('should not be asked'); }, ''), null, 'no Opta number: not asked');
  const m = { stats: [{ key: 'big', label: 'Big chances', home: 1, away: 2 }], totals: { home: { big: 1, shots: 18 }, away: { big: 2, shots: 22 } } };
  useOptaBig(m, big);
  assert.deepEqual([m.stats[0].home, m.stats[0].away, m.totals.home.big, m.totals.away.big], [3, 6, 3, 6]);
  const html = statsRowsHtml({ home: { short: 'Villa' }, away: { short: 'Liverpool' }, stats: m.stats });
  assert.match(html, /Big chances are Opta(&#39;|')s/);
  assert.match(statsRowsHtml({ home: { short: 'A' }, away: { short: 'B' }, stats: [{ key: 'big', label: 'Big chances', home: 1, away: 2 }] }), /a shot worth 0\.3 xG or more/, 'other matches: Kop On\'s own, and it says so');
});
