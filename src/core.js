/*
 * Flexion Sync - core logic (Sprint 1)
 * Runs in the browser (window.FlexionCore) and in Node (require) so the
 * same code is used by the demo and by the unit tests.
 */
(function (root) {
  'use strict';

  var TIME_ZONE = 'America/Sao_Paulo';
  var MAX_LESSON_MINUTES = 6 * 60;

  // Column names expected in the Google Sheet. Kept in config/sheet-mapping.json
  // as well; the copy here is the fallback when no mapping is given.
  var DEFAULT_MAPPING = {
    date: 'Data',
    start: 'Início',
    end: 'Fim',
    student: 'Aluno',
    teacher: 'Professor',
    note: 'Observação'
  };

  function stripAccents(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function headerKey(s) {
    return stripAccents(s).trim().toLowerCase().replace(/\s+/g, ' ');
  }

  // ---------- CSV ----------

  function detectDelimiter(firstLine) {
    var commas = (firstLine.match(/,/g) || []).length;
    var semis = (firstLine.match(/;/g) || []).length;
    var tabs = (firstLine.match(/\t/g) || []).length;
    if (tabs > commas && tabs > semis) return '\t';
    return semis > commas ? ';' : ',';
  }

  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    if (!text.trim()) return [];
    var delim = detectDelimiter(text.split(/\r?\n/)[0]);
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === delim) {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  // ---------- dates and times ----------

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function isRealDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1) return false;
    var days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return d <= days;
  }

  // Converts an instant to the local date and time in São Paulo.
  function toSaoPaulo(date) {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date);
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return { date: o.year + '-' + o.month + '-' + o.day, time: o.hour + ':' + o.minute };
  }

  // Accepts 31/10/2026, 31-10-2026, 2026-10-31 or an ISO instant
  // (2026-11-01T01:00:00Z), which is converted to São Paulo local time.
  function parseDate(value) {
    var s = String(value || '').trim();
    var m;
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      var d = new Date(s);
      if (isNaN(d.getTime())) return null;
      return toSaoPaulo(d);
    }
    if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/))) {
      var dd = +m[1], mm = +m[2], yy = +m[3];
      return isRealDate(yy, mm, dd) ? { date: yy + '-' + pad(mm) + '-' + pad(dd) } : null;
    }
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) {
      return isRealDate(+m[1], +m[2], +m[3]) ? { date: s } : null;
    }
    return null;
  }

  // Accepts 18:30, 18h30, 18h, 18.30 -> minutes since midnight
  function parseTime(value) {
    var s = String(value || '').trim().toLowerCase();
    var m = s.match(/^(\d{1,2})(?:[:h.](\d{2}))?h?$/);
    if (!m) return null;
    var h = +m[1], min = m[2] ? +m[2] : 0;
    if (h > 23 || min > 59) return null;
    if (!m[2] && !/h$/.test(s)) return null; // a bare "18" is ambiguous
    return h * 60 + min;
  }

  function minutesToClock(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  // ---------- names ----------

  function cleanName(s) { return String(s || '').trim().replace(/\s+/g, ' '); }
  function nameKey(s) { return headerKey(cleanName(s)); }

  // ---------- import (PB-01) ----------

  function importSchedule(text, mapping) {
    mapping = mapping || DEFAULT_MAPPING;
    var rows = parseCSV(text);
    var result = { lessons: [], rejected: [], totalRows: 0, missingColumns: [] };
    if (!rows.length) return result;

    var header = rows[0].map(headerKey);
    var idx = {};
    Object.keys(mapping).forEach(function (k) { idx[k] = header.indexOf(headerKey(mapping[k])); });
    ['date', 'start', 'end', 'student'].forEach(function (k) {
      if (idx[k] < 0) result.missingColumns.push(mapping[k]);
    });
    if (result.missingColumns.length) return result;

    var seen = {};
    for (var r = 1; r < rows.length; r++) {
      var cells = rows[r];
      if (cells.every(function (c) { return !String(c).trim(); })) continue; // blank line
      result.totalRows++;
      var get = function (k) { return idx[k] >= 0 ? (cells[idx[k]] || '') : ''; };
      var reasons = [];
      var student = cleanName(get('student'));
      var d = parseDate(get('date'));
      var startRaw = get('start');
      var start = parseTime(startRaw);
      if (start === null && d && d.time && !String(startRaw).trim()) start = parseTime(d.time);
      var end = parseTime(get('end'));

      if (!student) reasons.push('missing_student');
      if (!d) reasons.push('invalid_date');
      if (start === null) reasons.push('invalid_start');
      if (end === null) reasons.push('invalid_end');
      if (start !== null && end !== null) {
        if (end <= start) reasons.push('end_before_start');
        else if (end - start > MAX_LESSON_MINUTES) reasons.push('too_long');
      }
      var rowNumber = r + 1; // row number as seen in Google Sheets
      if (!reasons.length) {
        var key = [d.date, start, end, nameKey(student)].join('|');
        if (seen[key]) reasons.push('duplicate');
        else seen[key] = rowNumber;
      }
      if (reasons.length) {
        result.rejected.push({ row: rowNumber, cells: cells, reasons: reasons,
          duplicateOf: reasons.indexOf('duplicate') >= 0 ? seen[[d.date, start, end, nameKey(student)].join('|')] : null });
        continue;
      }
      result.lessons.push({
        row: rowNumber,
        date: d.date,
        month: d.date.slice(0, 7),
        start: minutesToClock(start),
        end: minutesToClock(end),
        minutes: end - start,
        student: student,
        studentKey: nameKey(student),
        teacher: cleanName(get('teacher')),
        note: cleanName(get('note'))
      });
    }
    return result;
  }

  function monthsIn(lessons) {
    var set = {};
    lessons.forEach(function (l) { set[l.month] = true; });
    return Object.keys(set).sort().reverse();
  }

  // ---------- hours (PB-02) ----------

  // Until PB-06 (counting rules) exists, every lesson row counts as taught.
  function monthlyTotals(lessons, month) {
    var by = {};
    lessons.forEach(function (l) {
      if (l.month !== month) return;
      if (!by[l.studentKey]) by[l.studentKey] = { studentKey: l.studentKey, student: l.student, lessons: 0, minutes: 0, detail: [] };
      var e = by[l.studentKey];
      e.spellings = e.spellings || {};
      e.spellings[l.student] = (e.spellings[l.student] || 0) + 1;
      by[l.studentKey].lessons++;
      by[l.studentKey].minutes += l.minutes;
      by[l.studentKey].detail.push(l);
    });
    return Object.keys(by).map(function (k) {
      // show the spelling used most often in the sheet
      var e = by[k];
      e.student = Object.keys(e.spellings).sort(function (a, b) { return e.spellings[b] - e.spellings[a]; })[0];
      delete e.spellings;
      return e;
    })
      .sort(function (a, b) { return a.student.localeCompare(b.student, 'pt-BR'); });
  }

  function formatHHMM(minutes) {
    return Math.floor(minutes / 60) + ':' + pad(minutes % 60);
  }

  function toDecimalHours(minutes) {
    return Math.round(minutes / 60 * 100) / 100;
  }

  // ---------- amount (PB-04) ----------

  // Works in cents to avoid floating point errors.
  function amountDue(minutes, ratePerHour) {
    var rateCents = Math.round(Number(ratePerHour) * 100);
    if (!isFinite(rateCents) || rateCents < 0) return null;
    return Math.round(minutes * rateCents / 60) / 100;
  }

  function parseMoney(value) {
    var s = String(value == null ? '' : value).trim().replace(/[R$\s]/g, '');
    if (!s) return null;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var n = Number(s);
    return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  }

  function formatBRL(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }

  // ---------- comparison with manual totals ----------

  // Reference hours may be written "12,5", "12.5" or "12:30".
  function parseHours(value) {
    var s = String(value || '').trim();
    var m = s.match(/^(\d+):(\d{2})$/);
    if (m) return +m[1] * 60 + +m[2];
    s = s.replace(',', '.');
    var n = Number(s);
    return s !== '' && isFinite(n) ? Math.round(n * 60) : null;
  }

  function parseReference(text) {
    var rows = parseCSV(text);
    if (!rows.length) return [];
    var header = rows[0].map(headerKey);
    var iName = header.indexOf('aluno');
    var iHours = header.indexOf('horas');
    if (iName < 0 || iHours < 0) return null;
    return rows.slice(1).filter(function (r) { return r[iName] && r[iName].trim(); })
      .map(function (r) { return { student: cleanName(r[iName]), studentKey: nameKey(r[iName]), minutes: parseHours(r[iHours]) }; });
  }

  function compareTotals(totals, reference, toleranceMinutes) {
    var tol = toleranceMinutes == null ? 1 : toleranceMinutes;
    var ref = {};
    reference.forEach(function (r) { ref[r.studentKey] = r; });
    var rows = [];
    var matched = 0;
    totals.forEach(function (t) {
      var r = ref[t.studentKey];
      if (!r) { rows.push({ student: t.student, auto: t.minutes, ref: null, diff: null, status: 'missing_in_reference' }); return; }
      var diff = t.minutes - r.minutes;
      var ok = Math.abs(diff) <= tol;
      if (ok) matched++;
      rows.push({ student: t.student, auto: t.minutes, ref: r.minutes, diff: diff, status: ok ? 'match' : 'diff' });
      delete ref[t.studentKey];
    });
    Object.keys(ref).forEach(function (k) {
      rows.push({ student: ref[k].student, auto: null, ref: ref[k].minutes, diff: null, status: 'missing_in_app' });
    });
    var compared = rows.length;
    return { rows: rows, matched: matched, compared: compared,
      matchRate: compared ? Math.round(matched / compared * 1000) / 10 : 0 };
  }

  // ---------- spike SP-01: PIX copy-and-paste and WhatsApp link ----------

  function crc16(str) {
    // CRC-16/CCITT-FALSE, as required by the BR Code (EMV QRCPS) spec
    var crc = 0xFFFF;
    var bytes = unescape(encodeURIComponent(str));
    for (var i = 0; i < bytes.length; i++) {
      crc ^= bytes.charCodeAt(i) << 8;
      for (var j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
        crc &= 0xFFFF;
      }
    }
    return ('0000' + crc.toString(16).toUpperCase()).slice(-4);
  }

  function tlv(id, value) {
    var v = String(value);
    return id + pad(v.length) + v;
  }

  function pixText(s, max) {
    return stripAccents(String(s || '')).replace(/[^A-Za-z0-9 .\-]/g, '').trim().slice(0, max);
  }

  function pixPayload(opts) {
    var account = tlv('00', 'br.gov.bcb.pix') + tlv('01', opts.key);
    var payload = tlv('00', '01') +
      tlv('26', account) +
      tlv('52', '0000') +
      tlv('53', '986') +
      (opts.amount != null ? tlv('54', Number(opts.amount).toFixed(2)) : '') +
      tlv('58', 'BR') +
      tlv('59', pixText(opts.name, 25)) +
      tlv('60', pixText(opts.city, 15)) +
      tlv('62', tlv('05', opts.txid ? pixText(opts.txid, 25).replace(/[ .\-]/g, '') : '***')) +
      '6304';
    return payload + crc16(payload);
  }

  function normalizePhoneBR(phone) {
    var d = String(phone || '').replace(/\D/g, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return /^55\d{10,11}$/.test(d) ? d : null;
  }

  function whatsappLink(phone, message) {
    var p = normalizePhoneBR(phone);
    var base = 'https://wa.me/' + (p || '');
    return base + '?text=' + encodeURIComponent(message);
  }

  function fillTemplate(tpl, vars) {
    return String(tpl).replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : '{' + k + '}'; });
  }

  // PB-08 + PB-09: message sent to a student on WhatsApp, with the optional
  // amount (lessons x price per lesson) and optional PIX copy-and-paste code.
  function buildStatement(o) {
    var amount = o.pricePerLesson != null ? Math.round(o.lessons * Math.round(o.pricePerLesson * 100)) / 100 : null;
    var parts = [fillTemplate(o.templates.intro, { name: o.name, month: o.month, lessons: o.lessons })];
    if (amount != null) parts.push(fillTemplate(o.templates.amount, { amount: formatBRL(amount) }));
    var pix = null;
    if (o.pixKey && amount != null) {
      pix = pixPayload({ key: o.pixKey, name: o.merchant || 'Flexion', city: o.city || 'Uberlandia', amount: amount, txid: o.txid });
      parts.push(fillTemplate(o.templates.pix, { pix: pix }));
    }
    parts.push(o.templates.end);
    return { text: parts.join(' '), amount: amount, pix: pix };
  }

  var api = {
    TIME_ZONE: TIME_ZONE,
    DEFAULT_MAPPING: DEFAULT_MAPPING,
    parseCSV: parseCSV,
    parseDate: parseDate,
    parseTime: parseTime,
    toSaoPaulo: toSaoPaulo,
    importSchedule: importSchedule,
    monthsIn: monthsIn,
    monthlyTotals: monthlyTotals,
    formatHHMM: formatHHMM,
    toDecimalHours: toDecimalHours,
    amountDue: amountDue,
    parseMoney: parseMoney,
    formatBRL: formatBRL,
    parseHours: parseHours,
    parseReference: parseReference,
    compareTotals: compareTotals,
    crc16: crc16,
    pixPayload: pixPayload,
    normalizePhoneBR: normalizePhoneBR,
    whatsappLink: whatsappLink,
    fillTemplate: fillTemplate,
    buildStatement: buildStatement
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlexionCore = api;
})(typeof window !== 'undefined' ? window : this);
