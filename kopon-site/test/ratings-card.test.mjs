import test from 'node:test';
import assert from 'node:assert/strict';
import { ratingsText, ratedList } from '../src/assets/ratings-card.js';

const players = [
  { id: 'a', name: 'Alisson Becker', short: 'Alisson' },
  { id: 'g', name: 'Cody Gakpo', short: 'Gakpo' },
  { id: 'w', name: 'Florian Wirtz', short: 'Wirtz' },
  { id: 'n', name: 'Rio Ngumoha', short: 'Ngumoha' },
];

test('ratings share: only rated players, in page order, with the player of the match and the average', () => {
  const v = { r: { g: 9, a: 6.5, w: 8 }, motm: 'g' };
  assert.deepEqual(ratedList(v, players).map((x) => x.p.id), ['a', 'g', 'w']);
  const t = ratingsText(v, players, { title: 'Liverpool 2-1 Spurs' });
  assert.equal(t, 'My Liverpool player ratings for Liverpool 2-1 Spurs:\nAlisson 6.5, Gakpo 9, Wirtz 8\n★ Player of the match: Gakpo\nTeam average: 7.8\n\nRate them yourself on Kop On!');
});

test('ratings share: no player of the match, no line for it', () => {
  const t = ratingsText({ r: { n: 7 } }, players, { title: 'X' });
  assert.ok(!t.includes('Player of the match')); assert.ok(t.includes('Ngumoha 7'));
});
