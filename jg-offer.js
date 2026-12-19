/* WOLF — Jericho Gate gallery: «my list» (WhatsApp inquiry / PDF) and, in the agents portal, sending an offer to a client */
(function () {
  'use strict';
  var HEAD = '', FOOT = '';
  var LS = 'wolfJGClients_v1';
  /* ---------- helpers ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var usd = function (n) { return '$ ' + Math.round(n).toLocaleString('en-US'); };
  var num = function (t) { return esc(t).replace(/(\d[\d.,]*(?:\s*[–-]\s*[\d.,]+)?\s*%)/g, '<span class="ltr">$1</span>'); };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var dmy = function (t) { var d = new Date(t); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
  var dmyhm = function (t) { var d = new Date(t); return dmy(t) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  var digits = function (p) { var d = String(p || '').replace(/\D/g, ''); return d.indexOf('00') === 0 ? d.slice(2) : d; };
  function loadAll() { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) { return []; } }
  function load() { return loadAll().filter(function (r) { return !r.deleted && r.kind === 'jg' && r.props; }); }
  function saveAll(list) { try { localStorage.setItem(LS, JSON.stringify(list)); } catch (e) { alert('تعذّر الحفظ في هذا المتصفح: ' + e.message); } refreshBadge(); }
  function upsert(rec) {
    rec.updatedAt = Date.now();
    var l = loadAll(), i = l.findIndex(function (x) { return x.id === rec.id; }); if (i >= 0) l[i] = rec; else l.unshift(rec);
    saveAll(l); pushRemote(rec);
  }
  function remove(id) { var r = loadAll().find(function (x) { return x.id === id; }); if (r) { r.deleted = true; upsert(r); } }

  /* ---------- sync across devices (Firebase: sign-in + Firestore, per-user collection) ---------- */
  var FB_CFG = { apiKey: 'AIzaSyAkdcSawwGJqElS0jSIygBxwiRkCrI3N-U', authDomain: 'wolf-investment-group.firebaseapp.com', projectId: 'wolf-investment-group', storageBucket: 'wolf-investment-group.firebasestorage.app', messagingSenderId: '268014243382', appId: '1:268014243382:web:614850c1d96e213f325297' };
  var FS_DB = 'default';   /* the project's existing Firestore database (named "default") */
  var SYNC_KEY = 'wolfPlanSync_v1', sync = { app: null, col: null, unsub: null, user: null, state: 'off', err: '' };
  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('تعذّر تحميل ' + src.split('/').pop() + ' — تأكّدي من الاتصال بالإنترنت')); }; document.head.appendChild(s); }); }
  async function sdk() {
    if (window.firebase && firebase.auth) return;
    var b = 'https://www.gstatic.com/firebasejs/10.7.1/';
    if (!window.firebase) await loadScript(b + 'firebase-app-compat.js');
    if (!firebase.auth) await loadScript(b + 'firebase-auth-compat.js');
  }
  var clean = function (r) { return JSON.parse(JSON.stringify(r)); };
  function syncErr(e) {
    var c = (e && e.code) || '', t = (e && e.message) || String(e);
    if (/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(c)) t = 'الإيميل أو كلمة المرور غير صحيحة.';
    else if (/operation-not-allowed/.test(c)) t = 'تسجيل الدخول بالإيميل غير مفعّل بعد في Firebase (Authentication ← Sign-in method ← Email/Password).';
    else if (/permission-denied/.test(c)) t = 'Firebase رفض الوصول — ' + (e.srv ? 'رد الخادم: ' + e.srv : 'أضيفي قاعدة الحماية الخاصة بسجل الزبائن في Firestore Rules.') + (sync.user ? ' [uid: ' + sync.user.uid + ' · db: ' + FS_DB + ']' : '');
    else if (/network|unavailable/.test(c)) t = 'لا يوجد اتصال بالإنترنت — السجل محفوظ على هذا الجهاز وسيتزامن عند عودة الاتصال.';
    else if (/too-many-requests/.test(c)) t = 'محاولات كثيرة — انتظري قليلاً ثم أعيدي المحاولة.';
    else if (/api-key|referer|requests-from-referer/.test(c + t)) t = 'مفتاح Firebase لا يسمح بالفتح من ملف محلي (قيود Referrer على المفتاح).';
    sync.err = t; sync.state = 'error'; renderSync(); return t;
  }
  function merge(docs) {
    var map = {}; loadAll().forEach(function (r) { map[r.id] = r; });
    docs.forEach(function (r) { if (r && r.id && r.kind === 'jg' && (!map[r.id] || (r.updatedAt || 0) > (map[r.id].updatedAt || 0))) map[r.id] = r; });
    var l = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    try { localStorage.setItem(LS, JSON.stringify(l)); } catch (e) {}
  }
  /* writes go over the Firestore REST API (plain HTTPS) — some networks stall the SDK's write stream */
  function fsv(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(fsv) } };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'object') { var f = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined) f[k] = fsv(v[k]); }); return { mapValue: { fields: f } }; }
    return { stringValue: String(v) };
  }
  async function put(id, data) {
    if (!sync.user) throw new Error('غير مسجّل دخول للمزامنة');
    var tok = await sync.user.getIdToken();
    var url = fsBase() + '/' + encodeURIComponent(id);
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 30000);
    try {
      var r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok }, body: JSON.stringify({ fields: fsv(data).mapValue.fields }), signal: ctl.signal });
      if (!r.ok) { var j = {}; try { j = await r.json(); } catch (e) {} var e2 = new Error('رفض Firebase الحفظ (' + r.status + '): ' + ((j.error && j.error.message) || '')); e2.code = r.status === 403 ? 'permission-denied' : r.status === 404 ? 'notfound' : 'http'; e2.srv = (j.error && (r.status + ' ' + j.error.status + ' — ' + j.error.message)) || ''; throw e2; }
    } catch (e) { if (e.name === 'AbortError') { var e3 = new Error('Firebase لم يرد عند الحفظ — تحققي من الإنترنت.'); e3.code = 'timeout'; throw e3; } throw e; }
    finally { clearTimeout(t); }
  }
  function fsBase() { return 'https://firestore.googleapis.com/v1/projects/' + FB_CFG.projectId + '/databases/' + FS_DB + '/documents/planClients/' + encodeURIComponent(sync.user.uid) + '/plans'; }
  function fsj(v) {
    if (!v || 'nullValue' in v) return null;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return +v.integerValue;
    if ('doubleValue' in v) return v.doubleValue;
    if ('stringValue' in v) return v.stringValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsj);
    if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = fsj(f[k]); }); return o; }
    return null;
  }
  async function listAll() {
    if (!sync.db) {
      var tried = [];
      for (var c of ['(default)', 'default']) {
        FS_DB = c;
        try { var res = await listDb(); sync.db = c; return res; }
        catch (e) { tried.push(c + ' → ' + (e.srv || e.message)); if (e.code !== 'permission-denied' && e.code !== 'notfound') throw e; }
      }
      var probe = '';
      try {
        var base = 'https://firestore.googleapis.com/v1/projects/' + FB_CFG.projectId + '/databases/default/documents/';
        var p1 = await fetch(base + 'construction_progress?pageSize=1'); probe += ' | public-read ' + p1.status;
        var tk = await sync.user.getIdToken(true);
        var p2 = await fetch(base + 'leads?pageSize=1', { headers: { 'Authorization': 'Bearer ' + tk } }); probe += ' | auth-read ' + p2.status;
        var tp = JSON.parse(atob(tk.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); probe += ' | tok ' + tp.aud + ' ' + (tp.user_id || tp.sub);
      } catch (x) { probe += ' | probe-err ' + x.message; }
      var ee = new Error('رفض Firebase الوصول لكل قواعد البيانات'); ee.code = 'permission-denied'; ee.srv = tried.join(' | ') + probe; FS_DB = 'default'; throw ee;
    }
    return listDb();
  }
  async function listDb() {
    var tok = await sync.user.getIdToken(), out = [], pt = '';
    for (var i = 0; i < 20; i++) {
      var r = await fetch(fsBase() + '?pageSize=300' + (pt ? '&pageToken=' + encodeURIComponent(pt) : ''), { headers: { 'Authorization': 'Bearer ' + tok } });
      var j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok) { var e2 = new Error('رفض Firebase القراءة (' + r.status + '): ' + ((j.error && j.error.message) || '')); e2.code = r.status === 403 ? 'permission-denied' : r.status === 404 ? 'notfound' : 'http'; e2.srv = (j.error && (r.status + ' ' + j.error.status + ' — ' + j.error.message)) || ''; throw e2; }
      (j.documents || []).forEach(function (d) { var id = decodeURIComponent(d.name.split('/').pop()), data = fsj({ mapValue: { fields: d.fields || {} } }); out.push({ id: id, data: function () { return data; } }); });
      if (!j.nextPageToken) break; pt = j.nextPageToken;
    }
    return out;
  }
  async function pull() {
    if (!sync.user || sync.pulling) return; sync.pulling = 1;
    try { var a = []; (await listAll()).forEach(function (d) { if (d.id === RIO_DOC) rioFromRemote(d.data()); else a.push(d.data()); }); merge(a); renderList(); refreshBadge(); }
    catch (e) { if (e.code === 'permission-denied') syncErr(e); }
    finally { sync.pulling = 0; }
  }
  function pushRemote(rec) { if (sync.col) put(rec.id, clean(rec)).catch(syncErr); }
  function step(t) { sync.step = t; renderSync(); }
  function lim(p, msg) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { var e = new Error(msg); e.code = 'timeout'; no(e); }, 25000); })]); }
  async function syncStart(email, pass) {
    sync.state = 'busy'; sync.err = ''; step('تحميل مكتبة Firebase…');
    await lim(sdk(), 'تعذّر تحميل مكتبة Firebase — تأكدي من الإنترنت أو جربي متصفحاً آخر.');
    if (!sync.app) sync.app = firebase.apps.find(function (a) { return a.name === 'wolfPlans'; }) || firebase.initializeApp(FB_CFG, 'wolfPlans');
    var auth = sync.app.auth();
    step('تسجيل الدخول…');
    if (email) await lim(auth.signInWithEmailAndPassword(email, pass), 'تسجيل الدخول لم يكتمل — تحققي من الإنترنت وأعيدي المحاولة.');
    var user = auth.currentUser || await lim(new Promise(function (ok) { var u = auth.onAuthStateChanged(function (x) { u(); ok(x); }); }), 'تعذّر التحقق من الدخول.');
    if (!user) { sync.state = 'off'; localStorage.removeItem(SYNC_KEY); renderSync(); return; }
    sync.user = user; localStorage.setItem(SYNC_KEY, user.email || '1');
    sync.col = true;
    step('قراءة السجل من Firebase…');
    var snap = await lim(listAll(), 'Firebase لم يرد عند قراءة السجل — غالباً الشبكة أو إضافة في المتصفح تحجب الاتصال. جربي شبكة أخرى أو نافذة خفية.'), remote = {};
    snap.forEach(function (d) { if (d.id === RIO_DOC) rioFromRemote(d.data()); else remote[d.id] = d.data(); });
    if (!snapHasRio(snap) && rio() && !snapOff(snap)) rioPush();
    merge(Object.keys(remote).map(function (k) { return remote[k]; }));
    var up = loadAll().filter(function (r) { return !remote[r.id] || (r.updatedAt || 0) > (remote[r.id].updatedAt || 0); });
    if (up.length) { sync.upN = up.length; up.forEach(function (r) { put(r.id, clean(r)).then(function () { if (--sync.upN <= 0) { sync.upN = 0; renderSync(); } }).catch(syncErr); }); }
    if (sync.unsub) sync.unsub();
    var iv = setInterval(pull, 60000), fo = function () { if (!document.hidden) pull(); };
    document.addEventListener('visibilitychange', fo);
    sync.unsub = function () { clearInterval(iv); document.removeEventListener('visibilitychange', fo); };
    sync.state = 'on'; renderSync(); renderList(); refreshBadge(); renderRio();
  }
  async function syncStop() {
    if (sync.unsub) sync.unsub(); sync.unsub = null; sync.col = null; sync.user = null;
    try { if (sync.app) await sync.app.auth().signOut(); } catch (e) {}
    localStorage.removeItem(SYNC_KEY); sync.state = 'off'; renderSync(); renderRio(); if (typeof renderTray === 'function') renderTray();
  }
  function renderSync() {
    var box = document.getElementById('wpSync'); if (!box) return;
    if (sync.state === 'on') {
      box.innerHTML = '<span class="wp-sync-dot on"></span><span>متزامن بين أجهزتك — <b class="ltr">' + esc(sync.user && sync.user.email) + '</b>' + (sync.upN ? ' <small>· جاري رفع ' + sync.upN + ' سجل…</small>' : '') + '</span><button type="button" data-out>تسجيل خروج</button>';
      box.querySelector('[data-out]').onclick = function () { if (confirm('إيقاف المزامنة على هذا الجهاز؟ (السجل يبقى محفوظاً عليه)')) syncStop(); };
    } else if (sync.state === 'busy') {
      box.innerHTML = '<span class="wp-sync-dot busy"></span><span>جاري الاتصال والمزامنة… <small>' + (sync.step || '') + '</small></span>';
    } else {
      box.innerHTML = '<span class="wp-sync-dot"></span><span>المزامنة بين الأجهزة غير مفعّلة على هذا الجهاز</span><button type="button" data-in>تسجيل الدخول للمزامنة</button>' +
        (sync.err ? '<div class="wp-sync-err">' + esc(sync.err) + '</div>' : '') +
        '<form class="wp-sync-form" hidden><input type="email" placeholder="الإيميل" class="ltr" autocomplete="username" required><input type="password" placeholder="كلمة المرور" class="ltr" autocomplete="current-password" required><button type="submit">دخول</button></form>';
      var f = box.querySelector('form');
      box.querySelector('[data-in]').onclick = function () { f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus(); };
      f.onsubmit = function (e) { e.preventDefault(); var i = f.querySelectorAll('input'); syncStart(i[0].value.trim(), i[1].value).catch(syncErr); };
    }
  }
  function getRec(id) { return loadAll().find(function (x) { return x.id === id; }); }
  function scrub(t) {
    return String(t || '')
      .replace(/إدارة فندقية\s+[A-Za-z][A-Za-z&'’.\- ]*[A-Za-z]/g, 'إدارة فندقية عالمية')
      .replace(/[A-Za-z][A-Za-z&'’.\-]*(\s+[A-Za-z][A-Za-z&'’.\-]*)*/g, '')
      .replace(/\s+([،,.])/g, '$1').replace(/[،,]\s*[،,]/g, '،').replace(/\s{2,}/g, ' ').replace(/^[\s،,]+|[\s،,]+$/g, '');
  }

  var ICON = {
    shield: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z M9 12l2 2 4-4',
    hand: 'M11 17h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 19 M7 21l1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9 M2 16l6 6 M16 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    file: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z M14 2v4a2 2 0 0 0 2 2h4 M9 15l2 2 4-4',
    pin: 'M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0 M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    wallet: 'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1 M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4',
    chart: 'M3 3v16a2 2 0 0 0 2 2h16 M7 16l4-4 4 4 6-6',
    key: 'M2.6 18.4A2 2 0 0 0 2 19.8V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.2a2 2 0 0 0 1.4-.6l.8-.8a6.5 6.5 0 1 0-4-4z M16.5 7.5h.01',
    eye: 'M10.7 5.07A10.75 10.75 0 0 1 21.94 11.65a1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49 M14.08 14.16a3 3 0 0 1-4.24-4.24 M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14 M2 2l20 20',
    scale: 'M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z M2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z M7 21h10 M12 3v18 M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2',
    award: 'M15.48 12.89 17 22l-4.7-2.82a.6.6 0 0 0-.6 0L7 22l1.52-9.11 M12 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12'
  };
  var ico = function (k, s) { return '<svg viewBox="0 0 24 24" width="' + (s || 20) + '" height="' + (s || 20) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + ICON[k] + '"/></svg>'; };

  function newPage(root) {
    var pg = root.ownerDocument.createElement('div');
    var first = !root.querySelector('.wpp');
    pg.className = 'wpp' + (first ? '' : ' cont'); pg.setAttribute('dir', 'rtl');
    pg.innerHTML = (first ? '<img class="hd" src="' + HEAD + '" alt="">'
                          : '<div class="rh"><span class="ltr">WOLF INVESTMENT GROUP</span><span>عرض عقاري مبدئي — بوابة أريحا</span></div>') +
      '<div class="ct"></div><img class="ft" src="' + FOOT + '" alt=""><span class="pn"></span>';
    root.appendChild(pg);
    return pg.querySelector('.ct');
  }
  /* each block is one related unit: it never splits across pages; if it doesn't fit, it starts a new page */
  function paginate(root, list) {
    root.innerHTML = '';
    var ct = newPage(root);
    var over = function () { return ct.scrollHeight > ct.clientHeight + 1; };
    list.forEach(function (b) {
      if (b.pageBreakBefore && ct.children.length) ct = newPage(root);
      var w = root.ownerDocument.createElement('div');
      w.className = 'blk';
      w.innerHTML = b.html;
      ct.appendChild(w);
      if (over() && ct.children.length > 1) { ct.removeChild(w); ct = newPage(root); ct.appendChild(w); }
    });
    var pages = root.querySelectorAll('.wpp');
    [].forEach.call(pages, function (pg, i) { pg.querySelector('.pn').textContent = (i + 1) + ' / ' + pages.length; pg.classList.toggle('overflow', pg.querySelector('.ct').scrollHeight > pg.querySelector('.ct').clientHeight + 1); });
  }

  /* the PDF pages are laid out and captured inside a small, isolated frame — never the whole (heavy) internal file */
  var frameP = null;
  function frame() {
    if (frameP) return frameP;
    frameP = new Promise(function (ok) {
      var f = document.createElement('iframe');
      f.id = 'wpFrame'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
      f.style.cssText = 'position:fixed;left:-40000px;top:0;width:820px;height:1200px;border:0;pointer-events:none';
      document.body.appendChild(f);
      var d = f.contentDocument, css = (document.getElementById('wpStyle') || {}).textContent || '';
      d.open();
      d.write('<!doctype html><html lang="ar" dir="ltr"><head><meta charset="utf-8"><style>' + css + '#wpRoot{position:static!important;left:auto!important;z-index:auto!important}</style></head><body style="margin:0;background:#fff"><div id="wpRoot"></div></body></html>');
      d.close();
      var go = function () { ok(f); };
      if (d.readyState === 'complete') setTimeout(go, 30); else f.addEventListener('load', go); setTimeout(go, 1500);
    });
    return frameP;
  }
  function root() { var f = document.getElementById('wpFrame'); return f.contentDocument.getElementById('wpRoot'); }
  async function fontsReady(doc) {
    try { await Promise.all(['400', '600', '700', '800'].map(function (w) { return doc.fonts.load(w + ' 14px WolfKufi', 'خطة'); })); await doc.fonts.ready; } catch (e) {}
  }
  var progress = function () {};
  /* exact capture: the page is drawn by the browser's own layout engine (SVG foreignObject),
     so text sits exactly where Chrome puts it on screen — no re-implemented text placement */
  async function snapPage(pg, doc) {
    var css = (document.getElementById('wpStyle') || {}).textContent || '';
    var wrap = doc.createElement('div');
    wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    wrap.style.cssText = 'width:794px;height:1123px;margin:0;background:#fff';
    var st = doc.createElement('style'); st.textContent = css + '.wpp{margin:0!important}';
    wrap.appendChild(st); wrap.appendChild(pg.cloneNode(true));
    var xhtml = new XMLSerializer().serializeToString(wrap);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="794" height="1123"><foreignObject x="0" y="0" width="794" height="1123">' + xhtml + '</foreignObject></svg>';
    var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    try {
      var img = new Image();
      await new Promise(function (ok, no) { img.onload = ok; img.onerror = function () { no(new Error('svg load')); }; img.src = url; });
      if (img.decode) { try { await img.decode(); } catch (e) {} }
      await new Promise(function (r) { setTimeout(r, 60); });
      var c = document.createElement('canvas'); c.width = 794 * 2; c.height = 1123 * 2;
      var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, 794, 1123);
      c.toDataURL('image/jpeg', 0.1);   /* throws if the browser marked the canvas tainted -> fallback */
      return c;
    } finally { url = null; }
  }
  async function buildPdf(rec) {
    var f = await frame(), d = f.contentDocument;
    await fontsReady(d);
    var r = d.getElementById('wpRoot');
    paginate(r, blocks(rec));
    var imgs = r.querySelectorAll('img');
    await Promise.all([].map.call(imgs, function (im) { return im.decode ? im.decode().catch(function () {}) : Promise.resolve(); }));
    var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    var pages = r.querySelectorAll('.wpp');
    for (var i = 0; i < pages.length; i++) {
      progress('جاري تجهيز الصفحة ' + (i + 1) + ' من ' + pages.length + '…');
      var c;
      try { c = await snapPage(pages[i], d); window.wpMode = 'svg'; }
      catch (e) { window.wpMode = 'h2c:' + (e && e.message); c = await window.html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: false, allowTaint: false, imageTimeout: 8000, windowWidth: 820, windowHeight: 1200 }); }
      if (i) pdf.addPage();
      pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    progress('');
    pdf.setProperties({ title: 'عرض عقاري بوابة أريحا — ' + rec.name, author: 'WOLF INVESTMENT GROUP' });
    if (!window.wpKeep) r.innerHTML = '';
    return pdf.output('blob');
  }
  var fileName = function (rec) { var n = String(rec.name || '').trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, ''); return 'WOLF-Investment-Plan-' + (n || String(rec.no || '').replace(/[^A-Za-z0-9-]/g, '')) + '.pdf'; };
  function download(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  /* ---------- UI ---------- */
  var cur = { opts: [] };
  function modal(id, inner) {
    var m = document.getElementById(id);
    if (!m) {
      m = document.createElement('div'); m.id = id; m.className = 'wp-modal';
      m.addEventListener('click', function (e) { if (e.target === m) m.classList.remove('on'); });
      document.body.appendChild(m);
    }
    m.innerHTML = '<div class="wp-box">' + inner + '</div>';
    m.classList.add('on');
    [].forEach.call(m.querySelectorAll('[data-close]'), function (b) { b.onclick = function () { m.classList.remove('on'); }; });
    return m;
  }
  function msg(m, t, err) { var el = m.querySelector('.wp-msg'); if (el) { el.textContent = t || ''; el.classList.toggle('err', !!err); } }


  function printBlob(blob) {
    var u = URL.createObjectURL(blob), old = document.getElementById('wpPrintFrame');
    if (old) old.remove();
    var f = document.createElement('iframe'); f.id = 'wpPrintFrame';
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
    f.onload = function () { setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(u, '_blank'); } }, 300); };
    f.src = u; document.body.appendChild(f);
  }
  async function planAction(m, act) {
    var rec = collect(m); if (!rec) return;
    if ((act === 'now' || act === 'later') && rio()) {
      msg(m, 'جاري تجهيز ملف PDF…'); progress = function (t) { if (t) msg(m, t); };
      try {
        var bl = await buildPdf(rec);
        msg(m, act === 'now' ? 'جاري الإرسال عبر Respond.io…' : 'جاري الجدولة…');
        var at = act === 'later' ? rec.createdAt + 24 * 3600 * 1000 : 0;
        var res = await rioSend(rec, bl, at);
        if (act === 'later') { rec.status = 'scheduled'; rec.dueAt = at; rec.viaRio = true; } else { rec.status = 'sent'; rec.sentAt = Date.now(); rec.viaRio = true; }
        upsert(rec); rfPush(rec, m); renderList();
        msg(m, act === 'later' ? 'تمت الجدولة ✓ — سيُرسل العرض تلقائياً من رقم الشركة يوم ' + dmyhm(at) + ' (حتى لو كان جهازك مغلقاً).' : 'تم الإرسال ✓ — وصل العرض لـ ' + rec.name + ' من رقم الشركة عبر Respond.io' + (res.via === 'template' ? ' (بقالب واتساب المعتمد).' : '.'));
      } catch (e) { msg(m, 'تعذّر الإرسال عبر Respond.io: ' + e.message + ' — يمكنك الإرسال يدوياً من «تحميل PDF».', true); }
      return;
    }
    if (act === 'later') {
      rec.status = 'scheduled'; rec.dueAt = rec.createdAt + 24 * 3600 * 1000;
      upsert(rec);
      msg(m, '');
      var rd = $('.wp-ready', m);
      rd.innerHTML = '<p>تم حفظ عرض <b>' + esc(rec.name) + '</b> وجدولتها للإرسال يوم <b class="ltr">' + dmyhm(rec.dueAt) + '</b>.<br>عند حلول الموعد يظهر لك تنبيه في هذا الملف مع زر الإرسال. ولضمان التذكير حتى لو كان الملف مغلقاً أضف التذكير لتقويمك:</p>' +
        '<div class="wp-row"><button class="wp-btn" data-ics>إضافة تذكير للتقويم</button><button class="wp-btn" data-list>فتح سجل الزبائن</button></div>';
      rd.classList.add('on');
      $('[data-ics]', rd).onclick = function () { ics(rec); };
      $('[data-list]', rd).onclick = function () { m.classList.remove('on'); openList(); };
      return;
    }
    var w = act === 'preview' ? window.open('', '_blank') : null;
    msg(m, 'جاري تجهيز ملف PDF…');
    progress = function (t) { if (t) msg(m, t); };
    try {
      var blob = await buildPdf(rec);
      if (act === 'preview') { var u = URL.createObjectURL(blob); if (w) w.location.href = u; else window.open(u, '_blank'); msg(m, 'تم فتح المعاينة في نافذة جديدة.'); return; }
      upsert(rec); rfPush(rec, m);
      if (act === 'download') { download(blob, fileName(rec)); msg(m, 'تم تحميل الملف وحفظ الزبون في السجل.'); return; }
      if (act === 'print') { printBlob(blob); msg(m, 'تم فتح نافذة الطباعة وحفظ الزبون في السجل.'); return; }
      msg(m, '');
      readyPanel($('.wp-ready', m), rec, blob);
    } catch (e) { if (w) w.close(); msg(m, 'تعذّر إنشاء الملف: ' + e.message, true); }
  }

  /* final step: share / download the file and open the client's WhatsApp chat (each a fresh click) */
  function readyPanel(rd, rec, blob) {
    var file = null;
    try { file = new File([blob], fileName(rec), { type: 'application/pdf' }); } catch (e) {}
    var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    var canShare = file && navigator.canShare && navigator.canShare({ files: [file] });
    var txt = encodeURIComponent(waText(rec)), ph = rec.phone;
    var links = {
      app: 'whatsapp://send?phone=' + ph + '&text=' + txt,
      web: 'https://web.whatsapp.com/send?phone=' + ph + '&text=' + txt,
      wa: 'https://wa.me/' + ph + '?text=' + txt
    };
    rd.innerHTML = '<p><b>الملف جاهز ✓</b> — العرض لـ <b>' + esc(rec.name) + '</b> على الرقم <span class="ltr">+' + esc(ph) + '</span><br>' +
      (mobile ? 'اضغطي «مشاركة الملف» واختاري واتساب ثم محادثة الزبون.'
              : 'الزرّين الذهبيين بيحمّلوا الملف وبيفتحوا محادثة الزبون مع الرسالة. <b>واتساب ما بيسمح بإرفاق الملف تلقائياً</b>: اسحبي الملف <b class="ltr">' + esc(fileName(rec)) + '</b> من شريط التنزيلات بكروم وأفلتيه داخل المحادثة، أو اضغطي 📎 ← مستند واختاريه من التنزيلات.') + '</p>' +
      '<div class="wp-row">' +
      (mobile ? (canShare ? '<button class="wp-btn gold" data-share>مشاركة الملف</button>' : '') + '<button class="wp-btn" data-go="wa">فتح محادثة الزبون</button>'
              : '<button class="wp-btn gold" data-go="app">تطبيق واتساب على الكمبيوتر</button><button class="wp-btn gold" data-go="web">واتساب ويب</button>' +
                (canShare ? '<button class="wp-btn" data-share>مشاركة الملف مع الرسالة (اختاري واتساب)</button>' : '')) +
      '</div><div class="wp-row" style="margin-top:8px"><button class="wp-btn" data-dl>تحميل الملف فقط</button><button class="wp-btn" data-copy>نسخ نص الرسالة</button></div>';
    rd.classList.add('on');
    setTimeout(function () { rd.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50);
    if (canShare) $('[data-share]', rd).onclick = function () {
      navigator.share({ files: [file], title: 'عرض عقاري — بوابة أريحا', text: waText(rec) }).then(function () { markSent(rec.id); }).catch(function () {});
    };
    [].forEach.call(rd.querySelectorAll('[data-go]'), function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-go');
        if (k !== 'wa' || !canShare) download(blob, fileName(rec));
        if (k === 'app') { var a = document.createElement('a'); a.href = links.app; document.body.appendChild(a); a.click(); a.remove(); }
        else window.open(links[k], '_blank');
        markSent(rec.id);
      };
    });
    $('[data-dl]', rd).onclick = function () { download(blob, fileName(rec)); };
    $('[data-copy]', rd).onclick = function () {
      var t = waText(rec), btn = this;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { btn.textContent = 'تم النسخ ✓'; }, function () { prompt('انسخي النص:', t); });
    };
  }

  /* ---------- Respond.io via the free WOLF worker (Cloudflare) ---------- */
  var RIO_KEY = 'wolfRespond_v1', RIO_DOC = '__respond', RIO_URL = 'https://wolf-plans.wolfgate2021.workers.dev';
  function snapOff(snap) { var o = false; snap.forEach(function (d) { if (d.id === RIO_DOC && d.data() && d.data().off) o = true; }); return o; }
  function snapHasRio(snap) { var h = false; snap.forEach(function (d) { if (d.id === RIO_DOC && d.data() && d.data().url) h = true; }); return h; }
  function rioFromRemote(d) {
    var cur = rioRaw(), lat = (cur && cur.at) || 0, rat = (d && d.updatedAt) || 0;
    if (!d) return;
    if (rat < lat) { rioPush(); return; }
    if (d.url && d.key) { if (!cur || cur.url !== d.url || cur.key !== d.key) { localStorage.setItem(RIO_KEY, JSON.stringify({ url: d.url, key: d.key, at: rat })); renderRio(); } }
    else if (d.off && cur) { localStorage.removeItem(RIO_KEY); renderRio(); }
  }
  function rioRaw() { try { return JSON.parse(localStorage.getItem(RIO_KEY) || 'null'); } catch (e) { return null; } }
  function rioPush() { var c = rio(), t = (c && c.at) || Date.now(); if (sync.col) put(RIO_DOC, c ? { url: c.url, key: c.key, updatedAt: t } : { off: true, updatedAt: Date.now() }).catch(syncErr); }
  function rio() { try { var c = JSON.parse(localStorage.getItem(RIO_KEY) || 'null'); return c && c.url && c.key ? c : null; } catch (e) { return null; } }
  function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = no; r.readAsDataURL(blob); }); }
  async function rioCall(path, body) {
    var c = rio(); if (!c) throw new Error('Respond.io غير مربوط');
    var r = await fetch(c.url.replace(/\/+$/, '') + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Wolf-Key': c.key }, body: body ? JSON.stringify(body) : undefined });
    var j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j.ok) throw new Error(j.error || ('خطأ ' + r.status));
    return j;
  }
  function rfPush(rec, m) {
    if (!rio() || !window.WolfRF) return;
    var f = WolfRF.payload(rec.rf); if (!f.length) return;
    rioCall('/contact', { phone: rec.phone, name: rec.name, fields: f }).then(function () { var el = m && m.querySelector('.wp-msg'); if (el) el.textContent = (el.textContent ? el.textContent + ' · ' : '') + 'تعبّت حقول الزبون بـ Respond.io ✓'; }, function (e) { if (m) msg(m, 'تعذّر تعبئة حقول Respond.io: ' + e.message, true); });
  }
  async function rioSend(rec, blob, at) {
    return rioCall('/send', { id: rec.id, phone: rec.phone, name: rec.name, text: waText(rec), fileName: fileName(rec), pdf: await b64(blob), at: at || 0, fields: window.WolfRF ? WolfRF.payload(rec.rf) : [] });
  }
  function renderRio() {
    var box = document.getElementById('wpRio'); if (!box) return;
    var c = rio();
    box.innerHTML = c
      ? '<span class="wp-sync-dot on"></span><span>الإرسال عبر <b>Respond.io</b> مفعّل — من رقم الشركة مباشرة' + (sync.col ? ' · <small>متزامن على كل الأجهزة</small>' : '') + '</span><button type="button" data-t>اختبار</button><button type="button" data-x>إلغاء الربط</button><div class="wp-sync-err" data-m></div>'
      : '<span class="wp-sync-dot"></span><span>الإرسال عبر Respond.io غير مربوط — يتم الإرسال يدوياً عبر واتساب' + (sync.col ? '' : '<br><small>سجّلي الدخول للمزامنة بالأعلى ليُربط تلقائياً إن كان مربوطاً على جهاز آخر</small>') + '</span><button type="button" data-in>ربط Respond.io</button>' +
        '<form class="wp-sync-form" hidden><input placeholder="رابط الوسيط https://….workers.dev" class="ltr" required value="' + RIO_URL + '"><input type="password" placeholder="كلمة السر (PASSCODE)" class="ltr" required><button type="submit">حفظ</button></form><div class="wp-sync-err" data-m></div>';
    var m = box.querySelector('[data-m]');
    if (c) {
      box.querySelector('[data-t]').onclick = function () { m.style.color = '#cfc8bc'; m.textContent = 'جاري الاختبار…'; rioCall('/ping').then(function (j) { m.style.color = '#9fd8ad'; m.textContent = 'الاتصال ناجح ✓' + (j.template ? ' — قالب واتساب معتمد مضبوط' : ' — لا يوجد قالب: الإرسال يعمل فقط لمن راسلكم آخر 24 ساعة'); }, function (e) { m.style.color = ''; m.textContent = e.message; }); };
      box.querySelector('[data-x]').onclick = function () { if (confirm(sync.col ? 'إلغاء ربط Respond.io على كل الأجهزة؟' : 'إلغاء ربط Respond.io على هذا الجهاز؟')) { localStorage.removeItem(RIO_KEY); if (sync.col) put(RIO_DOC, { off: true, updatedAt: Date.now() }).catch(syncErr); renderRio(); } };
    } else {
      var f = box.querySelector('form');
      box.querySelector('[data-in]').onclick = function () { f.hidden = !f.hidden; };
      f.onsubmit = function (e) {
        e.preventDefault(); var i = f.querySelectorAll('input');
        localStorage.setItem(RIO_KEY, JSON.stringify({ url: i[0].value.trim(), key: i[1].value, at: Date.now() }));
        m.textContent = 'جاري التحقق…';
        rioCall('/ping').then(function () { rioPush(); renderRio(); }, function (er) { localStorage.removeItem(RIO_KEY); m.textContent = 'تعذّر الاتصال: ' + er.message; });
      };
    }
  }

  function markSent(id) { var r = getRec(id); if (!r) return; r.status = 'sent'; r.sentAt = Date.now(); upsert(r); renderList(); }

  function ics(rec) {
    var f = function (t) { return new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'); };
    var body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WOLF//Plans//AR', 'BEGIN:VEVENT', 'UID:' + rec.id + '@wolf', 'DTSTAMP:' + f(Date.now()),
      'DTSTART:' + f(rec.dueAt), 'DTEND:' + f(rec.dueAt + 15 * 60000),
      'SUMMARY:إرسال عرض بوابة أريحا — ' + rec.name,
      'DESCRIPTION:أرسل العرض للزبون ' + rec.name + ' على واتساب +' + rec.phone + ' — افتح ملف عروض بوابة أريحا > سجل الزبائن والعروض.',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:إرسال عرض ' + rec.name, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    download(new Blob([body], { type: 'text/calendar' }), 'تذكير-' + rec.name + '.ics');
  }

  function status(r) {
    if (r.status === 'sent') return ['sent', 'أُرسلت ' + dmyhm(r.sentAt) + (r.viaRio ? ' · Respond.io' : '')];
    if (r.status === 'scheduled' && r.viaRio) return r.dueAt <= Date.now() ? ['sent', 'أُرسلت تلقائياً · Respond.io'] : ['sched', 'مجدولة تلقائياً ' + dmyhm(r.dueAt)];
    if (r.status === 'scheduled') return r.dueAt <= Date.now() ? ['due', 'حان موعد الإرسال'] : ['sched', 'مجدولة ' + dmyhm(r.dueAt)];
    return ['draft', 'محفوظة'];
  }
  function openList() {
    if (sync.col) pull();
    modal('wpListModal', '<div class="wp-hd"><div><h3>سجل الزبائن والعروض</h3><small>محفوظ على هذا الجهاز، ويتزامن مع أجهزتك الأخرى عند تسجيل الدخول</small></div><button class="wp-x" data-close>×</button></div>' +
      '<div class="wp-bd"><div class="wp-sync" id="wpSync"></div><div class="wp-sync" id="wpRio"></div><div class="wp-list" id="wpList"></div><div class="wp-ready" id="wpListReady"></div>' +
      '<div class="wp-tools"><button data-exp>تصدير نسخة احتياطية</button><button data-imp>استيراد نسخة</button><input type="file" accept=".json" hidden></div></div>');
    renderList(); renderSync(); renderRio();
    var m = $('#wpListModal');
    $('[data-exp]', m).onclick = function () { download(new Blob([JSON.stringify(load(), null, 1)], { type: 'application/json' }), 'WOLF-سجل-الزبائن-' + dmy(Date.now()).replace(/\//g, '-') + '.json'); };
    var inp = $('input[type=file]', m);
    $('[data-imp]', m).onclick = function () { inp.click(); };
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      f.text().then(function (t) {
        var add = JSON.parse(t), l = loadAll(), ids = new Set(l.map(function (x) { return x.id; }));
        add.forEach(function (x) { if (x && x.id && !ids.has(x.id)) l.push(x); });
        l.sort(function (a, b) { return b.createdAt - a.createdAt; }); saveAll(l); add.forEach(function (x) { if (x && x.id && !ids.has(x.id)) pushRemote(x); }); renderList();
      }).catch(function (e) { alert('ملف غير صالح: ' + e.message); });
    };
  }
  function renderList() {
    var box = $('#wpList'); if (!box) return;
    var l = load();
    if (!l.length) { box.innerHTML = '<div class="wp-empty">لا يوجد زبائن بعد — اختر العقارات وأعدّ أول عرض.</div>'; return; }
    box.innerHTML = l.map(function (r) {
      var s = status(r);
      return '<div class="wp-item' + (s[0] === 'due' ? ' due' : '') + '"><div class="wp-item-top"><b>' + esc(r.name) + '</b><span class="ph">+' + esc(r.phone) + '</span><span class="wp-st ' + s[0] + '">' + s[1] + '</span></div>' +
        '<small>' + r.props.length + ' عقارات · ' + esc(r.props.map(function (p) { return p.id; }).join('، ')) + ' · أُعدّ ' + dmy(r.createdAt) + ' · ' + esc(r.no) + '</small>' +
        '<div class="wp-item-act"><button data-a="send" data-id="' + r.id + '">' + (r.status === 'sent' ? 'إعادة الإرسال' : 'إرسال الآن') + '</button>' +
        '<button data-a="pdf" data-id="' + r.id + '">تحميل PDF</button>' +
        (r.status !== 'sent' ? '<button data-a="later" data-id="' + r.id + '">جدولة بعد 24 ساعة</button>' : '') +
        (r.status === 'scheduled' ? '<button data-a="ics" data-id="' + r.id + '">تذكير للتقويم</button>' : '') +
        '<button class="del" data-a="del" data-id="' + r.id + '">حذف</button></div></div>';
    }).join('');
    [].forEach.call(box.querySelectorAll('[data-a]'), function (b) { b.onclick = function () { listAction(b.getAttribute('data-a'), b.getAttribute('data-id'), b); }; });
  }
  async function listAction(a, id, btn) {
    var r = getRec(id); if (!r) return;
    if (a === 'del') { if (confirm('حذف ' + r.name + ' من السجل؟')) { remove(id); renderList(); } return; }
    if (a === 'ics') { ics(r); return; }
    if (a === 'later' && !rio()) { r.status = 'scheduled'; r.dueAt = Date.now() + 24 * 3600 * 1000; upsert(r); renderList(); return; }
    if ((a === 'send' || a === 'later') && rio()) {
      var o2 = btn.textContent; btn.textContent = 'جاري الإرسال…'; btn.disabled = true;
      try {
        var at2 = a === 'later' ? Date.now() + 24 * 3600 * 1000 : 0;
        await rioSend(r, await buildPdf(r), at2);
        if (at2) { r.status = 'scheduled'; r.dueAt = at2; } else { r.status = 'sent'; r.sentAt = Date.now(); }
        r.viaRio = true; upsert(r); renderList();
      } catch (e) { alert('تعذّر الإرسال عبر Respond.io: ' + e.message); btn.textContent = o2; btn.disabled = false; }
      return;
    }
    var old = btn.textContent; btn.textContent = 'جاري التجهيز…'; btn.disabled = true;
    try {
      var blob = await buildPdf(r);
      if (a === 'pdf') download(blob, fileName(r));
      else { var rd = $('#wpListReady'); readyPanel(rd, r, blob); rd.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    } catch (e) { alert('تعذّر إنشاء الملف: ' + e.message); }
    btn.textContent = old; btn.disabled = false;
  }

  /* due reminders while the file is open */
  var toasted = {};
  function refreshBadge() {
    var b = $('#wpBadge'); if (!b) return;
    var l = load(), due = l.filter(function (r) { return r.status === 'scheduled' && !r.viaRio && r.dueAt <= Date.now(); });
    b.textContent = due.length || l.length; b.classList.toggle('due', !!due.length); b.style.display = l.length ? '' : 'none';
    var t = $('#wpToast'), fresh = due.filter(function (r) { return !toasted[r.id]; });
    if (fresh.length && t) {
      fresh.forEach(function (r) { toasted[r.id] = 1; });
      t.innerHTML = '<b>حان موعد إرسال عرض بوابة أريحا</b><p>' + due.map(function (r) { return esc(r.name); }).join('، ') + ' — مجدولة منذ 24 ساعة.</p><div class="wp-row"><button class="wp-btn gold" data-o>فتح السجل والإرسال</button><button class="wp-btn" data-c>لاحقاً</button></div>';
      t.classList.add('on');
      $('[data-o]', t).onclick = function () { t.classList.remove('on'); openList(); };
      $('[data-c]', t).onclick = function () { t.classList.remove('on'); };
    }
  }
  var CAT = { ready: 'فلل وشاليهات جاهزة', shell: 'فلل وشاليهات عظم', land: 'أراضي', mall: 'المول التجاري' };
  function sqm(v) { v = String(v || '').replace(/m²|م²/g, '').trim(); return v ? v + ' م²' : ''; }
  function buildItems() {
    var D = siteData(), P = D.priceMap || {}, PP = D.payPlan || {}, out = [];
    var plan = function (k) { var p = PP[k]; return p ? { down: p[0], pct: p[1], months: p[2], monthly: p[3] } : null; };
    (D.ready || []).forEach(function (p) {
      var id = String(p.id).replace(/^#/, ''), resort = p.kind === 'resort';
      var t = p.stage === 'finishing' ? 'فيلا في المراحل النهائية للتشطيب' : resort ? 'منتجع شاليهات' : p.kind === 'chalet' ? 'شاليه فاخر' : 'فيلا مستقلة';
      var specs = [['مساحة الأرض', sqm(p.land)], ['مساحة البناء', sqm(p.build)], ['الطوابق', p.floors], ['غرف النوم', p.rooms], ['غرف ماستر', p.master], ['بركة السباحة', p.pool ? '<span class="ltr">' + esc(p.pool) + '</span> م' : '']];
      out.push({ key: 'r:' + id, cat: 'ready', id: id, title: t, sub: p.type === 'back' ? 'باك تو باك' : p.type === 'standalone' ? 'مستقل' : '',
        price: P[p.id] || P[id] || 0, pay: p.pay, plan: plan(p.id) || plan(id), info: (p.paymentInfo && (p.paymentInfo.ar || (typeof p.paymentInfo === 'string' ? p.paymentInfo : ''))) || '', discount: p.discount || '',
        specs: specs.filter(function (s) { return s[1]; }), desc: (p.desc && p.desc.ar) || '', images: (p.images || []).map(abs), sold: !!p.sold || p.pay === 'sold', ready: true });
    });
    (D.shell || []).forEach(function (p) {
      var id = String(p.id);
      out.push({ key: 's:' + id, cat: 'shell', id: id, title: p.kind === 'chalet' ? 'شاليه عظم' : 'فيلا عظم', sub: '',
        price: P[id] || 0, pay: p.pay, plan: plan(id),
        specs: [['مساحة الأرض', sqm(p.land)], ['مساحة البناء', sqm(p.build)], ['غرف النوم', +p.rooms ? p.rooms : ''], ['غرف ماستر', p.master], ['بركة السباحة', p.pool ? '<span class="ltr">' + esc(p.pool) + '</span> م' : '']].filter(function (s) { return s[1]; }),
        desc: (p.desc && p.desc.ar) || '', images: (p.images && p.images.length ? p.images : p.img ? [p.img] : []).map(abs), sold: p.pay === 'sold' || !!p.sold });
    });
    (D.lands || []).forEach(function (l) {
      var id = String(l.id), pr = P[id] || 0, cls = l.class === 'commercial' ? 'تجاري' : l.class === 'residential' ? 'سكني' : 'سياحي';
      var pct = id === 'GH-1' ? 50 : 30, pl = null;
      if (l.pay !== 'cash' && pr && l.months) { var dn = Math.round(pr * pct / 100); pl = { down: dn, pct: pct, months: l.months, monthly: Math.round((pr - dn) / l.months) }; }
      out.push({ key: 'l:' + id, cat: 'land', id: id, title: (l.type === 'plot' ? 'قطعة أرض' : 'جزء من قطعة') + ' — ' + cls, sub: '',
        price: pr, pay: l.pay, plan: pl, specs: [['المساحة', sqm(l.area)], ['التصنيف', cls], ['الحالة', 'جاهزة للبناء'], ['الملكية', 'طابو']],
        desc: '', images: [abs('img/ext/Xvz61xgH-IMG-20260706-WA0034.jpg')], sold: !!l.sold });
    });
    ((D.mall || {}).units || []).forEach(function (u) {
      out.push({ key: 'm:' + u.id, cat: 'mall', id: 'M-' + u.id, title: 'محل تجاري رقم ' + u.id + ' — المول التجاري', sub: '',
        price: u.price, pay: 'installment', plan: { down: u.down, pct: Math.round(u.down / u.price * 100), months: 36, monthly: u.monthly },
        specs: [['المساحة الإجمالية', u.total + ' م²'], ['عدد الأبواب', u.doors === 1 ? 'باب واحد' : 'بابين'], ['سعر المتر', u.ppm ? ils(u.ppm) : ''], ['التسليم', 'استلام فوري']].filter(function (s) { return s[1]; }),
        desc: 'وحدة تجارية بمواصفات استثمارية عالية في المول التجاري بمشروع بوابة أريحا، ضمن الطابق الأرضي (التسوية).', images: ((D.mall || {}).images || []).map(abs), sold: !!u.sold });
    });
    return out;
  }
  var ITEMS = [];

  /* ---------- description → readable blocks ---------- */
  function descHtml(t) {
    if (!t) return '';
    var parts = String(t).split(/<br\s*\/?>\s*<br\s*\/?>/i), lead = '', secs = [];
    parts.forEach(function (p, i) {
      var m = p.match(/^\s*<strong>([\s\S]*?)<\/strong>\s*<br\s*\/?>([\s\S]*)$/i);
      var plain = function (x) { return esc(String(x).replace(/<[^>]+>/g, '').trim()); };
      if (m) secs.push({ h: plain(m[1]), li: m[2].split(/<br\s*\/?>/i).map(plain).filter(Boolean) });
      else if (!i) lead = plain(p.replace(/<br\s*\/?>/gi, ' '));
      else secs.push({ h: '', li: p.split(/<br\s*\/?>/i).map(plain).filter(Boolean) });
    });
    return (lead ? '<p class="jg-lead">' + lead + '</p>' : '') +
      (secs.length ? '<div class="jg-secs">' + secs.map(function (s) { return '<div class="jg-sc">' + (s.h ? '<h5>' + s.h + '</h5>' : '') + '<ul>' + s.li.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul></div>'; }).join('') + '</div>' : '');
  }

  /* ---------- PDF content ---------- */
  function payStats(p) {
    var st = function (l, v, s, c) { return '<div class="st' + (c ? ' ' + c : '') + '"><span>' + l + '</span><b>' + v + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div>'; };
    var price = p.price ? '<span class="ltr">' + ils(p.price) + '</span>' : 'عند الطلب';
    if (p.pay === 'cash' || !p.plan) return st('السعر', price, p.pay === 'cash' ? 'كاش نقدي' : '', 'price') +
      st('طريقة الدفع', p.pay === 'cash' ? 'كاش نقدي' : 'تقسيط', p.pay === 'cash' ? 'دفعة واحدة' : 'حسب الاتفاق') +
      (p.discount ? st('أقل من قيمة السوق', '<span class="ltr">' + esc(p.discount) + ' ₪</span>') : st('الملكية', 'طابو')) + st('التسليم', p.ready ? 'جاهز — فوري' : p.cat === 'land' ? 'جاهزة للبناء' : p.cat === 'mall' ? 'استلام فوري' : 'حسب العقد');
    return st('السعر', price, 'تقسيط ميسّر', 'price') +
      st('الدفعة الأولى', '<span class="ltr">' + ils(p.plan.down) + '</span>', p.plan.pct ? p.plan.pct + '% من السعر' : '') +
      st('القسط الشهري', '<span class="ltr">' + ils(p.plan.monthly) + '</span>', 'لمدة ' + p.plan.months + ' شهراً') +
      st('مدة التقسيط', p.plan.months + ' شهراً', 'مباشرة مع المالك');
  }
  function photos(p) {
    var im = p.images.slice(0, 7);
    if (!im.length) return '';
    var big = '<div class="jg-big"><img src="' + im[0] + '" alt=""></div>';
    var rest = im.slice(1);
    return '<div class="jg-ph">' + big + (rest.length ? '<div class="jg-grid g' + Math.min(rest.length, 3) + '">' + rest.map(function (u) { return '<div><img src="' + u + '" alt=""></div>'; }).join('') + '</div>' : '') + '</div>';
  }
  function blocks(rec) {
    var B = [];
    var sec = function (n, t, sm) { return '<h2 class="sec"><i>' + n + '</i>' + t + (sm ? '<small>' + sm + '</small>' : '') + '</h2>'; };
    B.push({ group: 'cover', html:
      '<div class="cover"><div><span class="kick">WOLF INVESTMENT GROUP · JERICHO GATE OFFER</span>' +
      '<h1>' + (rec.name ? 'عرض عقاري مبدئي <small class="jg-h1s">من خلال الاتصال الهاتفي</small>' : 'عرض عقاري') + '</h1><p class="sub">' + (rec.name ? 'عقارات مختارة لك في مشروع بوابة أريحا السياحي' : 'عقارات مختارة في مشروع بوابة أريحا السياحي') + '</p></div>' +
      (!rec.name ? '<div class="meta"><span class="mr"><span>التاريخ</span><b class="ltr">' + dmy(rec.createdAt) + '</b></span><span class="mr"><span>عدد العقارات</span><b>' + rec.props.length + '</b></span><span class="mr"><span>للاستفسار</span><b class="ltr">+972 54 422 8985</b></span></div></div>' :
      '<div class="meta"><span class="ml">مُعدّ لـ</span><span class="nm">' + esc(rec.title || '') + ' ' + esc(rec.name) + '</span>' +
      (rec.residence ? '<span class="mr"><span>مكان السكن</span><b>' + esc(rec.residence) + '</b></span>' : '') +
      '<span class="mr"><span>الهاتف</span><b class="ltr">+' + esc(rec.phone) + '</b></span>' +
      (rec.email ? '<span class="mr"><span>البريد</span><b class="ltr">' + esc(rec.email) + '</b></span>' : '') +
      '<span class="mr"><span>التاريخ</span><b class="ltr">' + dmy(rec.createdAt) + '</b></span><span class="mr"><span>رقم العرض</span><b class="ltr">' + esc(rec.no) + '</b></span></div></div>') });

    B.push({ group: 'about', html: sec(1, 'من نحن') +
      '<div class="card dark jg-about"><div class="jg-ab-top">' + (rec.logo ? '<span class="jg-logo"><img src="' + rec.logo + '" alt=""></span>' : '') + '<div><span class="tag ltr">WOLF INVESTMENT GROUP</span><h3>شركة إدارة استثمارات عقارية، وإدارة رأس مال، واستشارات عقارية</h3></div></div>' +
      '<p>نعمل في بوابة أريحا وجورجيا ودبي، بخبرة تمتد لأكثر من 14 عاماً في إدارة الاستثمارات العقارية. نساعدك على تقييم الموقع والعقار والغرض من الاستثمار، ونرافقك في المتابعة واتخاذ القرار، مع تواصل واضح وشفافية في كل خطوة.</p>' +
      '<div class="jg-nums"><div><b class="ltr">14+</b><span>سنة خبرة</span></div><div><b class="ltr">500+</b><span>عميل تم خدمته</span></div><div><b class="ltr">80+</b><span>فرصة بأقل من سعر السوق</span></div><div><b>3</b><span>أسواق استثمارية</span></div></div></div>' });
    B.push({ group: 'about2', html: '<div class="co jg-co3">' +
        '<div class="card"><div class="card-h"><span class="ci">' + ico('chart', 20) + '</span><h3>إدارة استثمارات عقارية</h3></div><p>قرارات استثمارية مبنية على تحليل ووضوح.</p></div>' +
        '<div class="card"><div class="card-h"><span class="ci">' + ico('wallet', 20) + '</span><h3>إدارة رأس المال</h3></div><p>تنظيم ومتابعة أفضل للفرص والمحفظة الاستثمارية.</p></div>' +
        '<div class="card"><div class="card-h"><span class="ci">' + ico('key', 20) + '</span><h3>استشارات عقارية</h3></div><p>فهم هدفك وموقعك وميزانيتك قبل التوصية.</p></div>' +
      '</div>' +
      '<div class="jg-vm"><div><h4>رؤيتنا</h4><p>أن نكون الخيار الأول للمستثمرين الباحثين عن قرارات عقارية واضحة، وفرص مدروسة، وإدارة احترافية لرأس المال في أسواق واعدة.</p></div>' +
      '<div><h4>مهمتنا</h4><p>نربط العميل بالفرصة المناسبة، ونقدم إدارة استثمارات واستشارات مبنية على فهم السوق واحتياجات العميل، من دون تعقيد أو وعود مبالغ فيها.</p></div></div>' });

    var dist = [['6 كم', 'معبر الكرامة'], ['8 كم', 'المغطس'], ['25 كم', 'القدس'], ['40 كم', 'رام الله'], ['80 كم', 'الخليل'], ['110 كم', 'الناصرة']];
    var rfh = '', rfR = window.WolfRF && rec.rf && WolfRF.rows ? WolfRF.rows(rec.rf, function (n) { return ils(n); }) : [];
    if (rfR.length) rfh = '<div class="rfx"><div class="rfx-h"><i></i><div><h3>بيانات طلبك</h3><small>' + (rec.name ? 'كما سجّلناها معك خلال الاتصال الهاتفي' : 'حسب الخيارات التي حدّدتها') + '</small></div></div><div class="rfx-g">' +
      rfR.map(function (r) { return '<div class="rfx-c"><span>' + String(r[0]).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</span><b' + (r[2] ? ' class="ltr"' : '') + '>' + r[1] + '</b></div>'; }).join('') + '</div></div>';
    B.push({ group: 'jg', pageBreakBefore: true, html: sec(2, 'مشروع بوابة أريحا السياحي', 'المشروع الذي يلقّب بـ «دبي فلسطين»') +
      '<p class="intro">مشروع استثماري متعدد الاستخدامات يقع على مساحة تزيد عن <b class="ltr">3,033</b> دونم ضمن المناطق المصنفة «أ»، عند المدخل الجنوبي لمدينة أريحا، في موقع استراتيجي يربط المحافظات الفلسطينية ويسهّل الوصول من داخل فلسطين وخارجها.</p>' +
      (rec.gate ? '<figure class="jg-gate"><img src="' + rec.gate + '" alt=""><figcaption>ميدان بوابة أريحا — مركز حيوي يجمع الأنشطة التجارية والسياحية</figcaption></figure>' : '') });
    B.push({ group: 'jgf', html: '<div class="jg-feat">' +
        '<div class="cr"><span class="ic">' + ico('file', 19) + '</span><div><h4>أراضٍ طابو</h4><p>ملكية رسمية وتصنيفات سكنية وتجارية وسياحية وثقافية.</p></div></div>' +
        '<div class="cr"><span class="ic">' + ico('pin', 19) + '</span><div><h4>بنية تحتية متكاملة</h4><p>طرق معبدة، صرف صحي، مياه شرب وري، فايبر، حماية من الفيضانات، حدائق وطرق مشجرة.</p></div></div>' +
        '<div class="cr"><span class="ic">' + ico('wallet', 19) + '</span><div><h4>تسهيلات مالية</h4><p>خيارات دفع ميسّرة للمستثمرين، كاش أو تقسيط مباشر.</p></div></div>' +
        '<div class="cr"><span class="ic">' + ico('chart', 19) + '</span><div><h4>ميدان بوابة أريحا</h4><p>مركز حيوي يجمع الأنشطة التجارية والسياحية، مع مناطق مشاة ومرافق تجارية وترفيهية تعزز الحركة الاقتصادية.</p></div></div>' +
      '</div>' });
    B.push({ group: 'jgc', html: '<h4 class="jg-h4">مرافق ومشاريع حديثة</h4><div class="chips jg-chips">' + ['فلل سكنية فاخرة', 'ثمانية مجمعات تجارية', 'فندق', 'قاعات متعددة الاستخدام', 'مدينة مائية', 'برج أريحا', 'نادي فروسية', 'بولينج', 'بلياردو', 'بينبول', 'كارتينج'].map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>' });
    B.push({ group: 'jgd', html: '<h4 class="jg-h4">المسافات</h4><div class="jg-dist">' + dist.map(function (d) { return '<div><b>' + d[0] + '</b><span>عن ' + d[1] + '</span></div>'; }).join('') + '</div>' });

    // the client's request details: on the project page if there is room, else on a page of their own — never on a property page
    if (rec.brMap || rec.office) B.push({ group: 'brand', pageBreakBefore: true, html: '<div class="jg-brand">' +
      (rec.brMap ? '<div class="mapfr"><div class="mapfr-in"><img src="' + rec.brMap + '" alt="" style="aspect-ratio:1500/844"></div></div>' : '') +
      (rec.office ? '<div class="mapfr"><div class="mapfr-in"><img src="' + rec.office + '" alt="" style="aspect-ratio:16/9"></div></div>' : '') + '</div>' });
    if (rfh) B.push({ group: 'rf', pageBreakBefore: true, html: rfh });
    rec.props.forEach(function (p, i) {
      var head = '<div class="opt jg-p"><div class="opt-h"><span class="n">' + (i + 1) + '</span><h3>' + esc(p.title) + ' <span class="ltr">' + esc(p.id) + '</span></h3>' +
        (p.sub ? '<span class="city">' + esc(p.sub === 'باك تو باك' ? 'نظام باك تو باك' : p.sub === 'مستقل' ? 'نظام منفرد' : p.sub) + '</span>' : '') + '<span class="city">' + esc(CAT[p.cat]) + '</span></div>' +
        '<div class="opt-b"><div class="stats">' + payStats(p) + '</div>' +
        '<div class="jg-specs">' + p.specs.map(function (s) { return '<div><span>' + s[0] + '</span><b>' + s[1] + '</b></div>'; }).join('') + '</div>' +
        (p.info && !p.plan ? '<div class="jg-info">' + esc(String(p.info).replace(/<[^>]+>/g, ' ')) + '</div>' : '') +
        descHtml(p.desc) + '</div></div>';
      var pics = p.images.slice(0, 7), ph = '';
      if (pics.length) {
        ph = '<div class="jg-ph"><div class="jg-big"><img src="' + pics[0] + '" alt=""></div>';
        var rest = pics.slice(1);
        for (var r = 0; r < rest.length; r += 3) { var row = rest.slice(r, r + 3); ph += '<div class="jg-grid g' + row.length + '">' + row.map(function (u) { return '<div><img src="' + u + '" alt=""></div>'; }).join('') + '</div>'; }
        ph += '</div>';
      }
      B.push({ group: 'p' + i, pageBreakBefore: true, html: '<div class="jg-pp">' + (i === 0 ? sec(3, 'العقارات المختارة لك', rec.props.length + ' ' + (rec.props.length === 2 ? 'عقاران' : rec.props.length > 2 && rec.props.length < 11 ? 'عقارات' : 'عقار')) : '') + head + ph + '</div>' });
    });

    B.push({ group: 'next', pageBreakBefore: true, html: sec(4, 'الخطوة التالية') +
      '<div class="next"><h4>نرتّب لك زيارة معاينة</h4><p>اختر العقار الأقرب إليك، ونحدد معك موعداً لزيارة ميدانية في بوابة أريحا، ثم نرافقك في الحجز وتوقيع العقد ونقل الملكية بشكل كامل وواضح.</p></div>' +
      '<div class="jg-steps">' + [['معاينة العقار', 'زيارة ميدانية بموعد يناسبك'], ['اختيار طريقة الدفع', 'كاش أو تقسيط مباشر'], ['الحجز والعقد', 'توقيع رسمي بمتابعة الشركة'], ['الاستلام', 'تسليم العقار ونقل الملكية']].map(function (s, k) { return '<div><i>' + (k + 1) + '</i><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('') + '</div>' +
      '<p class="note disc" style="margin-top:14px">الأسعار بالشيكل (₪) وقابلة للتغيير حتى تأكيد الحجز، والتوفر حسب الأسبقية. تفاصيل خطط الدفع النهائية تُثبَّت في عقد الشراء.</p>' });
    return B;
  }

  /* images must be inlined (data URLs) so the page capture can draw them */
  var imgCache = {}, DIM = {};
  async function inline(url, png) {
    if (!url || /^data:/.test(url)) return url;
    if (imgCache[url]) return imgCache[url];
    var p = (async function () {
      var r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw new Error(r.status);
      var bm = await createImageBitmap(await r.blob()), k = Math.min(1, 1100 / Math.max(bm.width, bm.height));
      var c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
      c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
      var du = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.82); DIM[du] = c.width / c.height; return du;
    })().catch(function () { return ''; });
    imgCache[url] = p; return p;
  }
  async function inlineProps(rec) {
    var out = JSON.parse(JSON.stringify(rec)), n = 0, tot = 0;
    var as = await Promise.all([inline(abs('img/ext/d1Dwq36D-1111.png'), true), inline(abs('img/ext/M5GzjWHv-jg2png-16818578498524769104280.jpg')), inline(abs('img/brand/branches-map.jpg')), inline(abs('img/brand/wolf-gate-office.jpg'))]);
    out.logo = as[0]; out.gate = as[1]; out.brMap = as[2]; out.office = as[3];
    out.props.forEach(function (p) { tot += Math.min(p.images.length, 7); });
    for (var i = 0; i < out.props.length; i++) {
      var p = out.props[i];
      p.images = (await Promise.all(p.images.slice(0, 7).map(function (u) { return inline(u).then(function (d) { progress('جاري تحميل الصور ' + (++n) + ' / ' + tot + '…'); return d; }); }))).filter(Boolean);
    }
    return out;
  }
  /* one property = one page: drop photo rows, then shrink the photos until it fits */
  var _pag = paginate;
  paginate = function (root, list) {
    _pag(root, list);
    [].forEach.call(root.querySelectorAll('.wpp'), function (pg) {
      var ct = pg.querySelector('.ct'), pp = ct.querySelector('.jg-pp'); if (!pp) return;
      var over = function () { return ct.scrollHeight > ct.clientHeight + 1; }, big = pp.querySelector('.jg-big'), g, moved = [];
      if (big) { var im0 = big.querySelector('img'), ar = DIM[im0.getAttribute('src')]; if (ar) big.style.height = Math.round(Math.min(300, Math.max(170, big.clientWidth / ar))) + 'px'; big.dataset.h0 = big.offsetHeight; }
      [].forEach.call(pp.querySelectorAll('.jg-grid'), function (row) { var ds = [].map.call(row.querySelectorAll('img'), function (i) { return DIM[i.getAttribute('src')] || 1.33; }); var w = row.clientWidth, gap = 10, sum = ds.reduce(function (a, b) { return a + b; }, 0), h = Math.min(150, Math.max(80, (w - gap * (ds.length - 1)) / sum)); [].forEach.call(row.children, function (d, k) { d.style.height = Math.round(h) + 'px'; d.style.flex = ds[k] + ' 1 0'; }); row.style.display = 'flex'; });
      while (over() && (g = pp.querySelectorAll('.jg-grid')).length > 1) { moved.unshift(g[g.length - 1]); g[g.length - 1].remove(); }
      var h = big ? big.offsetHeight : 0;
      while (over() && big && h > 150) { h -= 15; big.style.height = h + 'px'; }
      g = pp.querySelector('.jg-grid');
      if (over() && g) {
        moved.unshift(g); g.remove();
        // the photo row is gone: give the freed space back to the main photo
        var top = big ? Math.max(h, parseInt(big.dataset.h0 || h, 10)) : 0;
        while (big && !over() && h < top) { h += 10; big.style.height = h + 'px'; }
      }
      while (over() && big && h > 110) { h -= 10; big.style.height = h + 'px'; }
      pg.classList.toggle('overflow', over());
      if (moved.length) {
        var nct = newPage(root), npg = nct.parentNode; root.insertBefore(npg, pg.nextSibling);
        var t = pp.querySelector('.opt-h h3');
        nct.innerHTML = '<div class="blk"><h4 class="jg-h4">صور إضافية — ' + (t ? t.innerHTML : '') + '</h4><div class="jg-ph"></div></div>';
        var box = nct.querySelector('.jg-ph');
        moved.forEach(function (row) {
          box.appendChild(row);
          var ds = [].map.call(row.querySelectorAll('img'), function (i) { return DIM[i.getAttribute('src')] || 1.33; }), sum = ds.reduce(function (a, b) { return a + b; }, 0);
          var rh = Math.min(row.children.length === 1 ? 380 : 260, Math.max(120, (row.clientWidth - 10 * (ds.length - 1)) / sum));
          [].forEach.call(row.children, function (d) { d.style.height = Math.round(rh) + 'px'; });
        });
        var over2 = function () { return nct.scrollHeight > nct.clientHeight + 1; }, rows = box.querySelectorAll('.jg-grid');
        while (over2()) { var hh = 0; [].forEach.call(rows, function (r) { [].forEach.call(r.children, function (d) { var v = parseInt(d.style.height, 10) - 10; d.style.height = Math.max(80, v) + 'px'; hh = v; }); }); if (hh <= 80) break; }
      }
    });
    var all = root.querySelectorAll('.wpp');
    [].forEach.call(all, function (p, i) { var n = p.querySelector('.pn'); if (n) n.textContent = (i + 1) + ' / ' + all.length; });
  };
  var _build = buildPdf;
  buildPdf = async function (rec) { return _build(await inlineProps(rec)); };

  var fileName = function (rec) { var n = String(rec.name || '').trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, ''); return 'WOLF-Jericho-Gate-Offer-' + (n || String(rec.no || '').replace(/[^A-Za-z0-9-]/g, '')) + '.pdf'; };
  function waText(rec) {
    return 'مرحباً ' + rec.name + '،\n' +
      'يسعدنا في WOLF INVESTMENT GROUP أن نرسل لك العرض العقاري الخاص الذي أعددناه لك في مشروع بوابة أريحا.\n' +
      'تجد فيه ' + rec.props.length + ' ' + (rec.props.length > 2 && rec.props.length < 11 ? 'عقارات مختارة' : 'عقار مختار') + ' مع الصور والمواصفات وطريقة الدفع لكل منها.\n\n' +
      'يسعدنا ترتيب زيارة معاينة في الموعد الذي يناسبك.\nWOLF INVESTMENT GROUP';
  }


  /* ======================= on the public Jericho Gate gallery ======================= */
  var VD = 'vendor/offer/';
  var abs = function (u) { return u || ''; };
  var ils = function (n) { return Math.round(n).toLocaleString('en-US') + ' ₪'; };
  var WA = '972544228985';
  function siteData() {
    var g = function (n) { try { return eval(n); } catch (e) { return null; } };
    var gs = document.querySelector('.gallery-section'), mi = gs ? [].map.call(gs.querySelectorAll('img'), function (i) { return i.getAttribute('src'); }) : [];
    return { ready: g('readyData') || [], shell: g('shellData') || [], lands: g('landsData') || [], priceMap: g('priceMap') || {}, payPlan: g('payPlan') || {}, mall: { units: g('units') || [], images: mi } };
  }
  var ITEMS = [], picked = [];
  try { picked = JSON.parse(localStorage.getItem('wolfJgPicked') || '[]'); } catch (e) {}
  var staff = function () { return false; };   /* company tools live in the password-protected «خانة الشركة» page */
  function refresh() { ITEMS = buildItems(); }
  function byKey(k) { return ITEMS.find(function (p) { return p.key === k; }); }
  function save() { try { localStorage.setItem('wolfJgPicked', JSON.stringify(picked)); } catch (e) {} }
  function toggle(k) { var i = picked.indexOf(k); if (i > -1) picked.splice(i, 1); else picked.push(k); save(); paint(); renderTray(); }

  /* ---- buttons on the cards ---- */
  function tag(gridId, prefix, items) {
    var g = document.getElementById(gridId); if (!g) return;
    var cards = g.querySelectorAll('article.property-card');
    [].forEach.call(cards, function (c, i) {
      var it = items[i]; if (!it) return;
      var k = prefix + String(it.id).replace(/^#/, '');
      c.setAttribute('data-jg', k);
      var act = c.querySelector('.property-actions');
      if (act && !act.querySelector('.jg-add')) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'jg-add';
        b.onclick = function () { toggle(k); };
        act.appendChild(b);
      }
    });
    paint();
  }
  function paint() {
    [].forEach.call(document.querySelectorAll('[data-jg]'), function (c) {
      var on = picked.indexOf(c.getAttribute('data-jg')) > -1, b = c.querySelector('.jg-add');
      c.classList.toggle('jg-on', on);
      if (b) b.innerHTML = on ? '<i class="ph-bold ph-check"></i> في قائمتي' : '<i class="ph-bold ph-plus"></i> أضف لقائمتي';
    });
    var pb = document.getElementById('jgPopAdd'), n = document.getElementById('popup-num');
    if (pb && n) { var on2 = picked.indexOf('m:' + n.textContent.trim()) > -1; pb.textContent = on2 ? '✓ في قائمتي' : '+ أضف لقائمتي'; pb.classList.toggle('on', on2); }
  }
  function wrap(name, gridId, prefix) {
    var f = window[name]; if (typeof f !== 'function' || f.__jg) return;
    var w = function (items) { var r = f.apply(this, arguments); try { tag(gridId, prefix, items || []); } catch (e) {} return r; };
    w.__jg = 1; window[name] = w;
  }
  function mallPopup() {
    var pop = document.getElementById('unit-popup'); if (!pop || document.getElementById('jgPopAdd')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'jgPopAdd'; b.className = 'jg-pop-add';
    b.onclick = function () { toggle('m:' + document.getElementById('popup-num').textContent.trim()); };
    pop.appendChild(b);
    new MutationObserver(paint).observe(document.getElementById('popup-num'), { childList: true, characterData: true, subtree: true });
  }

  /* ---- the floating list ---- */
  function renderTray() {
    refresh();
    var t = document.getElementById('jgTray'); if (!t) { t = document.createElement('div'); t.id = 'jgTray'; t.className = 'jg-tray'; document.body.appendChild(t); }
    var L = picked.map(byKey).filter(Boolean);
    t.classList.toggle('on', !!L.length);
    t.innerHTML = '<div class="tr-l"><b>' + L.length + '</b> ' + (L.length === 2 ? 'عقاران في قائمتي' : L.length > 2 && L.length < 11 ? 'عقارات في قائمتي' : 'عقار في قائمتي') + '<div class="tr-chips">' +
      L.map(function (p) { return '<span>' + esc(p.id) + '<i data-k="' + esc(p.key) + '" title="إزالة">×</i></span>'; }).join('') + '</div></div>' +
      '<div class="tr-r"><button type="button" class="jgb wa" data-wa><i class="ph-bold ph-whatsapp-logo"></i> استفسار واتساب</button>' +
      '<button type="button" class="jgb" data-pdf><i class="ph-bold ph-file-pdf"></i> تحميل PDF</button>' +
      (staff() ? '<button type="button" class="jgb gold" data-send><i class="ph-bold ph-paper-plane-tilt"></i> إرسال للزبون كعرض</button><button type="button" class="jgb" data-list>سجل الزبائن <span class="wp-badge" id="wpBadge"></span></button>' : '') +
      '<button type="button" class="jgb x" data-clr title="إفراغ القائمة">إفراغ</button></div>';
    [].forEach.call(t.querySelectorAll('[data-k]'), function (x) { x.onclick = function () { toggle(x.getAttribute('data-k')); }; });
    t.querySelector('[data-clr]').onclick = function () { picked = []; save(); paint(); renderTray(); };
    t.querySelector('[data-wa]').onclick = function () { window.open('https://wa.me/' + WA + '?text=' + encodeURIComponent(inquiry(L)), '_blank'); };
    t.querySelector('[data-pdf]').onclick = function () { publicPdf(this); };
    if (staff()) { t.querySelector('[data-send]').onclick = openOffer; t.querySelector('[data-list]').onclick = function () { ready().then(openList); }; refreshBadge(); }
  }
  function inquiry(L) {
    return 'مرحباً، أرغب بالاستفسار عن العقارات التالية في بوابة أريحا:\n' +
      L.map(function (p, i) { return (i + 1) + '. ' + p.id + ' — ' + p.title + (p.price ? ' — ' + ils(p.price) : '') + (p.plan ? ' (دفعة أولى ' + ils(p.plan.down) + ' + ' + p.plan.months + ' قسط)' : p.pay === 'cash' ? ' (كاش)' : ''); }).join('\n') +
      '\n\nأرجو التواصل معي بالتفاصيل وموعد معاينة.';
  }

  /* ---- PDF tools load only on first use ---- */
  var readyP = null;
  function ready() {
    if (readyP) return readyP;
    readyP = (async function () {
      var dataUrl = async function (u) { var r = await fetch(u); if (!r.ok) throw new Error(u); var bl = await r.blob(); return await new Promise(function (ok) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.readAsDataURL(bl); }); };
      var lib = function (u) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = function () { no(new Error('تعذّر تحميل ' + u)); }; document.head.appendChild(s); }); };
      var FF = ['Tajawal-Medium.ttf', 'Tajawal-Bold.ttf', 'Tajawal-ExtraBold.ttf'];
      var res = await Promise.all([dataUrl(VD + 'head.jpg'), dataUrl(VD + 'foot.jpg'), window.jspdf ? 0 : lib(VD + 'jspdf.umd.min.js'), window.html2canvas ? 0 : lib(VD + 'html2canvas.min.js')].concat(FF.map(function (f) { return dataUrl(VD + f); })));
      var st = document.getElementById('wpStyle'), t = st.textContent;
      FF.forEach(function (f, i) { t = t.split(VD + f).join(res[4 + i]); });
      st.textContent = t;
      HEAD = res[0]; FOOT = res[1];
    })();
    readyP.catch(function () { readyP = null; });
    return readyP;
  }
  var _bp = buildPdf;
  buildPdf = async function (rec) { await ready(); return _bp(rec); };
  async function publicPdf(btn) {
    var L = picked.map(byKey).filter(Boolean); if (!L.length) return;
    var o = btn.innerHTML; btn.disabled = true;
    progress = function (t) { if (t) btn.textContent = t; };
    try {
      btn.textContent = 'جاري تجهيز الملف…';
      var rec = { name: '', props: JSON.parse(JSON.stringify(L)), createdAt: Date.now(), no: '' };
      download(await buildPdf(rec), 'WOLF-Jericho-Gate-Properties.pdf');
    } catch (e) { alert('تعذّر إنشاء الملف: ' + e.message); }
    btn.disabled = false; btn.innerHTML = o; progress = function () {};
  }

  /* ---- staff: send the offer to a client (agents portal) ---- */
  function openOffer() {
    refresh();
    var L = picked.map(byKey).filter(Boolean);
    if (!L.length) { alert('أضف عقاراً واحداً على الأقل لقائمتك.'); return; }
    var clients = load();
    var dl = '<datalist id="wpNames">' + clients.map(function (c) { return '<option value="' + esc(c.name) + '">'; }).join('') + '</datalist>';
    var gv = function () { return ''; };
    var m = modal('wpPlanModal',
      '<div class="wp-hd"><div><h3>إرسال عرض عقاري للزبون — بوابة أريحا (PDF)</h3><small>من نحن · مشروع بوابة أريحا · العقارات المختارة بالصور وطريقة الدفع</small></div><button class="wp-x" data-close>×</button></div>' +
      '<div class="wp-bd">' + dl +
        '<div class="wp-grid">' +
          '<div class="wp-f"><label>اسم الزبون</label><input id="wpName" list="wpNames" placeholder="الاسم الكامل" autocomplete="off" value="' + gv('agClient') + '"></div>' +
          '<div class="wp-f"><label>رقم واتساب الزبون</label><input id="wpPhone" class="ltr" placeholder="+970 59 123 4567" inputmode="tel" autocomplete="off" value="' + gv('agPhone') + '"><div class="wp-hint">مع رمز الدولة — العرض يُرسل لهذا الرقم فقط.</div></div>' +
          '<div class="wp-f"><label>اللقب</label><input id="wpTitle" value="السيد" placeholder="السيد / السيدة"></div>' +
          '<div class="wp-f"><label>مكان السكن</label><input id="wpRes" placeholder="المدينة / البلد" autocomplete="off" value="' + gv('agArea') + '"></div>' +
          '<div class="wp-f"><label>البريد الإلكتروني</label><input id="wpEmail" class="ltr" type="email" placeholder="name@email.com" autocomplete="off"></div>' +
        '</div>' +
        '<div class="wp-sec">العقارات في العرض (بالترتيب)</div><div class="wp-opts" id="jgOrd"></div>' +
        '<div class="wp-row"><button class="wp-btn" data-act="preview">معاينة</button><button class="wp-btn" data-act="download">تحميل PDF</button><button class="wp-btn" data-act="print">طباعة</button></div>' +
        '<div class="wp-row" style="margin-top:10px"><button class="wp-btn gold" data-act="now">إرسال فوراً</button><button class="wp-btn" data-act="later">إرسال مجدول بعد 24 ساعة</button></div>' +
        '<div class="wp-sync" id="wpSync"></div><div class="wp-sync" id="wpRio"></div>' +
        '<div class="wp-msg"></div><div class="wp-ready"></div>' +
      '</div>');
    renderSync(); renderRio();
    var ord = $('#jgOrd', m);
    function renderOrd() {
      ord.innerHTML = picked.map(byKey).filter(Boolean).map(function (p, i) {
        return '<div class="wp-opt jg-ord"><b>' + (i + 1) + '.</b> <b class="ltr">' + esc(p.id) + '</b> ' + esc(p.title) + '<em>' + (p.price ? ils(p.price) : '') + '</em>' +
          '<span class="mv"><button data-u="' + i + '"' + (i ? '' : ' disabled') + '>▲</button><button data-d="' + i + '"' + (i < picked.length - 1 ? '' : ' disabled') + '>▼</button></span></div>';
      }).join('');
      [].forEach.call(ord.querySelectorAll('[data-u],[data-d]'), function (b) {
        b.onclick = function () { var i = +(b.getAttribute('data-u') || b.getAttribute('data-d')), j = b.hasAttribute('data-u') ? i - 1 : i + 1; var t = picked[i]; picked[i] = picked[j]; picked[j] = t; save(); renderOrd(); renderTray(); };
      });
    }
    renderOrd();
    var nm = $('#wpName', m), ph = $('#wpPhone', m);
    nm.addEventListener('change', function () {
      var c = load().find(function (x) { return x.name === nm.value.trim(); });
      if (c && !ph.value) { ph.value = c.phone; $('#wpTitle', m).value = c.title || 'السيد'; if (c.residence) $('#wpRes', m).value = c.residence; if (c.email) $('#wpEmail', m).value = c.email; }
    });
    [].forEach.call(m.querySelectorAll('[data-act]'), function (b) { b.onclick = function () { planAction(m, b.getAttribute('data-act')); }; });
    ready().catch(function (e) { msg(m, 'تعذّر تحميل أدوات PDF: ' + e.message, true); });
    setTimeout(function () { (nm.value ? ph : nm).focus(); }, 50);
  }
  function collect(m) {
    var name = $('#wpName', m).value.trim(), phone = digits($('#wpPhone', m).value);
    if (!name) { msg(m, 'اكتب اسم الزبون.', true); return null; }
    if (phone.length < 9 || phone.length > 15) { msg(m, 'اكتب رقم واتساب صحيح مع رمز الدولة.', true); return null; }
    if (phone[0] === '0') { msg(m, 'الرقم يبدأ بصفر — اكتبه مع رمز الدولة، مثال: 970591234567', true); return null; }
    var em = ($('#wpEmail', m) || {}).value; if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.trim())) { msg(m, 'البريد الإلكتروني غير صحيح.', true); return null; }
    refresh();
    var props = picked.map(byKey).filter(Boolean);
    if (!props.length) { msg(m, 'اختر عقاراً واحداً على الأقل.', true); return null; }
    var now = Date.now(), d = new Date(now);
    return {
      id: 'jg' + now.toString(36), kind: 'jg', no: 'WIG-JG-' + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + String(now).slice(-3),
      name: name, phone: phone, title: $('#wpTitle', m).value.trim(), residence: ($('#wpRes', m).value || '').trim(), email: (em || '').trim(),
      props: JSON.parse(JSON.stringify(props)), createdAt: now, status: 'draft'
    };
  }

  function mount() {
    var css = document.getElementById('wpStyle');
    if (!css) { css = document.createElement('style'); css.id = 'wpStyle'; css.textContent = "/* ===== Preliminary investment plan (PDF) + client registry ===== */\n@font-face{font-family:'WolfKufi';src:url(vendor/offer/Tajawal-Medium.ttf) format('truetype');font-weight:100 550;font-style:normal;font-display:block}@font-face{font-family:'WolfKufi';src:url(vendor/offer/Tajawal-Bold.ttf) format('truetype');font-weight:551 750;font-style:normal;font-display:block}@font-face{font-family:'WolfKufi';src:url(vendor/offer/Tajawal-ExtraBold.ttf) format('truetype');font-weight:751 900;font-style:normal;font-display:block}\n\n.wp-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:14px auto 0;max-width:760px}\n.wp-btn{display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:14px;font-weight:700;font-size:14px;cursor:pointer;border:1px solid rgba(212,190,158,.35);background:#0b0b0b;color:#F7EFE2;transition:.2s}\n.wp-btn:hover{border-color:#D4BE9E;background:#141414}\n.wp-btn.gold{background:linear-gradient(135deg,#F7EFE2,#D4BE9E);color:#111;border-color:transparent}\n.wp-btn.gold:hover{filter:brightness(1.05)}\n.wp-btn svg{width:18px;height:18px}\n.wp-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:#D4BE9E;color:#111;font-size:11px;font-weight:800}\n.wp-badge.due{background:#e0a37f;animation:wpPulse 1.6s infinite}\n@keyframes wpPulse{50%{box-shadow:0 0 0 6px rgba(224,163,127,.25)}}\n\n.wp-modal{position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.86);backdrop-filter:blur(6px);display:none;align-items:flex-start;justify-content:center;padding:28px 14px;overflow-y:auto;direction:rtl}\n.wp-modal.on{display:flex}\n.wp-box{width:100%;max-width:760px;background:#0c0c0e;border:1px solid rgba(212,190,158,.3);border-radius:20px;color:#F2EDE4;font-family:'Noto Kufi Arabic','WolfKufi',sans-serif;box-shadow:0 30px 80px rgba(0,0,0,.6)}\n.wp-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 22px;border-bottom:1px solid rgba(212,190,158,.15)}\n.wp-hd h3{margin:0;font-size:17px;font-weight:800;color:#F7EFE2}\n.wp-hd small{display:block;color:#958F86;font-size:12px;font-weight:500;margin-top:2px}\n.wp-x{width:34px;height:34px;border-radius:50%;border:1px solid rgba(212,190,158,.2);background:#151515;color:#ccc;cursor:pointer;font-size:18px;line-height:1}\n.wp-bd{padding:18px 22px 22px}\n.wp-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n@media (max-width:640px){.wp-grid{grid-template-columns:1fr}}\n.wp-f label{display:block;font-size:12px;color:#B9B2A6;margin-bottom:6px;font-weight:600}\n.wp-f input{width:100%;box-sizing:border-box;padding:11px 13px;border-radius:12px;border:1px solid rgba(212,190,158,.22);background:#131316;color:#F7EFE2;font:inherit;font-size:14px;outline:none}\n.wp-f input:focus{border-color:#D4BE9E}\n.wp-f .ltr{direction:ltr;text-align:left}\n.wp-hint{font-size:11.5px;color:#8f897f;margin-top:5px;line-height:1.6}\n.wp-sec{margin-top:18px;font-size:13px;font-weight:800;color:#D4BE9E}\n.wp-sum{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}\n.wp-sum span{font-size:12px;padding:5px 10px;border-radius:99px;background:#16161a;border:1px solid rgba(212,190,158,.15);color:#E9E3D6}\n.wp-opts{margin-top:8px;display:grid;gap:7px}\n.wp-opt{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#131316;border:1px solid rgba(212,190,158,.12);cursor:pointer;font-size:13px}\n.wp-opt input{width:18px;height:18px;accent-color:#D4BE9E}\n.wp-opt b{color:#F7EFE2;font-weight:700}\n.wp-opt em{font-style:normal;color:#958F86;margin-inline-start:auto;white-space:nowrap}\n.wp-row{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}\n.wp-row .wp-btn{flex:1 1 160px;justify-content:center}\n.wp-msg{margin-top:12px;font-size:13px;line-height:1.7;color:#E9E3D6;min-height:1em}\n.wp-msg.err{color:#f0a58a}\n.wp-ready{margin-top:14px;padding:14px;border-radius:14px;border:1px dashed rgba(212,190,158,.4);background:#111;display:none}\n.wp-ready.on{display:block}\n.wp-ready p{margin:0 0 10px;font-size:13px;line-height:1.7}\n.wp-ready .wp-row{margin-top:0}\n\n.wp-list{display:grid;gap:10px}\n.wp-item{padding:12px 14px;border-radius:14px;background:#121215;border:1px solid rgba(212,190,158,.14)}\n.wp-item.due{border-color:#e0a37f}\n.wp-item-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}\n.wp-item-top b{font-size:14px;color:#F7EFE2}\n.wp-item-top .ph{direction:ltr;color:#B9B2A6;font-size:12.5px}\n.wp-st{font-size:11px;padding:3px 9px;border-radius:99px;margin-inline-start:auto;font-weight:700}\n.wp-st.sent{background:rgba(120,190,140,.15);color:#9fd8ad}\n.wp-st.sched{background:rgba(212,190,158,.15);color:#E7D3B4}\n.wp-st.due{background:rgba(224,163,127,.2);color:#f0b493}\n.wp-st.draft{background:#1d1d22;color:#aaa}\n.wp-item small{display:block;color:#8f897f;font-size:11.5px;margin-top:4px;line-height:1.6}\n.wp-item-act{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}\n.wp-item-act button{font:inherit;font-size:12px;padding:6px 11px;border-radius:10px;border:1px solid rgba(212,190,158,.2);background:#18181c;color:#E9E3D6;cursor:pointer}\n.wp-item-act button:hover{border-color:#D4BE9E}\n.wp-item-act button.del{color:#d99;border-color:rgba(220,120,120,.25)}\n.wp-empty{padding:26px;text-align:center;color:#8f897f;font-size:13px}\n.wp-tools{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid rgba(212,190,158,.12)}\n.wp-tools button{font:inherit;font-size:12px;padding:7px 12px;border-radius:10px;border:1px solid rgba(212,190,158,.2);background:#141417;color:#cfc8bc;cursor:pointer}\n\n.wp-toast{position:fixed;z-index:99991;bottom:22px;right:22px;max-width:360px;background:#141416;border:1px solid #e0a37f;border-radius:16px;padding:14px 16px;color:#F2EDE4;font-family:'Noto Kufi Arabic','WolfKufi',sans-serif;direction:rtl;box-shadow:0 18px 50px rgba(0,0,0,.6);display:none}\n.wp-toast.on{display:block}\n.wp-toast b{display:block;font-size:14px;margin-bottom:4px}\n.wp-toast p{margin:0 0 10px;font-size:12.5px;color:#cfc8bc;line-height:1.6}\n.wp-toast .wp-row{margin-top:0}\n\n/* ----- PDF pages (rendered off-screen, A4 at 96dpi) ----- */\n#wpRoot{position:fixed;left:-30000px;top:0;width:794px;z-index:-1;pointer-events:none}\n#wpRoot.preview{position:static;left:auto;z-index:auto;pointer-events:auto;margin:0 auto}\n.wpp{--ink:#2b2b2d;--grey:#5f6062;--mute:#8a8580;--gold:#b8894a;--gold2:#e8c99a;--sand:#f6eee2;--line:#e6dccb;\n  position:relative;width:794px;height:1123px;overflow:hidden;background:#fff;color:var(--ink);font-family:'WolfKufi',sans-serif;direction:rtl;font-size:12.6px;line-height:1.75;margin-bottom:12px}\n.wpp *{box-sizing:border-box;letter-spacing:0}\n.wpp .hd{position:absolute;top:0;left:0;width:794px;height:212px;object-fit:cover}\n.wpp .ft{position:absolute;bottom:0;left:0;width:794px;height:153px}\n.wpp .ct{position:absolute;top:204px;left:46px;right:46px;bottom:162px}\n.wpp .pn{position:absolute;bottom:160px;left:46px;font-size:10px;color:var(--mute);direction:ltr}\n.wpp h1,.wpp h2,.wpp h3,.wpp h4{margin:0;font-weight:800;line-height:1.45}\n.wpp p{margin:0 0 8px}\n.wpp .ltr{direction:ltr;unicode-bidi:isolate;display:inline-block}\n.wpp .sec{display:flex;align-items:center;gap:10px;font-size:17px;margin:0 0 10px;padding-bottom:7px;border-bottom:2px solid var(--gold)}\n.wpp .sec i{font-style:normal;width:28px;height:28px;border-radius:8px;background:var(--ink);color:var(--gold2);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex:none}\n.wpp .sec small{margin-inline-start:auto;font-size:11px;color:var(--mute);font-weight:500}\n\n.wpp .cover{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;padding:4px 0 14px;border-bottom:1px solid var(--line);margin-bottom:14px}\n.wpp .cover .kick{font-size:11px;font-weight:700;color:var(--gold);direction:ltr;display:block;text-align:right}\n.wpp .cover h1{font-size:27px;color:var(--ink)}\n.wpp .cover .sub{font-size:13px;color:var(--grey);margin:2px 0 0}\n.wpp .meta{min-width:205px;border:1px solid var(--line);border-radius:12px;padding:9px 13px;background:var(--sand);font-size:11.5px;line-height:1.8}\n.wpp .meta b{font-weight:800}\n.wpp .meta .nm{font-size:14px;display:block;font-weight:800}\n\n.wpp .intro{font-size:12.6px;color:var(--grey);margin-bottom:12px}\n.wpp .co{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n.wpp .card{border:1px solid var(--line);border-radius:14px;padding:13px 15px;background:#fff}\n.wpp .card.dark{background:#2b2b2d;color:#f4efe6;border-color:#2b2b2d}\n.wpp .card h3{font-size:14.5px;margin-bottom:2px}\n.wpp .card .tag{display:inline-block;font-size:10.5px;font-weight:700;padding:1px 10px;border-radius:99px;background:var(--sand);color:var(--gold);margin-bottom:7px}\n.wpp .card.dark .tag{background:rgba(232,201,154,.16);color:var(--gold2)}\n.wpp .card p{font-size:11.8px;color:var(--grey);margin:0 0 6px}\n.wpp .card.dark p{color:#d9d2c6}\n.wpp .kv{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:11.5px;margin-top:6px}\n.wpp .kv span{color:#b6ad9f}\n.wpp .kv b{font-weight:700}\n.wpp ul.pts{margin:4px 0 0;padding:0 16px 0 0;font-size:11.8px}\n.wpp ul.pts li{margin:2px 0}\n.wpp ul.pts li::marker{color:var(--gold)}\n.wpp .lic{display:flex;align-items:center;gap:12px;margin-top:12px;padding:11px 14px;border-radius:14px;border:1.5px solid var(--gold);background:linear-gradient(180deg,#fbf6ee,#fff)}\n.wpp .lic .seal{width:46px;height:46px;border-radius:50%;background:var(--ink);color:var(--gold2);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .lic b{font-size:13.5px}\n.wpp .lic p{margin:0;font-size:11.4px;color:var(--grey)}\n\n.wpp .crit{display:grid;grid-template-columns:1fr 1fr;gap:9px}\n.wpp .cr{display:flex;gap:11px;align-items:flex-start;border:1px solid var(--line);border-radius:13px;padding:10px 12px}\n.wpp .cr .ic{width:34px;height:34px;border-radius:10px;background:var(--sand);color:var(--gold);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .cr .ic svg{width:19px;height:19px}\n.wpp .cr h4{font-size:12.6px}\n.wpp .cr p{margin:0;font-size:11px;color:var(--grey);line-height:1.6}\n.wpp .funnel{display:flex;align-items:center;justify-content:center;gap:6px;margin:12px 0 4px;font-size:11px;color:var(--grey)}\n.wpp .funnel span{padding:4px 12px;border-radius:99px;background:var(--sand);border:1px solid var(--line);font-weight:700;color:var(--ink)}\n.wpp .funnel em{font-style:normal;color:var(--gold);font-weight:800}\n\n.wpp .prefs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}\n.wpp .pf{border-radius:12px;padding:9px 12px;background:var(--sand);border:1px solid var(--line)}\n.wpp .pf span{display:block;font-size:10.5px;color:var(--grey)}\n.wpp .pf b{display:block;font-size:15px;font-weight:800}\n.wpp .pf.hl{background:#2b2b2d;border-color:#2b2b2d;color:#fff}\n.wpp .pf.hl span{color:var(--gold2)}\n\n.wpp .note{font-size:10.6px;color:var(--mute);line-height:1.65}\n.wpp .hide-note{display:flex;gap:9px;align-items:center;font-size:11px;color:var(--grey);background:var(--sand);border-radius:11px;padding:7px 12px;margin-bottom:10px}\n.wpp .hide-note svg{width:16px;height:16px;color:var(--gold);flex:none}\n\n.wpp .opt{border:1px solid var(--line);border-radius:16px;overflow:hidden;margin-bottom:12px}\n.wpp .opt-h{display:flex;align-items:center;gap:11px;padding:9px 14px;background:linear-gradient(90deg,#2b2b2d,#4a3f31);color:#fff}\n.wpp .opt-h .n{width:30px;height:30px;border-radius:50%;background:var(--gold2);color:#2b2b2d;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;flex:none}\n.wpp .opt-h h3{font-size:14.5px}\n.wpp .opt-h .city{margin-inline-start:auto;font-size:11px;font-weight:700;padding:2px 11px;border-radius:99px;background:rgba(232,201,154,.18);color:var(--gold2)}\n.wpp .opt-b{padding:10px 14px 11px}\n.wpp .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}\n.wpp .st{border-radius:11px;background:var(--sand);padding:6px 9px;text-align:center}\n.wpp .st span{display:block;font-size:10px;color:var(--grey);line-height:1.4}\n.wpp .st b{display:block;font-size:13.4px;font-weight:800;line-height:1.5}\n.wpp .st small{display:block;font-size:9.5px;color:var(--mute);line-height:1.3}\n.wpp .st.price{background:#2b2b2d;color:#fff}\n.wpp .st.price span,.wpp .st.price small{color:var(--gold2)}\n.wpp .det{display:grid;grid-template-columns:1fr 1fr;gap:3px 16px;margin-top:9px;font-size:11.2px}\n.wpp .det div{display:flex;gap:6px;line-height:1.6}\n.wpp .det span{color:var(--mute);white-space:nowrap}\n.wpp .det b{font-weight:600}\n.wpp .det .full{grid-column:1/-1}\n.wpp .chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}\n.wpp .chips span{font-size:10px;font-weight:700;padding:1px 9px;border-radius:99px;border:1px solid var(--gold);color:var(--gold)}\n\n.wpp .j-intro{font-size:12px;color:var(--grey);margin-bottom:6px}\n.wpp .jw{position:relative}\n.wpp .jw svg.rail{position:absolute;inset:0;width:100%;height:100%;overflow:visible}\n.wpp .ph{position:relative;margin-bottom:16px}\n.wpp .ph-t{display:inline-flex;align-items:center;gap:8px;font-size:12.6px;font-weight:800;padding:3px 12px 3px 4px;border-radius:99px;background:#2b2b2d;color:#fff;margin-bottom:34px;position:relative;z-index:2}\n.wpp .ph-t span{width:22px;height:22px;border-radius:50%;background:var(--gold2);color:#2b2b2d;display:flex;align-items:center;justify-content:center;font-size:10.5px}\n.wpp .ph-row{display:grid;gap:12px;position:relative;z-index:2}\n.wpp .stp{position:relative;border:1px solid var(--line);border-radius:13px;background:#fff;padding:20px 10px 8px;min-height:100px}\n.wpp .stp .nd{position:absolute;top:-17px;right:50%;transform:translateX(50%);width:34px;height:34px;border-radius:50%;background:#2b2b2d;color:var(--gold2);border:3px solid #fff;box-shadow:0 0 0 1.5px var(--gold);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12.5px}\n.wpp .stp h4{font-size:11.6px;text-align:center;line-height:1.5;margin-bottom:4px}\n.wpp .stp h4 .vip{font-size:8.5px;background:var(--gold);color:#fff;border-radius:5px;padding:0 5px;margin-inline-start:3px;vertical-align:middle}\n.wpp .stp h4 small{display:block;font-size:9.5px;color:var(--gold);font-weight:600}\n.wpp .stp ul{margin:0;padding:0 13px 0 0;font-size:9.9px;color:var(--grey);line-height:1.55}\n.wpp .stp li{margin:1px 0}\n.wpp .stp li::marker{color:var(--gold)}\n.wpp .legal{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--line);border-radius:14px;padding:10px 14px;background:var(--sand);margin-top:4px}\n.wpp .legal .ic{width:36px;height:36px;border-radius:10px;background:#2b2b2d;color:var(--gold2);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .legal h4{font-size:12.6px}\n.wpp .legal ul{margin:2px 0 0;padding:0 15px 0 0;font-size:11px;color:var(--grey)}\n.wpp .fee{display:flex;gap:16px;align-items:center;margin-top:10px;border-radius:14px;padding:11px 16px;background:#2b2b2d;color:#f4efe6}\n.wpp .fee .amt{text-align:center;min-width:110px;border-left:1px solid rgba(232,201,154,.3);padding-left:14px}\n.wpp .fee .amt small{display:block;font-size:10px;color:var(--gold2)}\n.wpp .fee .amt b{display:block;font-size:22px;font-weight:800;line-height:1.3}\n.wpp .fee p{margin:0 0 3px;font-size:11px;color:#d9d2c6}\n.wpp .fee p b{color:var(--gold2)}\n.wpp .next{margin-top:10px;border:1.5px solid var(--gold);border-radius:14px;padding:10px 14px;background:linear-gradient(180deg,#fbf6ee,#fff)}\n.wpp .next h4{font-size:13px;margin-bottom:3px}\n.wpp .next p{margin:0;font-size:11.4px;color:var(--grey)}\n\n.wpp ul{list-style:none!important}\n.wpp ul li{position:relative;padding-right:12px}\n.wpp ul li::marker{content:''}\n.wpp ul li::before{content:'';position:absolute;right:1px;top:.72em;width:4.5px;height:4.5px;border-radius:50%;background:#b8894a}\n.wpp ul.pts,.wpp .stp ul,.wpp .legal ul{padding:0}\n.wpp .card.dark ul li::before{background:#e8c99a}\n\n.wpp .opt{margin-bottom:9px}\n.wpp .opt-h{padding:7px 14px}\n.wpp .opt-b{padding:8px 14px 9px}\n.wpp .st{padding:4px 8px}\n.wpp .st b{font-size:13px;line-height:1.45}\n.wpp .det{margin-top:7px;font-size:10.8px;gap:1px 16px}\n.wpp .det div{line-height:1.55}\n.wpp .chips{margin-top:5px}\n.wpp .funnel{margin:2px 0 12px}\n\n.wp-toast .wp-btn{flex:1 1 auto;padding:9px 12px;font-size:13px}\n\n/* ---- v2: lighter, calmer layout ---- */\n.wpp .ct{top:212px;left:52px;right:52px}\n.wpp .sec{margin:4px 0 12px}\n.wpp .sec-cont{font-size:15px}\n.wpp .blk{margin-bottom:16px}\n.wpp .cover{align-items:center;padding:6px 0 16px;margin-bottom:16px}\n.wpp .meta{background:#fff;border:1px solid var(--line);border-right:3px solid var(--gold);min-width:220px;padding:10px 14px;display:flex;flex-direction:column;gap:2px}\n.wpp .meta .ml{font-size:10.5px;color:var(--mute)}\n.wpp .meta .nm{font-size:15px;margin-bottom:4px}\n.wpp .meta .mr{display:flex;justify-content:space-between;gap:12px;font-size:11px;color:var(--grey)}\n.wpp .meta .mr b{color:var(--ink);font-weight:700}\n.wpp .co{gap:14px}\n.wpp .card{border:1px solid var(--line);border-top:3px solid var(--gold);border-radius:14px;padding:13px 16px;background:#fff}\n.wpp .card-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}\n.wpp .card-h .ci{width:38px;height:38px;border-radius:11px;background:var(--sand);color:var(--gold);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .card .tag{margin:0 0 1px;padding:0;background:none;font-size:10px;letter-spacing:0}\n.wpp .card h3{font-size:15px}\n.wpp .kv{grid-template-columns:auto 1fr;gap:4px 12px;border-top:1px dashed var(--line);padding-top:8px;margin-top:8px}\n.wpp .kv span{color:var(--mute)}\n.wpp .lic{margin-top:14px;border:1px solid var(--line);background:var(--sand)}\n.wpp .lic .seal{background:#fff;color:var(--gold);border:1.5px solid var(--gold)}\n.wpp .crit{gap:10px}\n.wpp .cr{padding:11px 13px}\n.wpp .funnel{margin:12px 0 0}\n.wpp .funnel span.hl{background:#fff;border-color:var(--gold);color:var(--gold)}\n.wpp .pf.hl{background:#fff;border:1.5px solid var(--gold);color:var(--ink)}\n.wpp .pf.hl span{color:var(--gold)}\n.wpp .opt{border-radius:16px;margin-bottom:0}\n.wpp .opt-h{background:var(--sand);color:var(--ink);border-bottom:1px solid var(--line);padding:9px 14px}\n.wpp .opt-h .n{background:var(--ink);color:var(--gold2)}\n.wpp .opt-h .city{background:#fff;color:var(--gold);border:1px solid var(--gold)}\n.wpp .opt-b{padding:11px 14px 12px}\n.wpp .st{background:#fff;border:1px solid var(--line)}\n.wpp .st.price{background:#fff;color:var(--ink);border:1.5px solid var(--gold)}\n.wpp .st.price span,.wpp .st.price small{color:var(--gold)}\n.wpp .hide-note{margin-bottom:12px}\n\n.wpp .session{display:flex;gap:13px;align-items:flex-start;border:1.5px solid var(--gold);border-radius:15px;padding:12px 15px;background:linear-gradient(180deg,#fbf6ee,#fff);margin-bottom:14px}\n.wpp .session .ic{width:44px;height:44px;border-radius:50%;background:var(--ink);color:var(--gold2);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .session b{font-size:13.4px;display:block;margin-bottom:2px}\n.wpp .session p{margin:0;font-size:11.6px;color:var(--grey)}\n\n.wpp .jw{position:relative;padding:2px 0}\n.wpp .jw-lines{position:absolute;inset:0;z-index:0;pointer-events:none}\n.wpp .jw-lines svg{position:absolute;inset:0;overflow:visible}\n.wpp .jr{position:relative;z-index:1;display:flex;align-items:flex-start;gap:16px;margin-bottom:20px}\n.wpp .jr:last-child{margin-bottom:0}\n.wpp .jr.L{flex-direction:row-reverse}\n.wpp .jr-ic{flex:none;width:150px;display:flex;justify-content:center}\n.wpp .jr.R .jr-ic{justify-content:flex-start;padding-right:22px}\n.wpp .jr.L .jr-ic{justify-content:flex-end;padding-left:22px}\n.wpp .jr .ic{width:56px;height:56px;border-radius:50%;background:#fff;border:1.5px solid #4a4a4d;color:#3d3d40;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 5px #fff}\n.wpp .jr-tx{flex:1;min-width:0}\n.wpp .jr.L .jr-tx{padding-right:6px}\n.wpp .jph{display:inline-block;font-size:9.8px;font-weight:700;color:var(--gold);background:var(--sand);border-radius:99px;padding:0 10px;margin-bottom:2px}\n.wpp .jr h4{font-size:13px;display:flex;align-items:center;gap:7px;line-height:1.5}\n.wpp .jr h4 .no{width:22px;height:22px;border-radius:50%;background:#3d3d40;color:#fff;font-size:11px;display:inline-flex;align-items:center;justify-content:center;flex:none}\n.wpp .jr h4 small{font-size:10px;color:var(--gold);font-weight:600}\n.wpp .jr h4 .vip{font-size:8.5px;background:var(--gold);color:#fff;border-radius:5px;padding:0 5px}\n.wpp .jr ul{margin:2px 0 0;padding:0 29px 0 0;font-size:10.6px;color:var(--grey);line-height:1.6}\n.wpp .legal{margin-top:16px;background:#fff;border:1px solid var(--line);border-right:3px solid var(--gold)}\n.wpp .legal .ic{background:var(--sand);color:var(--gold)}\n.wpp .legal h4 small{font-weight:500;color:var(--mute);font-size:10.5px}\n.wpp .fee{background:var(--sand);color:var(--ink);border:1px solid var(--line);margin-top:0}\n.wpp .fee .amt{border-left:1px solid var(--line)}\n.wpp .fee .amt small{color:var(--gold)}\n.wpp .fee p{color:var(--grey)}\n.wpp .fee p b{color:var(--ink)}\n.wpp .next{margin-top:12px}\n.wpp .pn{bottom:auto;top:190px;left:52px}\n.wpp .jr{margin-bottom:14px}\n.wpp .jr .ic{width:50px;height:50px}\n.wpp .jr ul{line-height:1.55}\n.wpp .legal{margin-top:12px;padding:8px 14px}\n.wpp .fee{padding:9px 16px}\n.wpp .next{padding:8px 14px}\n.wpp .fee{margin-top:10px}.wpp .next{margin-top:0}\n.wpp .sec-cont{margin:0 0 8px;padding-bottom:5px}.wpp .blk{margin-bottom:12px}.wpp .next p{font-size:11px}\n.wpp .jr{margin-bottom:11px}.wpp .jr .ic{width:46px;height:46px}.wpp .jr .ic svg{width:26px;height:26px}.wpp .jr ul{font-size:10.3px;line-height:1.5}.wpp .jr h4{font-size:12.6px}\n.wpp .next{padding:7px 14px}.wpp .next h4{font-size:12.4px;margin-bottom:1px}.wpp .next .note{font-size:9.6px;line-height:1.5}\n.wpp .sec-cont{font-size:13.5px;margin:0 0 6px;padding-bottom:3px;border-bottom-width:1.5px}.wpp .jr{margin-bottom:9px}.wpp .legal{margin-top:8px}.wpp .fee{margin-top:8px}\n.wpp .legal{padding:6px 14px}.wpp .legal ul{font-size:10.3px;line-height:1.5}.wpp .fee p{font-size:10.5px;line-height:1.55;margin:0 0 2px}.wpp .fee{padding:8px 16px}.wpp .next p{line-height:1.6}\n.wpp .pn{top:194px;font-size:9px}\n\n/* ---- v3: journey board on one page ---- */\n.wpp .note.disc{margin-top:6px;font-size:9.8px}\n.wpp .session{margin-bottom:10px;padding:11px 14px}\n.wpp .fee-strip{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin-top:7px;padding-top:7px;border-top:1px dashed var(--line);font-size:11px}\n.wpp .fee-strip b{font-size:13px;color:var(--gold);margin-inline-start:4px}\n.wpp .fee-strip em{font-style:normal;color:var(--mute);font-size:9.8px}\n.wpp .board{position:relative}\n.wpp .board-road{position:absolute;inset:0;z-index:0;pointer-events:none}\n.wpp .board-road svg{position:absolute;inset:0;overflow:visible}\n.wpp .br-row{position:relative;z-index:1;margin-bottom:6px}\n.wpp .br-ph{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:800;color:var(--ink);margin:0 0 4px}\n.wpp .br-row.ltr .br-ph{justify-content:flex-end}\n.wpp .br-ph span{width:20px;height:20px;border-radius:50%;background:var(--sand);border:1px solid var(--gold);color:var(--gold);display:inline-flex;align-items:center;justify-content:center;font-size:9.5px}\n.wpp .br-cells{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}\n.wpp .bc{text-align:center;padding:0 3px}\n.wpp .bc .ic{position:relative;width:48px;height:48px;border-radius:50%;background:#fff;border:1.4px solid #3d3d40;color:#3d3d40;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 0 0 4px #fff;margin-bottom:3px}\n.wpp .bc .ic svg{width:25px;height:25px}\n.wpp .bc .ic .no{position:absolute;top:-5px;right:-7px;width:19px;height:19px;border-radius:50%;background:#3d3d40;color:#fff;font-size:9.5px;display:flex;align-items:center;justify-content:center;border:2px solid #fff}\n.wpp .bc .ic-dark{background:#3d3d40;color:#e8c99a;border-color:#3d3d40}\n.wpp .bc .ic-gold{background:#fbf3e4;color:#b8894a;border-color:#b8894a}\n.wpp .bc h5{margin:0;font-size:11.2px;font-weight:800;line-height:1.45;color:var(--ink)}\n.wpp .bc h5 .vip{font-size:8px;background:var(--gold);color:#fff;border-radius:4px;padding:0 4px;vertical-align:middle}\n.wpp .bc small{display:block;font-size:9px;color:var(--gold);font-weight:600;line-height:1.3}\n.wpp .bc p{margin:2px 0 0;font-size:9.4px;color:var(--grey);line-height:1.5}\n.wpp .bc ul{margin:3px 0 0;padding:0;font-size:8.9px;color:var(--grey);line-height:1.45;text-align:right}\n.wpp .bc ul li{padding-right:9px;margin:1px 0}\n.wpp .bc ul li::before{top:.62em;width:3.5px;height:3.5px}\n.wpp .session{padding:9px 13px;gap:11px}\n.wpp .session .ic{width:38px;height:38px}\n.wpp .session b{font-size:12.6px}\n.wpp .session p{font-size:10.6px;line-height:1.6}\n.wpp .fee-strip{margin-top:5px;padding-top:5px}\n.wpp .bc .ic{width:40px;height:40px;box-shadow:0 0 0 3px #fff;margin-bottom:2px}\n.wpp .bc .ic svg{width:21px;height:21px}\n.wpp .bc h5{font-size:10.5px;line-height:1.4}\n.wpp .bc ul{font-size:8.4px;line-height:1.38}\n.wpp .bc p{font-size:8.8px}\n.wpp .br-cells{gap:9px}\n.wpp .br-ph{margin-bottom:2px;font-size:10px}\n.wpp .br-row{margin-bottom:4px}\n.wpp .bph{display:inline-block;margin:2px 0 1px;font-size:8.6px;font-weight:800;color:#9c7a45;background:#fbf3e4;border:1px solid #e8d5b5;border-radius:99px;padding:0 8px;line-height:1.7}\n.wpp .br-row{margin-bottom:8px}\n.wpp .br-row{margin-bottom:5px}.wpp .session{padding:8px 13px}.wpp .session b{margin-bottom:0}.wpp .fee-strip{font-size:10.4px}.wpp .fee-strip b{font-size:12px}\n.wpp .board{padding:0 22px}\n.wpp .fee-strip{display:block}\n.wpp .fee-strip em{font-size:9.6px}\n.wpp .pn{top:203px;font-size:8.5px;color:#b0a99e}\n.wpp .bc ul{text-align:right}\n.wpp .session .fee-strip b{display:inline;margin:0 3px}\n.wp-sel{width:100%;box-sizing:border-box;padding:11px 13px;border-radius:12px;border:1px solid rgba(212,190,158,.22);background:#131316;color:#F7EFE2;font:inherit;font-size:14px}\n.wp-scroll{max-height:300px;overflow-y:auto;padding-left:4px}\n.wp-sel-bar{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:0 0 16px}\n.wp-sel-btn{font-family:'Noto Kufi Arabic','WolfKufi',sans-serif}\n.wp-sync{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;margin-bottom:12px;border-radius:12px;background:#121215;border:1px solid rgba(212,190,158,.16);font-size:12.5px;color:#cfc8bc}\n.wp-sync button{font:inherit;font-size:12px;padding:6px 12px;border-radius:10px;border:1px solid rgba(212,190,158,.3);background:#1a1a1e;color:#F7EFE2;cursor:pointer;margin-inline-start:auto}\n.wp-sync-dot{width:9px;height:9px;border-radius:50%;background:#6b665e}\n.wp-sync-dot.on{background:#7fcf95;box-shadow:0 0 0 4px rgba(127,207,149,.15)}\n.wp-sync-dot.busy{background:#D4BE9E;animation:wpPulse 1.2s infinite}\n.wp-sync-err{width:100%;color:#f0a58a;font-size:12px;line-height:1.6}\n.wp-sync-form{width:100%;display:flex;flex-wrap:wrap;gap:8px}\n.wp-sync-form[hidden]{display:none}\n.wp-sync-form input{flex:1 1 180px;padding:9px 11px;border-radius:10px;border:1px solid rgba(212,190,158,.22);background:#131316;color:#F7EFE2;font:inherit;font-size:13px}\n.wp-sync-form button{margin:0}\n/* ---- v4: method from the site + centred pills ---- */\n.wpp .cr.wide{grid-column:1/-1}\n.wpp .cr h4{display:flex;align-items:center;gap:7px}\n.wpp .cr h4 .cn{font-size:10px;font-weight:800;color:var(--gold);border:1px solid var(--gold);border-radius:6px;padding:0 5px;height:18px;display:inline-flex;align-items:center;line-height:1}\n.wpp .seal-note{display:flex;align-items:center;gap:10px;margin-top:10px;padding:9px 14px;border-radius:12px;background:var(--sand);border:1px solid var(--line);font-size:11.4px;color:var(--ink);font-weight:600}\n.wpp .seal-note svg{color:var(--gold);flex:none}\n.wpp .opt-h .city,.wpp .chips span,.wpp .bph,.wpp .jph,.wpp .tag,.wpp .hide-note span{line-height:1.3}\n.wpp .opt-h .city{display:inline-flex;align-items:center;justify-content:center;height:28px;min-width:96px;padding:3px 20px 0;line-height:1;font-size:11.5px;white-space:nowrap}\n.wpp .chips span{display:inline-flex;align-items:center;justify-content:center;height:21px;padding:0 11px 2px;line-height:1;font-size:10.2px}\n.wpp .bph{display:inline-flex;align-items:center;justify-content:center;height:18px;padding:0 9px 2px;line-height:1}\n.wpp .funnel span{display:inline-flex;align-items:center;height:24px;padding:0 12px 2px;line-height:1}\n/* numbers inside values keep the value's size/colour and sit on the same line (not the label style) */\n.wpp .pf b span,.wpp .st b span,.wpp .det b span,.wpp .kv b span,.wpp .meta b span,.wpp .fee-strip b span{display:inline-block;font-size:inherit;color:inherit;font-weight:inherit;white-space:nowrap;line-height:inherit}\n.wpp .pf b{text-align:right}\n.wpp .st b{text-align:center}\n/* ---- v5: overall tidy-up: bigger text, aligned label/value rows, nothing overlapping ---- */\n.wpp .pn{display:none}\n.wpp{font-size:13px}\n.wpp .intro{font-size:12.6px}\n.wpp .card p{font-size:12px}\n.wpp .kv{grid-template-columns:96px 1fr;font-size:12px;align-items:start}\n.wpp .kv b{line-height:1.55}\n.wpp .lic p{font-size:11.8px}\n.wpp .cr h4{font-size:13px}\n.wpp .cr p{font-size:11.6px;line-height:1.65}\n.wpp .seal-note{font-size:12px}\n.wpp .pf span{font-size:11px}\n.wpp .pf b{font-size:16px}\n.wpp .note,.wpp .note.disc{font-size:10.8px;line-height:1.7}\n.wpp .hide-note{font-size:11.8px}\n.wpp .opt-h h3{font-size:15px}\n.wpp .st span{font-size:10.8px}\n.wpp .st b{font-size:14px}\n.wpp .st small{font-size:10px}\n.wpp .det{grid-template-columns:1fr 1fr;gap:4px 20px;font-size:11.6px}\n.wpp .det div{display:grid;grid-template-columns:auto 1fr;gap:6px;align-items:start;line-height:1.6}\n.wpp .det div>span{white-space:nowrap}\n.wpp .det b{font-weight:700}\n.wpp .chips{margin-top:8px}\n.wpp .chips span{font-size:10.8px;height:23px}\n.wpp .session b{font-size:13.4px}\n.wpp .session p{font-size:11.4px}\n.wpp .fee-strip{display:flex!important;align-items:center;flex-wrap:wrap;gap:4px 12px;margin-top:8px;padding:8px 12px;border:1px solid var(--gold);border-radius:12px;background:#fff}\n.wpp .fee-strip .fl{font-size:12px;font-weight:700;color:var(--ink)}\n.wpp .session .fee-strip b.famt{display:inline-block;font-size:22px;font-weight:800;color:var(--gold);line-height:1.2}\n.wpp .fee-strip em{font-style:normal;font-size:10.6px;color:var(--grey);flex-basis:100%}\n.wpp .bc h5{font-size:11.4px}\n.wpp .bc ul{font-size:9.4px;line-height:1.42}\n.wpp .bc p{font-size:9.6px}\n.wpp .bph{font-size:9.4px;height:19px}\n.wpp .session{align-items:center}\n.wpp .ss-tx{flex:1;min-width:0}\n.wpp .fee-box{flex:none;width:176px;text-align:center;border:1.5px solid var(--gold);border-radius:12px;background:#fff;padding:6px 10px}\n.wpp .fee-box span{display:block;font-size:11px;font-weight:700;color:var(--ink)}\n.wpp .session .fee-box b{display:block;font-size:24px;font-weight:800;color:var(--gold);line-height:1.25;margin:0}\n.wpp .fee-box em{display:block;font-style:normal;font-size:9.4px;color:var(--grey);line-height:1.45}\n.wpp .bc ul{font-size:9.1px}\n.wpp .br-row{margin-bottom:4px}\n.wpp .bc .ic{width:36px;height:36px}\n.wpp .bc .ic svg{width:19px;height:19px}\n.wpp .bc h5{font-size:11px;line-height:1.35}\n.wpp .bc ul{line-height:1.36}\n.wpp .session{padding:7px 12px;margin-bottom:8px}\n.wpp .session p{font-size:11px;line-height:1.55;margin:0}\n.wpp .board{padding:0 18px}\n.wpp .br-cells{gap:8px}\n.wpp .bc ul{font-size:9px}.wpp .br-row{margin-bottom:2px}.wpp .session{margin-bottom:6px}\n.wpp .bph{white-space:nowrap;font-size:8.8px;padding:0 7px 2px}\n/* ---- v6: letterhead on page 1 only; the other pages use the space ---- */\n.wpp.cont .ct{top:62px}\n.wpp .rh{position:absolute;top:24px;left:52px;right:52px;display:flex;justify-content:space-between;align-items:center;padding-bottom:6px;border-bottom:1px solid var(--line);font-size:10px;color:var(--mute);font-weight:600}\n.wpp .rh .ltr{color:var(--gold);font-weight:800;font-size:9.5px}\n/* journey page now has room: larger, easier text */\n.wpp.cont .bc .ic{width:46px;height:46px}\n.wpp.cont .bc .ic svg{width:24px;height:24px}\n.wpp.cont .bc h5{font-size:12.4px;line-height:1.45}\n.wpp.cont .bc ul{font-size:10.4px;line-height:1.55}\n.wpp.cont .bc p{font-size:10.6px}\n.wpp.cont .bph{font-size:9.8px;height:21px}\n.wpp.cont .br-row{margin-bottom:10px}\n.wpp.cont .session{padding:11px 15px;margin-bottom:12px}\n.wpp.cont .session p{font-size:12px}\n.wpp.cont .fee-box em{font-size:10px}\n.wpp.cont .bc ul li::before{width:4px;height:4px}\n.wpp.cont .bc .ic{width:42px;height:42px}\n.wpp.cont .bc .ic svg{width:22px;height:22px}\n.wpp.cont .bc h5{font-size:12px;line-height:1.4}\n.wpp.cont .bc ul{font-size:9.9px;line-height:1.48}\n.wpp.cont .br-row{margin-bottom:6px}\n.wpp.cont .session{padding:9px 14px;margin-bottom:10px}\n.wpp.cont .blk{margin-bottom:9px}.wpp .opt-h{padding:7px 14px}.wpp .opt-b{padding:9px 14px 10px}\n/* journey: short one-line descriptions, bigger and calmer */\n.wpp.cont .bc .ic{width:52px;height:52px;margin-bottom:5px}\n.wpp.cont .bc .ic svg{width:26px;height:26px}\n.wpp.cont .bc .ic .no{width:22px;height:22px;font-size:11px;top:-6px;right:-8px}\n.wpp.cont .bc h5{font-size:13.4px;line-height:1.45}\n.wpp.cont .bc p{font-size:11.6px;line-height:1.6;margin-top:4px;color:var(--grey)}\n.wpp.cont .bc small{font-size:10.4px}\n.wpp.cont .bph{font-size:10.2px;height:22px;margin:4px 0 0}\n.wpp.cont .br-row{margin-bottom:22px}\n.wpp.cont .session{padding:12px 16px;margin-bottom:18px}\n.wpp.cont .br-row{margin-bottom:17px}\n/* separate box: actions during and after the sale */\n.wpp .extras{margin-top:16px;border:1px solid var(--line);border-top:3px solid var(--gold);border-radius:14px;padding:11px 14px 12px;background:#fff}\n.wpp .ex-h{font-size:14px;font-weight:800;margin:0 0 9px;color:var(--ink)}\n.wpp .ex-g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}\n.wpp .ex-c{display:flex;gap:10px;align-items:flex-start;background:var(--sand);border-radius:12px;padding:9px 11px}\n.wpp .ex-c .ic{width:40px;height:40px;border-radius:50%;background:#fff;border:1.4px solid var(--gold);color:var(--gold);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .ex-c .ic svg{width:21px;height:21px}\n.wpp .ex-c h5{margin:0 0 2px;font-size:12.4px;font-weight:800;line-height:1.4}\n.wpp .ex-c h5 .vip{font-size:8.5px;background:var(--gold);color:#fff;border-radius:4px;padding:0 4px;vertical-align:middle}\n.wpp .ex-c p{margin:0;font-size:10.8px;color:var(--grey);line-height:1.55}\n.wpp.cont .br-row{margin-bottom:20px}\n.wpp.cont .br-row{margin-bottom:16px}.wpp .extras{margin-top:12px}\n/* journey page: bigger and airier; extras on their own page */\n.wpp.cont .board{padding:0 26px}\n.wpp.cont .br-cells{gap:26px}\n.wpp.cont .br-row{margin-bottom:46px}\n.wpp.cont .bc .ic{width:62px;height:62px;margin-bottom:8px}\n.wpp.cont .bc .ic svg{width:31px;height:31px}\n.wpp.cont .bc .ic .no{width:25px;height:25px;font-size:12px;top:-6px;right:-9px}\n.wpp.cont .bc h5{font-size:14.4px;line-height:1.5}\n.wpp.cont .bc p{font-size:12.4px;line-height:1.65;margin-top:5px}\n.wpp.cont .bph{font-size:10.6px;height:23px;margin-top:5px}\n.wpp.cont .session{margin-bottom:30px;padding:14px 18px}\n.wpp .extras{margin-top:6px;border:0;padding:0;background:none}\n.wpp .ex-g{grid-template-columns:1fr;gap:14px}\n.wpp .ex-c{padding:16px 18px;gap:16px;align-items:center;border:1px solid var(--line);border-right:3px solid var(--gold)}\n.wpp .ex-c .ic{width:56px;height:56px}\n.wpp .ex-c .ic svg{width:28px;height:28px}\n.wpp .ex-c h5{font-size:15px;margin-bottom:4px}\n.wpp .ex-c p{font-size:12.6px}\n.wpp .next h4{font-size:14px}.wpp .next p{font-size:12.4px}.wpp .next{padding:12px 16px}\n/* matcher: client details box */\n.wmc{margin:0 0 18px;padding:14px 16px;border:1px solid rgba(212,190,158,.22);border-radius:16px;background:rgba(255,255,255,.02)}\n.wmc-h{font-size:14px;font-weight:700;color:#F7EFE2;margin-bottom:10px}\n.wmc-h small{font-weight:500;color:#958F86;font-size:12px;margin-inline-start:6px}\n.wmc-g{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}\n@media (max-width:900px){.wmc-g{grid-template-columns:1fr 1fr}}\n@media (max-width:520px){.wmc-g{grid-template-columns:1fr}}\n.wmc-f span{display:block;font-size:12px;color:#B9B2A6;margin-bottom:5px}\n.wmc-f input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:1px solid rgba(212,190,158,.22);background:#131316;color:#F7EFE2;font:inherit;font-size:14px;outline:none}\n.wmc-f input:focus{border-color:#D4BE9E}\n/* PDF: payback row */\n.wpp .det .pb b{color:var(--gold)}\n.wpp .det .pb small{color:var(--mute);font-weight:500;font-size:9.6px}\n.wpp .meta .mr b{max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.wpp .det div{line-height:1.5}.wpp .det{margin-top:6px}.wpp .chips{margin-top:6px}\n.wpp .opt-b{padding:8px 14px 9px}\n.wm-console-grid > .wmc{grid-column:1/-1;order:-1;margin:0 0 4px}\n\n.wp-rio-fields{flex-basis:100%;margin-top:10px;max-height:60vh;overflow:auto;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:10px}\n.wp-rio-fields .wp-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}\n.wp-rio-fields table{width:100%;border-collapse:collapse;font-size:12.5px}\n.wp-rio-fields th,.wp-rio-fields td{border-bottom:1px solid rgba(255,255,255,.1);padding:5px 6px;text-align:start;vertical-align:top}\n.wp-rio-fields th{position:sticky;top:0;background:#2b2b2d}\n/* Respond.io fields section */\n.rf-box{margin:14px 0 4px;border:1px solid rgba(212,190,158,.35);border-radius:12px;padding:8px 12px;background:rgba(212,190,158,.05)}\n.rf-box summary{cursor:pointer;font-weight:800;color:#D4BE9E;padding:4px 0}\n.rf-box summary small{display:block;font-weight:500;color:#958F86;font-size:11.5px;margin-top:2px}\n.rf-st{margin:10px 0 4px;font-weight:800;font-size:12.5px;color:#e9e3d8;border-bottom:1px dashed rgba(255,255,255,.15);padding-bottom:3px}\n.rf-grid .rf-wide{grid-column:1/-1}\n.rf-grid textarea{width:100%;font:inherit;background:inherit;color:inherit;border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:8px}\n.wpp .rf-rep{margin-top:10px}\n.wpp .rf-kv{grid-template-columns:repeat(2,auto 1fr)!important;column-gap:14px}\n.rf-grid textarea{box-sizing:border-box}\n\n/* ---------- PDF additions ---------- */\n.wpp .jg-about{margin-bottom:12px}\n.wpp .jg-about h3{font-size:15px;color:#fff;margin:2px 0 6px}\n.wpp .jg-nums{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}\n.wpp .jg-nums div{text-align:center;border-radius:11px;background:rgba(232,201,154,.1);padding:8px 4px}\n.wpp .jg-nums b{display:block;font-size:20px;color:var(--gold2);line-height:1.2}\n.wpp .jg-nums span{font-size:10.5px;color:#d9d2c6}\n.wpp .jg-co3{grid-template-columns:repeat(3,1fr)}\n.wpp .card-h{display:flex;align-items:center;gap:9px;margin-bottom:5px}\n.wpp .card-h .ci{width:34px;height:34px;border-radius:10px;background:var(--sand);color:var(--gold);display:flex;align-items:center;justify-content:center;flex:none}\n.wpp .jg-co3 .card h3{font-size:13px}\n.wpp .jg-vm{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}\n.wpp .jg-vm div{border-right:3px solid var(--gold);padding:2px 12px 0 0}\n.wpp .jg-vm h4{font-size:13px;color:var(--gold)}\n.wpp .jg-vm p{font-size:11.6px;color:var(--grey);margin:2px 0 0}\n.wpp .jg-feat{display:grid;grid-template-columns:1fr 1fr;gap:9px}\n.wpp .jg-h4{font-size:13.5px;margin:14px 0 7px;color:var(--ink)}\n.wpp .jg-chips span{font-size:11px;padding:3px 12px}\n.wpp .jg-dist{display:grid;grid-template-columns:repeat(6,1fr);gap:7px}\n.wpp .jg-dist div{border-radius:11px;background:var(--sand);border:1px solid var(--line);text-align:center;padding:8px 4px}\n.wpp .jg-dist b{display:block;font-size:15px;color:var(--gold)}\n.wpp .jg-dist span{font-size:10.5px;color:var(--grey)}\n.wpp .jg-p .opt-h h3 .ltr{color:var(--gold2)}\n.wpp .jg-specs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 14px;margin-top:10px;font-size:11.6px}\n.wpp .jg-specs div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px dashed var(--line);padding:3px 0}\n.wpp .jg-specs span{color:var(--mute)}\n.wpp .jg-specs b{font-weight:700}\n.wpp .jg-info{margin-top:9px;font-size:11.4px;background:var(--sand);border-radius:10px;padding:6px 11px;color:var(--ink)}\n.wpp .jg-lead{margin:11px 0 4px;font-size:12px;color:var(--grey)}\n.wpp .jg-secs{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;margin-top:6px}\n.wpp .jg-sc h5{margin:0 0 2px;font-size:12px;color:var(--gold)}\n.wpp .jg-sc ul{margin:0;padding:0 15px 0 0;font-size:11.2px;color:var(--grey);line-height:1.65}\n.wpp .jg-sc li::marker{color:var(--gold)}\n.wpp .jg-ph{margin-top:2px}\n.wpp .jg-big{border-radius:14px;overflow:hidden;height:310px;background:var(--sand);margin-top:12px}\n.wpp .jg-big img,.wpp .jg-grid img{width:100%;height:100%;object-fit:cover;display:block}\n.wpp .jg-grid{display:grid;gap:7px;margin-top:7px}\n.wpp .ct>.blk:first-child .jg-big{margin-top:0}\n.wpp .jg-grid.g1{grid-template-columns:1fr}.wpp .jg-grid.g2{grid-template-columns:1fr 1fr}.wpp .jg-grid.g3{grid-template-columns:repeat(3,1fr)}\n.wpp .jg-grid div{height:150px;border-radius:11px;overflow:hidden;background:var(--sand)}\n.wpp .jg-grid.g1 div{height:200px}\n.wpp .jg-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-top:14px}\n.wpp .jg-steps div{border:1px solid var(--line);border-radius:13px;padding:12px 10px;text-align:center}\n.wpp .jg-steps i{font-style:normal;display:flex;width:30px;height:30px;margin:0 auto 6px;border-radius:50%;background:#2b2b2d;color:var(--gold2);align-items:center;justify-content:center;font-weight:800}\n.wpp .jg-steps b{display:block;font-size:12.4px}\n.wpp .jg-steps span{font-size:10.8px;color:var(--grey)}\n.wpp .next{border-radius:14px;padding:13px 16px;background:linear-gradient(180deg,#fbf6ee,#fff);border:1.5px solid var(--gold)}\n.wpp .next h4{font-size:14px;margin-bottom:3px}\n.wpp .next p{margin:0;font-size:12px;color:var(--grey)}\n\n/* ---- roomier, bolder layout (Jericho offers) ---- */\n.wpp{font-weight:600;line-height:1.85}\n.wpp p,.wpp li,.wpp span{font-weight:600}\n.wpp b,.wpp strong,.wpp h3,.wpp h4,.wpp h5{font-weight:800}\n.wpp .sec{margin-bottom:14px;font-size:18px}\n.wpp .intro{font-size:13px;line-height:1.95;margin-bottom:14px;color:#4b4c4e}\n.wpp .jg-about{padding:16px 18px;margin-bottom:16px}\n.wpp .jg-ab-top{display:flex;align-items:center;gap:14px;margin-bottom:6px}\n.wpp .jg-logo{width:96px;height:96px;object-fit:contain;flex:none;background:#f6eee2;border-radius:16px;padding:8px}\n.wpp .jg-about p{font-size:12.4px;line-height:1.9;color:#e6dfd3}\n.wpp .jg-nums{gap:10px;margin-top:12px}\n.wpp .jg-nums div{padding:10px 4px}\n.wpp .jg-co3{gap:12px;margin-bottom:4px}\n.wpp .jg-co3 .card{padding:14px 15px}\n.wpp .jg-co3 .card p{font-size:12px;line-height:1.8;margin-top:4px}\n.wpp .jg-vm{gap:16px;margin-top:16px}\n.wpp .jg-vm p{font-size:12.2px;line-height:1.9;color:#4b4c4e}\n.wpp .jg-h1s{display:block;font-size:15px;font-weight:700;color:var(--gold);margin-top:2px}\n.wpp .jg-brand{display:flex;flex-direction:column;gap:22px;align-items:center;padding-top:8px}\n.wpp .mapfr{width:96%;box-sizing:border-box;padding:4px;border-radius:16px;background:linear-gradient(160deg,#efe4d4,#fbf7f1 60%,#fff);border:1px solid #e3d3bd;box-shadow:0 12px 26px -22px rgba(58,58,58,.35)}\n.wpp .mapfr-in{border:0;border-radius:13px;padding:0}\n.wpp .mapfr img{display:block;width:100%;height:auto;object-fit:cover;border-radius:13px}\n.wpp .jg-about{padding:11px 15px!important;margin-bottom:9px!important}.wpp .jg-ab-top{gap:12px!important;margin-bottom:2px!important}.wpp .jg-logo{width:70px!important;height:70px!important;padding:6px!important}\n.wpp .jg-about h3{font-size:14px!important;margin:2px 0 3px!important}.wpp .jg-about p{font-size:11.8px!important;line-height:1.75!important;margin:2px 0!important}\n.wpp .jg-nums{margin-top:7px!important;gap:8px!important}.wpp .jg-nums div{padding:6px 4px!important}.wpp .jg-nums b{font-size:18px!important}\n.wpp .jg-co3{gap:10px!important}.wpp .jg-co3 .card{padding:10px 13px!important}.wpp .jg-co3 .card p{font-size:11.4px!important;line-height:1.65!important}\n.wpp .jg-vm{margin-top:10px!important;gap:14px!important}.wpp .jg-vm p{font-size:11.4px!important;line-height:1.7!important}\n.wpp .rfx{border:1px solid #e3d6c3;border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 14px 30px -24px rgba(58,58,58,.45)}\n.wpp .rfx-h{display:flex;gap:12px;align-items:center;background:#3a3a3a;padding:14px 20px}\n.wpp .rfx-h i{width:4px;height:34px;border-radius:3px;background:#c9a97f;flex:none}\n.wpp .rfx-h h3{margin:0;font-size:18px;color:#fff;line-height:1.3}.wpp .rfx-h small{display:block;font-size:10.6px;color:#e4d3bb}\n.wpp .rfx-g{display:grid;grid-template-columns:1fr 1fr}\n.wpp .rfx-c{display:flex;flex-direction:column;gap:2px;padding:10px 20px;border-bottom:1px solid #eee3d3}\n.wpp .rfx-c:nth-child(odd){border-left:1px solid #eee3d3}\n.wpp .rfx-c:nth-child(4n+1),.wpp .rfx-c:nth-child(4n+2){background:#faf6f0}\n.wpp .rfx-c:last-child:nth-child(odd){grid-column:1/-1;border-left:0}\n.wpp .rfx-c span{font-size:10.6px;color:#8a8580}.wpp .rfx-c b{align-self:flex-start;font-size:14px;font-weight:800;color:#3a3a3a;line-height:1.5}\n.wpp .jg-gate{margin:4px 0 16px;border-radius:16px;overflow:hidden;position:relative}\n.wpp .jg-gate img{width:100%;height:250px;object-fit:cover;display:block}\n.wpp .jg-gate figcaption{position:absolute;bottom:0;left:0;right:0;padding:18px 16px 10px;background:linear-gradient(180deg,transparent,rgba(20,18,15,.85));color:#fff;font-size:12.5px;font-weight:800}\n.wpp .jg-feat{gap:12px;margin-bottom:6px}\n.wpp .jg-feat .cr{padding:10px 13px}\n.wpp .jg-feat .cr h4{font-size:13.4px;margin-bottom:3px}\n.wpp .jg-feat .cr p{font-size:11.8px;line-height:1.8;color:#4b4c4e}\n.wpp .jg-h4{margin:14px 0 8px;font-size:14.5px}\n.wpp .jg-chips{gap:7px}\n.wpp .jg-chips span{font-size:11.5px;padding:4px 13px}\n.wpp .jg-dist{gap:9px}\n.wpp .jg-dist div{padding:10px 4px}\n.wpp .jg-dist b{font-size:16px}\n.wpp .jg-dist span{font-size:11px}\n.wpp .jg-p .opt-b{padding:14px 16px 16px}\n.wpp .jg-p .stats{gap:10px}\n.wpp .jg-p .st{padding:9px 8px}\n.wpp .jg-p .st span{font-size:10.6px}\n.wpp .jg-p .st b{font-size:14.6px}\n.wpp .jg-p .st small{font-size:10px}\n.wpp .jg-specs{gap:8px 22px;margin-top:14px;font-size:12.2px}\n.wpp .jg-specs div{padding:5px 0}\n.wpp .jg-lead{margin:16px 0 8px;font-size:12.6px;line-height:1.95;color:#4b4c4e}\n.wpp .jg-secs{gap:10px 22px;margin-top:8px}\n.wpp .jg-sc h5{font-size:13px;margin-bottom:4px}\n.wpp .jg-sc ul{font-size:12px;line-height:1.9;color:#4b4c4e}\n.wpp .jg-big{margin-top:16px}\n.wpp .jg-grid{gap:10px;margin-top:10px}\n.wpp .jg-steps{gap:12px;margin-top:18px}\n.wpp .jg-steps div{padding:14px 10px}\n.wpp .jg-steps b{font-size:13px}\n.wpp .jg-steps span{font-size:11.4px}\n.wpp .next{padding:16px 18px}\n.wpp .next p{font-size:12.6px;line-height:1.9}\n.wpp .note{font-weight:600}\n.wpp .st b span,.wpp .st b .ltr{font-size:inherit!important;color:inherit!important;display:inline-block;line-height:inherit}\n.wpp .jg-p .st.price b{font-size:16px}\n/* dark company box: lighter beige text */\n.wpp .card.dark.jg-about .tag{background:#f3e6cf;color:#3a3127}\n.wpp .jg-about h3{color:#fff}\n.wpp .jg-about p{color:#f4eee4}\n.wpp .jg-nums div{background:rgba(255,244,226,.14)}\n.wpp .jg-nums b{color:#f6e3c2}\n.wpp .jg-nums span{color:#f1e9dc}\n/* page 1 = company only; page 2 = Jericho Gate only */\n.wpp .cover{margin-bottom:12px}\n.wpp .jg-about{padding:14px 16px;margin-bottom:12px}\n.wpp .jg-logo{width:84px;height:84px}\n.wpp .jg-co3 .card{padding:11px 13px}\n.wpp .jg-vm{margin-top:12px}\n.wpp .jg-gate img{height:215px}\n.wpp .jg-gate{margin:2px 0 12px}\n.wpp .jg-feat{gap:9px}\n.wpp .jg-feat .cr{padding:8px 12px}\n.wpp .jg-feat .cr p{line-height:1.65}\n.wpp .jg-h4{margin:11px 0 7px}\n/* property pages */\n.wpp .jg-pp .opt{margin-bottom:10px}\n.wpp .jg-pp .jg-big{margin-top:0;height:280px}\n.wpp .jg-pp .jg-big img{height:100%}\n.wpp .jg-pp .jg-grid div{height:120px}\n/* beige requested: #F3E5DA */\n.wpp .card.dark.jg-about .tag{background:#f3e5da;color:#2b2b2d}\n.wpp .jg-about h3,.wpp .jg-about p,.wpp .jg-nums b,.wpp .jg-nums span{color:#f3e5da}\n.wpp .jg-nums div{background:rgba(243,229,218,.12)}\n\n/* Tajawal (site font) + clearer company box */\n.wpp{font-size:13.4px}\n.wpp .jg-about p{font-size:13.6px;line-height:2;font-weight:600;color:#f3e5da}\n.wpp .jg-ab-top>div{flex:1;min-width:0}\n.wpp .card.dark.jg-about .tag{display:inline-block;width:auto;white-space:nowrap;padding:3px 14px;margin:0 0 8px;font-size:11px;line-height:1.6}\n.wpp .jg-about h3{display:block;font-size:16px;line-height:1.6;margin:0}\n.wpp .jg-logo{width:120px!important;height:120px!important;padding:6px}\n.wpp .jg-logo{width:112px!important;height:112px!important}\n.wpp .jg-about p{line-height:1.85;margin-bottom:4px}\n.wpp .jg-nums{margin-top:8px}\n.wpp .jg-nums div{padding:7px 4px}\n.wpp .jg-co3 .card{padding:9px 12px}\n.wpp .jg-vm{margin-top:10px}\n.wpp .jg-vm p{line-height:1.8}\n/* show whole photos (no cropping of wide / panoramic shots) */\n.wpp .jg-big,.wpp .jg-grid div{background:#f3e5da}\n.wpp .jg-big img,.wpp .jg-grid img{object-fit:contain!important}\n.wpp .jg-gate img{object-fit:contain;background:#14120f}\n.wpp .jg-big,.wpp .jg-grid div{background:transparent}\n.wpp .jg-gate img{object-fit:cover;background:none}\n.wpp .jg-grid{gap:10px}\n.wpp .jg-logo{display:block;position:relative;overflow:hidden;width:118px!important;height:118px!important;padding:0!important;border-radius:16px;background:#f6eee2}\n.wpp .jg-logo img{position:absolute;width:175%;height:175%;left:50%;top:50%;transform:translate(-50%,-49%);object-fit:contain}\n.wpp .jg-logo img{width:142%;height:142%;transform:translate(-49%,-45%)}\n.wpp .jg-logo img{width:116%;height:116%;transform:translate(-49%,-45%)}\n.wpp .rf-rep{margin:12px 0 0}\n.wpp .rf-rep .rf-kv{grid-template-columns:repeat(3,auto 1fr)!important;column-gap:12px;row-gap:2px}.wpp .rf-rep .card-h{margin-bottom:4px}\n.wpp .rf-rep{padding:22px 24px}\n.wpp .rf-rep h3{font-size:20px}\n.wpp .rf-rep .rf-kv{grid-template-columns:repeat(2,auto 1fr)!important;column-gap:22px;row-gap:12px;margin-top:10px}\n.wpp .rf-rep .rf-kv span{font-size:15px}\n.wpp .rf-rep .rf-kv b{font-size:17px}\n\n/* ---- Jericho Gate: my list + offer ---- */\n.jg-add{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 100%;margin-top:2px;font:inherit;font-size:.85rem;font-weight:700;padding:9px 12px;border-radius:12px;border:1px dashed rgba(232,220,200,.55);background:transparent;color:#e8dcc8;cursor:pointer;transition:.2s}\n.jg-add:hover{border-style:solid;background:rgba(232,220,200,.08)}\n.jg-on .jg-add{background:#e8dcc8;color:#111;border-style:solid}\narticle.property-card.jg-on{outline:2px solid rgba(232,220,200,.75);outline-offset:-2px}\n.jg-pop-add{display:block;width:100%;margin-top:12px;font:inherit;font-weight:800;font-size:.9rem;padding:10px;border-radius:12px;border:1.5px solid #b8894a;background:#fff;color:#8a6430;cursor:pointer}\n.jg-pop-add.on{background:#b8894a;color:#fff}\n.jg-tray{position:fixed;left:12px;right:12px;bottom:-200px;z-index:9990;max-width:1100px;margin:0 auto;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;border-radius:18px;background:rgba(18,18,20,.97);border:1px solid #c9b48f;box-shadow:0 14px 44px rgba(0,0,0,.55);color:#f4ede2;direction:rtl;transition:bottom .3s}\n.jg-tray.on{bottom:92px}\n.jg-tray .tr-l{flex:1;min-width:180px;font-size:.88rem}\n.jg-tray .tr-l>b{color:#e8dcc8;font-size:1.1rem}\n.jg-tray .tr-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}\n.jg-tray .tr-chips span{font-size:.75rem;border:1px solid rgba(232,220,200,.3);border-radius:99px;padding:2px 6px 2px 10px;direction:ltr}\n.jg-tray .tr-chips i{font-style:normal;cursor:pointer;margin-inline-start:6px;color:#a39a8c}\n.jg-tray .tr-r{display:flex;gap:8px;flex-wrap:wrap}\n.jg-tray .jgb{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:.85rem;font-weight:700;padding:9px 14px;border-radius:12px;border:1px solid rgba(232,220,200,.45);background:transparent;color:#f4ede2;cursor:pointer;white-space:nowrap}\n.jg-tray .jgb.wa{background:#25D366;border-color:#25D366;color:#fff}\n.jg-tray .jgb.gold{background:#D4BE9E;border-color:#D4BE9E;color:#111}\n.jg-tray .jgb.x{color:#a39a8c}\n.jg-tray .jgb[disabled]{opacity:.6;cursor:wait}\n.jg-ord{display:flex;align-items:center;gap:6px}\n.jg-ord .mv{margin-inline-start:8px;display:flex;gap:3px}\n.jg-ord .mv button{font:inherit;font-size:.7rem;width:26px;height:24px;border-radius:7px;border:1px solid rgba(212,190,158,.3);background:transparent;color:#D4BE9E;cursor:pointer}\n.jg-ord .mv button[disabled]{opacity:.3}\n#wpPlanModal .wp-sync{margin-top:12px}\n@media(max-width:640px){.jg-tray{padding:10px 12px}.jg-tray.on{bottom:84px}.jg-tray .tr-r{width:100%}.jg-tray .jgb{flex:1;justify-content:center;padding:9px 8px;font-size:.8rem}}\n"; document.head.appendChild(css); }
    wrap('renderReadyCards', 'readyGrid', 'r:'); wrap('renderShellCards', 'shellGrid', 's:'); wrap('renderLandsCards', 'landsGrid', 'l:');
    try { var D = siteData(); tag('readyGrid', 'r:', D.ready); tag('shellGrid', 's:', D.shell); tag('landsGrid', 'l:', D.lands); } catch (e) {}
    mallPopup(); renderTray();
    var t = document.createElement('div'); t.id = 'wpToast'; t.className = 'wp-toast'; document.body.appendChild(t);

  }
  window.jgOffer = { pick: function (k) { picked = k.slice(); save(); paint(); renderTray(); }, items: function () { refresh(); return ITEMS; }, build: function (rec) { return buildPdf(rec); } };
  if (document.readyState === 'complete') mount(); else window.addEventListener('load', mount);

})();
