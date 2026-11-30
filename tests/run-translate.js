// Translation in real Chromium: right-click translate a selection (card) and a page (in place, toggle, live additions),
// "translate before reading aloud", and the Settings section. A mock LibreTranslate server stands in for the translator and a
// mock Kokoro server records exactly what text would have been spoken.
// (A copy of the extension is made with all-sites access granted because a permission prompt can't be clicked headlessly.)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const CHROME = require('./chrome');
const SP = process.env.SCRATCH || os.tmpdir();
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (extra ? '  ' + extra : '')); if (!ok) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 15000, step = 150) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };

// ---- what the mock translator knows (Spanish -> English). Anything else comes back as "EN?(text)" so a leak is obvious.
const DICT = {
  'Bienvenidos a la clase': 'Welcome to the class',
  'Esta es una página de prueba. Contiene': 'This is a test page. It contains',
  'un enlace importante': 'an important link',
  'en medio de la frase.': 'in the middle of the sentence.',
  'Esta es una página de prueba. Contiene un enlace importante en medio de la frase.': 'This is a test page. It contains an important link in the middle of the sentence.',
  'La armonía modal es un recurso muy útil para los compositores y los estudiantes de música.': 'Modal harmony is a very useful resource for composers and music students.',
  'Cada semana veremos un ejemplo nuevo con su análisis completo y ejercicios para practicar en casa.': 'Each week we will see a new example with its full analysis and exercises to practise at home.',
  'Enviar': 'Send',
  'Un párrafo nuevo llegó tarde.': 'A new paragraph arrived late.',
  'Hola, mundo. ¿Cómo estás?': 'Hello, world. How are you?'
};
const ES = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Clase</title></head><body>
<main><h1>Bienvenidos a la clase</h1>
<p id="p1">Esta es una página de prueba. Contiene <a id="lnk" href="/enlace">un enlace importante</a> en medio de la frase.</p>
<p id="p2">La armonía modal es un recurso muy útil para los compositores y los estudiantes de música.</p>
<p id="p3">Cada semana veremos un ejemplo nuevo con su análisis completo y ejercicios para practicar en casa.</p>
<p id="keep" class="notranslate">Mantener este texto</p>
<pre id="code"><code>const saludo = "hola";</code></pre>
<button id="btn">Enviar</button></main></body></html>`;
const LONG = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Larga</title><style>p{min-height:700px;margin:0}</style></head><body><main><h1>Bienvenidos a la clase</h1>${Array.from({ length: 60 }, (_, i) => `<p id="q${i}">Párrafo número ${i} de una página muy larga que habla de la armonía modal en la música.</p>`).join('')}</main></body></html>`;
const EN = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Class</title></head><body><main><h1>Welcome to the class</h1>
<p>This is an English page with enough words on it to be clearly recognised as English by the browser's language detector.</p>
<p>It talks about modal harmony and the way composers borrow chords from the parallel minor key in their songs and pieces.</p>
<p>There is a third paragraph so that the reader has a little more to work with when it looks for the main text of the page.</p></main></body></html>`;

(async () => {
  const run = Date.now();
  const tmp = path.join(SP, 'translate-' + run), ext = path.join(tmp, 'ext'), profile = path.join(tmp, 'profile');
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  fs.cpSync(path.join(__dirname, '../extension'), ext, { recursive: true });
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '../extension/manifest.json')));
  const mf = JSON.parse(JSON.stringify(shipped));
  mf.host_permissions = ['<all_urls>']; delete mf.optional_host_permissions;
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(mf, null, 2));

  check('ships a "translate" shortcut slot with no default key (only 4 may have one)', !!shipped.commands['translate-page'] && !shipped.commands['translate-page'].suggested_key && Object.values(shipped.commands).filter(c => c.suggested_key).length <= 4);
  check('translation adds no install-time permission warnings', !shipped.permissions.includes('tabs') && !(shipped.host_permissions || []).length);

  // ---- mock servers
  const seen = { translate: [], speech: [] };
  let translatorUp = true;
  const trServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      if (req.method === 'POST' && req.url === '/translate') {
        const j = JSON.parse(body || '{}');
        seen.translate.push(j);
        if (!translatorUp) { res.statusCode = 503; res.end('{"error":"down"}'); return; }
        const q = Array.isArray(j.q) ? j.q : [j.q];
        const out = q.map(t => DICT[t] || 'EN?(' + t + ')');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ translatedText: Array.isArray(j.q) ? out : out[0], detectedLanguage: Array.isArray(j.q) ? q.map(() => ({ confidence: 92, language: 'es' })) : { confidence: 92, language: 'es' } }));
      } else { res.statusCode = 404; res.end(); }
    });
  });
  const mp3 = fs.readFileSync(path.join(__dirname, 'hls-fixture/lecture.mp3'));
  const kokoro = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      if (req.url.endsWith('/audio/voices')) { res.setHeader('Content-Type', 'application/json'); res.end('{"voices":["af_heart"]}'); }
      else if (req.url.endsWith('/audio/speech')) { try { seen.speech.push(JSON.parse(body).input); } catch (_) {} res.setHeader('Content-Type', 'audio/mpeg'); res.end(mp3); }
      else { res.statusCode = 404; res.end(); }
    });
  });
  const web = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); const p = req.url.split('?')[0]; res.end(p === '/en' ? EN : p === '/long' ? LONG : ES); });
  for (const s of [trServer, kokoro, web]) await new Promise(r => s.listen(0, '127.0.0.1', r));
  const url = s => 'http://127.0.0.1:' + s.address().port;

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: profile, env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }, args: ['--no-sandbox', '--disable-extensions-except=' + ext, '--load-extension=' + ext], ignoreDefaultArgs: ['--disable-extensions'], enableExtensions: [ext] });
  const sw = await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().includes('background.js'), { timeout: 15000 });
  const worker = await sw.worker();
  const extId = new URL(sw.url()).host;
  const X = `chrome-extension://${extId}/`;
  const errors = [];
  const set = o => worker.evaluate(o => chrome.storage.sync.set(o), o);
  const configure = (extra = {}) => set({ translateProvider: 'libretranslate', translateUrl: url(trServer), translateTo: 'en', translateRead: false, translateCache: false, translateParallel: 3, serverUrl: url(kokoro), ...extra });

  const open = async (p, lang) => {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url(web) + p, { waitUntil: 'load' });
    await page.bringToFront();
    const tab = await worker.evaluate(async base => { const t = (await chrome.tabs.query({})).find(x => (x.url || '').startsWith(base)); return { id: t.id, index: t.index }; }, url(web) + p);
    return { page, tab };
  };
  const ui = page => page.evaluate(() => { const h = document.getElementById('kt-host'); const b = h && h.shadowRoot && h.shadowRoot.querySelector('.box'); return b ? { text: b.innerText, buttons: [...b.querySelectorAll('button')].map(x => x.textContent), cls: b.className } : null; });
  const clickUi = (page, label) => page.evaluate(label => { const b = [...document.getElementById('kt-host').shadowRoot.querySelectorAll('button')].find(x => x.textContent === label); if (b) b.click(); return !!b; }, label);
  const txt = (page, sel) => page.$eval(sel, e => e.textContent);
  const kt = (tab, msg) => worker.evaluate((t, m) => translateCommand(t, m), tab, msg);

  // ================= not set up yet =================
  {
    const { page, tab } = await open('/es');
    await kt(tab, { type: 'kt-page' });
    const u = await waitFor(async () => { const x = await ui(page); return x && /Set up translation/.test(x.text) ? x : null; });
    check('before a translator is chosen, translating says so and offers the settings (nothing is sent anywhere)', !!u && u.buttons.includes('Open settings') && seen.translate.length === 0 && (await txt(page, '#p2')).startsWith('La armonía'), u && u.text);
    await clickUi(page, 'Open settings');
    const opts = await waitFor(async () => (await browser.pages()).find(p => p.url().includes('options.html#translation')), 6000);
    check('“Open settings” goes straight to the translation section', !!opts);
    if (opts) await opts.close();
    await page.close();
  }

  await configure();
  await worker.evaluate(() => chrome.storage.local.set({ translateKey: 'k123' }));

  // ================= selection =================
  {
    const { page, tab } = await open('/es');
    await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('p2')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await kt(tab, { type: 'kt-selection', text: 'La armonía modal es un recurso muy útil para los compositores y los estudiantes de música.' });
    const u = await waitFor(async () => { const x = await ui(page); return x && /Modal harmony/.test(x.text) ? x : null; });
    check('Translate selection shows the translation in a card next to the text', !!u && u.cls.includes('card') && /Spanish → English/.test(u.text) && /Modal harmony is a very useful resource/.test(u.text), u && u.text.replace(/\n/g, ' | '));
    check('…with Copy, Read aloud and Close', !!u && ['Copy', 'Read aloud', 'Close'].every(b => u.buttons.includes(b)));
    check('the page text itself is untouched by a selection translation', (await txt(page, '#p2')).startsWith('La armonía'));
    const last = seen.translate[seen.translate.length - 1];
    check('the translator was asked to detect the language and to translate to English, with the API key', last && last.source === 'auto' && last.target === 'en' && last.api_key === 'k123', JSON.stringify({ ...last, q: undefined }));
    const rect = await page.evaluate(() => { const b = document.getElementById('kt-host').shadowRoot.querySelector('.box').getBoundingClientRect(); const p = document.getElementById('p2').getBoundingClientRect(); return { top: b.top, pb: p.bottom, left: b.left, w: b.width, vw: innerWidth }; });
    check('the card sits just under the selection and inside the window', rect.top >= rect.pb - 1 && rect.left >= 0 && rect.left + rect.w <= rect.vw, JSON.stringify(rect));
    seen.speech.length = 0;
    await clickUi(page, 'Read aloud');
    const spoke = await waitFor(() => seen.speech.length ? seen.speech.join(' ') : null, 15000);
    check('Read aloud speaks the TRANSLATION through the Kokoro server', !!spoke && /Modal harmony/.test(spoke) && !/armonía/.test(spoke), spoke);
    await worker.evaluate(() => stopSession({ notifyTab: true }));
    await page.keyboard.press('Escape');
    check('Escape closes the card', await waitFor(async () => !(await ui(page)), 4000) !== null);
    // Close button
    await kt(tab, { type: 'kt-selection', text: 'Enviar' });
    await waitFor(async () => { const x = await ui(page); return x && /Send/.test(x.text) ? x : null; });
    await clickUi(page, 'Close');
    check('Close closes it too', await waitFor(async () => !(await ui(page)), 3000) !== null);
    // the keyboard shortcut: the selection if there is one
    await worker.evaluate(t => runCommand('translate-page', t), tab);
    const sc = await waitFor(async () => { const x = await ui(page); return x && x.cls.includes('card') && /Modal harmony/.test(x.text) ? x : null; });
    check('the shortcut translates the selection when text is selected', !!sc);
    await page.close();
  }

  // ================= a whole page =================
  {
    const before = seen.translate.length;
    const { page, tab } = await open('/es');
    await kt(tab, { type: 'kt-page' });
    const u = await waitFor(async () => { const x = await ui(page); return x && /Translated from Spanish to English/.test(x.text) ? x : null; });
    check('Translate this page reports what it did', !!u && u.buttons.includes('Show original'), u && u.text);
    const state = () => page.evaluate(() => ({ h1: document.querySelector('h1').textContent, p1: document.getElementById('p1').textContent, p2: document.getElementById('p2').textContent, lnk: document.getElementById('lnk').textContent, href: document.getElementById('lnk').getAttribute('href'), keep: document.getElementById('keep').textContent, code: document.getElementById('code').textContent, btn: document.getElementById('btn').textContent, linkIsSameNode: document.getElementById('lnk').parentElement.id === 'p1' }));
    let s = await state();
    check('headings and paragraphs are translated in place', s.h1 === 'Welcome to the class' && s.p2.startsWith('Modal harmony is a very useful'), s.h1 + ' / ' + s.p2.slice(0, 40));
    check('a link in the middle of a sentence keeps its place and address, and its words are translated', s.lnk === 'an important link' && s.href === '/enlace' && s.linkIsSameNode && s.p1 === 'This is a test page. It contains an important link in the middle of the sentence.', s.p1);
    check('code, “do not translate” text are left alone; buttons are translated', s.code === 'const saludo = "hola";' && s.keep === 'Mantener este texto' && s.btn === 'Send', JSON.stringify([s.code, s.keep, s.btn]));
    check('nothing leaked untranslated into the page (no EN?(…) fallbacks)', !(await page.evaluate(() => document.body.innerText)).includes('EN?('));
    const reqs = seen.translate.length - before;
    check('a whole page tells the translator the page\'s language (es) rather than making it guess; a selection still says auto', reqs > 0 && seen.translate.slice(before).every(j => j.source === 'es'), JSON.stringify(seen.translate.slice(before).map(j => j.source)));

    // switch back and forth
    await clickUi(page, 'Show original');
    s = await state();
    check('Show original puts every word back, links and all', s.h1 === 'Bienvenidos a la clase' && s.p1 === 'Esta es una página de prueba. Contiene un enlace importante en medio de la frase.' && s.btn === 'Enviar' && s.lnk === 'un enlace importante');
    const ui2 = await ui(page);
    check('…and the banner offers the way back', ui2 && /Showing the original/.test(ui2.text) && ui2.buttons.includes('Show translation'));
    await clickUi(page, 'Show translation');
    s = await state();
    check('Show translation brings the translation back without asking the translator again', s.h1 === 'Welcome to the class' && seen.translate.length - before === reqs, (seen.translate.length - before) + ' vs ' + reqs);
    // choosing the menu item again flips it (that is what "right-click → Translate this page" does on a translated page)
    await kt(tab, { type: 'kt-page' });
    s = await state();
    check('choosing Translate this page again on a translated page switches back to the original', s.h1 === 'Bienvenidos a la clase');
    await kt(tab, { type: 'kt-page' });
    check('…and once more shows the translation', (await state()).h1 === 'Welcome to the class');

    // text the page adds later
    await page.evaluate(() => { const p = document.createElement('p'); p.id = 'late'; p.textContent = 'Un párrafo nuevo llegó tarde.'; document.querySelector('main').append(p); });
    const late = await waitFor(async () => (await txt(page, '#late')) === 'A new paragraph arrived late.' ? true : null, 6000);
    check('text the page adds afterwards is translated too', !!late);
    // a script that rewrites text we translated is not fought over
    await page.evaluate(() => { document.getElementById('p2').firstChild.data = 'Texto reescrito por la página.'; });
    await sleep(1500);
    check('and text the page rewrites is picked up again (translated, not left in Spanish)', /EN\?\(Texto reescrito por la página\.\)/.test(await txt(page, '#p2')), await txt(page, '#p2'));
    await page.close();
  }

  // ================= a page already in your language =================
  {
    const before = seen.translate.length;
    const { page, tab } = await open('/en');
    const h = await txt(page, 'h1');
    await kt(tab, { type: 'kt-page' });
    const u = await waitFor(async () => { const x = await ui(page); return x && /already looks like English/.test(x.text) ? x : null; });
    check('an English page is recognised: nothing is translated and the translator is not asked', !!u && seen.translate.length === before && (await txt(page, 'h1')) === h, u && u.text);
    await page.close();
  }

  // ================= read aloud, translating first =================
  {
    await configure({ translateRead: true });
    seen.speech.length = 0;
    const { page, tab } = await open('/es');
    await page.evaluate(() => getSelection().removeAllRanges());
    await worker.evaluate(t => activate(t), tab);
    const spoke = await waitFor(() => seen.speech.length ? seen.speech.slice() : null, 20000);
    await sleep(800);
    const all = seen.speech.join(' ');
    check('with “translate before reading” on, a Spanish page is spoken in English', !!spoke && /Welcome to the class/.test(all) && /Modal harmony is a very useful resource/.test(all), all.slice(0, 160));
    check('…and not one word of Spanish reaches the voice', !/\b(clase|armonía|semana|página|estudiantes|compositores)\b/i.test(all) && !all.includes('EN?('), all.slice(0, 160));
    check('the page itself is not changed by reading it translated', (await txt(page, 'h1')) === 'Bienvenidos a la clase');
    await worker.evaluate(() => stopSession({ notifyTab: true }));

    // an English page is read as it is, without asking the translator
    const before = seen.translate.length;
    seen.speech.length = 0;
    const en = await open('/en');
    await worker.evaluate(t => activate(t), en.tab);
    const spokeEn = await waitFor(() => seen.speech.length ? seen.speech.slice() : null, 20000);
    check('an English page is read as written, and the translator is not used', !!spokeEn && /Welcome to the class/.test(spokeEn.join(' ')) && seen.translate.length === before, spokeEn && spokeEn[0]);
    await worker.evaluate(() => stopSession({ notifyTab: true }));
    await en.page.close();

    // selection: "Read selection aloud" on foreign text
    seen.speech.length = 0;
    await page.bringToFront();
    await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('p3')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await worker.evaluate(t => activate(t, { mode: 'selection' }), tab);
    const sel = await waitFor(() => seen.speech.length ? seen.speech.join(' ') : null, 20000);
    check('reading a selected passage in Spanish also speaks the translation', !!sel && /Each week we will see a new example/.test(sel) && !/semana/.test(sel), sel);
    await worker.evaluate(() => stopSession({ notifyTab: true }));

    // the translator going down must not make the voice read Spanish
    translatorUp = false;
    await worker.evaluate(() => KTranslate.clearCache());
    seen.speech.length = 0;
    await page.bringToFront();
    await page.evaluate(() => getSelection().removeAllRanges());
    await worker.evaluate(t => activate(t), tab);
    await sleep(4500);
    const ping = await worker.evaluate(id => chrome.tabs.sendMessage(id, { type: 'kr-ping' }, { frameId: 0 }), tab.id);
    check('if the translator is down nothing is spoken (never the foreign text), and the player is left open with an error', seen.speech.length === 0 && ping && ping.open === true && !ping.session, JSON.stringify(ping) + ' spoken=' + seen.speech.length);
    translatorUp = true;
    await worker.evaluate(() => stopSession({ notifyTab: true }));
    await page.close();
  }

  // ================= a long page: only what is near the screen is translated, the rest as it is scrolled to =================
  {
    const { page, tab } = await open('/long');
    const before = seen.translate.length;
    await kt(tab, { type: 'kt-page' });
    const u = await waitFor(async () => { const x = await ui(page); return x && /Translated from Spanish/.test(x.text) ? x : null; }, 15000);
    const sentTexts = () => seen.translate.slice(before).reduce((n, j) => n + j.q.length, 0);
    const isEn = id => page.$eval(id, e => e.textContent.startsWith('EN?('));
    check('a long page: the part near the screen is translated and the banner says so', !!u && (await isEn('#q0')) && (await isEn('#q1')), u && u.text);
    check('…but the far end is not translated yet, and not even sent to the translator', !(await isEn('#q50')) && !(await isEn('#q30')) && sentTexts() < 20, 'texts sent: ' + sentTexts());
    await page.evaluate(() => window.scrollTo(0, 700 * 50 + 30));
    const got = await waitFor(() => isEn('#q50'), 8000);
    check('scrolling there translates it as it comes near', !!got && (await isEn('#q51')));
    check('…and what is still far away stays untouched', !(await isEn('#q25')) && sentTexts() < 40, 'texts sent: ' + sentTexts());
    await clickUi(page, 'Show original');
    check('Show original puts everything back, near or far', !(await isEn('#q0')) && !(await isEn('#q50')));
    await clickUi(page, 'Show translation');
    const again = await waitFor(() => isEn('#q50'), 8000);
    check('Show translation brings back what was translated, and again leaves the far end for later', !!again && (await isEn('#q0')) && !(await isEn('#q25')));
    await page.evaluate(() => window.scrollTo(0, 700 * 25));
    check('…which is translated when scrolled to', !!(await waitFor(() => isEn('#q25'), 8000)));
    await page.close();
  }

  // ================= translations kept on this device =================
  {
    await set({ translateCache: true });
    await worker.evaluate(() => KTranslate.clearAll());
    const a = await open('/es');
    await kt(a.tab, { type: 'kt-page' });
    await waitFor(async () => { const x = await ui(a.page); return x && /Translated from/.test(x.text) ? x : null; }, 15000);
    const first = seen.translate.length;
    const count = await worker.evaluate(() => KTranslate.storedCount());
    check('translating a page saves the translations on this device', first > 0 && count >= 6, 'requests ' + first + ', saved ' + count);
    const rows = await worker.evaluate(() => new Promise((res, rej) => { const r = indexedDB.open('pagemate-translations'); r.onsuccess = () => { const q = r.result.transaction('tr').objectStore('tr').getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }; r.onerror = () => rej(r.error); }));
    const dump = JSON.stringify(rows);
    check('only the translation is kept: the key is a fingerprint, with none of the original Spanish or any address', rows.length === count && rows.every(x => /^[0-9a-f]{32}$/.test(x.k)) && dump.includes('Modal harmony') && !/\barmon|127\.0\.0\.1|Bienvenidos/.test(dump));
    await a.page.close();

    await worker.evaluate(() => KTranslate.clearCache());   // as if the browser had stopped the background in the meantime
    const b = await open('/es');
    await kt(b.tab, { type: 'kt-page' });
    const hit = await waitFor(async () => (await txt(b.page, '#p2')).startsWith('Modal harmony') ? true : null, 15000);
    check('coming back to the page: translated at once from the saved ones, with no new request to the translator', !!hit && seen.translate.length === first, 'requests ' + seen.translate.length + ' vs ' + first);
    await b.page.close();

    // switched off: nothing is read or kept
    await set({ translateCache: false });
    await worker.evaluate(() => KTranslate.clearAll());
    await worker.evaluate(() => KTranslate.clearCache());
    const c = await open('/es');
    await kt(c.tab, { type: 'kt-page' });
    await waitFor(async () => (await txt(c.page, '#p2')).startsWith('Modal harmony') ? true : null, 15000);
    check('with the option off, translations are not kept', seen.translate.length > first && (await worker.evaluate(() => KTranslate.storedCount())) === 0);
    await c.page.close();

    // Settings: the count, the clear button, requests at once
    await set({ translateCache: true });
    await worker.evaluate(() => KTranslate.clearCache());
    const d = await open('/es');
    await kt(d.tab, { type: 'kt-page' });
    await waitFor(async () => (await worker.evaluate(() => KTranslate.storedCount())) > 0 ? true : null, 15000);
    await d.page.close();
    const o = await browser.newPage();
    o.on('pageerror', e => errors.push(e.message));
    await o.goto(X + 'options.html#translation');
    const shown = await waitFor(() => o.$eval('#trCacheCount', e => /saved/.test(e.textContent) ? e.textContent : ''), 6000);
    check('Settings shows how many translations are saved', /\d+ saved/.test(shown || ''), shown);
    await o.click('#trCacheClear');
    const cleared = await waitFor(() => o.$eval('#trCacheCount', e => /Nothing saved/.test(e.textContent)), 6000);
    check('“Clear saved translations” empties them', !!cleared && (await worker.evaluate(() => KTranslate.storedCount())) === 0);
    check('the option is shown as set (on)', await o.$eval('#trCache', e => e.checked));
    await o.select('#trParallel', '6');
    await o.click('#trCache');
    const cfgNow = await waitFor(async () => { const c = await worker.evaluate(() => ktConfig()); return c.parallel === 6 && c.cache === false ? c : null; }, 5000);
    check('“Requests at once” and the remember option are saved and used', !!cfgNow, JSON.stringify(cfgNow));
    await o.close();
    await set({ translateCache: false, translateParallel: 3 });
  }

  // ================= a whole site, as you browse =================
  {
    // (A click on the menu entry can't be made headlessly, and the permission prompt can't be answered, so the permission call is
    // answered "yes": the test copy of the extension already holds it. Everything after it is the real code.)
    await worker.evaluate(() => { chrome.permissions.request = async () => true; });
    const { page } = await open('/es');
    const on = await worker.evaluate(u => ktSiteSet(u, true), url(web) + '/es');
    const reg = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts({ ids: ['kt-boot'] }));
    const stored = (await worker.evaluate(() => chrome.storage.local.get('translateSites'))).translateSites;
    check('“Always translate this site” saves the site and registers the small boot script for just that site', on.ok && on.on && on.host === '127.0.0.1' && stored.length === 1 && stored[0].host === '127.0.0.1' && reg.length === 1 && reg[0].matches.join() === '*://127.0.0.1/*' && reg[0].js.join() === 'translate-boot.js', JSON.stringify({ on, stored, reg: reg.map(r => r.matches) }));

    seen.translate.length = 0;
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('#lnk')]);
    const auto = await waitFor(async () => (await txt(page, '#p2')).startsWith('Modal harmony') ? true : null, 15000);
    const u1 = await waitFor(async () => { const x = await ui(page); return x && /Translated from Spanish to English/.test(x.text) ? x : null; }, 8000);
    check('following a link on that site translates the new page by itself, with no click', !!auto && (await txt(page, 'h1')) === 'Welcome to the class' && !!u1 && u1.buttons.includes('Show original') && seen.translate.length > 0);
    check('…and leaves code and "do not translate" text alone', (await txt(page, '#keep')) === 'Mantener este texto' && (await txt(page, '#code')).includes('saludo'));
    await clickUi(page, 'Show original');
    check('Show original still works on an automatically translated page', (await txt(page, '#p2')).startsWith('La armonía'));
    const gone = await waitFor(async () => { await clickUi(page, 'Show translation'); return (await txt(page, '#p2')).startsWith('Modal harmony') ? true : null; }, 4000);
    check('…and so does Show translation', !!gone);

    seen.translate.length = 0;
    await page.goto(url(web) + '/en', { waitUntil: 'load' });
    await sleep(2500);
    check('a page already in your language is left alone: no banner, nothing sent to the translator', (await ui(page)) === null && seen.translate.length === 0 && (await txt(page, 'h1')) === 'Welcome to the class');

    const off = await worker.evaluate(u => ktSiteSet(u, false), url(web) + '/es');
    const reg2 = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts({ ids: ['kt-boot'] }));
    check('turning it off empties the list and unregisters the boot script', off.ok && !off.on && reg2.length === 0 && ((await worker.evaluate(() => chrome.storage.local.get('translateSites'))).translateSites || []).length === 0);
    seen.translate.length = 0;
    await page.goto(url(web) + '/es', { waitUntil: 'load' });
    await sleep(2500);
    check('after that, pages on the site are no longer translated by themselves', (await txt(page, '#p2')).startsWith('La armonía') && (await ui(page)) === null && seen.translate.length === 0);
    const bad = await worker.evaluate(() => ktSiteSet('chrome://extensions', true));
    check('only ordinary web addresses can be turned on', !bad.ok && /ordinary web pages/.test(bad.error));

    // the list in Settings, and removing a site from there
    await worker.evaluate(u => ktSiteSet(u, true), url(web) + '/es');
    const o = await browser.newPage();
    o.on('pageerror', e => errors.push(e.message));
    await o.goto(X + 'options.html#translation');
    const row = await waitFor(() => o.$eval('#trSites', e => e.textContent), 6000);
    check('Settings lists the site', /127\.0\.0\.1/.test(row || '') && (await o.$eval('#trSitesNone', e => e.hidden)) === true, row);
    await o.evaluate(() => document.querySelector('#trSites button').click());
    await waitFor(async () => ((await worker.evaluate(() => chrome.storage.local.get('translateSites'))).translateSites || []).length === 0 ? true : null, 6000);
    // adding from Settings (a real click there is always allowed to ask for the permission)
    await o.type('#trSiteAdd', 'http://127.0.0.1:1234/some/page');
    await o.click('#trSiteAddBtn');
    const added = await waitFor(async () => { const l = (await worker.evaluate(() => chrome.storage.local.get('translateSites'))).translateSites || []; return l.length === 1 && l[0].host === '127.0.0.1' ? l : null; }, 6000);
    await waitFor(async () => /Added/.test(await o.$eval('#trSiteStatus', e => e.textContent)) ? true : null, 4000);
    const regAdd = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts({ ids: ['kt-boot'] }));
    check('“Add a site” in Settings asks for the permission, saves the site and registers the boot script', !!added && regAdd.length === 1 && !!(await waitFor(async () => /Added/.test(await o.$eval('#trSiteStatus', e => e.textContent)) && (await o.$eval('#trSites', e => e.textContent)).includes('127.0.0.1') ? true : null, 4000)), JSON.stringify(added) + ' ' + await o.$eval('#trSiteStatus', e => e.textContent));
    await o.$eval('#trSiteAdd', e => { e.value = 'chrome://extensions'; });
    await o.click('#trSiteAddBtn');
    check('…and refuses something that isn’t a web address', /web address|such as example/i.test(await o.$eval('#trSiteStatus', e => e.textContent)) && (await worker.evaluate(() => chrome.storage.local.get('translateSites'))).translateSites.length === 1);
    await o.evaluate(() => document.querySelector('#trSites button').click());
    const emptied = await waitFor(async () => ((await worker.evaluate(() => chrome.storage.local.get('translateSites'))).translateSites || []).length === 0 && (await o.$eval('#trSitesNone', e => !e.hidden)) ? true : null, 6000);
    check('Remove there stops translating the site and clears the list', !!emptied && (await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts({ ids: ['kt-boot'] }))).length === 0);
    await o.close();
    await page.close();
  }

  // ================= Settings =================
  {
    const o = await browser.newPage();
    o.on('pageerror', e => errors.push(e.message));
    o.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });   // (the wrong-address step makes the browser log one on purpose)
    await o.goto(X + 'options.html#translation');
    await waitFor(() => o.$('#trProvider'));
    const st = () => o.evaluate(() => ({ provider: trProvider.value, serverVisible: !document.getElementById('trServerFields').hidden, googleNote: !document.getElementById('trGoogleNote').hidden, url: trUrl.value, to: trTo.value, read: trRead.checked, status: trStatus.textContent, statusCls: trStatus.className, langs: trTo.options.length, key: trKey.value }));
    let s = await st();
    check('Settings shows what is saved (server, key, language, read-aloud option)', s.provider === 'libretranslate' && s.url === url(trServer) && s.to === 'en' && s.read === true && s.key === 'k123' && s.langs >= 40 && s.serverVisible && !s.googleNote, JSON.stringify(s));
    await o.select('#trProvider', 'google');
    s = await st();
    check('choosing Google hides the server fields and says plainly that the text goes to Google', !s.serverVisible && s.googleNote && /sent to Google/.test(await o.$eval('#trGoogleNote', e => e.textContent)));
    check('…and the choice is saved', (await worker.evaluate(() => chrome.storage.sync.get('translateProvider'))).translateProvider === 'google');
    await o.select('#trProvider', 'libretranslate');

    await o.select('#trTo', 'de');
    await o.click('#trRead'); // turn off
    const saved = await worker.evaluate(() => chrome.storage.sync.get(['translateTo', 'translateRead']));
    check('language and the read-aloud option are saved as they change', saved.translateTo === 'de' && saved.translateRead === false);
    await o.select('#trTo', 'en');

    await o.click('#trTest', { clickCount: 1 });
    const ok = await waitFor(async () => { const x = await st(); return /Working/.test(x.status) ? x : null; }, 10000);
    check('“Allow and test” translates a sample sentence and reports success', !!ok && /Hello, world\. How are you\?/.test(ok.status) && /Spanish/.test(ok.status) && ok.statusCls.includes('ok'), ok && ok.status);

    const dead = http.createServer(); await new Promise(r => dead.listen(0, '127.0.0.1', r)); const deadPort = dead.address().port; await new Promise(r => dead.close(r));
    await o.$eval('#trUrl', (e, p) => { e.value = '127.0.0.1:' + p; e.dispatchEvent(new Event('change')); }, deadPort);
    await o.click('#trTest');
    const bad = await waitFor(async () => { const x = await st(); return /Can.t reach/.test(x.status) ? x : null; }, 12000);
    check('a wrong address gets a plain explanation, not a stack trace', !!bad && new RegExp('127\\.0\\.0\\.1:' + deadPort).test(bad.status) && bad.statusCls.includes('err'), bad && bad.status);
    await o.$eval('#trUrl', e => { e.value = ''; e.dispatchEvent(new Event('change')); });
    await o.click('#trTest');
    const none = await waitFor(async () => { const x = await st(); return /Enter your translation server/.test(x.status) ? x : null; }, 4000);
    check('an empty address asks for one', !!none);
    await o.close();
  }

  check('no script errors in any page', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  for (const s of [trServer, kokoro, web]) s.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
