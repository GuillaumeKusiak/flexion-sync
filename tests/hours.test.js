// PB-02 Hours: monthly totals per student, São Paulo time zone, edge cases
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/core.js');

const H = 'Data,Início,Fim,Aluno\n';
const totals = (csv, month) => C.monthlyTotals(C.importSchedule(H + csv).lessons, month);

test('adds up all lessons of a student in the month', () => {
  const t = totals('01/10/2026,18:00,19:00,Aluno 01\n08/10/2026,18:00,19:30,Aluno 01\n15/10/2026,18:00,18:45,Aluno 01\n', '2026-10');
  assert.equal(t[0].minutes, 60 + 90 + 45);
  assert.equal(t[0].lessons, 3);
});

test('lessons of other months are not counted', () => {
  const t = totals('30/09/2026,18:00,19:00,Aluno 01\n01/10/2026,18:00,19:00,Aluno 01\n01/11/2026,18:00,19:00,Aluno 01\n', '2026-10');
  assert.equal(t[0].minutes, 60);
});

test('same student written differently is counted once', () => {
  const t = totals('01/10/2026,18:00,19:00,Aluno 01\n02/10/2026,18:00,19:00,  aluno   01 \n03/10/2026,18:00,19:00,Aluno 01\n', '2026-10');
  assert.equal(t.length, 1);
  assert.equal(t[0].minutes, 180);
  assert.equal(t[0].student, 'Aluno 01'); // most frequent spelling is shown
});

test('accents do not split a student in two', () => {
  const t = totals('01/10/2026,18:00,19:00,Inês Sá\n02/10/2026,18:00,19:00,Ines Sa\n', '2026-10');
  assert.equal(t.length, 1);
});

test('an instant in UTC is placed in the right São Paulo month', () => {
  // 01/11 00:30 UTC is 31/10 21:30 in São Paulo (UTC-3)
  const csv = '2026-11-01T00:30:00Z,,22:30,Aluno 01\n';
  assert.equal(totals(csv, '2026-10')[0].minutes, 60);
  assert.equal(totals(csv, '2026-11').length, 0);
});

test('São Paulo conversion (no daylight saving since 2019)', () => {
  assert.deepEqual(C.toSaoPaulo(new Date('2026-01-15T12:00:00Z')), { date: '2026-01-15', time: '09:00' });
  assert.deepEqual(C.toSaoPaulo(new Date('2026-07-15T02:59:00Z')), { date: '2026-07-14', time: '23:59' });
});

test('leap year: 29/02/2028 is valid, 29/02/2027 is not', () => {
  assert.ok(C.parseDate('29/02/2028'));
  assert.equal(C.parseDate('29/02/2027'), null);
});

test('time formats', () => {
  assert.equal(C.parseTime('18:30'), 1110);
  assert.equal(C.parseTime('18h30'), 1110);
  assert.equal(C.parseTime('18h'), 1080);
  assert.equal(C.parseTime('18.30'), 1110);
  assert.equal(C.parseTime('18'), null);   // ambiguous
  assert.equal(C.parseTime('24:00'), null);
  assert.equal(C.parseTime('18:60'), null);
});

test('display as hh:mm and decimal hours', () => {
  assert.equal(C.formatHHMM(0), '0:00');
  assert.equal(C.formatHHMM(45), '0:45');
  assert.equal(C.formatHHMM(585), '9:45');
  assert.equal(C.formatHHMM(6000), '100:00');
  assert.equal(C.toDecimalHours(585), 9.75);
  assert.equal(C.toDecimalHours(50), 0.83);
});

test('month with no lesson gives an empty list', () => {
  assert.deepEqual(totals('01/10/2026,18:00,19:00,Aluno 01\n', '2026-12'), []);
});

test('sample month matches an independent calculation for 100% of students', () => {
  const root = path.join(__dirname, '..');
  const r = C.importSchedule(fs.readFileSync(path.join(root, 'data/amostra-agenda-2026-10.csv'), 'utf8'));
  const ref = C.parseReference(fs.readFileSync(path.join(root, 'data/totais-referencia-2026-10.csv'), 'utf8'));
  const cmp = C.compareTotals(C.monthlyTotals(r.lessons, '2026-10'), ref, 0);
  assert.equal(cmp.compared, 14);
  assert.equal(cmp.matchRate, 100);
});
