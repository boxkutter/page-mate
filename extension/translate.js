// Translating on the page you are looking at: the whole page in place (with a way back to the original), or just the text you
// selected in a small card. Started from the right-click menu or the shortcut; the extension's background script holds the
// settings and does the talking to the translator (see translate-core.js), so this file never contacts a server itself.
(() => {
  const previous = window.__ktPage;
  if (previous) {
    let alive = false;
    try { alive = previous.isAlive(); } catch (_) {}
    if (alive) return;
    try { previous.teardown(); } catch (_) {}
  }
  document.getElementById('kt-host')?.remove();

  // Text inside these is left alone: code, form fields, and anything the page marks "do not translate".
  const SKIP = 'script,style,noscript,template,textarea,code,pre,kbd,samp,svg,canvas,math,[translate="no"],.notranslate,[contenteditable]:not([contenteditable="false"])';
  const MAX_SELECTION = 15000;
  const MAX_LATER = 3000;            // text nodes translated after the first pass (content the page adds later), per page

  let dead = false;
  const cleanups = [];
  const send = async msg => { try { return await chrome.runtime.sendMessage(msg); } catch (_) { return null; } };
  const hasLetters = s => /\p{L}/u.test(s);

  // ---------- the little UI (banner for a page, card for a selection) ----------

  let host = null, root = null, panel = null, onClose = null;

  const CSS = `
    :host { all: initial; }
    .box { position: fixed; z-index: 2147483647; box-sizing: border-box; font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #e8efee; background: #16201f; border: 1px solid #2c3b3a; border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.45); padding: 10px 12px;
      max-width: min(440px, calc(100vw - 24px)); }
    .banner { top: 12px; right: 12px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; }
    .card { min-width: 220px; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #3fbfb5; flex: none; }
    .dot.busy { animation: pulse 1s infinite ease-in-out; } .dot.err { background: #f08a7d; }
    @keyframes pulse { 50% { opacity: .3; } }
    .label { color: #9fb3b1; font-size: 12px; margin-bottom: 6px; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 42vh; overflow: auto; user-select: text; font-size: 14px; }
    .err { color: #f08a7d; }
    .row { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
    .grow { flex: 1; }
    button { font: inherit; font-weight: 600; border: 0; border-radius: 8px; padding: 5px 11px; cursor: pointer; background: #3fbfb5; color: #0d1514; }
    button:hover { background: #57d0c6; }
    button.ghost { background: transparent; color: #3fbfb5; border: 1px solid #2c3b3a; }
    button.ghost:hover { background: #1d2b2a; }
    button.x { background: transparent; color: #9fb3b1; padding: 2px 7px; font-size: 16px; line-height: 1; }
  `;

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'kt-host';
    root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);
    document.documentElement.appendChild(host);
  }
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) el.append(k);
    return el;
  }
  const btn = (label, fn, cls = '') => h('button', { type: 'button', class: cls, onclick: fn }, label);
  const settingsBtn = () => btn('Open settings', () => send({ type: 'kr-open-options', section: 'translation' }), 'ghost');

  // Replaces whatever is showing. kind: 'banner' | 'card'.
  function showPanel(kind, kids, { closed } = {}) {
    ensureHost();
    if (panel) panel.remove();
    if (onClose && kind !== 'card') { const f = onClose; onClose = null; f(); }
    panel = h('div', { class: 'box ' + kind, role: 'status', 'aria-live': 'polite' }, ...kids);
    root.append(panel);
    if (closed) onClose = closed;
    return panel;
  }
  function hidePanel() {
    if (panel) panel.remove();
    panel = null;
    if (host) host.remove();
    host = null;
    if (onClose) { const f = onClose; onClose = null; f(); }
  }
  const dot = cls => h('span', { class: 'dot ' + (cls || '') });
  const closeBtn = () => btn('×', hidePanel, 'x');
  let noteTimer = null;
  function banner(text, { busy, err, buttons = [], autoHide } = {}) {
    clearTimeout(noteTimer);
    showPanel('banner', [dot(busy ? 'busy' : err ? 'err' : ''), h('span', { class: err ? 'err' : '' }, text), ...buttons, closeBtn()]);
    if (autoHide) noteTimer = setTimeout(() => { if (panel && panel.classList.contains('banner')) hidePanel(); }, autoHide);
  }
  const errorButtons = r => (r && r.setup ? [settingsBtn()] : []);

  // ---------- translating the page ----------

  const records = new Map();      // text node -> { src, tr, shown, lead, trail }: what it said, what it says in translation, what it shows now
  let phase = 'idle';             // idle | working | on
  let showing = 'translated';     // translated | original
  let runToken = 0;
  let cancelled = false;
  let names = { from: '', to: '' };
  let reqParallel = 0;            // requests at once, from the settings (0: the default)
  let srcLang = '';               // the page's language (a code), once found, so the translator needn't guess for every piece of text
  let observer = null, flushTimer = null, later = 0;
  const pending = new Set();

  function textNodesIn(node) {
    const out = [];
    const skipCache = new Map();
    const skipped = el => {
      if (!el) return true;
      let v = skipCache.get(el);
      if (v === undefined) { v = el.closest(SKIP) !== null; skipCache.set(el, v); }
      return v;
    };
    const ok = n => !records.has(n) && hasLetters(n.data) && !skipped(n.parentElement);
    if (node.nodeType === Node.TEXT_NODE) return ok(node) ? [node] : [];
    if (node.nodeType !== Node.ELEMENT_NODE || node === host) return out;
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (ok(n)) out.push(n);
    return out;
  }

  // What is on screen (and about a screenful either side of it) is translated now; the rest only when it is scrolled towards, so a long
  // page costs what you actually read of it. A small remainder is just translated now, so there is nothing to wait for on short pages.
  const EAGER_CHARS = 4000;
  function partition(nodes) {
    const vh = window.innerHeight;
    const near = [], far = [];
    let farChars = 0;
    for (const n of nodes) {
      let r;
      try { r = n.parentElement.getBoundingClientRect(); } catch (_) { r = null; }
      if (r && r.width > 0 && r.bottom > -vh && r.top < vh * 2) near.push(n);
      else { far.push(n); farChars += n.data.length; }
    }
    if (farChars < EAGER_CHARS) near.push(...far.splice(0));
    return { near, far };
  }

  const lazy = new Map();         // element -> the text nodes in it waiting until it is scrolled near
  const ready = new Set();        // text nodes whose element has come near
  let seen = null, lazyTimer = null;
  function deferNodes(nodes) {
    if (!seen) seen = new IntersectionObserver(onSeen, { rootMargin: Math.max(400, window.innerHeight) + 'px 0px' });
    for (const n of nodes) {
      const el = n.parentElement;
      if (!el) continue;
      let list = lazy.get(el);
      if (!list) { list = []; lazy.set(el, list); seen.observe(el); }
      list.push(n);
    }
  }
  function onSeen(entries) {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const list = lazy.get(e.target);
      lazy.delete(e.target);
      seen.unobserve(e.target);
      if (list) for (const n of list) ready.add(n);
    }
    if (ready.size) { clearTimeout(lazyTimer); lazyTimer = setTimeout(flushReady, 150); }
  }
  async function flushReady() {
    if (dead) return;
    if (phase === 'working') { lazyTimer = setTimeout(flushReady, 250); return; }   // the first screenful is still being done
    const nodes = [...ready].filter(n => n.isConnected && !records.has(n) && hasLetters(n.data));
    ready.clear();
    if (!nodes.length || phase !== 'on' || showing !== 'translated') return;       // (showing the original: they're found again on "Show translation")
    await translateNodes(nodes, runToken, null);
  }
  function dropLazy() {
    if (seen) seen.disconnect();
    seen = null;
    lazy.clear(); ready.clear();
    clearTimeout(lazyTimer);
  }
  // Translates what is near the screen now and leaves the rest for when it is scrolled to. -> the result of the part done now
  async function translateSome(nodes, token, onProgress) {
    const { near, far } = partition(nodes);
    if (far.length) deferNodes(far);
    if (!near.length) return { ok: true, texts: [], detectedName: '' };
    return translateNodes(near, token, onProgress);
  }

  function show(rec, node, which) {
    const t = which === 'original' ? rec.src : rec.tr;
    if (t == null || node.data === t) { rec.shown = node.data; return; }
    rec.shown = t;
    node.data = t;
  }

  // Translates these text nodes and writes the result into them as it arrives. -> { ok, ... } from the client
  function translateNodes(nodes, token, onProgress) {
    const items = nodes.map(n => {
      const data = n.data;
      const lead = /^\s*/.exec(data)[0], trail = data.length > lead.length ? /\s*$/.exec(data)[0] : '';
      const rec = { src: data, tr: null, shown: data, lead, trail };
      records.set(n, rec);
      return { n, rec, core: data.slice(lead.length, data.length - trail.length) };
    });
    return KTClient.translate(items.map(i => i.core), {
      source: srcLang,
      parallel: reqParallel,
      isCancelled: () => cancelled || token !== runToken || dead,
      onProgress,
      onItem: (i, t) => {
        const { n, rec } = items[i];
        if (records.get(n) !== rec) return;
        rec.tr = rec.lead + t + rec.trail;
        if (showing !== 'translated') return;
        if (n.data !== rec.shown) { records.delete(n); return; }   // the page rewrote this text meanwhile: leave it to the next pass
        show(rec, n, 'translated');
      }
    });
  }

  function pageSample() {
    return (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 2500);
  }

  function doneBanner(autoHide = 0) {
    const title = showing === 'translated'
      ? 'Translated' + (names.from ? ' from ' + names.from : '') + (names.to ? ' to ' + names.to : '')
      : 'Showing the original';
    banner(title, { autoHide, buttons: [btn(showing === 'translated' ? 'Show original' : 'Show translation', toggleShowing, 'ghost')] });
  }

  function toggleShowing() { setShowing(showing === 'translated' ? 'original' : 'translated'); }

  async function setShowing(which) {
    showing = which;
    for (const [n, rec] of records) {
      if (!n.isConnected) { records.delete(n); continue; }
      if (n.data !== rec.shown) { records.delete(n); continue; }
      show(rec, n, which);
    }
    doneBanner();
    if (which === 'translated') flushLater(true);   // anything the page added while the original was showing
  }

  // auto: started by itself because the site is on the "always translate" list. It stays quiet unless it has something to do:
  // a page already in your language is left alone with no message, and the "Translated" banner fades away by itself.
  async function translatePage(auto = false) {
    if (phase === 'working') return;
    if (phase === 'on') { if (!auto) toggleShowing(); return; }
    if (!document.body) { if (!auto) banner('Found no text to translate here.', { autoHide: 4000 }); return; }
    const token = ++runToken;
    phase = 'working';
    cancelled = false;
    if (!auto) banner('Translating…', { busy: true, buttons: [btn('Stop', () => { cancelled = true; }, 'ghost')] });
    const chk = await send({ type: 'kt-check', sample: pageSample(), htmlLang: document.documentElement.lang || '' });
    if (token !== runToken || dead) return;
    if (!chk || !chk.ok) { phase = 'idle'; banner((chk && chk.error) || 'Couldn’t translate this page.', { err: true, buttons: errorButtons(chk) }); return; }
    names = { from: chk.langName || '', to: chk.targetName || '' };
    srcLang = chk.lang || '';
    reqParallel = chk.parallel || 0;
    if (chk.same) { phase = 'idle'; if (!auto) banner('This page already looks like ' + (names.to || 'your language') + '.', { autoHide: 4000 }); return; }
    const nodes = textNodesIn(document.body);
    if (!nodes.length) { phase = 'idle'; if (!auto) banner('Found no text to translate here.', { autoHide: 4000 }); return; }
    if (auto) banner('Translating…', { busy: true, buttons: [btn('Stop', () => { cancelled = true; }, 'ghost')] });
    showing = 'translated';
    const r = await translateSome(nodes, token, p => { if (token === runToken && panel) banner('Translating… ' + Math.round(p * 100) + '%', { busy: true, buttons: [btn('Stop', () => { cancelled = true; }, 'ghost')] }); });
    if (token !== runToken || dead) return;
    phase = 'on';
    if (r.ok) {
      names.from = names.from || r.detectedName || '';
      watchPage();
      doneBanner(auto ? 6000 : 0);
    } else if (r.cancelled) {
      watchPage();
      banner('Stopped. Part of the page is translated.', { buttons: [btn('Show original', () => setShowing('original'), 'ghost')] });
    } else {
      banner('Translation stopped: ' + r.error, { err: true, buttons: [...errorButtons(r), btn('Show original', () => setShowing('original'), 'ghost')] });
    }
  }

  // Pages that add text later (feeds, single-page apps) get that text translated too, while the translation is showing.
  function watchPage() {
    if (observer) return;
    observer = new MutationObserver(muts => {
      for (const m of muts) {
        if (m.type === 'characterData') {
          const rec = records.get(m.target);
          if (rec && m.target.data === rec.shown) continue;   // our own edit
          records.delete(m.target);
          pending.add(m.target);
        } else for (const a of m.addedNodes) pending.add(a);
      }
      if (pending.size) { clearTimeout(flushTimer); flushTimer = setTimeout(() => flushLater(false), 500); }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  async function flushLater(all) {
    if (phase !== 'on' || showing !== 'translated' || dead) { pending.clear(); return; }
    let nodes = [];
    if (all) { dropLazy(); nodes = textNodesIn(document.body); }
    else { for (const p of pending) if (p.isConnected) nodes.push(...textNodesIn(p)); }
    pending.clear();
    nodes = [...new Set(nodes)];
    if (!all) { nodes = nodes.slice(0, Math.max(0, MAX_LATER - later)); later += nodes.length; }
    if (!nodes.length) return;
    await translateSome(nodes, runToken, null);
  }

  // ---------- translating a selection ----------

  let cardToken = 0;
  const onKey = e => { if (e.key === 'Escape' && panel && panel.classList.contains('card')) hidePanel(); };
  const onDown = e => { if (panel && panel.classList.contains('card') && host && !e.composedPath().includes(host)) hidePanel(); };

  function place(card, rect) {
    const w = card.offsetWidth, hgt = card.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let left, top;
    if (rect && (rect.width || rect.height)) {
      left = Math.min(Math.max(12, rect.left), Math.max(12, vw - w - 12));
      top = rect.bottom + 8;
      if (top + hgt > vh - 12) top = rect.top - hgt - 8 >= 12 ? rect.top - hgt - 8 : Math.max(12, vh - hgt - 12);
    } else { left = Math.max(12, (vw - w) / 2); top = 16; }
    card.style.left = left + 'px';
    card.style.top = top + 'px';
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    ta.remove();
    return ok;
  }

  async function translateSelection(text) {
    text = String(text || '').trim().slice(0, MAX_SELECTION);
    if (!text) { banner('Select some text first, then choose “Translate selection”.', { autoHide: 4000 }); return; }
    const sel = window.getSelection();
    let rect = null;
    try { rect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null; } catch (_) {}
    const token = ++cardToken;
    const card = showPanel('card', [h('div', { class: 'label' }, 'Translating…')], { closed: () => { cardToken++; } });
    place(card, rect);
    const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const r = await KTClient.translate(lines, {});
    if (token !== cardToken || dead || !panel) return;
    if (!r.ok) {
      const c = showPanel('card', [h('div', { class: 'err' }, r.error || 'Couldn’t translate.'), h('div', { class: 'row' }, ...errorButtons(r), btn('Close', hidePanel, 'ghost'))], { closed: () => { cardToken++; } });
      place(c, rect);
      return;
    }
    const out = r.texts.join('\n');
    const label = (r.detectedName || 'Detected language') + ' → ' + (r.targetName || '') + (r.same ? ' (already in that language)' : '');
    const copy = btn('Copy', async () => { copy.textContent = (await copyText(out)) ? 'Copied' : 'Couldn’t copy'; setTimeout(() => { copy.textContent = 'Copy'; }, 1400); });
    const c = showPanel('card', [
      h('div', { class: 'label' }, label),
      h('div', { class: 'text' }, out),
      h('div', { class: 'row' }, copy, btn('Read aloud', () => send({ type: 'kn-read', chunks: r.texts }), 'ghost'), h('span', { class: 'grow' }), btn('Close', hidePanel, 'ghost'))
    ], { closed: () => { cardToken++; } });
    place(c, rect);
  }

  // ---------- wiring ----------

  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); cleanups.push(() => target.removeEventListener(type, fn, opts)); };
  on(document, 'keydown', onKey, true);
  on(document, 'mousedown', onDown, true);

  const selectedText = () => { const s = window.getSelection(); return s ? s.toString().trim() : ''; };

  const onMessage = (msg, _sender, sendResponse) => {
    if (!msg || dead) return;
    switch (msg.type) {
      case 'kt-ping': sendResponse({ alive: true, phase, showing }); return;
      case 'kt-page': translatePage(!!msg.auto); sendResponse(true); return;
      case 'kt-note': banner(String(msg.text || ''), { err: !!msg.err, autoHide: msg.err ? 9000 : 5000 }); sendResponse(true); return;
      case 'kt-selection': translateSelection(selectedText() || msg.text); sendResponse(true); return;
      case 'kt-auto': {   // the shortcut: the selection if there is one, otherwise the page
        const t = selectedText();
        if (t) translateSelection(t); else translatePage();
        sendResponse(true);
        return;
      }
    }
  };
  chrome.runtime.onMessage.addListener(onMessage);

  function isAlive() {
    try { return !dead && !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; }
  }

  function teardown() {
    dead = true;
    runToken++; cardToken++;
    if (observer) observer.disconnect();
    dropLazy();
    clearTimeout(flushTimer); clearTimeout(noteTimer);
    for (const fn of cleanups.splice(0)) { try { fn(); } catch (_) {} }
    try { chrome.runtime.onMessage.removeListener(onMessage); } catch (_) {}
    if (host) host.remove();
    if (window.__ktPage === api) window.__ktPage = null;
  }

  const api = { isAlive, teardown };
  window.__ktPage = api;
})();
