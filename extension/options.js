const $ = id => document.getElementById(id);
const serverEl = $('server');
const connectBtn = $('connect');
const connStatus = $('connStatus');
const voiceSection = $('voiceSection');
const voiceEl = $('voice');
const speedEl = $('speed');
const speedVal = $('speedVal');
const voiceStatus = $('voiceStatus');
const previewBtn = $('preview');
const autoContinueEl = $('autoContinue');
const sniffEl = $('sniffVideos');
const folderEl = $('saveFolder');
const grantSaveBtn = $('grantSave');
const grantStatus = $('grantStatus');
const notesAutoEl = $('notesAuto');

let settings = { ...KR_DEFAULTS };
let previewAudio = null;
let connectToken = 0;

function status(el, text, kind = '') {
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}

function showSpeed(v) {
  const n = krClampSpeed(v);
  speedVal.textContent = (Number.isInteger(n) ? n.toFixed(1) : String(n)) + '×';
}

function fillVoices(list) {
  const current = settings.voice;
  voiceEl.innerHTML = '';
  const sorted = [...new Set(list)].sort((a, b) => a.localeCompare(b));
  for (const v of sorted) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = v;
    voiceEl.appendChild(opt);
  }
  // Keep the saved voice if the server still has it; otherwise pick a sensible default.
  const chosen = current && sorted.includes(current) ? current : (sorted.includes('af_heart') ? 'af_heart' : sorted[0]);
  voiceEl.value = chosen;
  if (chosen !== current) {
    settings.voice = chosen;
    chrome.storage.sync.set({ voice: chosen });
  }
}

async function connect({ interactive }) {
  const token = ++connectToken;
  const raw = serverEl.value.trim();
  if (!raw) { status(connStatus, 'Enter your server address first.', 'err'); return; }
  let pattern, base;
  try { base = krApiBase(raw); pattern = krOriginPattern(raw); }
  catch (_) { status(connStatus, 'That doesn’t look like a valid address.', 'err'); return; }

  // Must be requested straight from the click so the browser shows its prompt.
  let granted;
  try {
    granted = interactive
      ? await chrome.permissions.request({ origins: [pattern] })
      : await chrome.permissions.contains({ origins: [pattern] });
  } catch (e) {
    status(connStatus, e.message, 'err');
    return;
  }
  if (token !== connectToken) return;
  if (!granted) {
    voiceSection.classList.add('locked');
    status(connStatus, interactive
      ? 'Permission was declined, so the extension can’t reach your server.'
      : 'Click Connect to allow the extension to reach this server.', interactive ? 'err' : '');
    return;
  }

  connectBtn.disabled = true;
  status(connStatus, 'Connecting to ' + base + ' …');
  try {
    const voices = await krFetchVoices(base);
    if (token !== connectToken) return;
    if (!voices.length) throw new Error('Connected, but the server listed no voices.');
    const previousUrl = settings.serverUrl;
    settings.serverUrl = raw;
    await chrome.storage.sync.set({ serverUrl: raw });
    // Drop access to a server address we no longer use.
    try {
      if (previousUrl && krOriginPattern(previousUrl) !== pattern) {
        await chrome.permissions.remove({ origins: [krOriginPattern(previousUrl)] });
      }
    } catch (_) {}
    fillVoices(voices);
    voiceSection.classList.remove('locked');
    status(connStatus, `Connected — ${voices.length} voices available.`, 'ok');
  } catch (e) {
    if (token !== connectToken) return;
    voiceSection.classList.add('locked');
    const msg = krIsNetworkError(e)
      ? `Couldn’t reach ${base}. Check that the Kokoro container is running, the IP and port are right, and that this computer is on the same network (or VPN).`
      : e.name === 'TimeoutError' ? `${base} didn’t answer in time.` : e.message;
    status(connStatus, msg, 'err');
  } finally {
    if (token === connectToken) connectBtn.disabled = false;
  }
}

async function preview() {
  previewBtn.disabled = true;
  status(voiceStatus, 'Generating preview…');
  try {
    const blob = await krSpeak(krApiBase(settings.serverUrl), {
      text: 'Hi! This is how your pages will sound with this voice.',
      voice: settings.voice,
      speed: settings.speed
    });
    if (previewAudio) { previewAudio.pause(); URL.revokeObjectURL(previewAudio.src); }
    previewAudio = new Audio(URL.createObjectURL(blob));
    await previewAudio.play();
    status(voiceStatus, '');
  } catch (e) {
    status(voiceStatus, krErrorMessage(e), 'err');
  } finally {
    previewBtn.disabled = false;
  }
}

