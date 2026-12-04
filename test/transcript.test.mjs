import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscript } from '../src/components/transcript-parse.js';

/* invented student, same shape as a Workday unofficial transcript */
const sample = `Unofficial Transcript
Student Name: Test Student
Program of Study: Computer Science Major
Mathematical Sciences Major
Period Start Date Sep 3, 2025 Fall 2025 Period End Date Dec 15, 2025
Test Source: AP - Advanced Placement Exam
MA 125 - Single-Variable Calculus Calculus BC 0.00 PL 0.00
MA 125 - Single-Variable Calculus Calculus BC: AB Subscore 0.00 PL 0.00
GO 111 - Introduction to American
Government and Politics
United States Government and Politics 0.00 PL 0.00
GO 111AD - Discussion: Intro Govt United States Government and Politics 0.00 PL 0.00
CS 15X - Comp 15x-lvl equivalent Computer Science 0.00 CR 0.00
Course Credits Grade Grade Points Quality Points Repeat
AR 101W - Reading Images 4.00 A- 3.70 14.80
CS 231 - Data Structures and Algorithms 4.00 A 4.00 16.00
CS 231 L - Lab: Data Struct/Algrthm
EC 133 - Principles of Microeconomics 4.00 F 0.00 0.00
EC 133 - Principles of Microeconomics 4.00 B+ 3.30 13.20
MA 253 - Linear Algebra 4.00 IP 0.00 0.00
HI 110 - Something Dropped 4.00 W 0.00 0.00`;

test('reads declared programs and course statuses', () => {
  const r = parseTranscript(sample);
  assert.deepEqual(r.declared, [
    { name: 'Computer Science', kind: 'major' },
    { name: 'Mathematical Sciences', kind: 'major' }
  ]);
  const by = Object.fromEntries(r.courses.map((c) => [c.code, c]));
  assert.deepEqual(Object.keys(by), ['MA 125', 'GO 111', 'CS 15X', 'AR 101W', 'CS 231', 'EC 133', 'MA 253', 'HI 110']);
  assert.equal(by['MA 125'].status, 'done');        // AP placement
  assert.equal(by['GO 111'].status, 'done');        // grade on a wrapped line
  assert.equal(by['CS 15X'].family, true);
  assert.equal(by['AR 101W'].base, 'AR 101');
  assert.equal(by['EC 133'].grade, 'B+');           // the retake that passed wins
  assert.equal(by['MA 253'].status, 'inprogress');
  assert.equal(by['HI 110'].status, 'none');        // withdrawn
});

test('empty or unrelated text gives nothing', () => {
  assert.deepEqual(parseTranscript('hello'), { declared: [], courses: [] });
});
