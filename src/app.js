/* Flexion Sync - screens (Sprint 1 prototype) */
(function () {
  'use strict';
  var C = window.FlexionCore;
  var I = window.FlexionI18n;
  var DATA = window.FLEXION_DATA;
  var SESSION_MINUTES = 30;

  var state = {
    locale: I.defaultLocale,
    user: null,
    lastActivity: Date.now(),
    imported: null,
    month: null,
    defaultRate: 60,
    rates: {},
    open: {},
    reference: null
  };

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function t(key, vars) {
    var m = I.messages[state.locale][key];
    if (m == null) m = I.messages[I.defaultLocale][key];
    if (m == null) return key;
    return vars ? C.fillTemplate(m, vars) : m;
  }
  function store(key, value) { try { localStorage.setItem('flexion.' + key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ } }
  function load(key) { try { return JSON.parse(localStorage.getItem('flexion.' + key)); } catch (e) { return null; } }
  function monthLabel(ym) {
    var p = ym.split('-');
    var s = new Intl.DateTimeFormat(state.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(+p[0], +p[1] - 1, 15)));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function dateLabel(iso) { var p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function rateFor(key) { return state.rates[key] != null ? state.rates[key] : state.defaultRate; }
  function decimal(n) { return new Intl.NumberFormat(state.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n); }

  // ---------- translations ----------
  function applyLocale() {
    document.documentElement.lang = state.locale;
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    $('lang').value = state.locale;
    renderAll();
  }

  // ---------- access (PB-05) ----------
  function showLogin(messageKey) {
    state.user = null;
    $('login').classList.remove('hidden');
    $('app').classList.add('hidden');
    $('who').classList.add('hidden');
    $('picker').classList.add('hidden');
    var msg = $('login-msg');
    if (messageKey) { msg.textContent = t(messageKey); msg.dataset.key = messageKey; msg.classList.remove('hidden'); }
    else { msg.classList.add('hidden'); msg.dataset.key = ''; }
  }

  function signIn(email) {
    var allowed = DATA.accounts.some(function (a) { return a.email === email && a.allowed; });
    if (!allowed) { showLogin('login.denied'); return; }
    state.user = email;
    state.lastActivity = Date.now();
    $('login').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('who').classList.remove('hidden');
    $('who-email').textContent = email;
    selectTab(state.imported ? 'overview' : 'import');
  }

  function renderAccounts() {
    var ul = $('accounts');
    ul.innerHTML = '';
    DATA.accounts.forEach(function (a) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.textContent = a.email + (a.allowed ? '' : '  (' + t('login.other') + ')');
      b.onclick = function () { signIn(a.email); };
      li.appendChild(b); ul.appendChild(li);
    });
  }

  function checkSession() {
    if (state.user && Date.now() - state.lastActivity > SESSION_MINUTES * 60000) showLogin('login.expired');
  }
  ['click', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () { checkSession(); if (state.user) state.lastActivity = Date.now(); }, true);
  });
  setInterval(checkSession, 30000);

  // ---------- tabs ----------
  function selectTab(name) {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    document.querySelectorAll('.tab').forEach(function (s) { s.classList.toggle('hidden', s.id !== 'tab-' + name); });
    window.scrollTo(0, 0);
  }

  // ---------- import (PB-01) ----------
  function doImport(text) {
    if (!String(text || '').trim()) { state.imported = { error: 'import.empty' }; renderImport(); return; }
    var r = C.importSchedule(text, DATA.mapping);
    if (r.missingColumns.length) { state.imported = { error: 'import.missingColumns', cols: r.missingColumns.join(', ') }; renderImport(); return; }
    state.imported = r;
    var months = C.monthsIn(r.lessons);
    state.month = months.indexOf('2026-10') >= 0 ? '2026-10' : months[0];
    state.reference = null;
    state.open = {};
    renderAll();
  }

  function renderImport() {
    $('cols').textContent = Object.keys(DATA.mapping).map(function (k) { return DATA.mapping[k]; }).join(' · ');
    var box = $('import-result');
    var r = state.imported;
    if (!r) { box.innerHTML = ''; return; }
    if (r.error) { box.innerHTML = '<p class="msg">' + esc(t(r.error, { cols: r.cols })) + '</p>'; return; }
    var html = '<p class="msg okmsg summary-line">' + esc(t('import.summary', { rows: r.totalRows, ok: r.lessons.length, bad: r.rejected.length })) + '</p>';
    html += '<h3>' + esc(t('import.rejectedTitle')) + '</h3>';
    if (!r.rejected.length) html += '<p class="muted">' + esc(t('import.noRejected')) + '</p>';
    else {
      html += '<div class="scroll"><table><tr><th class="num">' + esc(t('import.row')) + '</th><th>' + esc(t('import.content')) + '</th><th>' + esc(t('import.reason')) + '</th></tr>';
      r.rejected.forEach(function (x) {
        var reasons = x.reasons.map(function (code) { return t('reason.' + code, { row: x.duplicateOf }); }).join(', ');
        html += '<tr><td class="num">' + x.row + '</td><td><code>' + esc(x.cells.join(' | ')) + '</code></td><td>' + esc(reasons) + '</td></tr>';
      });
      html += '</table></div>';
    }
    html += '<p><button class="btn" id="go-overview">' + esc(t('import.goOverview')) + '</button></p>';
    box.innerHTML = html;
    $('go-overview').onclick = function () { selectTab('overview'); };
  }

  // ---------- overview (PB-02, PB-03, PB-04) ----------
  function renderOverview() {
    var has = state.imported && state.imported.lessons && state.imported.lessons.length;
    $('overview-empty').classList.toggle('hidden', !!has);
    $('overview-body').classList.toggle('hidden', !has);
    if (!has) return;

    var sel = $('month');
    sel.innerHTML = C.monthsIn(state.imported.lessons).map(function (m) {
      return '<option value="' + m + '"' + (m === state.month ? ' selected' : '') + '>' + esc(monthLabel(m)) + '</option>';
    }).join('');
    var dr = $('default-rate');
    if (document.activeElement !== dr) dr.value = decimal(state.defaultRate);

    var totals = C.monthlyTotals(state.imported.lessons, state.month);
    var table = $('totals');
    if (!totals.length) { table.innerHTML = '<tr><td class="empty">' + esc(t('overview.emptyMonth')) + '</td></tr>'; return; }

    var html = '<tr><th>' + esc(t('overview.student')) + '</th><th class="num">' + esc(t('overview.lessons')) + '</th><th class="num">' + esc(t('overview.hours')) + '</th><th class="num hide-sm">' + esc(t('overview.decimal')) + '</th><th class="num">' + esc(t('overview.rate')) + '</th><th class="num">' + esc(t('overview.amount')) + '</th><th class="hide-sm"></th></tr>';
    var sumMin = 0, sumAmount = 0, sumLessons = 0;
    totals.forEach(function (s) {
      var rate = rateFor(s.studentKey);
      var amount = C.amountDue(s.minutes, rate);
      sumMin += s.minutes; sumAmount += amount; sumLessons += s.lessons;
      var open = state.open[s.studentKey];
      html += '<tr><td>' + esc(s.student) + '</td><td class="num">' + s.lessons + '</td><td class="num">' + C.formatHHMM(s.minutes) + '</td><td class="num hide-sm">' + decimal(C.toDecimalHours(s.minutes)) + '</td>' +
        '<td class="num"><input data-rate="' + esc(s.studentKey) + '" inputmode="decimal" value="' + decimal(rate) + '"></td>' +
        '<td class="num">' + C.formatBRL(amount) + '</td>' +
        '<td class="hide-sm"><button class="link" data-detail="' + esc(s.studentKey) + '">' + esc(t(open ? 'overview.hide' : 'overview.detail')) + '</button></td></tr>';
      if (open) {
        html += '<tr class="detail"><td colspan="7"><table><tr><th>' + esc(t('import.row')) + '</th><th>' + esc(t('overview.date')) + '</th><th>' + esc(t('overview.time')) + '</th><th class="num">' + esc(t('overview.hours')) + '</th><th>' + esc(t('overview.teacher')) + '</th><th>' + esc(t('overview.note')) + '</th></tr>' +
          s.detail.map(function (l) { return '<tr><td>' + l.row + '</td><td>' + dateLabel(l.date) + '</td><td>' + l.start + '–' + l.end + '</td><td class="num">' + C.formatHHMM(l.minutes) + '</td><td>' + esc(l.teacher) + '</td><td>' + esc(l.note) + '</td></tr>'; }).join('') +
          '</table></td></tr>';
      }
    });
    html += '<tr class="total"><td>' + esc(t('overview.total')) + '</td><td class="num">' + sumLessons + '</td><td class="num">' + C.formatHHMM(sumMin) + '</td><td class="num hide-sm">' + decimal(C.toDecimalHours(sumMin)) + '</td><td></td><td class="num">' + C.formatBRL(Math.round(sumAmount * 100) / 100) + '</td><td class="hide-sm"></td></tr>';
    table.innerHTML = html;

    table.querySelectorAll('input[data-rate]').forEach(function (inp) {
      inp.onchange = function () {
        var v = C.parseMoney(inp.value);
        if (v === null) { inp.classList.add('bad'); inp.title = t('overview.invalidRate'); return; }
        state.rates[inp.dataset.rate] = v; store('rates', state.rates); renderOverview();
      };
    });
    table.querySelectorAll('[data-detail]').forEach(function (b) {
      b.onclick = function () { state.open[b.dataset.detail] = !state.open[b.dataset.detail]; renderOverview(); };
    });
  }

  // ---------- cross-check ----------
  function renderCompare() {
    var box = $('cmp-result');
    if (!state.imported || !state.imported.lessons) { box.innerHTML = '<p class="empty">' + esc(t('compare.needImport')) + '</p>'; return; }
    if (!state.reference) { box.innerHTML = ''; return; }
    if (state.reference === 'invalid') { box.innerHTML = '<p class="msg">' + esc(t('compare.invalid')) + '</p>'; return; }
    var totals = C.monthlyTotals(state.imported.lessons, '2026-10');
    var res = C.compareTotals(totals, state.reference, 1);
    var met = res.matchRate >= 95;
    var html = '<p class="summary-line">' + esc(monthLabel('2026-10')) + ' · ' + esc(t('compare.result', { matched: res.matched, compared: res.compared, rate: res.matchRate })) +
      ' <span class="pill ' + (met ? 'ok' : 'bad') + '">' + esc(t(met ? 'compare.goalMet' : 'compare.goalNotMet')) + '</span></p>';
    html += '<p class="note warn">' + esc(t('compare.note')) + '</p>';
    html += '<div class="scroll"><table><tr><th>' + esc(t('overview.student')) + '</th><th class="num">' + esc(t('compare.app')) + '</th><th class="num">' + esc(t('compare.manual')) + '</th><th class="num">' + esc(t('compare.diff')) + '</th><th>' + esc(t('compare.status')) + '</th></tr>';
    res.rows.forEach(function (r) {
      var cls = r.status === 'match' ? 'ok' : 'bad';
      html += '<tr><td>' + esc(r.student) + '</td><td class="num">' + (r.auto == null ? '–' : C.formatHHMM(r.auto)) + '</td><td class="num">' + (r.ref == null ? '–' : C.formatHHMM(r.ref)) + '</td><td class="num">' + (r.diff == null ? '–' : (r.diff > 0 ? '+' : r.diff < 0 ? '−' : '') + C.formatHHMM(Math.abs(r.diff))) + '</td><td><span class="pill ' + cls + '">' + esc(t('compare.status.' + r.status)) + '</span></td></tr>';
    });
    box.innerHTML = html + '</table></div>';
  }

  function loadReference(text) {
    var ref = C.parseReference(text);
    state.reference = ref === null ? 'invalid' : ref;
    renderCompare();
  }

  // ---------- spike SP-01 ----------
  function renderSpike() {
    var has = state.imported && state.imported.lessons && state.imported.lessons.length;
    $('spike-empty').classList.toggle('hidden', !!has);
    $('spike-body').classList.toggle('hidden', !has);
    if (!has) return;
    var sel = $('sp-student');
    var current = sel.value;
    var totals = C.monthlyTotals(state.imported.lessons, state.month);
    sel.innerHTML = totals.map(function (s) { return '<option value="' + esc(s.studentKey) + '">' + esc(s.student) + '</option>'; }).join('');
    if (current) sel.value = current;
    if (!$('sp-out').classList.contains('hidden')) generateSpike();
  }

  function generateSpike() {
    var totals = C.monthlyTotals(state.imported.lessons, state.month);
    var s = totals.filter(function (x) { return x.studentKey === $('sp-student').value; })[0] || totals[0];
    if (!s) return;
    var amount = C.amountDue(s.minutes, rateFor(s.studentKey));
    var pix = C.pixPayload({ key: $('sp-key').value.trim(), name: 'Flexion', city: 'Uberlandia', amount: amount, txid: 'FLX' + state.month.replace('-', '') + s.studentKey.replace(/\D/g, '') });
    var monthPt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(state.month + '-15T00:00:00Z'));
    var msg = C.fillTemplate(I.messages['pt-BR']['spike.template'], { name: s.student, month: monthPt, lessons: s.lessons, hours: C.formatHHMM(s.minutes), amount: C.formatBRL(amount), pix: pix });
    $('sp-pix').textContent = pix;
    $('sp-msg').textContent = msg;
    var phoneOk = C.normalizePhoneBR($('sp-phone').value);
    $('sp-err').textContent = t('spike.invalidPhone');
    $('sp-err').classList.toggle('hidden', !!phoneOk);
    $('sp-link').classList.toggle('hidden', !phoneOk);
    $('sp-link').href = C.whatsappLink($('sp-phone').value, msg);
    $('sp-out').classList.remove('hidden');
  }

  function renderAll() {
    renderAccounts();
    renderImport();
    renderOverview();
    renderCompare();
    renderSpike();
    var msg = $('login-msg');
    if (msg.dataset.key) msg.textContent = t(msg.dataset.key);
  }

  // ---------- events ----------
  function readFile(input, cb) {
    var f = input.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () { cb(String(reader.result)); input.value = ''; };
    reader.readAsText(f, 'utf-8');
  }

  $('lang').onchange = function () { state.locale = this.value; store('locale', state.locale); applyLocale(); };
  $('google').onclick = function () { $('picker').classList.remove('hidden'); };
  $('picker-cancel').onclick = function () { $('picker').classList.add('hidden'); };
  $('logout').onclick = function () { showLogin(null); };
  document.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { selectTab(b.dataset.tab); }; });
  $('load-sample').onclick = function () { doImport(DATA.sample); };
  $('file').onchange = function () { readFile(this, doImport); };
  $('paste-btn').onclick = function () { doImport($('paste').value); };
  $('month').onchange = function () { state.month = this.value; state.open = {}; renderOverview(); renderSpike(); };
  $('default-rate').onchange = function () {
    var v = C.parseMoney(this.value);
    if (v === null) { this.classList.add('bad'); return; }
    this.classList.remove('bad');
    state.defaultRate = v; store('defaultRate', v); renderOverview();
  };
  $('cmp-sample').onclick = function () { loadReference(DATA.reference); };
  $('cmp-file').onchange = function () { readFile(this, loadReference); };
  $('sp-go').onclick = generateSpike;
  $('sp-copy').onclick = function () {
    var b = this;
    try { navigator.clipboard.writeText($('sp-pix').textContent).catch(function () {}); } catch (e) { /* clipboard refused */ }
    b.textContent = t('spike.copied');
    setTimeout(function () { b.textContent = t('spike.copy'); }, 1500);
  };

  // ---------- start ----------
  state.locale = load('locale') || I.defaultLocale;
  state.rates = load('rates') || {};
  var dr = load('defaultRate'); if (dr != null) state.defaultRate = dr;
  applyLocale();
  showLogin(null);

  // test hook used by the screenshot script
  window.__flexion = { signIn: signIn, selectTab: selectTab, doImport: doImport, state: state, expire: function () { state.lastActivity = 0; checkSession(); } };
})();