connectBtn.addEventListener('click', () => connect({ interactive: true }));
serverEl.addEventListener('keydown', e => { if (e.key === 'Enter') connect({ interactive: true }); });

voiceEl.addEventListener('change', () => {
  settings.voice = voiceEl.value;
  chrome.storage.sync.set({ voice: settings.voice });
});

speedEl.addEventListener('input', () => showSpeed(speedEl.value));
speedEl.addEventListener('change', () => {
  settings.speed = krClampSpeed(speedEl.value);
  chrome.storage.sync.set({ speed: settings.speed });
});

autoContinueEl.addEventListener('change', () => {
  settings.autoContinue = autoContinueEl.checked;
  chrome.storage.sync.set({ autoContinue: settings.autoContinue });
});

previewBtn.addEventListener('click', preview);

// ---------- saving pages / videos ----------

async function refreshSaveAccess() {
  let hosts = false, dl = false;
  try { hosts = await chrome.permissions.contains({ origins: KR_ALL_SITES }); } catch (_) {}
  try { dl = await chrome.permissions.contains({ permissions: ['downloads'] }); } catch (_) {}
  if (hosts && dl) { status(grantStatus, 'Allowed.', 'ok'); grantSaveBtn.textContent = 'Allowed'; grantSaveBtn.disabled = true; }
  else { status(grantStatus, ''); grantSaveBtn.textContent = 'Allow saving…'; grantSaveBtn.disabled = false; }
}

grantSaveBtn.addEventListener('click', async () => {
  try {
    const ok = await chrome.permissions.request({ permissions: ['downloads'], origins: KR_ALL_SITES });
    if (!ok) status(grantStatus, 'Not allowed. Saving pages and videos won’t work until you allow it.', 'err');
  } catch (e) { status(grantStatus, e.message, 'err'); }
  refreshSaveAccess();
});
sniffEl.addEventListener('change', () => { settings.sniffVideos = sniffEl.checked; chrome.storage.sync.set({ sniffVideos: sniffEl.checked }); });
folderEl.addEventListener('change', () => {
  settings.saveFolder = folderEl.value.trim() || 'PageMate Archive';
  folderEl.value = settings.saveFolder;
  chrome.storage.sync.set({ saveFolder: settings.saveFolder });
});
notesAutoEl.addEventListener('change', () => { settings.notesAuto = notesAutoEl.checked; chrome.storage.sync.set({ notesAuto: notesAutoEl.checked }); });
$('openNotes').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'kn-open-manager' }));
chrome.permissions.onAdded.addListener(refreshSaveAccess);
chrome.permissions.onRemoved.addListener(refreshSaveAccess);

// Keep this page in sync with changes made from the player.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  if (changes.speed) {
    settings.speed = krClampSpeed(changes.speed.newValue);
    speedEl.value = settings.speed;
    showSpeed(settings.speed);
  }
  if (changes.voice && changes.voice.newValue !== voiceEl.value) {
    settings.voice = changes.voice.newValue;
    if ([...voiceEl.options].some(o => o.value === settings.voice)) voiceEl.value = settings.voice;
  }
  if (changes.autoContinue) {
    settings.autoContinue = !!changes.autoContinue.newValue;
    autoContinueEl.checked = settings.autoContinue;
  }
});

// ---------- investigating / evidence ----------

async function renderKey() {
  const k = await KNSeal.getSigningKey(false).catch(() => null);
  const info = $('keyInfo');
  $('keyMake').hidden = !!k; $('keyCopy').hidden = !k; $('keyForget').hidden = !k;
  if (!k) { info.textContent = 'No key yet.'; return; }
  const pub = await KOTrust.publicKeyInfo(k.publicJwk);
  info.textContent = 'Key created ' + k.created.slice(0, 10) + '. Fingerprint (SHA-256 of the public key): ' + pub.fingerprint;
  $('keyCopy').onclick = async () => { try { await navigator.clipboard.writeText(pub.pem); $('keyCopy').textContent = 'Copied'; setTimeout(() => { $('keyCopy').textContent = 'Copy public key'; }, 1500); } catch (_) {} };
}
$('keyMake').addEventListener('click', async () => { await KNSeal.getSigningKey(true); renderKey(); });
$('keyForget').addEventListener('click', async () => { if (confirm('Delete the signing key from this browser? You will not be able to sign new captures with it.')) { await KNSeal.forgetSigningKey(); renderKey(); } });

