// DoD 5: every screen text comes from the translation files, pt-BR by default
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I = require('../src/i18n.js');

const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');

test('Brazilian Portuguese is the default language', () => {
  assert.equal(I.defaultLocale, 'pt-BR');
});

test('pt-BR and en have exactly the same keys', () => {
  const pt = Object.keys(I.messages['pt-BR']).sort();
  const en = Object.keys(I.messages.en).sort();
  assert.deepEqual(en, pt);
});

test('every data-i18n key used in the page exists', () => {
  const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 30);
  keys.forEach((k) => assert.ok(I.messages['pt-BR'][k], 'missing key ' + k));
});

test('every t(\'...\') key used in the code exists', () => {
  const keys = [...app.matchAll(/\bt\('([a-zA-Z.]+)'/g)].map((m) => m[1]).filter((k) => !k.endsWith('.')); // prefixes like 'reason.' are checked below
  keys.forEach((k) => assert.ok(I.messages['pt-BR'][k], 'missing key ' + k));
});

test('every rejection reason has a translation', () => {
  ['missing_student', 'invalid_date', 'invalid_start', 'invalid_end', 'end_before_start', 'too_long', 'duplicate']
    .forEach((r) => assert.ok(I.messages['pt-BR']['reason.' + r] && I.messages.en['reason.' + r], r));
});

test('no visible text is written directly in the page body', () => {
  const body = html.split('<body>')[1].split('<script>')[0]
    .replace(/<option[^>]*>[^<]*<\/option>/g, '')   // language names stay in their own language
    .replace(/<[^>]+>/g, ' ')
    .replace(/R\$|G/g, '')
    .trim();
  assert.equal(body.replace(/[^\p{L}\p{N}]/gu, ''), ''); // punctuation such as ':' is allowed
});
