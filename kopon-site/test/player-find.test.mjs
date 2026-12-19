import test from 'node:test';
import assert from 'node:assert/strict';
import { findPlayer, unpack } from '../src/assets/player-find.js';

const D = unpack({
  teams: { 12: 'LIV', 18: 'TOT', 1: 'ARS' },
  keys: ['id', 'name', 'web', 'team', 'pos', 'mins', 'code'],
  rows: [
    [1, 'Alisson Becker', 'A.Becker', 12, 'GK', 1350, 116535],
    [2, 'Dominic Solanke-Mitchell', 'Solanke', 18, 'FWD', 1100, 154566],
    [3, 'Alexander Isak', 'Isak', 12, 'FWD', 900, 219168],
    [4, 'Gabriel dos Santos Magalhães', 'Gabriel', 1, 'DEF', 1300, 226597],
    [5, 'Gabriel Martinelli Silva', 'Martinelli', 1, 'MID', 800, 444145],
    [6, 'Ben Davies', 'B.Davies', 18, 'DEF', 300, 1],
    [7, 'Harvey Davies', 'H.Davies', 12, 'GK', 0, 2],
  ],
});

test('player finder: the Opta code is an exact match, whatever the name says', () => {
  assert.equal(findPlayer(D, { opta: '154566', name: 'Someone Else' }).id, 2);
});

test('player finder: by name at his club, coping with longer or double-barrelled names', () => {
  assert.equal(findPlayer(D, { name: 'Dominic Solanke', abbr: 'TOT' }).id, 2);
  assert.equal(findPlayer(D, { name: 'Alisson Becker', abbr: 'LIV' }).id, 1);
  assert.equal(findPlayer(D, { name: 'Alexander Isak' }).id, 3);
  assert.equal(findPlayer(D, { name: 'Gabriel', abbr: 'ARS' }).id, 4, 'one-word names use his short name');
  assert.equal(findPlayer(D, { name: 'Ben Davies', abbr: 'TOT' }).id, 6);
  assert.equal(findPlayer(D, { name: 'Harvey Davies', abbr: 'LIV' }).id, 7, 'the right Davies');
});

test('player finder: nobody rather than the wrong man', () => {
  assert.equal(findPlayer(D, { name: 'Kylian Mbappé', abbr: 'RMA' }), null);
  assert.equal(findPlayer(D, { name: '' }), null);
  assert.equal(findPlayer(D, { name: 'Davies' }), null, 'two Davies, no club: no guess');
});
