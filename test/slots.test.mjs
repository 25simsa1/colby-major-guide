import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { deriveSlots, progressWith, fits, electiveSlot } from '../src/components/slots.js';

const ctx = {};
runInNewContext(readFileSync(new URL('../src/data.js', import.meta.url), 'utf8') + ';globalThis.P = PROGRAMS', ctx);
const SLOTS = deriveSlots(ctx.P);

test('Mathematical Sciences takes any CS course for its computer science slot', () => {
  const cs = SLOTS.mathsci.find((s) => s.prefixes.join() === 'CS');
  assert.ok(cs, 'mathsci has a CS slot');
  assert.ok(fits(cs, 'CS 231'));
  const has = (c) => (c === 'CS 231' || c === 'MA 160' ? 'done' : null);
  const pr = progressWith(['MA 160', 'MA 253'], SLOTS.mathsci, ['CS 231', 'MA 160'], has);
  assert.equal(pr.done, 2);
  assert.deepEqual(pr.fills.map((f) => f.code), ['CS 231']);
});

test('levels: "at the 300 level" is the 300s, "numbered 200 or above" is open', () => {
  const bio = SLOTS.bio.find((s) => s.min === 300);
  assert.equal(bio.max, 399);
  assert.ok(!fits(bio, 'BI 401'));
  const ma = SLOTS.mathsci.find((s) => s.prefixes.join() === 'MA');
  assert.ok(fits(ma, 'MA 311') && !fits(ma, 'MA 160'));
});

test('a course fills one requirement once, named before open', () => {
  const has = () => 'done';
  const pr = progressWith(['MA 253'], SLOTS.mathsci, ['MA 253', 'MA 274'], has);
  assert.equal(pr.done, 2);                 // MA 253 named, MA 274 into the 200+ slot
});

test('rules about courses are not read as more courses', () => {
  assert.ok(!SLOTS.bio.some((s) => /must carry labs/.test(s.label)));
  assert.ok(!(SLOTS['min-anth'] || []).some((s) => /At most|further 100-level/i.test(s.label)));
});

test('a choice of courses is one requirement', () => {
  const has = (c) => (c === 'CS 152' ? 'done' : null);
  const pr = progressWith([['CS 151', 'CS 152', 'CS 153'], 'CS 231'], [], ['CS 152'], has);
  assert.equal(pr.total, 2);
  assert.equal(pr.done, 1);
});

test('a seminar the route asks for in words becomes a slot; one it names by number does not', () => {
  const gov = SLOTS.gov.find((s) => s.seminar);
  assert.ok(gov && fits(gov, 'GO 432') && !fits(gov, 'GO 332'), 'Government: a 400-level senior seminar');
  const econ = SLOTS.econ.find((s) => s.seminar);
  assert.ok(econ && fits(econ, 'EC 476'), 'a senior seminar with no level is 400-level');
  assert.ok(SLOTS.econfin.some((s) => s.seminar) && SLOTS.econfin.some((s) => !s.seminar), 'a seminar is not merged into a same-sized elective');
  assert.ok(!SLOTS.englit.some((s) => s.seminar), '"EN 493, the senior seminar" is already a named course');
  const aas = SLOTS.aas.find((s) => s.seminar);
  assert.ok(fits(aas, 'HI 351') && fits(aas, 'AA 410') && !fits(aas, 'AA 251'), '300- or 400-level, any department');
  assert.ok(!SLOTS.religion.some((s) => s.seminar), '"a single course may count for ... seminar" is a rule');
});

test('Economics counts its three electives: 10 courses, not 7', () => {
  const econ = ctx.P.find((p) => p.id === 'econ');
  const gap = electiveSlot(econ, 7);
  assert.equal(gap.n, 3);
  assert.ok(fits(gap, 'EC 351'));
  const named = ['EC 133', 'EC 223', 'EC 134', 'EC 225', 'EC 224', 'EC 325'];
  const taken = [...named, 'EC 351', 'EC 372'];
  const pr = progressWith(named, [...SLOTS.econ, gap], taken, (c) => (taken.includes(c) ? 'done' : null));
  assert.equal(pr.total, 10);
  assert.equal(pr.done, 8);
  assert.equal(electiveSlot(econ, 10), null);
});
