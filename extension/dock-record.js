// The screen recorder, shown inside the floating toolbox in place of the tool icons.
// Same recording as the Record window (the browser's own "choose what to share" dialog -> MediaRecorder -> one file, nothing
// uploaded), but it runs in the page that holds the toolbox, because the browser only shows that dialog from a page you just clicked.
// So a page reload or leaving the page ends the recording; the toolbox says so, and asks before you leave.
//
// Needs record-core.js, record-compose.js, zip.js, evidence.js, trust.js and seal.js loaded first (the background script injects them).
(function (root) {
  const R = root.KORecord;
  const PREF_KEY = 'ko:recOpts';
  const WARN_BYTES = 1.5 * 1024 * 1024 * 1024;
  const mb = n => n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(n < 104857600 ? 1 : 0) + ' MB';
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = b => { const bin = atob(b), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; };

  // box: the element to fill. api: { el, icon, kbd, send, exit }
  function mount(box, api) {
    const { el, icon, kbd, send } = api;
    const prefs = { mode: 'screen', camCorner: 'br', camShape: 'circle', camSize: 'm', sys: true, mic: false, count: true, quality: '', format: 'webm' };
    const S = { phase: 'idle', msg: '', msgKind: '', display: null, mic: null, ctx: null, rec: null, chunks: [], bytes: 0, clock: null, tick: null, count: 3, countTimer: null,
      compose: null, primary: null, pv: null, pvBusy: false, meter: null, blob: null, info: null, sha: '', fileName: '', startedAt: null, meta: null, warned: false, saved: false, confirmLeave: false, sealing: false };
    let ui = {};

    chrome.storage.local.get(PREF_KEY).then(r => { Object.assign(prefs, r[PREF_KEY] || {}); if (S.phase === 'idle') render(); }).catch(() => {});
    const savePrefs = () => { try { chrome.storage.local.set({ [PREF_KEY]: prefs }); } catch (_) {} };

    // ---- small view helpers
    const say = (text, kind) => { S.msg = text || ''; S.msgKind = kind || ''; if (ui.status) { ui.status.textContent = S.msg; ui.status.className = 'status' + (S.msgKind ? ' ' + S.msgKind : ''); } };
    const statusEl = () => { ui.status = el('div', { class: 'status', role: 'status', text: S.msg }); ui.status.className = 'status' + (S.msgKind ? ' ' + S.msgKind : ''); return ui.status; };
    const btn = (label, ic, fn, key, main) => el('button', { class: 'btn' + (main ? ' main' : ''), type: 'button', 'data-key': key || false, onclick: e => { if (e.isTrusted || api.fromKey()) fn(); } }, ic ? icon(ic) : null, label, key ? kbd(key.toUpperCase()) : null);
    const head = (title, withBack) => el('div', { class: 'ph' },
      withBack ? el('button', { class: 'ib', type: 'button', title: 'Back to the tools (Esc)', 'aria-label': 'Back to the tools', onclick: e => { if (e.isTrusted || api.fromKey()) leave(); } }, icon('back')) : null,
      el('span', { text: title }));
    const check = (key, label, after) => {
      const i = el('input', { type: 'checkbox' }); i.checked = !!prefs[key];
      i.addEventListener('change', () => { prefs[key] = i.checked; savePrefs(); if (after) after(); });
      return el('label', { class: 'chk' }, i, el('span', { text: label }));
    };
    const select = (key, label, options, after) => {
      const s = el('select', { 'aria-label': label });
      for (const [v, t] of options) s.append(el('option', { value: v, text: t }));
      s.value = prefs[key];
      s.addEventListener('change', () => { prefs[key] = s.value; savePrefs(); if (after) after(); });
      return el('label', { class: 'sel' }, label + ' ', s);
    };

    function setPhase(p, msg, kind) { S.phase = p; S.msg = msg || ''; S.msgKind = kind || ''; render(); }

    function render() {
      clearInterval(S.tick); S.tick = null;
      stopMeter();
      ui = {};
      ({ idle: viewIdle, choosing: viewChoosing, counting: viewCounting, recording: viewLive, paused: viewLive, done: viewDone })[S.phase]();
      if (S.phase === 'recording' || S.phase === 'paused') { updateLive(); S.tick = setInterval(updateLive, 250); }
      api.settle();
    }

    // replaceChildren turns a null into the text "null", so leave out the parts a mode doesn't show
    const fill = (...kids) => box.replaceChildren(...kids.filter(k => k != null));

    // ---- camera and microphone check: see the camera and watch the microphone level before (and while) recording
    const mediaParts = () => { const parts = R.modeParts(prefs.mode); return { parts, wantMic: parts.micOnly || !!prefs.mic }; };
    const mediaKey = () => { const m = mediaParts(); return (m.parts.camera ? 'v' : '') + (m.wantMic ? 'a' : ''); };
    const mediaConstraints = (parts, wantMic) => ({
      video: parts.camera ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
      audio: wantMic ? { echoCancellation: true, noiseSuppression: true } : false
    });
    function stopMeter() { if (S.meter) { S.meter.stop(); S.meter = null; } }
    // The picture and level bar for a stream; starts the level meter (render() stops it again).
    function previewBlock(stream) {
      stopMeter();
      const wrap = el('div', { class: 'pv' });
      const vt = stream.getVideoTracks();
      if (vt.length) { const v = el('video', { muted: true, playsinline: true, 'aria-label': 'What your camera sees' }); v.muted = true; v.srcObject = new MediaStream(vt); v.play().catch(() => {}); wrap.append(v); }
      if (stream.getAudioTracks().length) {
        const bar = el('i'), cap = el('div', { class: 'note', 'aria-live': 'polite', text: 'Say something: the bar should move.' });
        let heard = false;
        wrap.append(el('div', { class: 'meter', role: 'img', 'aria-label': 'Microphone level' }, bar), cap);
        S.meter = root.KOCompose.meter(stream, lv => { bar.style.width = Math.round(lv * 100) + '%'; if (lv > 0.1 && !heard) { heard = true; cap.textContent = 'The microphone is hearing you.'; } });
      }
      return wrap;
    }
    function stopPreview() {
      stopMeter();
      if (S.pv) for (const t of S.pv.stream.getTracks()) t.stop();
      S.pv = null;
    }
    // Starting a recording uses the stream that is already open (no second prompt) when it is the right kind.
    function takePreview() {
      const pv = S.pv;
      if (pv && pv.key === mediaKey() && pv.stream.getTracks().length && pv.stream.getTracks().every(t => t.readyState === 'live')) { stopMeter(); S.pv = null; return pv.stream; }
      stopPreview(); return null;
    }
    async function startPreview() {
      const { parts, wantMic } = mediaParts();
      if ((!parts.camera && !wantMic) || S.pvBusy) return;
      stopPreview(); S.pvBusy = true;
      say('Allow the ' + (parts.camera ? 'camera' + (wantMic ? ' and microphone' : '') : 'microphone') + ' in the browser’s prompt…');
      let stream = null;
      try { stream = await navigator.mediaDevices.getUserMedia(mediaConstraints(parts, wantMic)); }
      catch (e) { S.pvBusy = false; say('Couldn’t use the ' + (parts.camera ? 'camera' : 'microphone') + ' (' + (e && e.name === 'NotAllowedError' ? 'permission was not given' : e && e.message || e) + ').', 'err'); return; }
      S.pvBusy = false;
      if (S.phase !== 'idle') { for (const t of stream.getTracks()) t.stop(); return; }
      S.pv = { stream, key: mediaKey() };
      S.msg = ''; S.msgKind = '';
      render();
    }
    // the mode or the microphone tick changed: if the check was on, redo it for the new choice
    function refreshPreview() { const was = !!S.pv; stopPreview(); render(); if (was) startPreview(); }

    // ---- idle: options
    function viewIdle() {
      const can = root.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && root.MediaRecorder;
      const P = R.modeParts(prefs.mode);
      const note = !can ? 'This page can’t record from here (the browser needs a secure https page). Use the recorder window instead.'
        : P.micOnly ? 'Records your voice. The browser asks to use the microphone. Nothing is uploaded.'
        : P.screen && P.camera ? 'You choose a screen, a window or a tab, and your camera shows in a corner, so you can narrate as you show the screen. Nothing is uploaded.'
        : P.camera ? 'Records your camera. The browser asks to use it. Nothing is uploaded.'
        : 'You choose a screen, a window or a tab in the browser’s own dialog. Nothing is uploaded.';
      fill(head('Record', true), el('p', { class: 'note', text: note }),
        can ? select('mode', 'Record', [['screen', 'Screen'], ['screencam', 'Screen + camera'], ['cam', 'Camera only'], ['audio', 'Voice only']], refreshPreview) : null,
        can && P.screen && P.camera ? el('div', { class: 'row2' }, select('camCorner', 'Camera', [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left']]), select('camShape', 'Shape', [['circle', 'Circle'], ['square', 'Square']]), select('camSize', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']])) : null,
        can && P.screen ? check('sys', 'Sound from the screen or tab') : null, can && !P.micOnly ? check('mic', 'Microphone (to narrate)', refreshPreview) : null, can ? check('count', '3-second countdown') : null,
        can ? el('div', { class: 'row2' }, P.micOnly ? null : select('quality', 'Quality', [['', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['max', 'Max']]), select('format', 'Format', [['webm', 'WebM'], ['mp4', 'MP4']])) : null,
        can && S.pv ? previewBlock(S.pv.stream) : null,
        can && (P.camera || P.micOnly || prefs.mic) ? el('div', { class: 'row' }, btn(S.pv ? 'Stop check' : P.camera ? 'Check camera' + (prefs.mic ? ' & mic' : '') : 'Check microphone', null, () => { if (S.pv) { stopPreview(); render(); } else startPreview(); }, 't')) : null,
        el('div', { class: 'row' }, can ? btn('Start recording', 'record', begin, 'r', true) : null, btn('Recorder window', null, () => send({ type: 'ko-rec-window' }), 'w')),
        statusEl());
      const first = box.querySelector('.btn.main') || box.querySelector('.btn');
      if (first) first.focus();
    }

    function viewChoosing() {
      box.replaceChildren(head('Record', false), el('p', { class: 'note', text: R.modeParts(prefs.mode).screen ? 'Choose what to share in the browser’s dialog…' : 'Allow the ' + (R.modeParts(prefs.mode).camera ? 'camera' : 'microphone') + ' in the browser’s prompt…' }),
        el('div', { class: 'row' }, btn('Cancel', null, () => { cleanup(); setPhase('idle'); }, 'c')), statusEl());
    }

    function viewCounting() {
      ui.count = el('div', { class: 'big', 'aria-live': 'polite', text: String(S.count) });
      fill(head('Get ready', false), ui.count, S.mic ? previewBlock(S.mic) : null, el('div', { class: 'row' }, btn('Cancel', null, () => { cleanup(); setPhase('idle', 'Cancelled.'); }, 'c')));
    }

    function viewLive() {
      const paused = S.phase === 'paused';
      ui.clock = el('div', { class: 'big', text: '0:00' });
      ui.size = el('div', { class: 'note', text: '' });
      // what the camera sees and how loud the microphone is, so you can check them while you record
      ui.pv = S.mic ? previewBlock(S.mic) : null;
      fill(
        el('div', { class: 'ph' }, el('span', { class: 'rdot' + (paused ? ' paused' : '') }), el('span', { text: paused ? 'Paused' : 'Recording' })),
        ui.clock, ui.size, ui.pv || null,
        el('div', { class: 'row' }, btn(paused ? 'Resume' : 'Pause', paused ? 'play' : 'pause', togglePause, 'p'), btn('Stop', 'stop', stop, 's', true)),
        el('p', { class: 'note', text: (S.display ? 'Keeps recording while you scroll. ' : '') + 'Reloading or leaving this page stops it.' }), statusEl());
      const f = box.querySelector('.btn.main'); if (f) f.focus();
    }
    function updateLive() {
      if (!ui.clock || !S.clock) return;
      ui.clock.textContent = R.fmtClock(S.clock.activeMs(Date.now()));
      ui.size.textContent = mb(S.bytes) + ' so far';
    }

    // ---- done: summary, save, seal
    function viewDone() {
      if (S.sealing) return viewSeal();
      const i = S.info;
      box.replaceChildren(head('Recording done', true),
        el('div', { class: 'big', text: R.fmtClock(i.recorded_seconds * 1000) }),
        el('p', { class: 'note', text: mb(S.blob.size) + (i.video.width ? ' · ' + i.video.width + '×' + i.video.height : '') + ' · ' + (R.extFor(S.blob.type).toUpperCase()) + (i.pauses ? ' · ' + i.pauses + ' pause' + (i.pauses > 1 ? 's' : '') + ' left out' : '') + (i.audio.screen_or_tab_sound || i.audio.microphone ? '' : ' · no sound') }),
        S.confirmLeave
          ? el('div', null, el('p', { class: 'warn', text: 'You haven’t saved this recording. Throw it away?' }), el('div', { class: 'row' }, btn('Throw away', null, discard, 'd', true), btn('Keep it', null, () => { S.confirmLeave = false; render(); }, 'k')))
          : el('div', { class: 'row' }, btn('Save', 'download', save, 's', true), btn('Seal…', null, () => { S.sealing = true; render(); }, 'e'), btn('Discard', null, askDiscard, 'd'), btn('Record again', 'record', () => { clearTake(); setPhase('idle'); }, 'r')),
        el('p', { class: 'note', text: 'SHA-256: ' + S.sha.slice(0, 16) + '…' }), statusEl());
      const f = box.querySelector('.btn.main'); if (f) f.focus();
    }

    function viewSeal() {
      const f = { case: el('input', { type: 'text', placeholder: 'Case / matter (optional)', maxlength: '120', 'aria-label': 'Case' }), by: el('input', { type: 'text', placeholder: 'Captured by', maxlength: '120', 'aria-label': 'Captured by' }), note: el('input', { type: 'text', placeholder: 'Note (optional)', maxlength: '400', 'aria-label': 'Note' }),
        sign: el('input', { type: 'checkbox' }), stamp: el('input', { type: 'checkbox' }) };
      chrome.storage.sync.get({ capBy: '', capSign: false, capTimestamp: false }).then(s => { if (!f.by.value) f.by.value = s.capBy; f.sign.checked = !!s.capSign; f.stamp.checked = !!s.capTimestamp; }).catch(() => {});
      chrome.storage.local.get('ko:trail').then(r => { const t = r['ko:trail']; if (t && t.case && !f.case.value) f.case.value = t.case; }).catch(() => {});
      box.replaceChildren(head('Seal as evidence', true), f.case, f.by, f.note,
        el('label', { class: 'chk' }, f.sign, el('span', { text: 'Sign with this browser’s key' })),
        el('label', { class: 'chk' }, f.stamp, el('span', { text: 'Add a trusted timestamp' })),
        el('div', { class: 'row' }, btn('Seal and save .zip', null, () => seal(f), null, true), btn('Back', null, () => { S.sealing = false; render(); }, 'b')),
        statusEl(),
        el('p', { class: 'note', text: 'Makes a .zip with the recording, its details, a SHA-256 manifest and a chain-of-custody record. A timestamp needs the timestamp server allowed once in Settings.' }));
      f.by.focus();
    }

    // ---- leaving
    const busy = () => ['choosing', 'counting', 'recording', 'paused'].includes(S.phase);
    function leave() {
      if (busy()) return;
      if (S.phase === 'done' && !S.saved && !S.confirmLeave) { S.confirmLeave = true; S.sealing = false; render(); return; }
      if (S.phase === 'done') clearTake();
      S.phase = 'idle'; S.msg = ''; S.confirmLeave = false; S.sealing = false;
      stopPreview();
      api.exit();
    }
    const askDiscard = () => { if (!S.saved) { S.confirmLeave = true; render(); } else discard(); };
    function discard() { clearTake(); S.confirmLeave = false; setPhase('idle'); }
    function clearTake() { S.blob = null; S.info = null; S.sha = ''; S.saved = false; S.chunks = []; S.bytes = 0; S.sealing = false; S.confirmLeave = false; }

    // ---- recording
    function cleanup() {
      clearInterval(S.countTimer); S.countTimer = null;
      stopMeter();
      if (S.compose) { S.compose.stop(); S.compose = null; }
      for (const s of [S.display, S.mic]) if (s) for (const t of s.getTracks()) { t.onended = null; t.stop(); }
      if (S.ctx) S.ctx.close().catch(() => {});
      S.display = S.mic = S.ctx = null;
    }

    // A worker's timer isn't slowed when the page is in the background. A page's own security rules may refuse a worker made here;
    // the compositor then falls back to a normal timer.
    const makeWorker = () => {
      const url = URL.createObjectURL(new Blob(['let t=null;onmessage=e=>{clearInterval(t);t=null;if(e.data&&e.data.ms)t=setInterval(()=>postMessage(0),e.data.ms)}'], { type: 'text/javascript' }));
      const w = new Worker(url); setTimeout(() => URL.revokeObjectURL(url), 5000); return w;
    };

    async function begin() {
      const mode = prefs.mode, parts = R.modeParts(mode), wantMic = parts.micOnly || prefs.mic;
      const pick = parts.micOnly ? R.pickAudioMime(t => MediaRecorder.isTypeSupported(t), prefs.format) : R.pickMime(t => MediaRecorder.isTypeSupported(t), prefs.format);
      if (!pick) return say('This browser can’t record ' + (parts.micOnly ? 'sound' : 'video') + ' here.', 'err');
      const notes = [];
      if (pick.format !== prefs.format) notes.push('This browser can’t make ' + prefs.format.toUpperCase() + ' files, so it will make ' + pick.format.toUpperCase() + '.');
      clearTake();
      setPhase('choosing');
      let display = null;
      if (parts.screen) {
        try {
          display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: !!prefs.sys });
        } catch (e) {
          setPhase('idle', e && e.name === 'NotAllowedError' ? 'Nothing was shared, so nothing is being recorded.' : 'Couldn’t start: ' + (e && e.message || e), e && e.name === 'NotAllowedError' ? '' : 'err');
          return;
        }
      }
      let mic = null;
      if (parts.camera || wantMic) {
        try {
          mic = takePreview() || await navigator.mediaDevices.getUserMedia(mediaConstraints(parts, wantMic));
        } catch (e) {
          const why = e && e.name === 'NotAllowedError' ? 'permission was not given' : (e && e.message || e);
          if (!display) { setPhase('idle', 'Couldn’t start: the ' + (parts.camera ? 'camera' : 'microphone') + ' wasn’t available (' + why + ').', 'err'); return; }
          notes.push('The ' + (parts.camera ? 'camera' + (wantMic ? ' and microphone' : '') : 'microphone') + ' wasn’t available (' + why + '); recording the screen without ' + (parts.camera || wantMic ? 'it' : '') + '.');
          mic = null;
        }
      }
      const camTrack = mic && mic.getVideoTracks()[0] || null, micTracks = mic ? mic.getAudioTracks() : [];
      S.display = display; S.mic = mic;
      const tracks = [];
      let vs = {}, overlay = null;
      try {
        if (display && camTrack) {
          overlay = { corner: prefs.camCorner, shape: prefs.camShape, size: prefs.camSize };
          S.compose = await root.KOCompose.make(display.getVideoTracks()[0], camTrack, overlay, 30, makeWorker);
          tracks.push(S.compose.track);
          vs = { ...display.getVideoTracks()[0].getSettings(), width: S.compose.width, height: S.compose.height, frameRate: 30 };
        } else if (display) { tracks.push(display.getVideoTracks()[0]); vs = display.getVideoTracks()[0].getSettings(); }
        else if (camTrack) { tracks.push(camTrack); vs = { ...camTrack.getSettings(), displaySurface: 'camera' }; }
        else vs = { displaySurface: 'audio' };
      } catch (e) { cleanup(); setPhase('idle', 'Couldn’t start: ' + (e && e.message || e), 'err'); return; }
      const sysTracks = display ? display.getAudioTracks() : [];
      const hasSys = sysTracks.length > 0, hasMic = micTracks.length > 0;
      if (hasSys || hasMic) {
        S.ctx = new AudioContext();
        const dest = S.ctx.createMediaStreamDestination();
        if (hasSys) S.ctx.createMediaStreamSource(new MediaStream(sysTracks)).connect(dest);
        if (hasMic) S.ctx.createMediaStreamSource(new MediaStream(micTracks)).connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      }
      if (!tracks.length) { cleanup(); setPhase('idle', 'Nothing to record: no picture or sound was available.', 'err'); return; }
      S.primary = display ? display.getVideoTracks()[0] : camTrack || micTracks[0];
      S.meta = { mime: pick.mime, hasSys, hasMic, vs, overlay, camera: !!camTrack, audioOnly: parts.micOnly, recStream: new MediaStream(tracks) };
      S.primary.onended = () => { if (S.phase === 'recording' || S.phase === 'paused') stop(); else if (S.phase === 'counting') { cleanup(); setPhase('idle', 'Sharing stopped, so nothing was recorded.'); } };
      S.msg = notes.join(' ');
      if (prefs.count) countdown(); else startRecording();
    }

    function countdown() {
      S.count = 3; setPhase('counting');
      S.countTimer = setInterval(() => {
        S.count--;
        if (S.count <= 0) { clearInterval(S.countTimer); S.countTimer = null; if (S.primary && S.primary.readyState === 'live') startRecording(); else { cleanup(); setPhase('idle', 'Sharing stopped, so nothing was recorded.'); } }
        else if (ui.count) ui.count.textContent = String(S.count);
      }, 1000);
    }

    function startRecording() {
      const opts = { mimeType: S.meta.mime };
      const br = R.bitrateFor(prefs.quality);
      if (br && !S.meta.audioOnly) opts.videoBitsPerSecond = br;
      const rec = new MediaRecorder(S.meta.recStream, opts);
      S.rec = rec; S.chunks = []; S.bytes = 0; S.warned = false;
      rec.ondataavailable = e => {
        if (e.data && e.data.size) { S.chunks.push(e.data); S.bytes += e.data.size; }
        if (S.bytes > WARN_BYTES && !S.warned) { S.warned = true; say('This recording is over 1.5 GB and held in memory. Stop soon to be safe.', 'err'); }
      };
      rec.onstop = finish;
      rec.onerror = e => say('Recording error: ' + (e.error && e.error.message || 'unknown'), 'err');
      S.clock = R.clock(); S.clock.start(Date.now());
      rec.start(1000);
      setPhase('recording', S.msg);
    }

    function togglePause() {
      if (!S.rec) return;
      if (S.rec.state === 'recording') { S.rec.pause(); S.clock.pause(Date.now()); setPhase('paused'); }
      else if (S.rec.state === 'paused') { S.rec.resume(); S.clock.resume(Date.now()); setPhase('recording'); }
    }

    function stop() {
      if (!S.rec || S.rec.state === 'inactive') return;
      S.clock.stop(Date.now());
      S.rec.stop();
    }

    async function finish() {
      const ci = S.clock.info(), vs = S.meta.vs || {};
      const mime = S.rec.mimeType || S.meta.mime;
      const made = await R.fixWebm(new Blob(S.chunks, { type: mime.split(';')[0] }));   // clears the "has alpha" flag Linux players choke on
      S.blob = made.blob;
      S.startedAt = new Date(ci.startedAt);
      S.fileName = R.fileBase(document.title, S.startedAt) + '.' + R.extFor(mime);
      S.info = R.buildInfo({
        startedAt: ci.startedAt, stoppedAt: ci.stoppedAt, activeMs: S.clock.activeMs(ci.stoppedAt), pausedMs: ci.pausedMs, pauses: ci.pauses,
        fileName: S.fileName, mime, size: S.blob.size, width: vs.width, height: vs.height, frameRate: vs.frameRate ? Math.round(vs.frameRate) : null,
        bitrate: S.meta.audioOnly ? null : R.bitrateFor(prefs.quality) || null, surface: vs.displaySurface, cameraOverlay: S.meta.overlay, pageUrl: location.href, pageTitle: document.title,
        systemAudio: S.meta.hasSys, microphone: S.meta.hasMic, userAgent: navigator.userAgent, adjustments: made.adjustments
      });
      cleanup();
      S.chunks = [];
      if (!S.blob.size) { setPhase('idle', 'Nothing was recorded.', 'err'); return; }
      S.saved = false;
      setPhase('done', 'Working out its fingerprint…');
      S.sha = hex(await crypto.subtle.digest('SHA-256', await S.blob.arrayBuffer()));
      if (S.phase === 'done') { S.msg = ''; render(); }
    }

    function download(blob, name) {
      const a = el('a', { href: URL.createObjectURL(blob), download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function save() { download(S.blob, S.fileName); S.saved = true; say('Saved to your Downloads folder.', 'ok'); }

    // The timestamp request goes through the background script (a page can't reach the authority itself).
    async function relayFetch(url, opts) {
      const r = await send({ type: 'ko-tsa', url, body: toB64(opts.body) });
      if (!r || !r.ok) throw new Error((r && r.error) || 'no answer from the extension');
      const out = fromB64(r.body);
      return { ok: r.status >= 200 && r.status < 300, status: r.status, arrayBuffer: async () => out.buffer };
    }

    async function seal(f) {
      const out = ui.status;
      const hold = box.querySelectorAll('.btn'); hold.forEach(b => { b.disabled = true; });
      try {
        let tsa = null;
        if (f.stamp.checked) {
          tsa = (await chrome.storage.sync.get({ tsaUrl: 'https://freetsa.org/tsr' })).tsaUrl || 'https://freetsa.org/tsr';
          const has = await send({ type: 'ko-has-origin', url: tsa });
          if (!has || !has.has) throw new Error('Allow the timestamp server first: Settings → Investigating, screenshots and evidence → Allow.');
        }
        const by = f.by.value.trim().slice(0, 120), caseName = f.case.value.trim().slice(0, 120), note = f.note.value.trim().slice(0, 4000);
        chrome.storage.sync.set({ capBy: by, capSign: f.sign.checked, capTimestamp: f.stamp.checked }).catch(() => {});
        say('Preparing…');
        const files = [
          { name: S.fileName, data: S.blob, description: 'The recording exactly as the browser produced it' },
          { name: 'recording-info.json', data: JSON.stringify({ ...S.info, sha256_of_recording: S.sha }, null, 2) + '\n', description: 'When it started and stopped, how long, what was shared, whether sound was on' }
        ];
        const key = f.sign.checked ? await KNSeal.getSigningKey(true) : null;
        const info = { toolVersion: chrome.runtime.getManifest().version, case: caseName, capturedBy: by, capturedAt: S.startedAt, url: location.href, title: document.title || S.fileName, userAgent: navigator.userAgent, highlights: 0, examinerNote: note, extra: { kind: S.meta && S.meta.audioOnly ? 'audio recording' : S.meta && S.meta.camera && !S.meta.overlay ? 'camera recording' : 'screen recording', recorded_seconds: S.info.recorded_seconds } };
        const res = await KNSeal.build({ files, info, signing: key, tsaUrl: tsa, onStatus: say, fetchImpl: tsa ? relayFetch : undefined });
        const base = R.fileBase(document.title, S.startedAt).replace(/^Recording/, 'Evidence recording');
        say('Packing the .zip…');
        download(await KNSeal.zipEntries(base, res.entries, S.startedAt), base + '.zip');
        S.saved = true;
        const log = (await chrome.storage.local.get('kn:seals'))['kn:seals'] || [];
        log.push(KNEvidence.logRow(info, res.manifestHash, base + '.zip'));
        await chrome.storage.local.set({ 'kn:seals': log.slice(-500) });
        say('Sealed and saved to Downloads. Manifest fingerprint: ' + res.manifestHash.slice(0, 16) + '…' + (res.warnings.length ? ' ' + res.warnings.join(' ') : ''), res.warnings.length ? 'err' : 'ok');
      } catch (e) { say('Couldn’t seal: ' + (e && e.message || e), 'err'); }
      finally { hold.forEach(b => { b.disabled = false; }); }
    }

    // Closing or reloading the page would lose the recording: ask first.
    window.addEventListener('beforeunload', e => { if (busy() && S.phase !== 'choosing' && S.phase !== 'counting' || (S.phase === 'done' && !S.saved)) { e.preventDefault(); e.returnValue = ''; } });

    return {
      show: () => render(),
      phase: () => S.phase,
      busy,
      leave,
      // Esc: go back when that is safe; never stops a recording by accident
      escape: () => { if (S.phase === 'done' && S.sealing) { S.sealing = false; render(); } else if (!busy()) leave(); },
      stopPreview: () => { if (!busy()) stopPreview(); },
      reset: () => { if (!busy() && S.phase !== 'done') { S.phase = 'idle'; S.msg = ''; } }
    };
  }

  root.KODockRecord = { mount };
})(typeof self !== 'undefined' ? self : globalThis);
