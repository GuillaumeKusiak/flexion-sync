/* Flexion Sync - screens (Sprint 2) */
(function () {
  'use strict';
  var X = window.FlexionXlsx;
  var G = window.FlexionGrid;
  var I = window.FlexionI18n;
  var C = window.FlexionCore;
  var DATA = window.FLEXION_DATA;

  var state = {
    locale: I.defaultLocale,
    workbook: null,
    sheetIndex: 0,
    analysis: null,
    overrides: {},
    open: {},
    error: null,
    busy: false,
    compareText: '',
    copied: false
  };

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function t(key, vars) {
    var m = I.messages[state.locale][key];
    if (m == null) m = I.messages[I.defaultLocale][key];
    if (m == null) return key;
    return vars ? String(m).replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : ''; }) : m;
  }
  function store(k, v) { try { localStorage.setItem('flexion.' + k, JSON.stringify(v)); } catch (e) { /* no storage */ } }
  function load(k) { try { return JSON.parse(localStorage.getItem('flexion.' + k)); } catch (e) { return null; } }
  function monthLabel(ym) {
    var p = ym.split('-');
    var s = new Intl.DateTimeFormat(state.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(+p[0], +p[1] - 1, 15)));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function dayLabel(iso) {
    return new Intl.DateTimeFormat(state.locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
  }
  function swatch(hex) { return '<i class="sw" style="background:#' + esc(hex || 'ffffff') + '"></i>'; }
  function statusPill(st) {
    var cls = st === 'done' || st === 'late' ? 'ok' : st === 'missed' ? 'bad' : 'wait';
    return '<span class="pill ' + cls + '">' + esc(t('status.' + st)) + '</span>';
  }
  function bytesFromBase64(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // ---------- language ----------
  function applyLocale() {
    document.documentElement.lang = state.locale;
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    $('lang').value = state.locale;
    $('cmp-text').placeholder = t('compare.placeholder');
    renderAll();
  }

  function selectTab(name) {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    document.querySelectorAll('.tab').forEach(function (s) { s.classList.toggle('hidden', s.id !== 'tab-' + name); });
    window.scrollTo(0, 0);
  }

  // ---------- import ----------
  function openBytes(bytes) {
    if (typeof DecompressionStream === 'undefined') { state.error = 'import.error.browser'; renderAll(); return; }
    state.busy = true; state.error = null; renderImport();
    X.readWorkbook(bytes).then(function (wb) {
      state.workbook = wb;
      var visible = wb.sheets.map(function (s, i) { return { s: s, i: i }; }).filter(function (x) { return !x.s.hidden; });
      var withDates = visible.filter(function (x) { return !G.analyseGrid(x.s.grid).error; });
      state.sheetIndex = (withDates[0] || visible[0] || { i: 0 }).i;
      analyse();
    }).catch(function (e) {
      state.workbook = null; state.analysis = null;
      state.error = /not_zip|not_xlsx|bad_zip/.test(e && e.message) ? 'import.error.not_xlsx' : 'import.error.read';
    }).then(function () { state.busy = false; renderAll(); });
  }

  function analyse() {
    var sheet = state.workbook.sheets[state.sheetIndex];
    var a = G.analyseGrid(sheet.grid);
    state.overrides = {};
    state.open = {};
    if (a.error) { state.analysis = null; state.error = 'import.error.' + a.error; return; }
    state.analysis = a;
    state.error = null;
  }

  function renderImport() {
    var box = $('import-result');
    var sheetRow = $('sheet-row');
    if (state.workbook && state.workbook.sheets.length > 1) {
      $('sheet').innerHTML = state.workbook.sheets.map(function (s, i) {
        return '<option value="' + i + '"' + (i === state.sheetIndex ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('');
      sheetRow.classList.remove('hidden');
    } else sheetRow.classList.add('hidden');
    if (state.busy) { box.innerHTML = '<p class="muted">' + esc(t('import.reading')) + '</p>'; return; }
    if (state.error) { box.innerHTML = '<p class="msg">' + esc(t(state.error)) + '</p>'; return; }
    var a = state.analysis;
    if (!a) { box.innerHTML = ''; return; }
    var sum = G.summarise(a, state.overrides);
    var c = G.counts(a, state.overrides);
    var html = '<p class="msg okmsg summary-line">' + esc(t('import.month')) + ': ' + esc(monthLabel(a.month)) + ' · ' +
      esc(t('import.found', { lessons: a.lessons.length, entities: sum.length, confirm: c.confirm })) + '</p>';
    html += '<p class="muted">' + esc(t('import.ignored', { n: a.ignored })) + '</p>';
    if (a.aliases.length) {
      html += '<h3>' + esc(t('import.aliases')) + '</h3><ul class="plain">' + a.aliases.map(function (x) { return '<li>' + esc(t('import.aliasLine', x)) + '</li>'; }).join('') + '</ul>';
    }
    if (a.unrecognised.length) {
      html += '<h3>' + esc(t('import.unrecognised')) + '</h3><ul class="plain">' + a.unrecognised.map(function (u) { return '<li>' + swatch(u.fill) + ' ' + esc(u.ref) + ' · ' + esc(u.raw.replace(/\n/g, ' / ')) + '</li>'; }).join('') + '</ul>';
    }
    html += '<p><button class="btn" id="go-summary">' + esc(t('import.goSummary')) + '</button></p>';
    box.innerHTML = html;
    $('go-summary').onclick = function () { selectTab('summary'); };
  }

  // ---------- summary ----------
  function renderSummary() {
    var a = state.analysis;
    $('summary-empty').classList.toggle('hidden', !!a);
    $('summary-body').classList.toggle('hidden', !a);
    if (!a) return;
    var sum = G.summarise(a, state.overrides);
    var c = G.counts(a, state.overrides);
    $('summary-month').textContent = monthLabel(a.month);
    var pend = $('summary-pending');
    pend.textContent = t('summary.pending', { n: c.confirm });
    pend.classList.toggle('hidden', !c.confirm);
    $('copy-msg').textContent = state.copied ? t('summary.copied') : '';

    var html = '<tr><th>' + esc(t('summary.entity')) + '</th><th class="num">' + esc(t('summary.done')) + '</th><th class="num">' + esc(t('summary.late')) + '</th><th class="num">' + esc(t('summary.missed')) + '</th><th class="num">' + esc(t('summary.confirm')) + '</th><th class="num">' + esc(t('summary.billable')) + '</th><th class="hide-sm"></th></tr>';
    var tot = { done: 0, late: 0, missed: 0, confirm: 0, billable: 0 };
    sum.forEach(function (e) {
      Object.keys(tot).forEach(function (k) { tot[k] += e[k]; });
      var open = state.open[e.key];
      html += '<tr><td>' + esc(e.entity) + '</td><td class="num">' + e.done + '</td><td class="num">' + (e.late || '') + '</td><td class="num">' + e.missed + '</td><td class="num">' + (e.confirm ? '<span class="pill wait">' + e.confirm + '</span>' : '') + '</td><td class="num"><b>' + e.billable + '</b></td>' +
        '<td class="hide-sm"><button class="link" data-detail="' + esc(e.key) + '">' + esc(t(open ? 'summary.hide' : 'summary.detail')) + '</button></td></tr>';
      if (open) {
        html += '<tr class="detail"><td colspan="7"><table><tr><th>' + esc(t('summary.date')) + '</th><th>' + esc(t('summary.time')) + '</th><th>' + esc(t('summary.status')) + '</th><th>' + esc(t('summary.notes')) + '</th></tr>' +
          e.lessons.map(function (l) {
            var st = G.effectiveStatus(l, state.overrides);
            var absent = (l.members || []).filter(function (m) { return m.absent; }).map(function (m) { return '<s>' + esc(m.name) + '</s> (' + esc(t('summary.absent')) + ')'; });
            return '<tr><td>' + esc(dayLabel(l.date)) + '</td><td>' + esc((l.start || '') + (l.end ? '–' + l.end : '')) + '</td><td>' + swatch(l.fill) + ' ' + statusPill(st) + '</td><td>' + esc(l.notes.join(' · ')) + (absent.length ? ' ' + absent.join(', ') : '') + '</td></tr>';
          }).join('') + '</table></td></tr>';
      }
    });
    html += '<tr class="total"><td>' + esc(t('summary.total')) + '</td><td class="num">' + tot.done + '</td><td class="num">' + (tot.late || '') + '</td><td class="num">' + tot.missed + '</td><td class="num">' + (tot.confirm || '') + '</td><td class="num">' + tot.billable + '</td><td class="hide-sm"></td></tr>';
    $('summary').innerHTML = html;
    $('summary').querySelectorAll('[data-detail]').forEach(function (b) {
      b.onclick = function () { state.open[b.dataset.detail] = !state.open[b.dataset.detail]; renderSummary(); };
    });
  }

  function summaryTSV() {
    var sum = G.summarise(state.analysis, state.overrides);
    var head = [t('summary.entity'), t('summary.done'), t('summary.late'), t('summary.missed'), t('summary.confirm'), t('summary.billable')];
    return [head].concat(sum.map(function (e) { return [e.entity, e.done, e.late, e.missed, e.confirm, e.billable]; }))
      .map(function (r) { return r.join('\t'); }).join('\n');
  }

  // ---------- review (PB-14) ----------
  function lessonLine(l, buttons) {
    var st = G.effectiveStatus(l, state.overrides);
    var decided = state.overrides[l.id];
    var reason = l.reason ? ' <span class="muted">(' + esc(t('reason.' + l.reason)) + ')</span>' : '';
    var html = '<div class="item">' + swatch(l.fill) + '<div class="item-main"><b>' + esc(l.entityShown || l.entity) + '</b> · ' + esc(dayLabel(l.date)) + ' ' + esc(l.start || '') + reason +
      (l.notes && l.notes.length ? '<div class="muted">' + esc(l.notes.join(' · ')) + '</div>' : '') + '</div><div class="item-actions">';
    if (decided) {
      html += statusPill(st) + ' <button class="link" data-undo="' + esc(l.id) + '">' + esc(t('review.undo')) + '</button>';
    } else {
      html += buttons.map(function (b) { return '<button class="btn small ' + (b[2] || 'ghost') + '" data-set="' + esc(l.id) + '" data-val="' + b[0] + '">' + esc(t(b[1])) + '</button>'; }).join(' ');
    }
    return html + '</div></div>';
  }

  function renderReview() {
    var a = state.analysis;
    $('review-empty').classList.toggle('hidden', !!a);
    $('review-body').classList.toggle('hidden', !a);
    var badge = $('review-badge');
    if (!a) { badge.classList.add('hidden'); return; }
    var pending = G.counts(a, state.overrides).confirm;
    badge.textContent = pending;
    badge.classList.toggle('hidden', !pending);
    var conf = a.lessons.filter(function (l) { return l.status === 'confirm'; });
    var missed = a.lessons.filter(function (l) { return l.status === 'missed'; });
    $('review-confirm').innerHTML = conf.length ? conf.map(function (l) { return lessonLine(l, [['done', 'review.markDone', ''], ['missed', 'review.markMissed'], ['late', 'review.markLate']]); }).join('') : '<p class="muted">' + esc(t('review.none')) + '</p>';
    $('review-missed').innerHTML = missed.length ? missed.map(function (l) { return lessonLine(l, [['late', 'review.markLate']]); }).join('') : '<p class="muted">' + esc(t('review.none')) + '</p>';
    $('review-unrec').innerHTML = a.unrecognised.length ? '<ul class="plain">' + a.unrecognised.map(function (u) { return '<li>' + swatch(u.fill) + ' ' + esc(dayLabel(u.date)) + ' ' + esc(u.start || '') + ' · ' + esc(u.raw.replace(/\n/g, ' / ')) + '</li>'; }).join('') + '</ul>' : '<p class="muted">' + esc(t('review.none')) + '</p>';
    document.querySelectorAll('#review-body [data-set]').forEach(function (b) {
      b.onclick = function () { state.overrides[b.dataset.set] = b.dataset.val; renderAll(); };
    });
    document.querySelectorAll('#review-body [data-undo]').forEach(function (b) {
      b.onclick = function () { delete state.overrides[b.dataset.undo]; renderAll(); };
    });
  }

  // ---------- cross-check ----------
  function renderCompare() {
    var box = $('cmp-result');
    if (!state.analysis) { box.innerHTML = '<p class="empty">' + esc(t('compare.needImport')) + '</p>'; return; }
    if (!state.compareText) { box.innerHTML = ''; return; }
    var res = G.compareCounts(G.summarise(state.analysis, state.overrides), state.compareText);
    if (!res) { box.innerHTML = '<p class="msg">' + esc(t('compare.invalid')) + '</p>'; return; }
    var met = res.matchRate >= 95;
    var html = '<p class="summary-line">' + esc(t('compare.result', { matched: res.matched, compared: res.compared, rate: res.matchRate })) +
      ' <span class="pill ' + (met ? 'ok' : 'bad') + '">' + esc(t(met ? 'compare.goalMet' : 'compare.goalNotMet')) + '</span></p>';
    html += '<div class="scroll"><table><tr><th>' + esc(t('summary.entity')) + '</th><th class="num">' + esc(t('compare.app')) + '</th><th class="num">' + esc(t('compare.manual')) + '</th><th>' + esc(t('compare.status')) + '</th></tr>';
    res.rows.forEach(function (r) {
      html += '<tr><td>' + esc(r.entity) + '</td><td class="num">' + (r.app == null ? '–' : r.app) + '</td><td class="num">' + (r.ref == null ? '–' : r.ref) + '</td><td><span class="pill ' + (r.status === 'match' ? 'ok' : 'bad') + '">' + esc(t('compare.status.' + r.status)) + '</span></td></tr>';
    });
    box.innerHTML = html + '</table></div>';
  }

  // ---------- WhatsApp and PIX (PB-08 + PB-09) ----------
  function renderSend() {
    var a = state.analysis;
    $('send-empty').classList.toggle('hidden', !!a);
    $('send-body').classList.toggle('hidden', !a);
    if (!a) return;
    var sel = $('sd-student');
    var current = sel.value;
    var sum = G.summarise(a, state.overrides);
    sel.innerHTML = sum.map(function (e) { return '<option value="' + esc(e.key) + '">' + esc(e.entity) + '</option>'; }).join('');
    if (current && sum.some(function (e) { return e.key === current; })) sel.value = current;
    if (!$('sd-out').classList.contains('hidden')) prepareMessage();
  }

  function prepareMessage() {
    var a = state.analysis;
    var sum = G.summarise(a, state.overrides);
    var e = sum.filter(function (x) { return x.key === $('sd-student').value; })[0] || sum[0];
    if (!e) return;
    var price = C.parseMoney($('sd-price').value);
    var key = $('sd-key').value.trim();
    var monthPt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(a.month + '-15T12:00:00Z'));
    var tpl = { intro: t('send.tpl.intro'), amount: t('send.tpl.amount'), pix: t('send.tpl.pix'), end: t('send.tpl.end') };
    var st = C.buildStatement({ name: e.entity, month: monthPt, lessons: e.billable, pricePerLesson: price, pixKey: key || null, templates: tpl, txid: 'FLX' + a.month.replace('-', '') });
    $('sd-msg').textContent = st.text;
    $('sd-pix').textContent = st.pix || '';
    $('sd-pix-box').classList.toggle('hidden', !st.pix);
    var warn = [];
    if (e.confirm) warn.push(t('send.pending', { n: e.confirm }));
    if (key && price == null) warn.push(t('send.pixNeedsPrice'));
    $('sd-warn').textContent = warn.join(' ');
    $('sd-warn').classList.toggle('hidden', !warn.length);
    var phoneOk = C.normalizePhoneBR($('sd-phone').value);
    $('sd-err').textContent = t('send.invalidPhone');
    $('sd-err').classList.toggle('hidden', !!phoneOk);
    $('sd-link').classList.toggle('hidden', !phoneOk);
    $('sd-link').href = C.whatsappLink($('sd-phone').value, st.text);
    $('sd-out').classList.remove('hidden');
  }

  function renderAll() {
    renderSend();
    renderImport();
    renderSummary();
    renderReview();
    renderCompare();
  }

  // ---------- events ----------
  $('lang').onchange = function () { state.locale = this.value; store('locale', state.locale); applyLocale(); };
  document.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { selectTab(b.dataset.tab); }; });
  $('file').onchange = function () {
    var f = this.files[0];
    if (!f) return;
    var input = this;
    f.arrayBuffer().then(function (buf) { input.value = ''; openBytes(new Uint8Array(buf)); });
  };
  $('sample').onclick = function () { openBytes(bytesFromBase64(DATA.sampleXlsx)); };
  $('sheet').onchange = function () { state.sheetIndex = +this.value; analyse(); renderAll(); };
  $('sd-go').onclick = prepareMessage;
  $('sd-copy').onclick = function () {
    var b = this;
    try { navigator.clipboard.writeText($('sd-msg').textContent).then(function () { b.textContent = t('send.copied'); setTimeout(function () { b.textContent = t('send.copy'); }, 1500); }).catch(function () {}); } catch (e) { /* clipboard refused */ }
  };
  $('cmp-run').onclick = function () { state.compareText = $('cmp-text').value; renderCompare(); };
  $('copy').onclick = function () {
    var text = summaryTSV();
    try {
      navigator.clipboard.writeText(text).then(function () { state.copied = true; renderSummary(); setTimeout(function () { state.copied = false; renderSummary(); }, 2500); }).catch(function () {});
    } catch (e) { /* clipboard refused */ }
  };

  // ---------- start ----------
  state.locale = load('locale') || I.pickLocale(navigator.language);
  applyLocale();
  selectTab('import');

  window.__flexion = { state: state, openBytes: openBytes, selectTab: selectTab, renderAll: renderAll };
})();
