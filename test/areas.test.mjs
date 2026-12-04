import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areasFrom, tagsOf } from '../src/components/areas.js';

test('catalogue designations come through', () => {
  assert.deepEqual(tagsOf('AR 101W'), ['A', 'W1']);
  assert.deepEqual(tagsOf('AY 112'), ['S', 'I']);      // the data.js route says the same
  assert.deepEqual(tagsOf('XX 999'), []);
});

test('a course list settles the areas it carries', () => {
  const r = areasFrom(['AR 101W', 'EC 133', 'CS 231', 'PH 141', 'BI 164', 'HI 131']);
  assert.equal(r.reqs.A, true);
  assert.equal(r.reqs.W1, true);
  assert.equal(r.reqs.S, true);
  assert.equal(r.reqs.Q, true);
  assert.equal(r.reqs.N, 2);
  assert.equal(r.reqs.Nlab, true);
  assert.equal(r.reqs.divU, true);
  assert.deepEqual(r.from.Q, ['CS 231']);
});
