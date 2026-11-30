/*
 * Flexion Sync - minimal .xlsx reader (Sprint 2)
 * Reads what the schedule needs from a Google Sheets export: cell text,
 * struck-through parts of the text, fill colour and numbers.
 * No library: the file is unzipped and read in the browser, so the schedule
 * never leaves the user's computer. Also runs in Node for the tests.
 */
(function (root) {
  'use strict';

  // ---------- zip ----------

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  // Returns { name: Uint8Array (compressed or stored), ... } with method info.
  function listZip(bytes) {
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('not_zip');
    var count = u16(bytes, eocd + 10);
    var off = u32(bytes, eocd + 16);
    var entries = {};
    var dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (u32(bytes, off) !== 0x02014b50) throw new Error('bad_zip');
      var method = u16(bytes, off + 10);
      var csize = u32(bytes, off + 20);
      var nameLen = u16(bytes, off + 28);
      var extraLen = u16(bytes, off + 30);
      var commentLen = u16(bytes, off + 32);
      var local = u32(bytes, off + 42);
      var name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen));
      var lNameLen = u16(bytes, local + 26);
      var lExtraLen = u16(bytes, local + 28);
      var start = local + 30 + lNameLen + lExtraLen;
      entries[name] = { method: method, data: bytes.subarray(start, start + csize) };
      off += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function browserInflateRaw(data) {
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([data]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  // inflateRaw(Uint8Array) -> Promise<Uint8Array> | Uint8Array
  function unzipText(bytes, wanted, inflateRaw) {
    inflateRaw = inflateRaw || browserInflateRaw;
    var entries = listZip(bytes);
    var dec = new TextDecoder('utf-8');
    var out = {};
    return Promise.all(wanted.filter(function (n) { return entries[n]; }).map(function (n) {
      var e = entries[n];
      var p = e.method === 0 ? Promise.resolve(e.data) : Promise.resolve(inflateRaw(e.data));
      return p.then(function (raw) { out[n] = dec.decode(raw); });
    })).then(function () { return { files: out, names: Object.keys(entries) }; });
  }

  // ---------- xml helpers (Google exports are regular, so a light parser is enough) ----------

  function decodeXml(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(+d); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&amp;/g, '&');
  }
  function attr(tag, name) {
    var m = tag.match(new RegExp('\\s' + name + '="([^"]*)"'));
    return m ? m[1] : null;
  }

  // <si> or <is> content -> [{text, strike}]
  function parseRuns(xml) {
    var runs = [];
    if (/<r>|<r\s/.test(xml)) {
      var re = /<r>([\s\S]*?)<\/r>/g, m;
      while ((m = re.exec(xml))) {
        var rpr = (m[1].match(/<rPr>([\s\S]*?)<\/rPr>/) || [])[1] || '';
        var strike = /<strike\s*\/>|<strike\s+val="(1|true)"/.test(rpr);
        var t = (m[1].match(/<t[^>]*>([\s\S]*?)<\/t>|<t[^>]*\/>/) || [])[1] || '';
        runs.push({ text: decodeXml(t), strike: strike });
      }
    } else {
      var tm = xml.match(/<t[^>]*>([\s\S]*?)<\/t>/);
      runs.push({ text: tm ? decodeXml(tm[1]) : '', strike: false });
    }
    return runs;
  }

  function parseSharedStrings(xml) {
    var list = [];
    if (!xml) return list;
    var re = /<si>([\s\S]*?)<\/si>|<si\/>/g, m;
    while ((m = re.exec(xml))) list.push(parseRuns(m[1] || ''));
    return list;
  }

  // theme index -> RRGGBB. Excel order: lt1, dk1, lt2, dk2, accent1..6
  function parseTheme(xml) {
    var names = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    return names.map(function (n) {
      if (!xml) return null;
      var m = xml.match(new RegExp('<a:' + n + '>[\\s\\S]*?(?:srgbClr val|lastClr)="([0-9A-Fa-f]{6})"'));
      return m ? m[1].toUpperCase() : null;
    });
  }

  function tint(hex, t) {
    if (!t) return hex;
    var c = [0, 2, 4].map(function (i) { return parseInt(hex.substr(i, 2), 16); });
    c = c.map(function (v) { return Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t); });
    return c.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('').toUpperCase();
  }

  function colorOf(tag, theme) {
    if (!tag) return null;
    var rgb = attr(tag, 'rgb');
    if (rgb) return rgb.slice(-6).toUpperCase();
    var th = attr(tag, 'theme');
    if (th != null && theme[+th]) return tint(theme[+th], parseFloat(attr(tag, 'tint') || '0'));
    return null;
  }

  // style index -> { fill: RRGGBB|null, strike: bool }
  function parseStyles(xml, theme) {
    var fills = [];
    var fillsXml = (xml.match(/<fills[^>]*>([\s\S]*?)<\/fills>/) || [])[1] || '';
    var re = /<fill>([\s\S]*?)<\/fill>|<fill\/>/g, m;
    while ((m = re.exec(fillsXml))) {
      var pf = m[1] || '';
      var solid = /patternType="solid"/.test(pf);
      var fg = (pf.match(/<fgColor[^>]*\/?>/) || [])[0];
      fills.push(solid ? colorOf(fg, theme) : null);
    }
    var fonts = [];
    var fontsXml = (xml.match(/<fonts[^>]*>([\s\S]*?)<\/fonts>/) || [])[1] || '';
    var fre = /<font>([\s\S]*?)<\/font>|<font\/>/g;
    while ((m = fre.exec(fontsXml))) fonts.push(/<strike\s*\/>|<strike\s+val="(1|true)"/.test(m[1] || ''));
    var xfs = [];
    var xfXml = (xml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/) || [])[1] || '';
    var xre = /<xf\s[^>]*>/g;
    while ((m = xre.exec(xfXml))) {
      xfs.push({ fill: fills[+(attr(m[0], 'fillId') || 0)] || null, strike: !!fonts[+(attr(m[0], 'fontId') || 0)] });
    }
    return xfs;
  }

  function colIndex(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n;
  }

  // sheet xml -> { 'r,c': {row, col, text, runs, fill, num} }
  function parseSheet(xml, shared, styles) {
    var cells = {};
    var data = (xml.match(/<sheetData>([\s\S]*?)<\/sheetData>/) || [])[1] || '';
    var re = /<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, m;
    var maxRow = 0, maxCol = 0;
    while ((m = re.exec(data))) {
      var head = ' ' + m[1];
      var body = m[2] || '';
      var ref = attr(head, 'r');
      var rm = ref.match(/^([A-Z]+)(\d+)$/);
      var col = colIndex(rm[1]), row = +rm[2];
      var st = styles[+(attr(head, 's') || 0)] || { fill: null, strike: false };
      var type = attr(head, 't');
      var v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      var runs = null, num = null;
      if (type === 's' && v != null) runs = shared[+v] || [{ text: '', strike: false }];
      else if (type === 'inlineStr') runs = parseRuns((body.match(/<is>([\s\S]*?)<\/is>/) || [])[1] || '');
      else if (type === 'str') runs = [{ text: decodeXml(v || ''), strike: false }];
      else if (v != null && v !== '') num = Number(v);
      if (runs && st.strike) runs = runs.map(function (r) { return { text: r.text, strike: true }; });
      var text = runs ? runs.map(function (r) { return r.text; }).join('') : (num != null ? String(num) : '');
      cells[row + ',' + col] = { row: row, col: col, ref: ref, text: text, runs: runs, fill: st.fill, num: num };
      if (row > maxRow) maxRow = row;
      if (col > maxCol) maxCol = col;
    }
    return { cells: cells, maxRow: maxRow, maxCol: maxCol };
  }

  function parseWorkbookXml(workbookXml, relsXml) {
    var rels = {};
    var re = /<Relationship\s[^>]*>/g, m;
    while ((m = re.exec(relsXml || ''))) rels[attr(m[0], 'Id')] = attr(m[0], 'Target');
    var sheets = [];
    var sre = /<sheet\s[^>]*>/g;
    while ((m = sre.exec(workbookXml || ''))) {
      var target = rels[attr(m[0], 'r:id')] || '';
      target = target.replace(/^\/?xl\//, '');
      sheets.push({ name: decodeXml(attr(m[0], 'name')), hidden: attr(m[0], 'state') === 'hidden', path: 'xl/' + target });
    }
    return sheets;
  }

  // bytes -> Promise<{ sheets: [{name, hidden, grid}] }>
  function readWorkbook(bytes, inflateRaw) {
    var base = ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml', 'xl/styles.xml', 'xl/theme/theme1.xml'];
    return Promise.resolve().then(function () { return unzipText(bytes, base, inflateRaw); }).then(function (z) {
      if (!z.files['xl/workbook.xml']) throw new Error('not_xlsx');
      var sheets = parseWorkbookXml(z.files['xl/workbook.xml'], z.files['xl/_rels/workbook.xml.rels']);
      return unzipText(bytes, sheets.map(function (s) { return s.path; }), inflateRaw).then(function (z2) {
        var theme = parseTheme(z.files['xl/theme/theme1.xml']);
        var styles = parseStyles(z.files['xl/styles.xml'] || '', theme);
        var shared = parseSharedStrings(z.files['xl/sharedStrings.xml']);
        return {
          sheets: sheets.map(function (s) {
            return { name: s.name, hidden: s.hidden, grid: parseSheet(z2.files[s.path] || '', shared, styles) };
          })
        };
      });
    });
  }

  var api = { listZip: listZip, readWorkbook: readWorkbook, parseRuns: parseRuns, parseTheme: parseTheme, parseStyles: parseStyles, tint: tint, colIndex: colIndex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlexionXlsx = api;
})(typeof window !== 'undefined' ? window : this);
