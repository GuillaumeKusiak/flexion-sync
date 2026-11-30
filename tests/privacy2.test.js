// DoD 4 (Sprint 2): only invented names in the sample files; nothing is sent anywhere
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const X = require('../src/xlsx.js');
const G = require('../src/grid.js');

const INVENTED = ['Ana Souza', 'Bruno Lima', 'Clara Mendes Costa', 'Clara Mendes', 'Davi Ramos', 'Eva Pinto', 'Felipe Araújo',
  'Gabriela Torres', 'Hugo Barros', 'Íris Campos', 'Júlia Freitas', 'Lucas Moraes', 'Marina Dias', 'Nina Castro', 'Otávio Reis',
  'Paula Gomes', 'Rafael Teixeira', 'Turma Alfa', 'Turma Beta', 'Lia Duarte e Mateus Vaz', 'Elias Rocha', 'Fabio Nunes e Gil Prado'];

for (const f of ['../data/exemplo-2026-10.xlsx', 'fixtures/mini.xlsx']) {
  test('only invented names in ' + path.basename(f), async () => {
    const wb = await X.readWorkbook(new Uint8Array(fs.readFileSync(path.join(__dirname, f))), (d) => zlib.inflateRawSync(d));
    const a = G.analyseGrid(wb.sheets[0].grid);
    a.lessons.forEach((l) => assert.ok(INVENTED.includes(l.entity), l.entity));
  });
}

test('the app makes no network request and stores no schedule data', () => {
  const src = ['xlsx.js', 'grid.js', 'app.js'].map((f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8')).join('\n');
  assert.doesNotMatch(src, /fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
  const stored = [...src.matchAll(/store\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(stored)], ['locale']);
});
