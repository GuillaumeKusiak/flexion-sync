/*
 * Flexion Sync - reading Eudes's monthly schedule grid (Sprint 2)
 * One column per day (date in row 1), time slots written as "8h - 8h50",
 * lesson cells coloured by status. Rules given by Eudes on 23 Nov 2026:
 *   green = held, red = not held, light blue = not yet confirmed,
 *   yellow = extra lesson added later, fuchsia = personal, orange = lunch/Saturday,
 *   white = free, "Aula" = Eudes's own university classes (not a lesson),
 *   a struck-through name in a group = absent student.
 *   A late cancellation by the student counts as a lesson taken; it is marked
 *   by staff in the app (open question: how it is marked in the sheet).
 */
(function (root) {
  'use strict';

  var TIME_LABEL = /^\s*(\d{1,2})h(\d{2})?\s*[-–]\s*(\d{1,2})h(\d{2})?\s*$/i;
  var CONNECTORS = { e: 1, de: 1, da: 1, do: 1, dos: 1, das: 1, di: 1, du: 1, del: 1, van: 1, von: 1, y: 1, et: 1 };
  var NOT_LESSONS = [/^aula$/i, /^almo[cç]o\b/i, /^reuni[aã]o\b/i, /^livre$/i, /^pausa\b/i];

  function fold(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  // ---------- colours ----------

  function hsl(hex) {
    var r = parseInt(hex.substr(0, 2), 16) / 255, g = parseInt(hex.substr(2, 2), 16) / 255, b = parseInt(hex.substr(4, 2), 16) / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, h = 0, s = 0;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h: h, s: s, l: l };
  }

  // Colour families, tolerant to the slightly different shades Google Sheets offers.
  function colorClass(hex) {
    if (!hex) return 'none';
    var c = hsl(hex);
    if (c.l > 0.95 || c.s < 0.18) return 'none';
    if (c.h < 15 || c.h >= 345) return 'red';
    if (c.h < 42) return 'orange';
    if (c.h < 70) return 'yellow';
    if (c.h < 170) return 'green';
    if (c.h < 265) return 'blue';
    return 'fuchsia';
  }

  var STATUS_BY_CLASS = { green: 'done', red: 'missed', blue: 'confirm', yellow: 'confirm', none: 'confirm' };

  // ---------- dates ----------

  function serialToISO(n) {
    var d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
    return d.toISOString().slice(0, 10);
  }

  // ---------- names and notes ----------

  // runs -> lines, each line = [{text, strike}]
  function toLines(runs) {
    var lines = [[]];
    (runs || []).forEach(function (r) {
      String(r.text).split(/\r?\n/).forEach(function (part, i) {
        if (i > 0) lines.push([]);
        if (part) lines[lines.length - 1].push({ text: part, strike: r.strike });
      });
    });
    return lines.map(function (segs) {
      return { segs: segs, text: segs.map(function (s) { return s.text; }).join('').replace(/\s+/g, ' ').trim() };
    }).filter(function (l) { return l.text; });
  }

  function isNameWord(w) {
    if (CONNECTORS[w.toLowerCase()]) return true;
    return /^[A-ZÀ-ÖØ-Þ][\p{L}'’.\-]*,?$/u.test(w);
  }

  // Leading words of a line that look like a name ("Daniela Capucci Cunha p70" -> "Daniela Capucci Cunha")
  function namePart(text) {
    if (/^[("“'«]/.test(text)) return '';
    var words = text.split(' ');
    var out = [];
    for (var i = 0; i < words.length; i++) {
      if (/\d/.test(words[i]) || !isNameWord(words[i])) break;
      out.push(words[i]);
    }
    while (out.length && CONNECTORS[out[out.length - 1].replace(',', '').toLowerCase()]) out.pop();
    if (!out.length || !/^[A-ZÀ-ÖØ-Þ]/.test(out[0])) return '';
    return out.join(' ').replace(/,$/, '');
  }

  // Splits a group line "Carolina, Gabrielle, Heloá e Lana" into members, keeping strike-through.
  function membersOf(line) {
    // character-level strike map
    var chars = [];
    line.segs.forEach(function (s) { for (var i = 0; i < s.text.length; i++) chars.push({ ch: s.text[i], strike: s.strike }); });
    var members = [], cur = [];
    function flush() {
      var txt = cur.map(function (c) { return c.ch; }).join('').trim();
      if (txt) {
        var letters = cur.filter(function (c) { return /\S/.test(c.ch); });
        var struck = letters.filter(function (c) { return c.strike; }).length;
        members.push({ name: txt, absent: letters.length > 0 && struck / letters.length > 0.5 });
      }
      cur = [];
    }
    var text = chars.map(function (c) { return c.ch; }).join('');
    var re = /,\s*|\s+e\s+|\s+et\s+|\s*&\s*/g, m, last = 0;
    var cuts = [];
    while ((m = re.exec(text))) cuts.push([m.index, m.index + m[0].length]);
    cuts.push([text.length, text.length]);
    cuts.forEach(function (c) { cur = chars.slice(last, c[0]); flush(); last = c[1]; });
    return members;
  }

  // cell runs -> { entity, members, notes } or null when no name is found
  function parseLessonText(runs) {
    var lines = toLines(runs);
    if (!lines.length) return null;
    var nameLines = [];
    var i = 0;
    for (; i < lines.length; i++) {
      var np = namePart(lines[i].text);
      if (!np) break;
      if (i === 0 && /^aula\b/i.test(np)) return null; // "Aula de ..." is a note, not a student
      if (np !== lines[i].text) {
        // name followed by a note on the same line: only allowed on the first line
        // ("Daniela Capucci Cunha p70"); later lines like "Intrigue au Cirque" are notes
        if (i === 0) { nameLines.push({ text: np, segs: lines[i].segs, partial: true }); i++; }
        break;
      }
      // a single word right after a name is the end of that name ("Daniela Capucci" / "Cunha")
      if (nameLines.length && np.split(' ').length === 1 && !/^turma|^grupo/i.test(nameLines[0].text)) {
        var prev = nameLines[nameLines.length - 1];
        nameLines[nameLines.length - 1] = { text: prev.text + ' ' + np, segs: prev.segs.concat([{ text: ' ', strike: false }], lines[i].segs) };
        continue;
      }
      nameLines.push(lines[i]);
    }
    if (!nameLines.length) return null;
    var notes = lines.slice(i).map(function (l) { return l.text; });
    var entity, members = [];
    if (/^(turma|grupo)\b/i.test(nameLines[0].text)) {
      entity = nameLines[0].text;
      nameLines.slice(1).forEach(function (l) { members = members.concat(membersOf(l)); });
    } else {
      nameLines.forEach(function (l) { members = members.concat(membersOf(l.partial ? { segs: [{ text: l.text, strike: l.segs.every(function (s) { return s.strike; }) }] } : l)); });
      entity = members.map(function (m) { return m.name; }).join(', ');
      if (members.length === 2) entity = members[0].name + ' e ' + members[1].name;
      if (members.length > 2) {
        var names = members.map(function (m) { return m.name; });
        entity = names.slice(0, -1).join(', ') + ' e ' + names[names.length - 1];
      }
    }
    return { entity: entity, members: members.length > 1 || /^(turma|grupo)\b/i.test(entity) ? members : [], notes: notes };
  }

  // ---------- grid ----------

  // grid = { cells: {'r,c': cell}, maxRow, maxCol }  (from FlexionXlsx)
  function analyseGrid(grid) {
    var cells = grid.cells;
    var days = [];
    for (var c = 1; c <= grid.maxCol; c++) {
      var h = cells['1,' + c];
      if (h && h.num != null && h.num > 30000 && h.num < 80000) days.push({ col: c, date: serialToISO(h.num) });
    }
    var result = { days: days, lessons: [], unrecognised: [], ignored: 0, month: null };
    if (!days.length) { result.error = 'no_dates'; return result; }
    var monthCount = {};
    days.forEach(function (d) { monthCount[d.date.slice(0, 7)] = (monthCount[d.date.slice(0, 7)] || 0) + 1; });
    result.month = Object.keys(monthCount).sort(function (a, b) { return monthCount[b] - monthCount[a]; })[0];

    days.forEach(function (day) {
      var slot = null;
      for (var r = 2; r <= grid.maxRow; r++) {
        var cell = cells[r + ',' + day.col];
        if (!cell || !String(cell.text).trim()) continue;
        var t = String(cell.text).trim();
        var tm = t.match(TIME_LABEL);
        if (tm) {
          slot = { start: tm[1] + ':' + (tm[2] || '00'), end: tm[3] + ':' + (tm[4] || '00'), fill: cell.fill };
          continue;
        }
        if (cell.num != null && !cell.runs) continue; // stray numbers
        var fill = cell.fill || (slot && slot.fill) || null;
        var cls = colorClass(fill);
        var firstLine = t.split(/\n/)[0].trim();
        var base = { id: cell.ref, ref: cell.ref, date: day.date, start: slot ? slot.start : null, end: slot ? slot.end : null, fill: fill, colorClass: cls, raw: t };
        if (cls === 'fuchsia' || cls === 'orange' || NOT_LESSONS.some(function (re) { return re.test(firstLine); })) { result.ignored++; continue; }
        var parsed = parseLessonText(cell.runs || [{ text: t, strike: false }]);
        if (!parsed) { result.unrecognised.push(base); continue; }
        base.entity = parsed.entity;
        base.members = parsed.members;
        base.notes = parsed.notes;
        base.status = STATUS_BY_CLASS[cls] || 'confirm';
        base.reason = cls === 'yellow' ? 'extra' : cls === 'none' ? 'no_colour' : cls === 'blue' ? 'unconfirmed' : null;
        result.lessons.push(base);
      }
    });
    result.aliases = mergeVariants(result.lessons);
    return result;
  }

  // "Daniela Capucci" and "Daniela Capucci Cunha" are the same student. When one name
  // is the start of exactly one longer name, both are counted under the form used
  // most often in the month (the longer one on a tie). Every merge is shown to staff.
  function mergeVariants(lessons) {
    var names = {}, freq = {};
    lessons.forEach(function (l) {
      l.entity = l.entity.replace(/\s+/g, ' ').trim();
      var k = fold(l.entity);
      names[k] = l.entity;
      freq[k] = (freq[k] || 0) + 1;
    });
    var keys = Object.keys(names);
    var map = {};
    keys.forEach(function (k) {
      if (k.split(' ').length < 2) return;
      var longer = keys.filter(function (o) { return o !== k && o.indexOf(k + ' ') === 0; });
      if (longer.length !== 1) return;
      var L = longer[0];
      if (freq[k] > freq[L]) map[L] = k; else map[k] = L;
    });
    lessons.forEach(function (l) {
      var k = fold(l.entity);
      l.key = map[k] || k;
      l.entityShown = names[l.key];
    });
    return Object.keys(map).map(function (k) { return { from: names[k], to: names[map[k]] }; });
  }

  // overrides: { lessonId: 'done' | 'missed' | 'late' }
  function effectiveStatus(lesson, overrides) {
    var o = overrides && overrides[lesson.id];
    if (o === 'late') return 'late';
    if (o === 'done' || o === 'missed') return o;
    return lesson.status;
  }

  // Lessons to bill per student or group: held + late cancellations
  function summarise(analysis, overrides) {
    var by = {};
    analysis.lessons.forEach(function (l) {
      var e = by[l.key] || (by[l.key] = { key: l.key, entity: l.entityShown || l.entity, done: 0, late: 0, missed: 0, confirm: 0, lessons: [], absences: 0 });
      if (l.entityShown) e.entity = l.entityShown;
      var st = effectiveStatus(l, overrides);
      e[st]++;
      if (st === 'done' || st === 'late') e.absences += (l.members || []).filter(function (m) { return m.absent; }).length;
      e.lessons.push(l);
    });
    return Object.keys(by).map(function (k) {
      var e = by[k];
      e.billable = e.done + e.late;
      return e;
    }).sort(function (a, b) { return a.entity.localeCompare(b.entity, 'pt-BR'); });
  }

  function counts(analysis, overrides) {
    var c = { done: 0, late: 0, missed: 0, confirm: 0 };
    analysis.lessons.forEach(function (l) { c[effectiveStatus(l, overrides)]++; });
    return c;
  }

  // "Nome;Aulas" pasted from a sheet -> compare with billable counts
  function compareCounts(summary, text) {
    var rows = String(text || '').split(/\r?\n/).map(function (l) { return l.split(/[;\t,]/); })
      .filter(function (r) { return r.length >= 2 && r[0].trim() && /^\s*\d+([.,]\d+)?\s*$/.test(r[1]); });
    if (!rows.length) return null;
    var ref = {};
    rows.forEach(function (r) { ref[fold(r[0])] = { name: r[0].trim(), n: Number(r[1].replace(',', '.')) }; });
    var out = [], matched = 0;
    summary.forEach(function (s) {
      var r = ref[s.key] || ref[fold(s.entity)];
      if (!r) { out.push({ entity: s.entity, app: s.billable, ref: null, status: 'missing_in_reference' }); return; }
      var ok = r.n === s.billable;
      if (ok) matched++;
      out.push({ entity: s.entity, app: s.billable, ref: r.n, status: ok ? 'match' : 'diff' });
      delete ref[fold(r.name)];
    });
    Object.keys(ref).forEach(function (k) { out.push({ entity: ref[k].name, app: null, ref: ref[k].n, status: 'missing_in_app' }); });
    return { rows: out, matched: matched, compared: out.length, matchRate: out.length ? Math.round(matched / out.length * 1000) / 10 : 0 };
  }

  var api = { colorClass: colorClass, serialToISO: serialToISO, parseLessonText: parseLessonText, analyseGrid: analyseGrid, summarise: summarise, counts: counts, effectiveStatus: effectiveStatus, compareCounts: compareCounts, fold: fold };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlexionGrid = api;
})(typeof window !== 'undefined' ? window : this);
