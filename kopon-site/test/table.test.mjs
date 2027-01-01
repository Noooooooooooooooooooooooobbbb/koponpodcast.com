// The live Premier League table: lining clubs up across sources, form, the API, rebuilds
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clubKey } from '../src/assets/club-key.js';
import { shapeTable, formOf, overlayTable, fetchLiveTable } from '../lib/live-table.mjs';
import { handleTable } from '../netlify/functions/table.mjs';
import { decideRebuild } from '../lib/rebuild.mjs';
import { note } from '../src/assets/live-table.js';

// the real names on 1 January 2027: the Premier League's, ESPN's full names, football-data.org style
const PL = ['Arsenal', 'Manchester City', 'Brighton & Hove Albion', 'Leeds United', 'Liverpool', 'Brentford', 'Chelsea', 'Aston Villa', 'Newcastle United', 'Bournemouth', 'Hull City', 'Tottenham Hotspur', 'Nottingham Forest', 'Everton', 'Manchester United', 'Sunderland', 'Coventry City', 'Fulham', 'Crystal Palace', 'Ipswich Town'];
const ESPN = ['Arsenal', 'Manchester City', 'Brighton & Hove Albion', 'Leeds United', 'Liverpool', 'Brentford', 'Chelsea', 'Aston Villa', 'Newcastle United', 'AFC Bournemouth', 'Hull City', 'Tottenham Hotspur', 'Nottingham Forest', 'Everton', 'Manchester United', 'Sunderland', 'Coventry City', 'Fulham', 'Crystal Palace', 'Ipswich Town'];
const FD = ['Arsenal FC', 'Manchester City FC', 'Brighton & Hove Albion FC', 'Leeds United FC', 'Liverpool FC', 'Brentford FC', 'Chelsea FC', 'Aston Villa FC', 'Newcastle United FC', 'AFC Bournemouth', 'Hull City AFC', 'Tottenham Hotspur FC', 'Nottingham Forest FC', 'Everton FC', 'Manchester United FC', 'Sunderland AFC', 'Coventry City FC', 'Fulham FC', 'Crystal Palace FC', 'Ipswich Town FC'];

test('every club lines up across the Premier League, ESPN and football-data.org, and no two clash', () => {
  assert.deepEqual(ESPN.map(clubKey), PL.map(clubKey));
  assert.deepEqual(FD.map(clubKey), PL.map(clubKey));
  assert.equal(new Set(PL.map(clubKey)).size, 20);
  assert.notEqual(clubKey('Manchester City'), clubKey('Manchester United'));
  assert.equal(clubKey('Wolverhampton Wanderers FC'), clubKey('Wolverhampton Wanderers'));
});

const team = (id, name, short) => ({ id, name, shortName: short, altIds: { opta: `t${id}` } });
const entry = (pos, t, o, form = []) => ({ position: pos, team: t, overall: o, form });
const o = (P, W, D, L, GF, GA, Pts) => ({ played: P, won: W, drawn: D, lost: L, goalsFor: GF, goalsAgainst: GA, goalsDifference: GF - GA, points: Pts });
const LEE = team(9, 'Leeds United', 'Leeds'), LIV = team(14, 'Liverpool', 'Liverpool'), EVE = team(11, 'Everton', 'Everton'), AVL = team(7, 'Aston Villa', 'Aston Villa');
const fx = (h, hs, a, as, outcome, status = 'C') => ({ teams: [{ team: h, score: hs }, { team: a, score: as }], outcome, status });

test('form reads wins and defeats from the club’s side, oldest first', () => {
  const e = entry(4, LEE, o(19, 9, 6, 4, 30, 20, 33), [fx(LIV, 0, LEE, 0, 'D'), fx(AVL, 2, LEE, 0, 'H'), fx(LEE, 3, EVE, 1, 'H'), fx(EVE, 0, LEE, 2, 'A'), fx(LEE, 0, AVL, 1, 'A'), fx(LEE, 1, LIV, 1, 'D', 'L')]);
  assert.equal(formOf(e), 'DLWWL'); // the match still being played doesn't count yet
});

const standings = { tables: [{ entries: [entry(5, LIV, o(18, 10, 3, 5, 35, 22, 33)), entry(4, LEE, o(19, 9, 6, 4, 30, 20, 33)), entry(14, EVE, o(19, 5, 4, 10, 18, 28, 19))] }] };

test('the table comes out in order, with live games and the clubs in them', () => {
  const t = shapeTable(standings, [{ teams: [{ team: LIV, score: 1 }, { team: AVL, score: 0 }], clock: { label: "63'" } }]);
  assert.deepEqual(t.rows.map((r) => r.name), ['Leeds', 'Liverpool', 'Everton']);
  assert.equal(t.played, 56);
  assert.equal(t.live, true);
  assert.deepEqual(t.playing, ['liverpool', 'astonvilla']);
  assert.match(note({ ...t, updated: '2027-01-01T22:00:00Z' }), /Liverpool 1–0 Aston Villa/);
  assert.equal(shapeTable(standings).live, false);
  assert.match(note({ rows: [], live: false, updated: '2027-01-01T22:05:00Z' }), /22:05 UK time/);
});