$('tsaAllow').addEventListener('click', async () => {
  const url = $('tsaUrl').value.trim() || 'https://freetsa.org/tsr';
  try { status($('tsaAllowStatus'), (await KNSeal.ensureOriginAccess(url)) ? 'Allowed. Timestamps from the toolbox’s recorder will use this server.' : 'Not allowed.', ''); }
  catch (e) { status($('tsaAllowStatus'), e.message || String(e), 'err'); }
});
$('recordHeaders').addEventListener('change', () => chrome.storage.sync.set({ recordHeaders: $('recordHeaders').checked }));
$('shotAutoCopy').addEventListener('change', async () => { $('shotAutoCopy').checked = await krSetShotAutoCopy($('shotAutoCopy').checked); });
$('tsaUrl').addEventListener('change', () => {
  const v = $('tsaUrl').value.trim();
  if (v && !/^https?:\/\//i.test(v)) { return; }
  chrome.storage.sync.set({ tsaUrl: v || 'https://freetsa.org/tsr' });
});
$('shareInstance').addEventListener('change', () => { const v = KOsint.mastodonInstance($('shareInstance').value); $('shareInstance').value = v; chrome.storage.sync.set({ shareInstance: v }); });
$('shareHashtags').addEventListener('change', () => chrome.storage.sync.set({ shareHashtags: $('shareHashtags').value.trim() }));
$('shareClean').addEventListener('change', () => chrome.storage.sync.set({ shareClean: $('shareClean').checked }));
$('customServices').addEventListener('input', () => {
  const text = $('customServices').value;
  const r = KOsint.parseCustomServices(text.trim() || '[]');
  if (r.errors.length) { status($('customStatus'), r.errors.join(' · '), 'err'); return; }   // not saved until it is valid
  status($('customStatus'), text.trim() ? r.services.length + ' link' + (r.services.length === 1 ? '' : 's') + ' saved.' : '', 'ok');
  chrome.storage.sync.set({ customServices: text.trim() });
});


// ---------- translation ----------

const trParallel = $('trParallel'), trCache = $('trCache');
const trProvider = $('trProvider'), trUrl = $('trUrl'), trKey = $('trKey'), trTo = $('trTo'), trRead = $('trRead'), trStatus = $('trStatus');
for (const [code, name] of KTranslate.LANGS) trTo.append(new Option(name, code));

const trConfig = () => ({ provider: trProvider.value, url: trUrl.value.trim(), key: trKey.value, target: trTo.value });
function trShowProvider() {
  const google = trProvider.value === 'google';
  $('trServerFields').hidden = google;
  $('trGoogleNote').hidden = !google;
}
async function trShowAccess() {
  let ok = false;
  try { ok = await chrome.permissions.contains({ origins: [KTranslate.origin(trConfig())] }); } catch (_) {}
  if (ok) status(trStatus, 'Allowed.', 'ok'); else if (trStatus.classList.contains('ok')) status(trStatus, '');
}
const trSave = () => chrome.storage.sync.set({ translateProvider: trProvider.value, translateUrl: trUrl.value.trim(), translateTo: trTo.value });
trProvider.addEventListener('change', () => { trShowProvider(); trSave(); status(trStatus, ''); trShowAccess(); });
trUrl.addEventListener('change', () => { trSave(); status(trStatus, ''); trShowAccess(); });
trKey.addEventListener('change', () => chrome.storage.local.set({ translateKey: trKey.value }));
trTo.addEventListener('change', trSave);
trRead.addEventListener('change', () => chrome.storage.sync.set({ translateRead: trRead.checked }));
trParallel.addEventListener('change', () => chrome.storage.sync.set({ translateParallel: Number(trParallel.value) }));
trCache.addEventListener('change', () => chrome.storage.sync.set({ translateCache: trCache.checked }));
async function trShowCache() {
  const r = await chrome.runtime.sendMessage({ type: 'kt-cache-info' }).catch(() => null);
  $('trCacheCount').textContent = r && r.ok ? (r.count ? r.count.toLocaleString() + ' saved.' : 'Nothing saved yet.') : '';
}
$('trCacheClear').addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'kt-cache-clear' }).catch(() => {}); trShowCache(); });
trUrl.addEventListener('keydown', e => { if (e.key === 'Enter') $('trTest').click(); });

