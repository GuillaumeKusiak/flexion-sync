// DoD 5 (Sprint 2): every screen text from the translation files, three languages
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I = require('../src/i18n.js');
const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');

test('pt-BR is the default; French and English have the same keys', () => {
  assert.equal(I.defaultLocale, 'pt-BR');
  const pt = Object.keys(I.messages['pt-BR']).sort();
  assert.deepEqual(Object.keys(I.messages.fr).sort(), pt);
  assert.deepEqual(Object.keys(I.messages.en).sort(), pt);
});

test('browser language picks the interface language', () => {
  assert.equal(I.pickLocale('fr-FR'), 'fr');
  assert.equal(I.pickLocale('en-GB'), 'en');
  assert.equal(I.pickLocale('pt-BR'), 'pt-BR');
  assert.equal(I.pickLocale('id-ID'), 'pt-BR');
});

test('every key used in the page and in the code exists', () => {
  const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1])
    .concat([...app.matchAll(/\bt\('([a-zA-Z.]+)'/g)].map((m) => m[1]).filter((k) => !k.endsWith('.')));
  assert.ok(keys.length > 40);
  keys.forEach((k) => assert.ok(I.messages['pt-BR'][k], 'missing key ' + k));
  ['done', 'missed', 'late', 'confirm'].forEach((s) => assert.ok(I.messages.fr['status.' + s]));
  ['not_xlsx', 'no_dates', 'read', 'browser'].forEach((e) => assert.ok(I.messages.fr['import.error.' + e]));
});

test('no visible text written directly in the page', () => {
  const body = html.split('<body>')[1].split('<script>')[0]
    .replace(/<option[^>]*>[^<]*<\/option>/g, '').replace(/<[^>]+>/g, ' ');
  assert.equal(body.replace(/[^\p{L}\p{N}]/gu, ''), '');
});
