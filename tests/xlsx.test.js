// PB-01 (Sprint 2): reading the .xlsx exported from Google Sheets
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const X = require('../src/xlsx.js');

const inflate = (d) => zlib.inflateRawSync(d);
const load = (p) => X.readWorkbook(new Uint8Array(fs.readFileSync(path.join(__dirname, p))), inflate);

test('reads sheets, dates, fills and text of the mini schedule', async () => {
  const wb = await load('fixtures/mini.xlsx');
  assert.equal(wb.sheets.length, 1);
  const cells = wb.sheets[0].grid.cells;
  assert.equal(cells['1,3'].num, 46296);                 // 1 Oct 2026 as a spreadsheet serial
  assert.equal(cells['4,3'].text.trim().split('\n')[0].trim(), 'Ana Souza');
  assert.equal(cells['4,3'].fill, '6AA84F');
});

test('theme colours are resolved from the file\'s own theme (dark red = accent 2)', async () => {
  const wb = await load('fixtures/mini.xlsx');
  // the fixture is written with the Office theme (accent 2 = C0504D);
  // Google Sheets exports use its own theme (accent 2 = EA4335)
  assert.equal(wb.sheets[0].grid.cells['28,3'].fill, 'C0504D');
  assert.deepEqual(X.parseTheme('<a:accent2><a:srgbClr val="EA4335"/></a:accent2>')[5], 'EA4335');
});

test('struck-through parts of a cell are kept', async () => {
  const wb = await load('fixtures/mini.xlsx');
  const runs = wb.sheets[0].grid.cells['88,3'].runs;
  const struck = runs.filter((r) => r.strike).map((r) => r.text.trim());
  assert.deepEqual(struck, ['Diego']);
});

test('merged cells: the value is read from the top-left cell only', async () => {
  const wb = await load('fixtures/mini.xlsx');
  const cells = wb.sheets[0].grid.cells;
  assert.ok(cells['4,3'].text);
  assert.ok(!cells['5,3'] || !cells['5,3'].text);
});

test('a file that is not a zip is refused cleanly', async () => {
  await assert.rejects(X.readWorkbook(new TextEncoder().encode('hello world'), inflate), /not_zip/);
});

test('tint lightens and darkens theme colours', () => {
  assert.equal(X.tint('000000', 0.5), '808080');
  assert.equal(X.tint('FFFFFF', -0.5), '808080');
  assert.equal(X.tint('EA4335', 0), 'EA4335');
});

test('column letters', () => {
  assert.equal(X.colIndex('A'), 1);
  assert.equal(X.colIndex('Z'), 26);
  assert.equal(X.colIndex('AF'), 32);
});
