import test from 'node:test';
import assert from 'node:assert/strict';
import { traitsFor } from '../lib/stats/traits.mjs';

// 20 made-up clubs: club 0 stands out in some ways, the rest are spread evenly
function league() {
  const teams = [];
  for (let i = 0; i < 20; i++) {
    const k = i / 19; // 0 … 1
    teams.push({
      id: String(i), name: `Club ${i}`, short: `C${i}`, P: 15,
      v: { xg: 1.2 + k * 0.4, xga: 1.2 + k * 0.4, xgSp: 0.2 + k * 0.1, xgSpA: 0.2 + k * 0.1, finish: 0, yellows: 1.5 + k, poss: 45 + k * 10, ppda: 10 + k * 4, longBalls: 50 + k * 10, passPct: 80 + k * 5, crosses: 15 + k * 5, shots: 12 + k * 3, boxPct: 60 + k * 10, fouls: 10 + k * 2, corners: 4 + k * 2 },
      x: { n: 15, shCnt: 0.4 + k * 0.2, shCntA: 0.4 + k * 0.2, crs: 2 + k, crsA: 2 + k, thru: 0.1 + k * 0.1, xgHd: 0.1 + k * 0.1, xgHdA: 0.1 + k * 0.1, gOutA: 0.1 + k * 0.1, gA: 1.3, xgA: 1.3, tot: { shCnt: 8, shCntA: 8, thru: 2, gOutA: 2, gA: 20, xgA: 20 } },
    });
  }
  const me = teams[0];
  me.v.xg = 2.6; // far the most chances: very strong
  me.v.xga = 2.2; // far the most against: very weak
  me.v.poss = 66; me.v.ppda = 7; // keep the ball, press high
  me.x.thru = 0.5; me.x.tot.thru = 1; // top for through balls, but too few to say
  me.x.gOutA = 0.0; me.x.tot.gOutA = 0; // conceding no long shots is never a "strength"
  return { teams };
}

test('traits: strengths and weaknesses go in the right list, with a level, rank and detail', () => {
  const T = traitsFor({ ranks: league(), team: { id: '0', name: 'Club 0' } });
  const s = T.strengths.find((r) => r.k === 'xg'), w = T.weaknesses.find((r) => r.k === 'xga');
  assert.equal(s.level, 'Very strong'); assert.equal(s.rank, 1); assert.equal(s.of, 20); assert.equal(s.label, 'Creating scoring chances'); assert.match(s.detail, /2\.60 xG a match/);
  assert.equal(w.level, 'Very weak'); assert.equal(w.rank, 20); assert.equal(w.kind, 'def');
  assert.ok(T.strengths.every((r) => /strong/i.test(r.level)) && T.weaknesses.every((r) => /weak/i.test(r.level)), 'a "Strong" never lands under weaknesses');
  assert.ok(!T.strengths.some((r) => r.k === 'thru'), 'one through ball is too few to call a strength');
  assert.ok(!T.strengths.some((r) => r.k === 'gOutA'), 'conceding no long shots is never listed as a strength');
  assert.equal(T.league, 'Premier League'); assert.equal(T.of, 20); assert.equal(T.matches, 15);
});

test('traits: an average team in a tight league has no labels at all', () => {
  const L = league();
  const T = traitsFor({ ranks: L, team: { id: '10', name: 'Club 10' } });
  assert.deepEqual([T.strengths.length, T.weaknesses.length], [0, 0]);
});

test('traits: style of play is in their own words, most extreme first, never contradicting itself', () => {
  const T = traitsFor({ ranks: league(), team: { id: '0', name: 'Club 0' } });
  const labels = T.style.map((x) => x.label);
  assert.ok(labels.includes('Keep the ball') && labels.includes('Press high'), labels.join(', '));
  assert.ok(!labels.includes('Sit deep') && !labels.includes('Happy without the ball'));
  assert.ok(labels.every((l) => !/^(Keeps|Presses|Plays|Takes|Shoots|Works|Wins|Rotates) /.test(l)), 'not in the third person');
  const press = T.style.find((x) => x.label === 'Press high');
  assert.match(press.why, /^Let opponents make 7\.0 passes per defensive action \(the most pressing in the league\)$/);
  assert.ok(T.style.length <= 6);
});

test('traits: leads, comebacks, late goals and a settled side use the season and FPL numbers', () => {
  const L = league();
  const seasons = L.teams.map((t, i) => ({ id: t.id, P: 15, GF: 20, gfBy: [i ? 2 : 1, 3, 3, 3, 3, i ? 3 : 4, i ? 3 : 6], home: { P: 8, pts: 12 }, away: { P: 7, pts: 10 }, led: 8, leadDrop: i ? 4 + (i % 5) : 0, trailed: 5, trailPts: 2 }));
  const pro = { teams: L.teams.map((t) => ({ id: +t.id + 100, name: t.name, short: t.short })), players: [] };
  L.teams.forEach((t, i) => { for (let j = 0; j < 16; j++) pro.players.push({ team: +t.id + 100, starts: i === 0 ? (j < 11 ? 15 : 0) : (j < 11 ? 9 : 6) }); });
  const T = traitsFor({ ranks: L, team: { id: '0', name: 'Club 0' }, seasons, pro });
  const lead = T.strengths.find((r) => r.k === 'leadDrop');
  assert.ok(lead && lead.detail === '0 points dropped from winning positions', JSON.stringify(T.strengths));
  const labels = T.style.map((x) => x.label);
  assert.ok(labels.includes('Consistent first eleven'), labels.join(', '));
  assert.ok(labels.includes('Dangerous late on'), labels.join(', '));
});

test('traits: a club that is not in the competition gets nothing (the report falls back to its last five)', () => {
  assert.equal(traitsFor({ ranks: league(), team: { id: '999', name: 'Nobody' } }), null);
  assert.equal(traitsFor({ ranks: null, team: { id: '0', name: 'Club 0' } }), null);
});
