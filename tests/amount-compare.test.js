// PB-04 Rate and amount due; comparison with manual totals
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');

test('amount = hours × rate, in reais and cents', () => {
  assert.equal(C.amountDue(60, 60), 60);
  assert.equal(C.amountDue(90, 60), 90);
  assert.equal(C.amountDue(45, 75), 56.25);
  assert.equal(C.amountDue(50, 70), 58.33); // 58.333 rounded to the cent
  assert.equal(C.amountDue(0, 80), 0);
});

test('no floating point drift on common values', () => {
  assert.equal(C.amountDue(585, 0.1 + 0.2), 2.93);
  assert.equal(C.amountDue(600, 65.9), 659);
});

test('negative or non numeric rate is refused', () => {
  assert.equal(C.amountDue(60, -10), null);
  assert.equal(C.amountDue(60, 'abc'), null);
});

test('money input in Brazilian format', () => {
  assert.equal(C.parseMoney('60'), 60);
  assert.equal(C.parseMoney('62,50'), 62.5);
  assert.equal(C.parseMoney('R$ 1.250,00'), 1250);
  assert.equal(C.parseMoney('62.5'), 62.5);
  assert.equal(C.parseMoney(''), null);
  assert.equal(C.parseMoney('-5'), null);
});

test('BRL formatting', () => {
  assert.equal(C.formatBRL(1250.5).replace(/\s/g, ' '), 'R$ 1.250,50');
});

test('reference hours accept 12,5 / 12.5 / 12:30', () => {
  assert.equal(C.parseHours('12,5'), 750);
  assert.equal(C.parseHours('12.5'), 750);
  assert.equal(C.parseHours('12:30'), 750);
  assert.equal(C.parseHours('x'), null);
});

test('comparison flags differences and missing students', () => {
  const auto = [
    { studentKey: 'a', student: 'A', minutes: 600 },
    { studentKey: 'b', student: 'B', minutes: 540 },
    { studentKey: 'c', student: 'C', minutes: 60 }
  ];
  const ref = C.parseReference('Aluno;Horas\nA;10\nB;9,5\nD;2\n');
  const res = C.compareTotals(auto, ref, 1);
  assert.deepEqual(res.rows.map((r) => r.status), ['match', 'diff', 'missing_in_reference', 'missing_in_app']);
  assert.equal(res.rows[1].diff, -30);
  assert.equal(res.matched, 1);
  assert.equal(res.matchRate, 25);
});

test('reference file without the right columns is refused', () => {
  assert.equal(C.parseReference('Nome;Total\nA;10\n'), null);
});
