// PB-02 + PB-06 + PB-14 (Sprint 2): counting lessons by Eudes's colour rules
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const X = require('../src/xlsx.js');
const G = require('../src/grid.js');

const inflate = (d) => zlib.inflateRawSync(d);
async function analyse(p) {
  const wb = await X.readWorkbook(new Uint8Array(fs.readFileSync(path.join(__dirname, p))), inflate);
  return G.analyseGrid(wb.sheets[0].grid);
}
const byName = (sum) => Object.fromEntries(sum.map((e) => [e.entity, e]));

test('mini month: expected counts per student or group (checked by hand)', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  assert.equal(a.month, '2026-10');
  assert.equal(a.days.length, 5);
  const s = byName(G.summarise(a, {}));
  const pick = (e) => [e.done, e.missed, e.confirm, e.billable];
  assert.deepEqual(pick(s['Ana Souza']), [3, 1, 0, 3]);
  assert.deepEqual(pick(s['Bruno Lima']), [0, 2, 1, 0]);
  assert.deepEqual(pick(s['Clara Mendes']), [3, 0, 0, 3]);
  assert.deepEqual(pick(s['Elias Rocha']), [1, 0, 1, 1]);
  assert.deepEqual(pick(s['Fabio Nunes e Gil Prado']), [1, 1, 0, 1]);
  assert.deepEqual(pick(s['Turma Alfa']), [2, 0, 0, 2]);
  assert.equal(Object.keys(s).length, 6);
});

test('not lessons: lunch, "Aula", meetings and fuchsia appointments are ignored', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  assert.equal(a.ignored, 4);
  assert.ok(!a.lessons.some((l) => /Almo|Aula|Reuni|Dentista/.test(l.entity)));
});

test('a cell with text but no name is listed, not counted', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  assert.equal(a.unrecognised.length, 1);
  assert.match(a.unrecognised[0].raw, /anotação solta/);
});

test('both shades of red mean "not held"', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  const reds = a.lessons.filter((l) => l.colorClass === 'red');
  assert.deepEqual([...new Set(reds.map((l) => l.fill))].sort(), ['C0504D', 'E06666']);
  assert.ok(reds.every((l) => l.status === 'missed'));
});

test('light blue and yellow lessons are to confirm, with the reason', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  const c = a.lessons.filter((l) => l.status === 'confirm').map((l) => [l.entity, l.reason]);
  assert.deepEqual(c, [['Bruno Lima', 'unconfirmed'], ['Elias Rocha', 'extra']]);
});

test('struck names in a group are absent; the group lesson still counts', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  const alfa = a.lessons.filter((l) => l.entity === 'Turma Alfa');
  assert.deepEqual(alfa[0].members.map((m) => m.name + (m.absent ? '-' : '+')), ['Carla+', 'Diego-', 'Elisa+']);
  assert.deepEqual(alfa[1].members.map((m) => m.absent), [true, true, false]);
  assert.equal(byName(G.summarise(a, {}))['Turma Alfa'].absences, 3);
});

test('a shifted time slot (13h20 - 14h10) is read', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  const l = a.lessons.find((x) => x.entity === 'Clara Mendes Costa');
  assert.equal(l.start, '13:20');
  assert.equal(l.end, '14:10');
});

test('name variants are merged and the merge is reported', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  assert.deepEqual(a.aliases, [{ from: 'Clara Mendes Costa', to: 'Clara Mendes' }]);
});

test('staff decisions: late cancellation counts, confirmed lessons move', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  const bruno = a.lessons.filter((l) => l.entity === 'Bruno Lima');
  const red = bruno.find((l) => l.status === 'missed');
  const blue = bruno.find((l) => l.status === 'confirm');
  const s = byName(G.summarise(a, { [red.id]: 'late', [blue.id]: 'done' }))['Bruno Lima'];
  assert.deepEqual([s.done, s.late, s.missed, s.confirm, s.billable], [1, 1, 1, 0, 2]);
});

test('lesson text: names, notes and groups', () => {
  const P = (t) => G.parseLessonText([{ text: t, strike: false }]);
  assert.equal(P('Daniela Capucci Cunha p70').entity, 'Daniela Capucci Cunha');
  assert.deepEqual(P('Daniela Capucci Cunha p70').notes, []);
  assert.equal(P('Paulo Ribeiro \nLemos o livro antigo sobre as cartas').entity, 'Paulo Ribeiro');
  assert.equal(P('Lara Leonel \n"Intrigue au Cirque" p16').entity, 'Lara Leonel');
  assert.equal(P('Ana Lima\nBia Souza\nCaio Dias\np67').members.length, 3);
  assert.equal(P('Adair e Murilo').members.length, 2);
  assert.equal(P('Aula de Alice para Daniela'), null);
  assert.equal(P('(viagem)'), null);
  assert.equal(P('Maria José de Souza').entity, 'Maria José de Souza');
});

test('colour families tolerate the shades Google Sheets offers', () => {
  const C = G.colorClass;
  assert.deepEqual(['6AA84F', '93C47D', 'B6D7A8'].map(C), ['green', 'green', 'green']);
  assert.deepEqual(['EA4335', 'E06666', 'FF0000', 'CC0000'].map(C), ['red', 'red', 'red', 'red']);
  assert.deepEqual(['B4C6E7', 'CFE2F3', '9FC5E8'].map(C), ['blue', 'blue', 'blue']);
  assert.deepEqual(['FFFF00', 'FFE599'].map(C), ['yellow', 'yellow']);
  assert.deepEqual(['F7CAAC', 'F6B26B', 'F9CB9C'].map(C), ['orange', 'orange', 'orange']);
  assert.deepEqual(['FF00FF', 'FFFFFF', 'D9D9D9', null].map(C), ['fuchsia', 'none', 'none', 'none']);
});

test('cross-check with the partner\'s own count', async () => {
  const a = await analyse('fixtures/mini.xlsx');
  const s = G.summarise(a, {});
  const ok = G.compareCounts(s, 'Ana Souza;3\nBruno Lima;0\nClara Mendes;3\nElias Rocha;1\nFabio Nunes e Gil Prado;1\nTurma Alfa;2');
  assert.equal(ok.matchRate, 100);
  const ko = G.compareCounts(s, 'Ana Souza;4\nBruno Lima;0\nPessoa Nova;2');
  assert.equal(ko.rows.find((r) => r.entity === 'Ana Souza').status, 'diff');
  assert.equal(ko.rows.find((r) => r.entity === 'Pessoa Nova').status, 'missing_in_app');
  assert.equal(G.compareCounts(s, 'nothing here'), null);
});

test('a sheet without dates in row 1 gives a clear error', () => {
  const a = G.analyseGrid({ cells: { '1,1': { text: 'Hora' } }, maxRow: 1, maxCol: 1 });
  assert.equal(a.error, 'no_dates');
});

test('full sample month is read in well under a second', async () => {
  const t0 = Date.now();
  const a = await analyse('../data/exemplo-2026-10.xlsx');
  assert.equal(a.days.length, 31);
  assert.ok(a.lessons.length > 100);
  assert.ok(Date.now() - t0 < 1000);
});
