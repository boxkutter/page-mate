// Page side of translation, shared by the page translator (translate.js) and the reader (content.js).
// The pages never talk to a translator themselves: they hand lists of text to the extension's background script, which holds
// the settings, the permission and the cache. This file only cuts the text into sensible batches and keeps count.
(() => {
  const MAX_PIECE = 1800;     // longest single piece sent; longer paragraphs are cut at sentence ends
  const MAX_CHARS = 3000;     // per request
  const MAX_ITEMS = 40;       // per request
  const PARALLEL = 3;         // requests at once, unless the settings say otherwise (opts.parallel, 1 to 8)
  const hasLetters = s => /\p{L}/u.test(s);

  // One long paragraph -> pieces no longer than `max`, cut at the end of a sentence or at a space.
  function pieces(text, max = MAX_PIECE) {
    if (text.length <= max) return [text];
    const out = [];
    let rest = text;
    while (rest.length > max) {
      let cut = Math.max(rest.lastIndexOf('. ', max), rest.lastIndexOf('! ', max), rest.lastIndexOf('? ', max), rest.lastIndexOf('。', max), rest.lastIndexOf('; ', max));
      if (cut < max * 0.4) cut = rest.lastIndexOf(' ', max);
      if (cut < max * 0.4) cut = max - 1;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
    return out.filter(Boolean);
  }

  // texts: strings. Strings with no letters in them (numbers, symbols) are handed back as they are.
  // opts: source: the language the text is in, if known (a code like 'es'); parallel: requests at once; onItem(i, translated) as each string is finished; onProgress(0..1); isCancelled() -> true to stop early.
  // -> { ok, texts, detected, detectedName, targetName, same } or { ok: false, error, setup }
  async function translate(texts, opts = {}) {
    const out = texts.map(t => String(t));
    const jobs = [];                       // { i, text } : one piece of one string
    const left = new Map();                // string index -> pieces still to come
    const done = new Map();                // string index -> translated pieces
    texts.forEach((raw, i) => {
      const t = String(raw).replace(/\s+/g, ' ').trim();
      if (!t || !hasLetters(t)) return;
      const ps = pieces(t);
      left.set(i, ps.length);
      done.set(i, new Array(ps.length));
      ps.forEach((p, k) => jobs.push({ i, k, text: p }));
    });
    const batches = [];
    for (let cur = [], chars = 0, n = 0; n <= jobs.length; n++) {
      const j = jobs[n];
      if (cur.length && (!j || cur.length >= MAX_ITEMS || chars + j.text.length > MAX_CHARS)) { batches.push(cur); cur = []; chars = 0; }
      if (j) { cur.push(j); chars += j.text.length; }
    }
    const total = jobs.reduce((n, j) => n + j.text.length, 0) || 1;
    let finished = 0, next = 0, failure = null, detected = '', detectedName = '', targetName = '', same = false;

    const worker = async () => {
      while (!failure && next < batches.length) {
        if (opts.isCancelled && opts.isCancelled()) { failure = { ok: false, cancelled: true, error: 'Cancelled.' }; return; }
        const batch = batches[next++];
        let r;
        try { r = await chrome.runtime.sendMessage({ type: 'kt-translate', texts: batch.map(j => j.text), source: opts.source || '' }); }
        catch (e) { r = { ok: false, error: 'Couldn’t reach the extension. Reload the page and try again.' }; }
        if (!r || !r.ok || !Array.isArray(r.texts) || r.texts.length !== batch.length) {
          failure = { ok: false, error: (r && r.error) || 'Translation failed.', setup: !!(r && r.setup) };
          return;
        }
        if (!detected && r.detected) { detected = r.detected; detectedName = r.detectedName || ''; same = !!r.same; }
        targetName = targetName || r.targetName || '';
        batch.forEach((j, n) => {
          done.get(j.i)[j.k] = r.texts[n];
          finished += j.text.length;
          const remaining = left.get(j.i) - 1;
          left.set(j.i, remaining);
          if (remaining === 0) {
            out[j.i] = done.get(j.i).join(' ');
            if (opts.onItem) opts.onItem(j.i, out[j.i]);
          }
        });
        if (opts.onProgress) opts.onProgress(Math.min(1, finished / total));
      }
    };
    const par = Math.max(1, Math.min(8, Math.round(Number(opts.parallel)) || PARALLEL));
    await Promise.all(Array.from({ length: Math.min(par, batches.length) }, worker));
    if (failure) return failure;
    return { ok: true, texts: out, detected, detectedName, targetName, same };
  }

  globalThis.KTClient = { translate, pieces, hasLetters };
})();
