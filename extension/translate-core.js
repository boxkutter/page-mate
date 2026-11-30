// Translation: the parts that don't touch a page. Shared by the background script, the settings page and the tests.
//
// Two kinds of translator can be used, and nothing is sent anywhere until the user picks one:
//   - 'libretranslate': a LibreTranslate server (or anything that speaks its API: POST {base}/translate) that the user runs
//     themselves. Page text goes to that server and nowhere else.
//   - 'google': Google Translate over the internet (the free web endpoint, no key). Page text goes to Google. This is not an
//     official, supported API, so it can change or start refusing requests; the settings page says so.
(function (root) {
  // [code, name]. The codes are LibreTranslate's; Google's spelling of the few that differ is in GOOGLE_CODE.
  const LANGS = [
    ['ar', 'Arabic'], ['az', 'Azerbaijani'], ['bg', 'Bulgarian'], ['bn', 'Bengali'], ['ca', 'Catalan'], ['cs', 'Czech'], ['da', 'Danish'],
    ['de', 'German'], ['el', 'Greek'], ['en', 'English'], ['eo', 'Esperanto'], ['es', 'Spanish'], ['et', 'Estonian'], ['fa', 'Persian'],
    ['fi', 'Finnish'], ['fr', 'French'], ['ga', 'Irish'], ['he', 'Hebrew'], ['hi', 'Hindi'], ['hu', 'Hungarian'], ['id', 'Indonesian'],
    ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['lt', 'Lithuanian'], ['lv', 'Latvian'], ['ms', 'Malay'], ['nb', 'Norwegian'],
    ['nl', 'Dutch'], ['pl', 'Polish'], ['pt', 'Portuguese'], ['ro', 'Romanian'], ['ru', 'Russian'], ['sk', 'Slovak'], ['sl', 'Slovenian'],
    ['sq', 'Albanian'], ['sv', 'Swedish'], ['th', 'Thai'], ['tl', 'Tagalog'], ['tr', 'Turkish'], ['uk', 'Ukrainian'], ['ur', 'Urdu'],
    ['vi', 'Vietnamese'], ['zh', 'Chinese (Simplified)'], ['zt', 'Chinese (Traditional)']
  ];
  const GOOGLE_CODE = { zh: 'zh-CN', zt: 'zh-TW', nb: 'no' };
  const GOOGLE_ORIGIN = 'https://translate.googleapis.com/*';
  const GOOGLE_URL = 'https://translate.googleapis.com/translate_a/single';
  const TIMEOUT_MS = 60000;
  const CACHE_MAX = 4000;
  const cache = new Map();   // remembered translations, in memory (gone when the browser stops the extension's background)
  let store = null;          // optionally also kept on this device: { getMany(keys) -> Map, putMany([[key, value]]), count(), clear() }
  const setStore = s => { store = s || null; };

  // ---------- languages ----------

  // Many spellings of a language (Chrome says "iw" for Hebrew, "zh-TW" for Traditional Chinese, a page says "en-GB") -> our code.
  function normLang(code) {
    const c = String(code || '').trim().toLowerCase().replace(/_/g, '-');
    if (!c || c === 'und' || c === 'auto' || c === 'x-default') return '';
    if (/^zh-(tw|hk|mo|hant)/.test(c)) return 'zt';
    if (c === 'zh' || c.startsWith('zh-')) return 'zh';
    const p = c.split('-')[0];
    return { iw: 'he', no: 'nb', nn: 'nb', fil: 'tl', in: 'id' }[p] || p;
  }
  function sameLang(a, b) {
    const x = normLang(a), y = normLang(b);
    return !!x && x === y;
  }
  function langName(code) {
    const n = normLang(code);
    const hit = LANGS.find(l => l[0] === n);
    return hit ? hit[1] : (n || '');
  }
  // The language to tell a translator the text is in, or '' to let it work that out (when we don't know, or it isn't one it offers).
  function sourceFor(code) {
    const n = normLang(code);
    return LANGS.some(l => l[0] === n) ? n : '';
  }
  const hasLetters = s => /\p{L}/u.test(String(s));

  // ---------- sites (translate every page of a site as you browse) ----------

  // "https://www.example.com/a?b" -> "example.com". '' for anything that isn't an ordinary web address (or is an IPv6 one).
  function siteHost(url) {
    let u;
    try { u = new URL(String(url)); } catch (_) { return ''; }
    if (!/^https?:$/.test(u.protocol)) return '';
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!h || h.includes(':') || h.includes('[')) return '';
    return h.replace(/^www\./, '');
  }
  const plainHost = h => /^\d+(\.\d+){3}$/.test(h) || !h.includes('.');   // an IPv4 address or "localhost": matches only itself
  // The permission / script match pattern for a site: the host and its subdomains (or just the host for an IP address).
  function sitePattern(host) {
    if (!host) return '';
    return plainHost(host) ? '*://' + host + '/*' : '*://*.' + host + '/*';
  }
  // Is this address on that site?
  function onSite(host, url) {
    const h = siteHost(url);
    if (!h || !host) return false;
    return h === host || (!plainHost(host) && h.endsWith('.' + host));
  }

  // ---------- addresses ----------

  // Accepts "192.168.1.50:5000", "http://host:5000", ".../translate" and returns the base the API hangs off.
  function apiBase(raw) {
    let u = String(raw || '').trim();
    if (!u) throw new Error('No translation server address set');
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u) && !/^https?:\/\//i.test(u)) throw new Error('Invalid translation server address');
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    const p = new URL(u);
    if (!/^https?:$/.test(p.protocol) || !p.hostname) throw new Error('Invalid translation server address');
    const path = p.pathname.replace(/\/+$/, '').replace(/\/(translate|languages|detect)$/, '');
    return p.origin + path;
  }
  // The permission pattern the browser must grant before the extension may talk to this translator.
  function origin(cfg) {
    return cfg.provider === 'google' ? GOOGLE_ORIGIN : new URL(apiBase(cfg.url)).origin + '/*';
  }

  // ---------- talking to the translators ----------

  function sig(signal, ms = TIMEOUT_MS) {
    const t = AbortSignal.timeout(ms);
    return signal ? AbortSignal.any([signal, t]) : t;
  }
  function httpError(status, detail) {
    const e = new Error(detail || ('The translator replied ' + status));
    e.status = status;
    e.detail = detail || '';
    return e;
  }
  const retryable = e => !!e && e.name !== 'AbortError' && (e.name === 'TimeoutError' || e.status === 429 || e.status >= 500 || /Failed to fetch|NetworkError|Load failed/i.test(e.message || ''));
  const delay = ms => new Promise(r => setTimeout(r, ms));
  async function retrying(fn, signal) {
    try { return await fn(); } catch (e) {
      if (!retryable(e) || (signal && signal.aborted)) throw e;
      await delay(700);
      return fn();
    }
  }

  // texts -> { texts, detected }. LibreTranslate takes the whole list in one request.
  // cfg.source (when known) saves the server working out the language of every piece of text, which takes time of its own. If the
  // server doesn't take that language (not installed, say), it is asked again with 'auto'.
  async function libre(cfg, texts, target, f, signal) {
    const ask = async source => {
      const body = { q: texts, source, target, format: 'text' };
      if (cfg.key) body.api_key = cfg.key;
      const res = await f(apiBase(cfg.url) + '/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: sig(signal) });
      let data = null;
      try { data = await res.json(); } catch (_) {}
      return { res, data };
    };
    let { res, data } = await ask(cfg.source || 'auto');
    if (!res.ok && res.status === 400 && cfg.source) ({ res, data } = await ask('auto'));
    if (!res.ok) throw httpError(res.status, data && (data.error || data.message) ? String(data.error || data.message) : '');
    let out = data && data.translatedText;
    if (typeof out === 'string') out = [out];
    if (!Array.isArray(out) || out.length !== texts.length) throw new Error('The translation server sent back something unexpected. Is the address a LibreTranslate server?');
    let det = data.detectedLanguage;
    if (Array.isArray(det)) det = det[0];
    return { texts: out.map(String), detected: (det && det.language) || '' };
  }

  // Google's web endpoint takes one piece of text, so a list is sent as lines and split again afterwards.
  // -> null when the lines didn't come back one for one (the caller then sends the texts one at a time).
  async function google(cfg, texts, target, f, signal) {
    const flat = texts.map(t => String(t).replace(/\s*\n\s*/g, ' '));
    const tl = GOOGLE_CODE[target] || target;
    const res = await f(GOOGLE_URL + '?client=gtx&sl=auto&dt=t&tl=' + encodeURIComponent(tl), {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: 'q=' + encodeURIComponent(flat.join('\n')), signal: sig(signal)
    });
    if (!res.ok) throw httpError(res.status, res.status === 429 ? 'Google is limiting requests from this connection. Wait a while, or use your own LibreTranslate server.' : '');
    let data;
    try { data = await res.json(); } catch (_) { throw new Error('Google Translate sent back something unexpected.'); }
    if (!data || !Array.isArray(data[0])) throw new Error('Google Translate sent back something unexpected.');
    const joined = data[0].map(s => (s && typeof s[0] === 'string') ? s[0] : '').join('');
    const detected = typeof data[2] === 'string' ? data[2] : '';
    if (flat.length === 1) return { texts: [joined.replace(/\s*\n+\s*/g, ' ').trim()], detected };
    let parts = joined.split('\n');
    if (parts.length === flat.length + 1 && parts[parts.length - 1] === '') parts = parts.slice(0, -1);
    return parts.length === flat.length ? { texts: parts.map(p => p.trim()), detected } : null;
  }

  async function fetchBatch(cfg, texts, target, f, signal) {
    if (cfg.provider === 'google') {
      const r = await retrying(() => google(cfg, texts, target, f, signal), signal);
      if (r) return r;
      const out = new Array(texts.length);
      let detected = '', next = 0;
      const worker = async () => {
        while (next < texts.length) {
          const i = next++;
          const one = await retrying(() => google(cfg, [texts[i]], target, f, signal), signal);
          out[i] = one.texts[0];
          detected = detected || one.detected;
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      return { texts: out, detected };
    }
    return retrying(() => libre(cfg, texts, target, f, signal), signal);
  }

  const keyOf = (cfg, target, t) => (cfg.provider === 'google' ? 'g' : 'l' + apiBase(cfg.url) + '\u0001' + (cfg.source || 'auto')) + '\u0001' + target + '\u0001' + t;
  function remember(k, v) {
    cache.set(k, v);
    if (cache.size > CACHE_MAX) { let n = 500; for (const key of cache.keys()) { cache.delete(key); if (--n <= 0) break; } }
  }

  // cfg: { provider, url, key, target }. texts: non-empty strings. -> { texts, detected } in the same order.
  async function translate(cfg, texts, opts = {}) {
    const target = normLang(cfg.target) || 'en';
    const f = opts.fetch || ((...a) => fetch(...a));
    const out = new Array(texts.length);
    const need = [], where = new Map();
    texts.forEach((t, i) => {
      const hit = cache.get(keyOf(cfg, target, t));
      if (hit !== undefined) { out[i] = hit; return; }
      if (!where.has(t)) { where.set(t, []); need.push(t); }
      where.get(t).push(i);
    });
    let detected = '';
    const saving = !!store && opts.persist !== false;
    if (saving && need.length) {                                   // what was translated on an earlier visit
      let got = null;
      try { got = await store.getMany(need.map(t => keyOf(cfg, target, t))); } catch (_) {}
      if (got && got.size) {
        for (let n = need.length - 1; n >= 0; n--) {
          const k = keyOf(cfg, target, need[n]);
          if (!got.has(k)) continue;
          const v = got.get(k);
          remember(k, v);
          for (const i of where.get(need[n])) out[i] = v;
          need.splice(n, 1);
        }
      }
    }
    if (need.length) {
      const r = await fetchBatch(cfg, need, target, f, opts.signal);
      const fresh = [];
      need.forEach((t, j) => {
        const v = r.texts[j] || t;
        const k = keyOf(cfg, target, t);
        remember(k, v);
        fresh.push([k, v]);
        for (const i of where.get(t)) out[i] = v;
      });
      detected = r.detected;
      if (saving) { try { await store.putMany(fresh); } catch (_) {} }
    }
    return { texts: out, detected };
  }

  // The settings page's "Allow and test": one small translation that bypasses the cache.
  async function test(cfg, opts = {}) {
    const f = opts.fetch || ((...a) => fetch(...a));
    const r = await fetchBatch(cfg, ['Hola, mundo. ¿Cómo estás?'], normLang(cfg.target) || 'en', f, opts.signal);
    return { text: r.texts[0], detected: r.detected };
  }

  // Friendly text for an error, for the person using the extension.
  function errorMessage(e, cfg) {
    if (!e) return 'Unknown error';
    const where = cfg && cfg.provider === 'google' ? 'Google Translate' : 'your translation server';
    if (e.name === 'TimeoutError') return 'The translator took too long to answer.';
    if (/Failed to fetch|NetworkError|Load failed|ERR_/i.test(e.message || '')) {
      if (cfg && cfg.provider === 'google') return 'Can’t reach Google Translate. Are you online?';
      let at = '';
      try { at = ' at ' + apiBase(cfg && cfg.url); } catch (_) {}
      return 'Can’t reach ' + where + at + '. Is it running, and is the address right?';
    }
    if (e.status === 403) return 'The translator turned the request down' + (e.detail ? ': ' + e.detail : ' (a wrong or missing API key?).');
    if (e.status === 429) return e.detail || 'The translator is limiting requests. Try again in a moment.';
    if (e.status === 400 && e.detail) return 'The translator refused the request: ' + e.detail;
    return e.message || String(e);
  }

  const clearAll = async () => { cache.clear(); if (store) await store.clear(); };
  const storedCount = async () => { try { return store ? await store.count() : 0; } catch (_) { return 0; } };
  const api = { setStore, clearAll, storedCount, LANGS, GOOGLE_ORIGIN, sourceFor, siteHost, sitePattern, onSite, normLang, sameLang, langName, hasLetters, apiBase, origin, translate, test, errorMessage, clearCache: () => cache.clear() };
  root.KTranslate = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
