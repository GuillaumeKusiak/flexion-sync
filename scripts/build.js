// Builds dist/index.html: one self-contained file (no external requests).
// Run: node scripts/build.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const data = { sampleXlsx: fs.readFileSync(path.join(root, 'data/exemplo-2026-10.xlsx')).toString('base64') };
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
const html = read('src/index.html')
  .replace('/*STYLE*/', () => read('src/style.css'))
  .replace('/*DATA*/', () => 'window.FLEXION_DATA = ' + JSON.stringify(data) + ';')
  .replace('/*CORE*/', () => safe(read('src/core.js')))
  .replace('/*XLSX*/', () => safe(read('src/xlsx.js')))
  .replace('/*GRID*/', () => safe(read('src/grid.js')))
  .replace('/*I18N*/', () => safe(read('src/i18n.js')))
  .replace('/*APP*/', () => safe(read('src/app.js')));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('dist/index.html', Math.round(html.length / 1024) + ' KB');
