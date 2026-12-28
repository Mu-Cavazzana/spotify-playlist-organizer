import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMove, planMoves } from '../src/planner.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

// Small seeded generator, so a failure can always be reproduced.
function shuffler(seed) {
  let state = seed;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  return (list) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
}

function check(current, target) {
  const moves = planMoves(current, target);
  let list = current;
  for (const move of moves) {
    assert.ok(move.length >= 1 && move.start >= 0 && move.start + move.length <= list.length);
    assert.ok(move.before >= 0 && move.before <= list.length);
    assert.ok(move.before < move.start || move.before > move.start + move.length, 'a move must change something');
    list = applyMove(list, move);
  }
  assert.deepEqual(list, target);
  return moves.length;
}

function permutations(list) {
  if (list.length < 2) return [list];
  return list.flatMap((item, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [item, ...rest]));
}

test('applyMove follows the Spotify range semantics', () => {
  assert.deepEqual(applyMove(['a', 'b', 'c', 'd'], { start: 0, length: 1, before: 4 }), ['b', 'c', 'd', 'a']);
  assert.deepEqual(applyMove(['a', 'b', 'c', 'd'], { start: 2, length: 2, before: 0 }), ['c', 'd', 'a', 'b']);
  assert.deepEqual(applyMove(['a', 'b', 'c', 'd'], { start: 0, length: 2, before: 3 }), ['c', 'a', 'b', 'd']);
});

test('an ordered list, a single song and an empty list need no moves', () => {
  for (const n of [0, 1, 50]) assert.equal(check(range(n), range(n)), 0);
});

test('every order of up to 7 songs is solved', () => {
  for (let n = 2; n <= 7; n += 1) {
    for (const order of permutations(range(n))) assert.ok(check(order, range(n)) < n);
  }
});

test('random lists of many sizes are solved', () => {
  const shuffle = shuffler(7);
  for (let round = 0; round < 300; round += 1) {
    const n = 2 + (round % 90);
    assert.ok(check(shuffle(range(n)), shuffle(range(n))) < n);
  }
});

test('songs added together travel in one move', () => {
  assert.equal(check(range(120), [...range(120).slice(110), ...range(110)]), 1);
});

test('a full reversal takes about half the moves of moving songs one by one', () => {
  for (const n of [5, 6, 20, 119, 120, 121]) {
    assert.equal(check(range(n).reverse(), range(n)), Math.ceil((n + 1) / 2));
  }
});

test('ten songs added one by one to an organized playlist take six moves', () => {
  const target = range(120);
  const current = [...target.slice(10), ...target.slice(0, 10).reverse()];
  assert.equal(check(current, target), 6);
});

test('several reversed stretches among ordered ones are solved', () => {
  const current = [...range(30).reverse(), 30, 31, 32, ...range(20).map((i) => 52 - i), 53];
  assert.ok(check(current, range(54)) <= 27);
});

test('a very large playlist is planned quickly', () => {
  const started = performance.now();
  check(range(10000).reverse(), range(10000));
  check(shuffler(3)(range(3000)), range(3000));
  assert.ok(performance.now() - started < 20000);
});

test('lists with different songs are refused', () => {
  assert.throws(() => planMoves([1, 2], [1, 3]));
  assert.throws(() => planMoves([1, 2], [1, 2, 3]));
  assert.throws(() => planMoves([1, 1], [1, 2]));
});
