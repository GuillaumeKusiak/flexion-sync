// DoD 4: no real student data in the repository or test files
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/core.js');

const csv = fs.readFileSync(path.join(__dirname, '../data/amostra-agenda-2026-10.csv'), 'utf8');

test('sample sheet only contains placeholder student names', () => {
  const r = C.importSchedule(csv);
  const names = new Set(r.lessons.map((l) => l.student));
  names.forEach((n) => assert.match(n, /^aluno \d{2}$/i));
});

test('no phone numbers or e-mail addresses in data files', () => {
  assert.doesNotMatch(csv, /@|\(\d{2}\)\s?\d{4,5}-?\d{4}/);
});

test('allowed accounts are demo accounts only', () => {
  const acc = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/allowed-accounts.json'), 'utf8'));
  acc.forEach((a) => assert.match(a.email, /\.test$/));
});