test('the build keeps its own ids, names and badges but takes the Premier League’s numbers and order', () => {
  const built = [
    { pos: 4, id: '364', name: 'Liverpool', full: 'Liverpool', logo: 'l.png', P: 18, Pts: 33, form: '' },
    { pos: 5, id: '357', name: 'Leeds', full: 'Leeds United', logo: 'e.png', P: 18, Pts: 30, form: '' },
    { pos: 14, id: '368', name: 'Everton', full: 'Everton', logo: 'v.png', P: 18, Pts: 19, form: '' },
  ];
  const t = shapeTable(standings);
  const rows = overlayTable(built, t);
  assert.deepEqual(rows.map((r) => [r.id, r.pos, r.P, r.Pts, r.logo]), [['357', 4, 19, 33, 'e.png'], ['364', 5, 18, 33, 'l.png'], ['368', 14, 19, 19, 'v.png']]);
  // a club that doesn't line up: leave the built table alone
  assert.equal(overlayTable([...built.slice(0, 2), { ...built[2], name: 'Wrexham', full: 'Wrexham' }], t), null);
  assert.equal(overlayTable(built.slice(0, 2), t), null);
});

test('/api/table: shared for 2 minutes normally, 30 seconds during matches, 15 seconds after an error', async () => {
  const calls = [];
  const fetchImpl = async (u) => {
    calls.push(u);
    const body = u.includes('compseasons') ? { content: [{ id: 841 }] } : u.includes('standings') ? { tables: [{ entries: Array.from({ length: 20 }, (_, i) => entry(i + 1, team(i + 1, PL[i], PL[i]), o(19, 5, 5, 9, 20, 20, 20))) }] } : { content: u.includes('statuses=L') && globalThis.__live ? [{ teams: [{ team: LIV, score: 2 }, { team: EVE, score: 2 }] }] : [] };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  let r = await handleTable(new Request('https://x/api/table'), { fetchImpl, now: Date.parse('2027-01-01T22:00:00Z') });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('Netlify-CDN-Cache-Control'), /s-maxage=120/);
  const j = await r.json();
  assert.equal(j.rows.length, 20); assert.equal(j.played, 380); assert.equal(j.source, 'Premier League');
  assert.ok(calls.some((u) => u.includes('standings?compSeasons=841') && u.includes('live=true')));
  globalThis.__live = true;
  r = await handleTable(new Request('https://x/api/table'), { fetchImpl, now: Date.parse('2027-01-01T22:01:00Z') });
  assert.match(r.headers.get('Netlify-CDN-Cache-Control'), /s-maxage=30/);
  assert.equal((await r.json()).live, true);
  delete globalThis.__live;
  r = await handleTable(new Request('https://x/api/table'), { fetchImpl: async () => new Response('no', { status: 503 }), now: Date.parse('2027-01-02T12:00:00Z') });
  assert.equal(r.status, 502);
  assert.match(r.headers.get('Netlify-CDN-Cache-Control'), /s-maxage=15/);
  await assert.rejects(fetchLiveTable(async (u) => new Response(JSON.stringify(u.includes('compseasons') ? { content: [{ id: 841 }] } : { tables: [{ entries: [] }], content: [] })), { now: Date.parse('2027-01-03T12:00:00Z') }), /empty/);
});

test('the site rebuilds once another Premier League match has finished', () => {
  const feed = { count: 5, signature: 's', latestGuid: 'g' };
  const site = { signature: 's', latestGuid: 'g', builtAt: '2027-01-01T20:52:00Z', plPlayed: 180, plSource: 'Premier League' };
  const at = (t) => new Date(`2027-01-01T${t}:00Z`);
  // Leeds v Everton has finished: 181 games now
  const d = decideRebuild(site, feed, { now: at('22:05'), maxAgeHours: 24, table: { played: 181, live: false } });
  assert.equal(d.rebuild, true); assert.match(d.reason, /Premier League match finished/);
  // nothing new
  assert.equal(decideRebuild(site, feed, { now: at('22:05'), maxAgeHours: 24, table: { played: 180, live: false } }).rebuild, false);
  // other matches still being played: wait for them (unless it's been 3 hours)
  assert.equal(decideRebuild(site, feed, { now: at('22:05'), maxAgeHours: 24, table: { played: 181, live: true } }).rebuild, false);
  assert.equal(decideRebuild(site, feed, { now: new Date('2027-01-02T00:00:00Z'), maxAgeHours: 24, table: { played: 181, live: true } }).rebuild, true);
  // just built: give it 10 minutes; an hour if that build couldn't reach the Premier League's table
  assert.equal(decideRebuild({ ...site, builtAt: '2027-01-01T22:00:00Z' }, feed, { now: at('22:05'), maxAgeHours: 24, table: { played: 181, live: false } }).rebuild, false);
  assert.equal(decideRebuild({ ...site, builtAt: '2027-01-01T22:00:00Z', plSource: 'ESPN' }, feed, { now: at('22:30'), maxAgeHours: 24, table: { played: 181, live: false } }).rebuild, false);
  assert.equal(decideRebuild({ ...site, builtAt: '2027-01-01T22:00:00Z', plSource: 'ESPN' }, feed, { now: at('23:01'), maxAgeHours: 24, table: { played: 181, live: false } }).rebuild, true);
  // a site built before this change: no count to compare with
  const { plPlayed, ...old } = site;
  assert.equal(decideRebuild(old, feed, { now: at('22:05'), maxAgeHours: 24, table: { played: 181, live: false } }).rebuild, false);
});
