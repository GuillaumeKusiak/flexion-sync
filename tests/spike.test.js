// SP-01 Spike: PIX copy-and-paste code and WhatsApp ready-to-send link
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');

test('CRC16/CCITT-FALSE check value', () => {
  assert.equal(C.crc16('123456789'), '29B1');
});

test('PIX payload matches the example of the Banco Central BR Code manual', () => {
  const p = C.pixPayload({ key: '123e4567-e12b-12d1-a456-426655440000', name: 'Fulano de Tal', city: 'BRASILIA' });
  assert.equal(p, '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D');
});

test('PIX payload with amount and transaction id ends with a valid CRC', () => {
  const p = C.pixPayload({ key: 'financeiro@flexion.test', name: 'Flexion', city: 'Uberlândia', amount: 585, txid: 'FLX202610-07' });
  assert.match(p, /5406585\.00/);
  assert.match(p, /6010Uberlandia/); // accents removed, as required
  assert.equal(p.slice(-4), C.crc16(p.slice(0, -4)));
});

test('long names are cut to the field size', () => {
  const p = C.pixPayload({ key: 'k@x.test', name: 'Escola de Francês Flexion Uberlândia Ltda', city: 'Uberlandia' });
  assert.match(p, /5925Escola de Frances Flexion6010/); // 25 characters max
});

test('Brazilian phone numbers are normalised for wa.me', () => {
  assert.equal(C.normalizePhoneBR('(34) 99999-0000'), '5534999990000');
  assert.equal(C.normalizePhoneBR('+55 34 99999 0000'), '5534999990000');
  assert.equal(C.normalizePhoneBR('12345'), null);
});

test('WhatsApp link carries the encoded message', () => {
  const link = C.whatsappLink('(34) 99999-0000', 'Olá! Valor: R$ 60,00');
  assert.equal(link, 'https://wa.me/5534999990000?text=Ol%C3%A1!%20Valor%3A%20R%24%2060%2C00');
});

test('PB-08 + PB-09: statement message with optional amount and PIX code', () => {
  const tpl = { intro: 'Olá, {name}! Em {month} você teve {lessons} aulas na Flexion.', amount: 'Valor: {amount}.', pix: 'PIX copia e cola: {pix}', end: 'Obrigado!' };
  const plain = C.buildStatement({ name: 'Ana Souza', month: 'outubro de 2026', lessons: 6, pricePerLesson: null, templates: tpl });
  assert.equal(plain.text, 'Olá, Ana Souza! Em outubro de 2026 você teve 6 aulas na Flexion. Obrigado!');
  assert.equal(plain.pix, null);
  const paid = C.buildStatement({ name: 'Ana Souza', month: 'outubro de 2026', lessons: 6, pricePerLesson: 95, pixKey: 'k@flexion.test', templates: tpl });
  assert.equal(paid.amount, 570);
  assert.match(paid.text.replace(/\s/g, ' '), /Valor: R\$ 570,00\./);
  assert.match(paid.pix, /540\d570\.00/);
  assert.equal(paid.pix.slice(-4), C.crc16(paid.pix.slice(0, -4)));
  const noPrice = C.buildStatement({ name: 'Ana', month: 'x', lessons: 1, pricePerLesson: null, pixKey: 'k@flexion.test', templates: tpl });
  assert.equal(noPrice.pix, null); // no PIX without an amount
});
