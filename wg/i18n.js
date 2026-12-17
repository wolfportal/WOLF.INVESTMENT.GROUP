/* WOLF site translation layer: fills in every Arabic text the page's own language files miss.
   Uses the shared language choice (localStorage 'wolf-lang': ar / en / ka / he).
   Dictionary: window.WG_I18N = { "Arabic source with {n} for numbers": [en, ka, he] } (wg-i18n-dict.js). */
(function () {
  var D = window.WG_I18N || {};
  var IDX = { en: 0, ka: 1, he: 2 };
  var AR = /[\u0600-\u06FF]/;
  var NUM = '([\\d\\u0660-\\u0669][\\d\\u0660-\\u0669,.]*)';
  var exact = {}, tpls = [];
  Object.keys(D).forEach(function (k) {
    if (k.indexOf('{n}') < 0 && k.indexOf('{p}') < 0) { exact[k] = D[k]; return; }
    var parts = k.split(/(\{n\}|\{p\})/), re = '^';
    parts.forEach(function (p) { re += p === '{n}' ? NUM : p === '{p}' ? '(.+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    tpls.push([new RegExp(re + '$'), D[k]]);
  });
  function norm(s) { return s.replace(/\s+/g, ' ').trim(); }
  function tr(s, li) {
    var n = norm(s); if (!n || !AR.test(n)) return null;
    var e = exact[n]; if (e) return e[li];
    for (var i = 0; i < tpls.length; i++) {
      var m = tpls[i][0].exec(n);
      if (m) { var k = 1; return tpls[i][1][li].replace(/\{n\}|\{p\}/g, function () { return m[k++]; }); }
    }
    return null;
  }
  function lang() { var l = (localStorage.getItem('wolf-lang') || 'ar').toLowerCase(); return IDX.hasOwnProperty(l) ? l : 'ar'; }
  function skip(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      if (e.nodeType === 1 && (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(e.tagName) || e.hasAttribute('data-wg-noi18n') || (e.classList && e.classList.contains('mall-embedded-wrap')))) return true;
    }
    return false;
  }
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  var busy = false;
  function doText(t, L) {
    if (t.__wgOut !== undefined && t.nodeValue !== t.__wgOut) { t.__wgOrig = undefined; t.__wgOut = undefined; }
    var orig = t.__wgOrig !== undefined ? t.__wgOrig : t.nodeValue;
    if (L === 'ar') { if (t.__wgOrig !== undefined && t.nodeValue !== orig) t.nodeValue = orig; t.__wgOut = undefined; return; }
    if (!AR.test(orig)) return;
    var out = tr(orig, IDX[L]); if (out == null) return;
    var lead = orig.match(/^\s*/)[0], trail = orig.match(/\s*$/)[0];
    out = lead + out + trail;
    t.__wgOrig = orig; t.__wgOut = out;
    if (t.nodeValue !== out) t.nodeValue = out;
  }
  function doAttrs(el, L) {
    var store = el.__wgAttr || (el.__wgAttr = {});
    ATTRS.forEach(function (a) {
      if (!el.hasAttribute(a)) return;
      var v = el.getAttribute(a);
      if (store[a] && v !== store[a].out) delete store[a];
      var orig = store[a] ? store[a].orig : v;
      if (L === 'ar') { if (store[a] && v !== orig) el.setAttribute(a, orig); delete store[a]; return; }
      if (!AR.test(orig)) return;
      var out = tr(orig, IDX[L]); if (out == null) return;
      store[a] = { orig: orig, out: out };
      if (v !== out) el.setAttribute(a, out);
    });
  }
  function run(root) {
    if (!document.body) return;
    var L = lang(); busy = true;
    root = root || document.body;
    if (root.nodeType === 3) { if (!skip(root.parentElement)) doText(root, L); busy = false; return; }
    if (root.nodeType !== 1 || skip(root)) { busy = false; return; }
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) { if (n.tagName === 'TEXTAREA') { doAttrs(n, lang()); return 2; } return (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.tagName) || n.hasAttribute('data-wg-noi18n') || n.classList.contains('mall-embedded-wrap')) ? 2 : 1; }
        return 1;
      }
    });
    if (root.nodeType === 1) doAttrs(root, L);
    var n; while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n, L); else doAttrs(n, L); }
    if (L !== 'ar' && document.title && AR.test(document.title)) { var tt = tr(document.title, IDX[L]); if (tt) { document.__wgTitle = document.__wgTitle || document.title; document.title = tt; } }
    if (L === 'ar' && document.__wgTitle) document.title = document.__wgTitle;
    busy = false;
  }
  window.wgI18nApply = function () { run(document.body); };
  var queued = [], timer = 0;
  function flush() { timer = 0; var q = queued; queued = []; q.forEach(function (n) { if (n.isConnected) run(n); }); }
  function boot() {
    run(document.body);
    new MutationObserver(function (ms) {
      if (busy) return;
      ms.forEach(function (m) {
        if (m.type === 'childList') m.addedNodes.forEach(function (n) { queued.push(n); });
        else if (m.type === 'characterData') queued.push(m.target);
        else if (m.type === 'attributes') queued.push(m.target);
      });
      if (!timer) timer = setTimeout(flush, 30);
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    // re-run after any language button the page already has
    document.addEventListener('click', function () { setTimeout(function () { run(document.body); }, 60); }, true);
    window.addEventListener('storage', function (e) { if (e.key === 'wolf-lang') run(document.body); });
    ['setLang', 'setMasterLang'].forEach(function (f) {
      var o = window[f]; if (typeof o !== 'function' || o.__wg) return;
      var w = function () { var r = o.apply(this, arguments); setTimeout(function () { run(document.body); }, 0); return r; };
      w.__wg = 1; window[f] = w;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // pages without their own language switcher (Georgia gallery, Why invest)
  window.wgSetLang = function (l) {
    localStorage.setItem('wolf-lang', l);
    var html = document.documentElement; html.lang = l; html.dir = (l === 'ar' || l === 'he') ? 'rtl' : 'ltr';
    document.querySelectorAll('.wg-ls button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-l') === l); });
    run(document.body);
  };
  if (document.querySelector('.wg-ls') || window.WG_OWN_SWITCH) {
    var l0 = lang(); if (l0 !== 'ar') { var h = document.documentElement; h.lang = l0; h.dir = l0 === 'he' ? 'rtl' : 'ltr'; }
    document.addEventListener('DOMContentLoaded', function () { window.wgSetLang(lang()); });
  }
})();
