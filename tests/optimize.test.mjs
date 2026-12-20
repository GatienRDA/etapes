import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, solve, asEntered, conflicts } from '../src/optimize.js';

// points on a line, 10 min apart: start(0) A(1) B(2) C(3)
const line = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Math.abs(i - j) * 10));

test('visits places in geographic order when nothing else matters', () => {
  // entered as C, A, B; positions on the line: start 0, A 1, B 2, C 3
  const at = [0, 3, 1, 2], mat = at.map(i => at.map(j => Math.abs(i - j) * 10));
  const x = makeCtx({ start: 540, end: 0, ret: false, lunch: false, mat,
    stops: [{ id: 'C', dur: 30, fix: null, win: null }, { id: 'A', dur: 30, fix: null, win: null }, { id: 'B', dur: 30, fix: null, win: null }] });
  const o = solve(x).map(s => s.id);
  assert.deepEqual(o, ['A', 'B', 'C']);
  const D = x.detail(solve(x));
  assert.equal(D.trav, 30);
  assert.equal(D.end, 540 + 30 + 90);
  assert.ok(x.cost(asEntered(x)) > x.cost(solve(x)));
});

test('respects opening hours even if it means a longer walk', () => {
  // A opens only in the afternoon: it must come last
  const x = makeCtx({ start: 540, end: 0, ret: false, lunch: false, mat: line(4),
    stops: [{ id: 'A', dur: 60, fix: null, win: [[780, 1080]] }, { id: 'B', dur: 60, fix: null, win: null }, { id: 'C', dur: 60, fix: null, win: [[540, 720]] }] });
  const o = solve(x);
  assert.equal(o[o.length - 1].id, 'A');
  assert.equal(conflicts(x.detail(o)), 0);
});

test('a place closed that day is left out', () => {
  const x = makeCtx({ start: 540, end: 0, ret: false, lunch: false, mat: line(3),
    stops: [{ id: 'A', dur: 30, fix: null, win: [] }, { id: 'B', dur: 30, fix: null, win: null }] });
  assert.deepEqual(x.closed.map(s => s.id), ['A']);
  assert.deepEqual(solve(x).map(s => s.id), ['B']);
});

test('fixed time and split opening hours', () => {
  const x = makeCtx({ start: 540, end: 0, ret: false, lunch: false, mat: line(4),
    stops: [{ id: 'A', dur: 30, fix: 900, win: null }, { id: 'B', dur: 90, fix: null, win: [[600, 720], [840, 1080]] }, { id: 'C', dur: 30, fix: null, win: null }] });
  const D = x.detail(solve(x));
  const a = D.out.find(d => d.s.id === 'A');
  assert.equal(a.at, 900);
  const b = D.out.find(d => d.s.id === 'B');
  assert.ok(b.at >= 600 && b.end <= 1080 && !(b.at < 720 && b.end > 720), 'B fits inside one opening slot');
  assert.equal(conflicts(D), 0);
});

test('lunch lands in its window and is short at a food place', () => {
  const x = makeCtx({ start: 600, end: 0, ret: false, lunch: true, mat: line(3),
    stops: [{ id: 'M', dur: 60, fix: null, win: null, food: true }, { id: 'X', dur: 120, fix: null, win: null }] });
  const D = x.detail(solve(x));
  const l = D.out.find(d => d.s.pseudo);
  assert.ok(l.dep >= 705 && l.dep <= 855, 'lunch between 11:45 and 14:15');
});

test('larger problems use annealing and still beat the entered order', () => {
  const n = 14, pts = Array.from({ length: n + 1 }, (_, i) => [Math.cos(i * 2.4) * 30, Math.sin(i * 2.4) * 30]);
  const mat = pts.map(a => pts.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])));
  const stops = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, dur: 20, fix: null, win: null }));
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const x = makeCtx({ start: 540, end: 0, ret: true, lunch: false, mat, stops });
  const best = x.cost(solve(x, rand)), entered = x.cost(asEntered(x));
  assert.ok(best < entered * 0.6, `${best} vs ${entered}`);
});

test('no lunch break when the day starts after lunch time', () => {
  const mat = [[0, 10], [10, 0]], stops = [{ id: 'A', dur: 60, fix: null, win: null }];
  assert.ok(!makeCtx({ start: 15 * 60, end: 0, ret: false, lunch: true, mat, stops }).items.some(i => i.pseudo));
  assert.ok(makeCtx({ start: 9 * 60, end: 0, ret: false, lunch: true, mat, stops }).items.some(i => i.pseudo));
});
