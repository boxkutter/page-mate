// Translations kept on this device (IndexedDB), so a page or site you come back to doesn't have to be translated again.
// Only the translated text is stored, under a one-way fingerprint of (translator, languages, original text): the original text
// and the addresses of pages are not kept. Used by the background script; see translate-core.js for how it is plugged in.
(function (root) {
  const DB = 'pagemate-translations', STORE = 'tr';
  const MAX = 60000, TRIM = 6000, MAX_VALUE = 6000;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'k' }); s.createIndex('t', 't'); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { dbp = null; reject(r.error); };
    });
    return dbp;
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  async function fingerprint(s) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(d).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
  }

  async function getMany(keys) {
    const out = new Map();
    if (!keys.length) return out;
    const hs = await Promise.all(keys.map(fingerprint));
    const db = await open();
    const st = db.transaction(STORE, 'readonly').objectStore(STORE);
    const rows = await Promise.all(hs.map(h => req(st.get(h))));
    rows.forEach((row, i) => { if (row && typeof row.v === 'string') out.set(keys[i], row.v); });
    return out;
  }

  async function putMany(entries) {
    const rows = [];
    for (const [k, v] of entries) if (typeof v === 'string' && v.length <= MAX_VALUE) rows.push({ k: await fingerprint(k), v, t: Date.now() });
    if (!rows.length) return;
    const db = await open();
    const tx = db.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    for (const row of rows) st.put(row);
    await done(tx);
    await trim(db);
  }

  // Keeps the store from growing without limit: past MAX entries, the oldest TRIM are dropped.
  async function trim(db) {
    const n = await req(db.transaction(STORE, 'readonly').objectStore(STORE).count());
    if (n <= MAX) return;
    const tx = db.transaction(STORE, 'readwrite');
    let left = n - MAX + TRIM;
    const cur = tx.objectStore(STORE).index('t').openCursor();
    cur.onsuccess = () => { const c = cur.result; if (c && left-- > 0) { c.delete(); c.continue(); } };
    await done(tx);
  }

  async function count() { const db = await open(); return req(db.transaction(STORE, 'readonly').objectStore(STORE).count()); }
  async function clear() { const db = await open(); const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear(); await done(tx); }

  root.KTStore = { getMany, putMany, count, clear, MAX };
})(typeof self !== 'undefined' ? self : globalThis);