$('trTest').addEventListener('click', async () => {
  const cfg = trConfig();
  let pattern;
  try { pattern = KTranslate.origin(cfg); } catch (_) { status(trStatus, 'Enter your translation server’s address first.', 'err'); return; }
  let granted = false;
  try { granted = await chrome.permissions.request({ origins: [pattern] }); } catch (e) { status(trStatus, e.message, 'err'); return; }
  if (!granted) { status(trStatus, 'Permission was declined, so the extension can’t reach the translator.', 'err'); return; }
  $('trTest').disabled = true;
  status(trStatus, 'Testing…');
  try {
    const r = await KTranslate.test(cfg);
    await trSave();
    await chrome.storage.local.set({ translateKey: cfg.key });
    status(trStatus, 'Working: “Hola, mundo. ¿Cómo estás?” → “' + r.text + '”' + (r.detected ? ' (detected ' + KTranslate.langName(r.detected) + ')' : ''), 'ok');
  } catch (e) {
    status(trStatus, KTranslate.errorMessage(e, cfg), 'err');
  } finally {
    $('trTest').disabled = false;
  }
});
// Sites that are translated automatically (the list itself is kept and acted on by the background script).
async function trShowSites() {
  const { translateSites } = await chrome.storage.local.get({ translateSites: [] });
  const list = Array.isArray(translateSites) ? translateSites : [];
  const ul = $('trSites');
  ul.textContent = '';
  $('trSitesNone').hidden = list.length > 0;
  for (const s of list) {
    const li = document.createElement('li');
    li.style.cssText = 'display:flex;align-items:center;gap:10px;padding:5px 0';
    const name = document.createElement('span');
    name.textContent = s.host;
    name.style.flex = '1';
    const rm = document.createElement('button');
    rm.type = 'button'; rm.className = 'ghost'; rm.textContent = 'Remove';
    rm.setAttribute('aria-label', 'Stop translating ' + s.host + ' automatically');
    rm.addEventListener('click', async () => { rm.disabled = true; await chrome.runtime.sendMessage({ type: 'kt-site-remove', host: s.host }).catch(() => {}); trShowSites(); });
    li.append(name, rm);
    ul.append(li);
  }
}
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.translateSites) trShowSites(); });
async function trAddSite() {
  const raw = $('trSiteAdd').value.trim();
  const host = KTranslate.siteHost(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw);
  const st = $('trSiteStatus');
  if (!host) { status(st, 'Type a site such as example.com.', 'err'); return; }
  const origins = [KTranslate.sitePattern(host)];
  const had = chrome.permissions.contains({ origins }).catch(() => false);
  let granted = false;
  try { granted = await chrome.permissions.request({ origins }); } catch (e) { status(st, e.message, 'err'); return; }
  if (!granted) { status(st, 'Permission was declined, so ' + host + ' can’t be translated automatically.', 'err'); return; }
  const r = await chrome.runtime.sendMessage({ type: 'kt-site-add', host, had: await had }).catch(() => null);
  if (!r || !r.ok) { status(st, (r && r.error) || 'Couldn’t add the site.', 'err'); return; }
  $('trSiteAdd').value = '';
  status(st, 'Added. Pages on ' + host + ' are translated as they load.', 'ok');
  trShowSites();
}
$('trSiteAddBtn').addEventListener('click', trAddSite);
$('trSiteAdd').addEventListener('keydown', e => { if (e.key === 'Enter') trAddSite(); });
trShowSites();
chrome.permissions.onAdded.addListener(trShowAccess);
chrome.permissions.onRemoved.addListener(trShowAccess);

(async () => {
  settings = await chrome.storage.sync.get(KR_DEFAULTS);
  $('recordHeaders').checked = settings.recordHeaders !== false;
  $('shotAutoCopy').checked = !!settings.shotAutoCopy && await chrome.permissions.contains({ permissions: ['clipboardWrite'] }).catch(() => false);
  $('tsaUrl').value = settings.tsaUrl || '';
  $('shareInstance').value = settings.shareInstance || '';
  $('shareHashtags').value = settings.shareHashtags || '';
  $('shareClean').checked = settings.shareClean !== false;
  $('customServices').value = settings.customServices || '';
  trProvider.value = settings.translateProvider === 'google' ? 'google' : 'libretranslate';
  trUrl.value = settings.translateUrl || '';
  trKey.value = (await chrome.storage.local.get({ translateKey: '' })).translateKey;
  trTo.value = [...trTo.options].some(o => o.value === settings.translateTo) ? settings.translateTo : 'en';
  trRead.checked = !!settings.translateRead;
  trParallel.value = String(Math.max(1, Math.min(8, Math.round(Number(settings.translateParallel)) || 3)));
  trCache.checked = settings.translateCache !== false;
  trShowCache();
  trShowProvider();
  trShowAccess();
  renderKey();
  serverEl.value = settings.serverUrl || '';
  speedEl.value = krClampSpeed(settings.speed);
  showSpeed(settings.speed);
  autoContinueEl.checked = !!settings.autoContinue;
  sniffEl.checked = settings.sniffVideos !== false;
  notesAutoEl.checked = settings.notesAuto !== false;
  folderEl.value = settings.saveFolder || 'PageMate Archive';
  refreshSaveAccess();
  if (settings.serverUrl) connect({ interactive: false });
  else if (!location.hash) serverEl.focus();   // (a link to a particular section keeps its place)
})();
