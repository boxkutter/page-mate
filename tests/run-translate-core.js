// Unit tests for translation: languages, addresses, the two translators (against fake servers), batching and the cache.
const K = require('../extension/translate-core.js');
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (extra ? '  ' + extra : '')); if (!ok) failed++; };

// A fake fetch that records requests and answers from a function.
function fake(answer) {
  const calls = [];
  const f = async (url, init) => {
    const call = { url, method: init.method, headers: init.headers, body: init.body };
    calls.push(call);
    const r = await answer(call);
    return { ok: r.status === undefined || (r.status >= 200 && r.status < 300), status: r.status || 200, json: async () => { if (r.bad) throw new Error('not json'); return r.json; } };
  };
  f.calls = calls;
  return f;
}
const rejects = async (p) => { try { await p; return null; } catch (e) { return e; } };

(async () => {
  // ---- languages
  check('normLang folds the spellings browsers and pages use', K.normLang('en-GB') === 'en' && K.normLang('iw') === 'he' && K.normLang('no') === 'nb' && K.normLang('zh-CN') === 'zh' && K.normLang('zh-TW') === 'zt' && K.normLang('pt_BR') === 'pt' && K.normLang('') === '' && K.normLang('und') === '');
  check('sameLang: en-US is English; unknown is never "the same"', K.sameLang('en-US', 'en') && !K.sameLang('', 'en') && !K.sameLang('fr', 'en'));
  check('langName gives a readable name (and the code for one we don\'t list)', K.langName('es') === 'Spanish' && K.langName('zh-TW') === 'Chinese (Traditional)' && K.langName('xx') === 'xx' && K.langName('') === '');
  check('every listed language has a unique code', new Set(K.LANGS.map(l => l[0])).size === K.LANGS.length && K.LANGS.some(l => l[0] === 'en'));

  // ---- addresses
  check('apiBase accepts host:port, a URL, and a pasted /translate address', K.apiBase('192.168.1.5:5000') === 'http://192.168.1.5:5000' && K.apiBase('https://tr.example.org/') === 'https://tr.example.org' && K.apiBase('http://h:5000/translate') === 'http://h:5000' && K.apiBase('http://h/lt/languages') === 'http://h/lt');
  check('apiBase refuses an empty or non-web address', !!(await rejects(Promise.resolve().then(() => K.apiBase('')))) && !!(await rejects(Promise.resolve().then(() => K.apiBase('ftp://x')))));
  check('origin() is what the browser must be asked to allow', K.origin({ provider: 'libretranslate', url: 'h:5000/translate' }) === 'http://h:5000/*' && K.origin({ provider: 'google' }) === 'https://translate.googleapis.com/*');

  // ---- LibreTranslate
  {
    K.clearCache();
    const f = fake(({ body }) => { const q = JSON.parse(body).q; return { json: { translatedText: q.map(t => 'EN:' + t), detectedLanguage: q.map(() => ({ confidence: 90, language: 'es' })) } }; });
    const cfg = { provider: 'libretranslate', url: 'http://lt:5000', key: 'sekret', target: 'en' };
    const r = await K.translate(cfg, ['Hola', 'Adiós'], { fetch: f });
    const sent = JSON.parse(f.calls[0].body);
    check('LibreTranslate: one POST to /translate with every text, auto source, target and key', f.calls.length === 1 && f.calls[0].url === 'http://lt:5000/translate' && f.calls[0].method === 'POST' && sent.source === 'auto' && sent.target === 'en' && sent.format === 'text' && sent.api_key === 'sekret' && sent.q.length === 2);
    check('LibreTranslate: results in order, detected language reported', r.texts.join('|') === 'EN:Hola|EN:Adiós' && r.detected === 'es');

    const again = await K.translate(cfg, ['Hola', 'Nuevo', 'Hola'], { fetch: f });
    check('the cache answers repeats; only new text is sent, and repeats inside one request go once', f.calls.length === 2 && JSON.parse(f.calls[1].body).q.join() === 'Nuevo' && again.texts.join('|') === 'EN:Hola|EN:Nuevo|EN:Hola');

    const noKey = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q } }));
    await K.translate({ provider: 'libretranslate', url: 'http://other:1', target: 'de' }, ['x'], { fetch: noKey });
    check('no api_key field when no key is set; a different server/target does not reuse the cache', noKey.calls.length === 1 && !('api_key' in JSON.parse(noKey.calls[0].body)));

    const single = fake(() => ({ json: { translatedText: 'one', detectedLanguage: { language: 'fr' } } }));
    const s = await K.translate({ provider: 'libretranslate', url: 'http://s:1', target: 'en' }, ['un'], { fetch: single });
    check('an older server that answers a single string / single detectedLanguage still works', s.texts[0] === 'one' && s.detected === 'fr');

    const bad = fake(() => ({ json: { translatedText: ['only one'] } }));
    const e1 = await rejects(K.translate({ provider: 'libretranslate', url: 'http://b:1', target: 'en' }, ['a', 'b'], { fetch: bad }));
    check('a reply with the wrong number of texts is an error, not silently shifted', !!e1 && /unexpected/i.test(e1.message));

    const forbidden = fake(() => ({ status: 403, json: { error: 'Please contact the server operator to obtain an API key' } }));
    const e2 = await rejects(K.translate({ provider: 'libretranslate', url: 'http://f:1', target: 'en' }, ['a'], { fetch: forbidden }));
    check('403 explains itself with the server\'s own words', !!e2 && e2.status === 403 && /API key/.test(K.errorMessage(e2, { provider: 'libretranslate', url: 'http://f:1' })));
    const badReq = fake(() => ({ status: 400, json: { error: 'xx is not supported' } }));
    const e3 = await rejects(K.translate({ provider: 'libretranslate', url: 'http://g:1', target: 'xx' }, ['a'], { fetch: badReq }));
    check('400 shows what the server refused', /refused the request: xx is not supported/.test(K.errorMessage(e3, { provider: 'libretranslate', url: 'http://g:1' })));

    let n = 0;
    const flaky = fake(() => (++n === 1 ? { status: 503, json: {} } : { json: { translatedText: ['ok'] } }));
    const t0 = Date.now();
    const fl = await K.translate({ provider: 'libretranslate', url: 'http://h:1', target: 'en' }, ['zzz'], { fetch: flaky });
    check('a 503 is retried once', fl.texts[0] === 'ok' && flaky.calls.length === 2, (Date.now() - t0) + ' ms');

    const down = async () => { throw new TypeError('Failed to fetch'); };
    const e4 = await rejects(K.translate({ provider: 'libretranslate', url: 'http://nope:5000', target: 'en' }, ['q1'], { fetch: down }));
    check('an unreachable server gets a friendly message naming the address', /Can.t reach your translation server at http:\/\/nope:5000/.test(K.errorMessage(e4, { provider: 'libretranslate', url: 'nope:5000' })));
  }

  // ---- Google
  {
    K.clearCache();
    const answer = ({ body }) => {
      const q = decodeURIComponent(new URLSearchParams(body).get('q'));
      const lines = q.split('\n');
      return { json: [lines.map((l, i) => ['G:' + l + (i < lines.length - 1 ? '\n' : ''), l + (i < lines.length - 1 ? '\n' : ''), null, null, 3]), null, 'fr'] };
    };
    const f = fake(answer);
    const cfg = { provider: 'google', target: 'zh' };
    const r = await K.translate(cfg, ['Bonjour', 'Merci beaucoup'], { fetch: f });
    check('Google: one POST, lines joined by newlines, target spelt the way Google wants (zh -> zh-CN)', f.calls.length === 1 && /^https:\/\/translate\.googleapis\.com\/translate_a\/single\?/.test(f.calls[0].url) && /tl=zh-CN/.test(f.calls[0].url) && /sl=auto/.test(f.calls[0].url) && f.calls[0].method === 'POST' && decodeURIComponent(f.calls[0].body.slice(2)) === 'Bonjour\nMerci beaucoup');
    check('Google: lines come back in order with the detected language', r.texts.join('|') === 'G:Bonjour|G:Merci beaucoup' && r.detected === 'fr');

    const multi = fake(({ body }) => {
      const q = decodeURIComponent(new URLSearchParams(body).get('q'));
      // sentence-splitting translator: one input line becomes two output lines -> the batch can't be split back
      if (q.includes('\n')) return { json: [[['A\nB\nC\nD', 'x']], null, 'de'] };
      return { json: [[['T:' + q, q]], null, 'de'] };
    });
    const m = await K.translate({ provider: 'google', target: 'en' }, ['eins', 'zwei', 'drei'], { fetch: multi });
    check('Google: if the lines don\'t come back one for one, each text is sent on its own (never mis-matched)', m.texts.join('|') === 'T:eins|T:zwei|T:drei' && multi.calls.length === 4, multi.calls.length + ' requests');

    const long = fake(() => ({ json: [[['uno ', 'a'], ['dos.', 'b']], null, 'es'] }));
    const lg = await K.translate({ provider: 'google', target: 'en' }, ['a. b'], { fetch: long });
    check('Google: a single text built from several sentence segments is joined back', lg.texts[0] === 'uno dos.');

    const limited = fake(() => ({ status: 429, json: {} }));
    const e = await rejects(K.translate({ provider: 'google', target: 'en' }, ['zz limited'], { fetch: limited }));
    check('Google 429 says to wait or use a self-hosted server', !!e && /limiting requests/.test(K.errorMessage(e, { provider: 'google' })));
    const junk = fake(() => ({ json: { not: 'what we expect' } }));
    const e2 = await rejects(K.translate({ provider: 'google', target: 'en' }, ['zz junk'], { fetch: junk }));
    check('an unexpected Google reply is an error', !!e2 && /unexpected/i.test(e2.message));
  }

  // ---- test() for the settings page bypasses the cache
  {
    const f = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(() => 'Hello, world. How are you?'), detectedLanguage: [{ language: 'es' }] } }));
    const cfg = { provider: 'libretranslate', url: 'http://t:1', target: 'en' };
    await K.test(cfg, { fetch: f }); const t = await K.test(cfg, { fetch: f });
    check('test() translates a sample each time and reports the detected language', f.calls.length === 2 && t.text === 'Hello, world. How are you?' && t.detected === 'es');
  }

  // ---- the page-side client: batching and splitting (chrome.runtime stubbed)
  {
    const sent = [];
    globalThis.chrome = { runtime: { sendMessage: async msg => { sent.push(msg); return { ok: true, texts: msg.texts.map(t => '«' + t + '»'), detected: 'es', detectedName: 'Spanish', targetName: 'English', same: false }; } } };
    require('../extension/translate-client.js');
    const C = globalThis.KTClient;
    const long = ('Una frase bastante larga que sigue. '.repeat(120)).trim();   // ~4300 chars
    const ps = C.pieces(long);
    check('a long paragraph is cut at sentence ends into pieces under the limit, losing nothing', ps.length >= 3 && ps.every(p => p.length <= 1800) && ps.join(' ').replace(/\s+/g, ' ') === long);
    const items = ['Hola', '12345', '   ', long, 'Adiós'];
    const done = [];
    const r = await C.translate(items, { onItem: (i, t) => done.push(i) });
    check('numbers/blank text are left as they are and never sent', r.ok && r.texts[1] === '12345' && r.texts[2] === '   ' && !sent.some(m => m.texts.includes('12345')));
    check('translated strings come back in place; a split paragraph is put back together', r.texts[0] === '«Hola»' && r.texts[4] === '«Adiós»' && r.texts[3].startsWith('«Una frase') && r.texts[3].split('«').length - 1 === ps.length);
    check('every request stays within the size limits', sent.every(m => m.texts.length <= 40 && m.texts.join('').length <= 3000), sent.length + ' requests');
    check('onItem fires once for each translated string, and the answer names the languages', done.length === 3 && new Set(done).size === 3 && r.detectedName === 'Spanish' && r.targetName === 'English' && r.same === false);

    const many = Array.from({ length: 100 }, (_, i) => 'Palabra número ' + i);
    sent.length = 0;
    await C.translate(many, {});
    check('100 short strings go in batches of at most 40', sent.length === 3 && sent.every(m => m.texts.length <= 40), sent.map(m => m.texts.length).join('+'));

    globalThis.chrome.runtime.sendMessage = async () => ({ ok: false, setup: true, error: 'Set up translation first' });
    const bad = await C.translate(['Hola'], {});
    check('a "not set up" answer is passed on so the page can offer Settings', !bad.ok && bad.setup === true && /Set up/.test(bad.error));

    let calls = 0;
    globalThis.chrome.runtime.sendMessage = async msg => { calls++; return { ok: true, texts: msg.texts, detected: '' }; };
    const stop = await C.translate(many, { isCancelled: () => calls >= 1 });
    check('cancelling stops further requests', stop.ok === false && stop.cancelled === true && calls >= 1 && calls < 3, calls + ' calls');

    // how many requests are in flight at once follows the setting (default 3, never more than 8 or fewer than 1)
    const peak = async parallel => {
      let now = 0, max = 0;
      globalThis.chrome.runtime.sendMessage = async msg => { now++; max = Math.max(max, now); await new Promise(r => setTimeout(r, 15)); now--; return { ok: true, texts: msg.texts, detected: '' }; };
      const lots = Array.from({ length: 800 }, (_, i) => 'Palabra número ' + i);   // 20 batches
      await C.translate(lots, parallel === undefined ? {} : { parallel });
      return max;
    };
    const p1 = await peak(1), p6 = await peak(6), pDef = await peak(), p99 = await peak(99), p0 = await peak(0);
    check('requests at once: 1 means one, 6 means six, nothing set means 3, and it is capped at 8', p1 === 1 && p6 === 6 && pDef === 3 && p99 === 8 && p0 === 3, [p1, p6, pDef, p99, p0].join(','));
  }

  // ---- saved translations (the store is plugged in; the real one is IndexedDB, tested in the browser)
  {
    K.clearCache();
    const disk = new Map();
    let reads = 0, writes = 0;
    K.setStore({ getMany: async keys => { reads++; return new Map(keys.filter(k => disk.has(k)).map(k => [k, disk.get(k)])); }, putMany: async es => { writes++; es.forEach(([k, v]) => disk.set(k, v)); }, count: async () => disk.size, clear: async () => disk.clear() });
    const cfg = { provider: 'libretranslate', url: 'http://store:1', target: 'en', source: 'es' };
    const f = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'EN:' + t) } }));
    await K.translate(cfg, ['Hola', 'Adiós'], { fetch: f });
    check('new translations are saved as they are made', f.calls.length === 1 && disk.size === 2 && writes === 1 && [...disk.values()].sort().join() === 'EN:Adiós,EN:Hola');
    K.clearCache();   // as if the browser had put the background to sleep
    const f2 = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'EN:' + t) } }));
    const r = await K.translate(cfg, ['Hola', 'Nuevo', 'Adiós'], { fetch: f2 });
    check('after that, saved ones are used and only the new text goes to the translator', f2.calls.length === 1 && JSON.parse(f2.calls[0].body).q.join() === 'Nuevo' && r.texts.join('|') === 'EN:Hola|EN:Nuevo|EN:Adiós' && disk.size === 3);
    K.clearCache();
    const f3 = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'X:' + t) } }));
    const other = await K.translate({ ...cfg, target: 'de' }, ['Hola'], { fetch: f3 });
    check('a saved translation is only for the same translator, source and target language', f3.calls.length === 1 && other.texts[0] === 'X:Hola');
    K.clearCache(); reads = 0; writes = 0;
    const f4 = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'P:' + t) } }));
    const priv = await K.translate(cfg, ['Hola'], { fetch: f4, persist: false });
    check('with persist:false (private window, or the setting off) nothing is read or written', priv.texts[0] === 'P:Hola' && f4.calls.length === 1 && reads === 0 && writes === 0);
    K.setStore({ getMany: async () => { throw new Error('disk full'); }, putMany: async () => { throw new Error('disk full'); }, count: async () => 0, clear: async () => {} });
    K.clearCache();
    const f5 = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'OK:' + t) } }));
    const broken = await K.translate(cfg, ['Hola'], { fetch: f5 });
    check('a broken store never stops translation', broken.texts[0] === 'OK:Hola');
    K.setStore({ getMany: async keys => new Map(), putMany: async es => { es.forEach(([k, v]) => disk.set(k, v)); }, count: async () => disk.size, clear: async () => disk.clear() });
    await K.clearAll();
    check('clearAll empties the saved translations (and the count follows)', disk.size === 0 && (await K.storedCount()) === 0);
    K.setStore(null);
  }

  // ---- telling the translator the language
  {
    K.clearCache();
    check('sourceFor: our code for a language the server offers, and "" for anything else', K.sourceFor('es-MX') === 'es' && K.sourceFor('iw') === 'he' && K.sourceFor('zh-TW') === 'zt' && K.sourceFor('xx') === '' && K.sourceFor('') === '' && K.sourceFor('und') === '');
    const f = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'EN:' + t) } }));
    const r = await K.translate({ provider: 'libretranslate', url: 'http://src:1', target: 'en', source: 'es' }, ['Hola'], { fetch: f });
    check('a known source language is sent instead of "auto" (the server needn\'t detect it for every text)', JSON.parse(f.calls[0].body).source === 'es' && r.texts[0] === 'EN:Hola');
    const g = fake(({ body }) => ({ json: { translatedText: JSON.parse(body).q.map(t => 'EN:' + t) } }));
    await K.translate({ provider: 'libretranslate', url: 'http://src:1', target: 'en' }, ['Hola'], { fetch: g });
    check('…and a translation done with a given source isn\'t reused for "auto" (they are cached apart)', g.calls.length === 1 && JSON.parse(g.calls[0].body).source === 'auto');
    const picky = fake(({ body }) => { const j = JSON.parse(body); return j.source === 'auto' ? { json: { translatedText: j.q.map(t => 'AUTO:' + t) } } : { status: 400, json: { error: j.source + ' is not supported' } }; });
    const p = await K.translate({ provider: 'libretranslate', url: 'http://picky:1', target: 'en', source: 'ga' }, ['Dia dhuit'], { fetch: picky });
    check('if the server refuses that source language, it is asked again with "auto"', picky.calls.length === 2 && JSON.parse(picky.calls[1].body).source === 'auto' && p.texts[0] === 'AUTO:Dia dhuit');
    const gg = fake(() => ({ json: [[['Hello', 'Hola']], null, 'es'] }));
    await K.translate({ provider: 'google', target: 'en', source: 'es' }, ['Hola'], { fetch: gg });
    check('Google is left to detect the language itself (sl=auto)', /sl=auto/.test(gg.calls[0].url));
  }

  // ---- sites
  check('siteHost: drops www and the path, keeps the rest', K.siteHost('https://www.Example.com/a/b?c=1') === 'example.com' && K.siteHost('http://news.example.co.uk/') === 'news.example.co.uk');
  check('siteHost: only web addresses (not browser pages, files, IPv6)', !K.siteHost('chrome://extensions') && !K.siteHost('file:///tmp/a.html') && !K.siteHost('about:blank') && !K.siteHost('http://[::1]/') && !K.siteHost('') && !K.siteHost(null));
  check('sitePattern: a domain covers its subdomains; an IP or localhost covers only itself', K.sitePattern('example.com') === '*://*.example.com/*' && K.sitePattern('127.0.0.1') === '*://127.0.0.1/*' && K.sitePattern('localhost') === '*://localhost/*' && K.sitePattern('') === '');
  check('onSite: the site, its www and its subdomains match; look-alikes do not', K.onSite('example.com', 'https://example.com/x') && K.onSite('example.com', 'https://www.example.com/') && K.onSite('example.com', 'http://fr.example.com/a') && !K.onSite('example.com', 'https://notexample.com/') && !K.onSite('example.com', 'https://example.com.evil.org/') && !K.onSite('example.com', 'chrome://extensions'));
  check('onSite: an IP matches only itself', K.onSite('127.0.0.1', 'http://127.0.0.1:8080/a') && !K.onSite('127.0.0.1', 'http://10.127.0.0.1/') && !K.onSite('', 'https://a.com/'));

  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
