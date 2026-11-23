// Builds dist/index.html: one self-contained file (no external requests),
// used for the online demo. Run: node scripts/build.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const mapping = JSON.parse(read('config/sheet-mapping.json'));
delete mapping._comment;
const data = {
  mapping,
  accounts: JSON.parse(read('config/allowed-accounts.json')),
  sample: read('data/amostra-agenda-2026-10.csv'),
  reference: read('data/totais-referencia-2026-10.csv')
};
// keep </script> out of inline scripts
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');

let html = read('src/index.html')
  .replace('/*STYLE*/', () => read('src/style.css'))
  .replace('/*DATA*/', () => 'window.FLEXION_DATA = ' + safe(JSON.stringify(data)) + ';')
  .replace('/*CORE*/', () => safe(read('src/core.js')))
  .replace('/*I18N*/', () => safe(read('src/i18n.js')))
  .replace('/*APP*/', () => safe(read('src/app.js')));

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('dist/index.html', Math.round(html.length / 1024) + ' KB');
