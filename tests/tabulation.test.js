import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRound, recordScore, roundProgress, calculateResults, transitionRound } from '../src/tabulation.js';

const draft = () => normalizeRound({ judges: 2, candidates: 3, criteria: [{ name:'Interview', weight: 60 }, { name:'Stage', weight: 40 }], status:'Draft' });
const open = () => transitionRound(draft(), 'open');
function complete() {
  let round = open();
  const scores = [[90, 80], [80, 95], [90, 80]];
  for (let j = 0; j < 2; j++) for (let c = 0; c < 3; c++) for (let k = 0; k < 2; k++)
    round = recordScore(round, j, c, k, String(scores[c][k]));
  return round;
}
test('legacy mock certification is not accepted without scores', () => {
  const migrated = normalizeRound({ ...draft(), scoringVersion: undefined, locked: true, certified: true, status:'Certified' });
  assert.equal(migrated.status, 'Draft');
  assert.equal(migrated.certified, false);
});
test('checks weights, required scores, zero and out-of-range values', () => {
  const bad = { ...draft(), criteria: [{ name:'Stage', weight:90 }] };
  assert.equal(transitionRound(bad, 'open'), bad);
  let round = open();
  assert.equal(roundProgress(round).missing, 12);
  assert.equal(recordScore(round, 0, 0, 0, '101'), round);
  assert.equal(recordScore(round, 0, 0, 0, '-1'), round);
  assert.equal(recordScore(round, 0, 0, 0, '2.345'), round);
  round = recordScore(round, 0, 0, 0, '0');
  assert.equal(roundProgress(round).entered, 1);
  assert.equal(roundProgress(recordScore(round, 0, 0, 0, '')).entered, 0);
  assert.equal(transitionRound(round, 'lock'), round);
  assert.throws(() => calculateResults(round));
});
test('weighted results preserve exact ties rather than inventing a winner', () => {
  const rows = calculateResults(complete());
  assert.deepEqual(rows.map(r => [r.rank,r.score,r.tied]), [[1,86,true],[1,86,true],[1,86,true]]);
});
test('weighted ranking sorts candidates and skips places after ties', () => {
  let round = complete();
  round = recordScore(round, 0, 1, 0, '70');
  const rows = calculateResults(round);
  assert.deepEqual(rows.map(r => [r.candidate,r.rank,r.score]), [[0,1,86],[2,1,86],[1,3,83]]);
});
test('locking freezes scores; only certified results can be published', () => {
  const round = complete();
  assert.equal(transitionRound(round, 'publish'), round);
  const locked = transitionRound(round,'lock');
  assert.equal(recordScore(locked,0,0,0,'12'),locked);
  assert.equal(transitionRound(locked,'publish'),locked);
  assert.equal(transitionRound(locked,'unlock').results,null);
  const certified = transitionRound(locked,'certify');
  assert.equal(transitionRound(certified,'unlock'),certified);
  const published = transitionRound(certified,'publish');
  assert.equal(published.published,true);
  assert.deepEqual(published.results,locked.results);
});
