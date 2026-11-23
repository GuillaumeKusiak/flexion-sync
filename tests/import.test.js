// PB-01 Import: reading the sheet and reporting rejected rows
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/core.js');

const H = 'Data,Início,Fim,Aluno,Professor,Observação\n';

test('reads a simple row', () => {
  const r = C.importSchedule(H + '05/10/2026,18:00,19:30,Aluno 01,Prof. A,\n');
  assert.equal(r.lessons.length, 1);
  assert.deepEqual(
    { date: r.lessons[0].date, month: r.lessons[0].month, minutes: r.lessons[0].minutes, row: r.lessons[0].row },
    { date: '2026-10-05', month: '2026-10', minutes: 90, row: 2 });
});

test('accepts semicolon CSV, quoted fields and Brazilian time formats', () => {
  const csv = 'Data;Início;Fim;Aluno;Professor;Observação\n"05/10/2026";18h;19h30;"Silva, Ana";Prof. A;"nota ""x"""\n';
  const r = C.importSchedule(csv);
  assert.equal(r.rejected.length, 0);
  assert.equal(r.lessons[0].student, 'Silva, Ana');
  assert.equal(r.lessons[0].minutes, 90);
  assert.equal(r.lessons[0].note, 'nota "x"');
});

test('header matching ignores accents, case and spaces', () => {
  const r = C.importSchedule(' data ,INICIO,fim,aluno\n05/10/2026,18:00,19:00,Aluno 01\n');
  assert.equal(r.missingColumns.length, 0);
  assert.equal(r.lessons.length, 1);
});

test('reports missing columns instead of guessing', () => {
  const r = C.importSchedule('Data,Hora,Aluno\n05/10/2026,18:00,Aluno 01\n');
  assert.deepEqual(r.missingColumns, ['Início', 'Fim']);
  assert.equal(r.lessons.length, 0);
});

test('every bad row is rejected with a reason, none is dropped silently', () => {
  const csv = H +
    '05/10/2026,18:00,19:00,,Prof. A,\n' +        // no student
    '31/09/2026,18:00,19:00,Aluno 01,Prof. A,\n' + // impossible date
    '05/10/2026,19:00,18:00,Aluno 01,Prof. A,\n' + // end before start
    '05/10/2026,manhã,11:00,Aluno 01,Prof. A,\n' + // unreadable time
    '05/10/2026,08:00,15:00,Aluno 01,Prof. A,\n' + // 7 hours
    '06/10/2026,18:00,19:00,Aluno 02,Prof. A,\n' +
    '06/10/2026,18:00,19:00,aluno 02 ,Prof. A,\n'; // duplicate (case/space)
  const r = C.importSchedule(csv);
  assert.equal(r.totalRows, 7);
  assert.equal(r.lessons.length + r.rejected.length, r.totalRows);
  assert.deepEqual(r.rejected.map((x) => x.reasons[0]),
    ['missing_student', 'invalid_date', 'end_before_start', 'invalid_start', 'too_long', 'duplicate']);
  assert.equal(r.rejected[5].duplicateOf, 7);
});

test('blank lines are ignored, not counted as rejected', () => {
  const r = C.importSchedule(H + '\n05/10/2026,18:00,19:00,Aluno 01,,\n,,,,,\n');
  assert.equal(r.totalRows, 1);
  assert.equal(r.rejected.length, 0);
});

test('empty file gives an empty result', () => {
  const r = C.importSchedule('');
  assert.equal(r.lessons.length, 0);
  assert.equal(r.totalRows, 0);
});

test('custom column mapping from config is used', () => {
  const mapping = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/sheet-mapping.json'), 'utf8'));
  const r = C.importSchedule(H + '05/10/2026,18:00,19:00,Aluno 01,,\n', mapping);
  assert.equal(r.lessons.length, 1);
  const other = C.importSchedule('Dia,De,Até,Nome\n05/10/2026,18:00,19:00,Aluno 01\n', { date: 'Dia', start: 'De', end: 'Até', student: 'Nome' });
  assert.equal(other.lessons.length, 1);
});

test('anonymised sample sheet: 161 rows, 156 lessons, 5 rejected', () => {
  const csv = fs.readFileSync(path.join(__dirname, '../data/amostra-agenda-2026-10.csv'), 'utf8');
  const r = C.importSchedule(csv);
  assert.equal(r.totalRows, 161);
  assert.equal(r.lessons.length, 156);
  assert.equal(r.rejected.length, 5);
});
