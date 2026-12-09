// Screen recorder: getDisplayMedia (the browser's own picker) -> MediaRecorder -> one file.
// No extra permission is needed, nothing is uploaded, and the file is exactly what the browser produced.
(function () {
  const R = KORecord;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const tabId = Number(params.get('tab')) || null;
  const WARN_BYTES = 1.5 * 1024 * 1024 * 1024;
  const st = { stream: null, mic: null, ctx: null, compose: null, primary: null, pv: null, meter: null, mode: 'screen', rec: null, chunks: [], bytes: 0, clock: null, timer: null, blob: null, meta: null, url: '', sha: '', countTimer: null, source: { url: '', title: '' } };

  const setStatus = (t, k) => { $('status').textContent = t || ''; $('status').className = 'status' + (k ? ' ' + k : ''); };
  const mb = n => n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(n < 104857600 ? 1 : 0) + ' MB';
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const show = which => { setPreview(which === 'idle' ? st.pv && st.pv.stream : which === 'counting' || which === 'live' ? st.mic : null); for (const id of ['idle', 'counting', 'live', 'done']) $(id).hidden = id !== which; $('optCard').hidden = which === 'live' || which === 'counting'; $('sealCard').hidden = which !== 'done'; $('infoCard').hidden = which !== 'done'; };

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // ---------- camera and microphone check ----------
  // The box above the controls: what the camera sees (mirrored, like a mirror) and a microphone level bar.
  function stopMeter() { if (st.meter) { st.meter.stop(); st.meter = null; } }
  function setPreview(stream) {
    stopMeter();
    const vt = stream ? stream.getVideoTracks() : [], at = stream ? stream.getAudioTracks() : [];
    $('pv').hidden = !(vt.length || at.length);
    $('pvVideo').hidden = !vt.length;
    $('pvVideo').srcObject = vt.length ? new MediaStream(vt) : null;
    if (vt.length) $('pvVideo').play().catch(() => {});
    $('pvMeter').hidden = !at.length;
    $('pvBar').style.width = '0';
    $('pvText').textContent = at.length ? 'Say something: the bar should move.' : '';
    if (at.length) {
      let heard = false;
      st.meter = KOCompose.meter(stream, lv => { $('pvBar').style.width = Math.round(lv * 100) + '%'; if (lv > 0.1 && !heard) { heard = true; $('pvText').textContent = 'The microphone is hearing you.'; } });
    }
  }
  const mediaConstraints = (parts, wantMic) => ({
    video: parts.camera ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
    audio: wantMic ? { echoCancellation: true, noiseSuppression: true } : false
  });
  const mediaWanted = () => { const parts = R.modeParts($('mode').value); return { parts, wantMic: parts.micOnly || $('mic').checked }; };
  const mediaKey = () => { const m = mediaWanted(); return (m.parts.camera ? 'v' : '') + (m.wantMic ? 'a' : ''); };
  function stopPreview() { stopMeter(); if (st.pv) for (const t of st.pv.stream.getTracks()) t.stop(); st.pv = null; setPreview(null); }
  // Starting a recording uses the stream that is already open (no second prompt) when it is the right kind.
  function takePreview() {
    const pv = st.pv, tr = pv ? pv.stream.getTracks() : [];
    if (pv && pv.key === mediaKey() && tr.length && tr.every(t => t.readyState === 'live')) { st.pv = null; return pv.stream; }
    stopPreview(); return null;
  }
  async function startPreview() {
    const { parts, wantMic } = mediaWanted();
    if ((!parts.camera && !wantMic) || st.pvBusy) return;
    stopPreview(); st.pvBusy = true; $('check').disabled = true;
    setStatus('Allow the ' + (parts.camera ? 'camera' + (wantMic ? ' and microphone' : '') : 'microphone') + ' in the browser’s prompt…');
    let stream = null;
    try { stream = await navigator.mediaDevices.getUserMedia(mediaConstraints(parts, wantMic)); }
    catch (e) { st.pvBusy = false; $('check').disabled = false; setStatus('Couldn’t use the ' + (parts.camera ? 'camera' : 'microphone') + ' (' + (e && e.name === 'NotAllowedError' ? 'permission was not given' : e && e.message || e) + ').', 'err'); return; }
    st.pvBusy = false; $('check').disabled = false; setStatus('');
    if ($('idle').hidden) { for (const t of stream.getTracks()) t.stop(); return; }
    st.pv = { stream, key: mediaKey() };
    setPreview(stream); syncCheck();
  }
  function syncCheck() {
    const { parts, wantMic } = mediaWanted();
    $('check').hidden = !(parts.camera || wantMic);
    $('check').textContent = st.pv ? 'Stop check' : parts.camera ? 'Check camera' + (wantMic ? ' & mic' : '') : 'Check microphone';
  }
  // the mode or the microphone tick changed: if the check was on, redo it for the new choice
  function refreshPreview() { const was = !!st.pv; stopPreview(); syncCheck(); if (was) startPreview(); }
  $('check').addEventListener('click', () => { if (st.pv) { stopPreview(); syncCheck(); } else startPreview(); });

  function cleanupStreams() {
    if (st.compose) { st.compose.stop(); st.compose = null; }
    stopMeter();
    for (const s of [st.stream, st.mic]) if (s) for (const t of s.getTracks()) { t.onended = null; t.stop(); }
    if (st.ctx) st.ctx.close().catch(() => {});
    st.stream = st.mic = st.ctx = null;
  }

  // ---------- what to record ----------
  const OPT_KEY = 'ko:recWin';
  const optIds = ['mode', 'camCorner', 'camShape', 'camSize'];
  function syncMode() {
    const p = R.modeParts($('mode').value);
    $('camOpts').hidden = !(p.camera && p.screen);
    $('sysRow').hidden = !p.screen;
    $('micRow').hidden = p.micOnly;
    $('fpsRow').hidden = $('qualityRow').hidden = p.micOnly;
    $('idleText').innerHTML = p.micOnly ? 'Press <b>Start recording</b> to record your voice. Your browser will ask to use the microphone.'
      : p.screen && p.camera ? 'Press <b>Start recording</b>. Your browser will ask what to share (a whole screen, one window or one tab), then to use your camera. The camera shows in a corner of the recording, so you can narrate while you show the screen and move the mouse. Tick <b>Include my microphone</b> to be heard.'
      : p.camera ? 'Press <b>Start recording</b>. Your browser will ask to use your camera. Tick <b>Include my microphone</b> to be heard.'
      : 'Press <b>Start recording</b>. Your browser will ask what to share: a whole screen, one window or one tab. Pick a <b>tab</b> to also capture its sound.';
  }
  async function initOptions() {
    try {
      const saved = (await chrome.storage.local.get(OPT_KEY))[OPT_KEY] || {};
      for (const id of optIds) if (saved[id] && [...$(id).options].some(o => o.value === saved[id])) $(id).value = saved[id];
      if (typeof saved.mic === 'boolean') $('mic').checked = saved.mic;
    } catch (_) {}
    const save = () => { try { chrome.storage.local.set({ [OPT_KEY]: { ...Object.fromEntries(optIds.map(id => [id, $(id).value])), mic: $('mic').checked } }); } catch (_) {} };
    for (const id of [...optIds, 'mic']) $(id).addEventListener('change', () => { save(); syncMode(); if (id === 'mode' || id === 'mic') refreshPreview(); });
    syncMode(); syncCheck();
  }

  const makeCompositor = (screenTrack, camTrack, opt, fps) => KOCompose.make(screenTrack, camTrack, opt, fps, () => new Worker('tick-worker.js'));

  async function begin() {
    $('start').disabled = true;
    setStatus('');
    const mode = $('mode').value, parts = R.modeParts(mode);
    const wantMic = parts.micOnly || $('mic').checked;
    const want = $('format').value;
    const pick = parts.micOnly ? R.pickAudioMime(t => MediaRecorder.isTypeSupported(t), want) : R.pickMime(t => MediaRecorder.isTypeSupported(t), want);
    if (!pick) { setStatus('This browser can’t record ' + (parts.micOnly ? 'sound' : 'video') + ' here.', 'err'); $('start').disabled = false; return; }
    const notes = [];
    if (pick.format !== want) notes.push('This browser can’t make ' + want.toUpperCase() + ' files, so it will make ' + pick.format.toUpperCase() + '.');
    const fps = Number($('fps').value);

    // The screen first: the browser only shows its picker straight after a click, and a camera prompt could take too long.
    let display = null;
    if (parts.screen) {
      try {
        display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: fps } }, audio: $('sysAudio').checked });
      } catch (e) {
        setStatus(e && e.name === 'NotAllowedError' ? 'Nothing was shared, so nothing is being recorded.' : 'Couldn’t start: ' + (e && e.message || e), e && e.name === 'NotAllowedError' ? '' : 'err');
        $('start').disabled = false; return;
      }
    }
    // Camera and/or microphone, asked for together so there is one prompt.
    let mic = null;
    if (parts.camera || wantMic) {
      try {
        mic = takePreview() || await navigator.mediaDevices.getUserMedia(mediaConstraints(parts, wantMic));
      } catch (e) {
        const why = (e && e.name === 'NotAllowedError' ? 'permission was not given' : e && e.message || e);
        if (!display) { setStatus('Couldn’t start: the ' + (parts.camera ? 'camera' : 'microphone') + ' wasn’t available (' + why + ').', 'err'); $('start').disabled = false; return; }
        // screen recording can go on without them
        notes.push('The ' + (parts.camera ? 'camera' + (wantMic ? ' and microphone' : '') : 'microphone') + ' wasn’t available (' + why + '); recording the screen without ' + (parts.camera || wantMic ? 'it' : '') + '.');
        mic = null;
      }
    }
    const camTrack = mic && mic.getVideoTracks()[0] || null;
    const micTracks = mic ? mic.getAudioTracks() : [];
    st.stream = display; st.mic = mic; st.mode = mode;
    $('start').disabled = false;

    // the picture that gets recorded
    const tracks = [];
    let vs = {}, overlay = null;
    try {
      if (display && camTrack) {
        overlay = { corner: $('camCorner').value, shape: $('camShape').value, size: $('camSize').value };
        st.compose = await makeCompositor(display.getVideoTracks()[0], camTrack, overlay, fps);
        tracks.push(st.compose.track);
        vs = { ...display.getVideoTracks()[0].getSettings(), width: st.compose.width, height: st.compose.height, frameRate: fps };
      } else if (display) {
        tracks.push(display.getVideoTracks()[0]); vs = display.getVideoTracks()[0].getSettings();
      } else if (camTrack) {
        tracks.push(camTrack); vs = { ...camTrack.getSettings(), displaySurface: 'camera' };
      } else vs = { displaySurface: 'audio' };
    } catch (e) { setStatus('Couldn’t start: ' + (e && e.message || e), 'err'); cleanupStreams(); return; }

    // one audio track: screen sound and microphone mixed
    const sysTracks = display ? display.getAudioTracks() : [];
    const hasSys = sysTracks.length > 0, hasMic = micTracks.length > 0;
    if (hasSys || hasMic) {
      st.ctx = new AudioContext();
      const dest = st.ctx.createMediaStreamDestination();
      if (hasSys) st.ctx.createMediaStreamSource(new MediaStream(sysTracks)).connect(dest);
      if (hasMic) st.ctx.createMediaStreamSource(new MediaStream(micTracks)).connect(dest);
      tracks.push(...dest.stream.getAudioTracks());
    }
    if (!tracks.length) { setStatus('Nothing to record: ' + (parts.micOnly ? 'the microphone gave no sound.' : 'no picture or sound was available.'), 'err'); cleanupStreams(); return; }
    st.primary = display ? display.getVideoTracks()[0] : camTrack || micTracks[0];
    st.meta = { mime: pick.mime, hasSys, hasMic, vs, overlay, camera: !!camTrack, audioOnly: parts.micOnly };
    st.recStream = new MediaStream(tracks);
    st.display = display;
    if (notes.length) setStatus(notes.join(' '));
    $('liveHint').textContent = display ? 'You can switch to the window or tab you are recording; this page keeps going in the background. To stop, return here, or use the browser’s “Stop sharing” bar. Closing this tab discards the recording.'
      : 'Keep this page open while you record. Closing this tab discards the recording.';

    if ($('countdown').checked) await countdown(); else startRecording();
  }

  function countdown() {
    return new Promise(resolve => {
      show('counting');
      let n = 3; $('count').textContent = n;
      st.countTimer = setInterval(() => {
        n--;
        if (n <= 0) { clearInterval(st.countTimer); st.countTimer = null; st.cancelCount = null; startRecording(); resolve(); }
        else $('count').textContent = n;
      }, 1000);
      st.cancelCount = msg => { clearInterval(st.countTimer); st.countTimer = null; st.cancelCount = null; cleanupStreams(); show('idle'); setStatus(typeof msg === 'string' ? msg : 'Cancelled.'); resolve(); };
      // sharing stopped from the browser's own bar before recording began: nothing to record
      st.primary.onended = () => st.cancelCount && st.cancelCount(st.display ? 'Sharing stopped before recording began, so nothing was recorded.' : 'The ' + (st.meta.camera ? 'camera' : 'microphone') + ' stopped before recording began, so nothing was recorded.');
    });
  }
  $('cancelCount').addEventListener('click', () => st.cancelCount && st.cancelCount());

  function startRecording() {
    const opts = { mimeType: st.meta.mime };
    const br = R.bitrateFor($('quality').value);
    if (br && !st.meta.audioOnly) opts.videoBitsPerSecond = br;
    const rec = new MediaRecorder(st.recStream, opts);
    st.rec = rec; st.chunks = []; st.bytes = 0;
    rec.ondataavailable = e => {
      if (e.data && e.data.size) { st.chunks.push(e.data); st.bytes += e.data.size; }
      $('liveSize').textContent = mb(st.bytes) + ' so far';
      if (st.bytes > WARN_BYTES && !st.warned) { st.warned = true; setStatus('This recording is over 1.5 GB and held in memory. Stop soon to be safe.', 'err'); }
    };
    rec.onstop = finish;
    rec.onerror = e => setStatus('Recording error: ' + (e.error && e.error.message || 'unknown'), 'err');
    // sharing stopped from the browser's own bar
    st.primary.onended = () => { if (st.rec && st.rec.state !== 'inactive') stop(); };
    st.saved = false;
    st.clock = R.clock(); st.clock.start(Date.now()); st.warned = false;
    rec.start(1000);
    show('live');
    $('pause').textContent = 'Pause'; $('dot').className = 'dot';
    st.timer = setInterval(() => { $('clock').textContent = R.fmtClock(st.clock.activeMs(Date.now())); }, 250);
    document.title = '● Recording';
  }

  function togglePause() {
    if (!st.rec) return;
    if (st.rec.state === 'recording') { st.rec.pause(); st.clock.pause(Date.now()); $('pause').textContent = 'Resume'; $('dot').className = 'dot paused'; document.title = '❚❚ Paused'; }
    else if (st.rec.state === 'paused') { st.rec.resume(); st.clock.resume(Date.now()); $('pause').textContent = 'Pause'; $('dot').className = 'dot'; document.title = '● Recording'; }
  }

  function stop() {
    if (!st.rec || st.rec.state === 'inactive') return;
    st.clock.stop(Date.now());
    clearInterval(st.timer);
    st.rec.stop();
  }

  async function finish() {
    const ci = st.clock.info();
    const vs = st.meta.vs || {};
    const mime = st.rec.mimeType || st.meta.mime;
    const made = await R.fixWebm(new Blob(st.chunks, { type: mime.split(';')[0] }));   // clears the "has alpha" flag Linux players choke on
    st.blob = made.blob;
    const startedAt = new Date(ci.startedAt);
    const fileName = R.fileBase(st.source.title, startedAt) + '.' + R.extFor(mime);
    st.info = R.buildInfo({
      startedAt: ci.startedAt, stoppedAt: ci.stoppedAt, activeMs: st.clock.activeMs(ci.stoppedAt), pausedMs: ci.pausedMs, pauses: ci.pauses,
      fileName, mime, size: st.blob.size, width: vs.width, height: vs.height, frameRate: vs.frameRate ? Math.round(vs.frameRate) : null,
      bitrate: st.meta.audioOnly ? null : R.bitrateFor($('quality').value) || null, surface: vs.displaySurface, cameraOverlay: st.meta.overlay, pageUrl: st.source.url, pageTitle: st.source.title,
      systemAudio: st.meta.hasSys, microphone: st.meta.hasMic, userAgent: navigator.userAgent, adjustments: made.adjustments
    });
    st.fileName = fileName; st.startedAt = startedAt; st.saved = false;
    cleanupStreams();
    document.title = 'Recording done';
    if (st.url) URL.revokeObjectURL(st.url);
    st.url = URL.createObjectURL(st.blob);
    $('player').src = st.url;
    show('done');
    if (!st.blob.size) { setStatus('Nothing was recorded.', 'err'); return; }
    setStatus('');
    st.sha = hex(await crypto.subtle.digest('SHA-256', await st.blob.arrayBuffer()));
    const rows = [['Recorded', st.info.started_at_utc.replace('T', ' ').replace(/\.\d+Z$/, 'Z')], ['Length', R.fmtClock(st.info.recorded_seconds * 1000) + (st.info.pauses ? ' (' + st.info.pauses + ' pause' + (st.info.pauses > 1 ? 's' : '') + ' left out)' : '')],
      ['Size', mb(st.blob.size) + ' · ' + (vs.width ? vs.width + '×' + vs.height : '') + (st.info.video.frame_rate ? ' · ' + st.info.video.frame_rate + ' fps' : '')], ['Shared', st.info.source.kind], ['Sound', [st.info.audio.screen_or_tab_sound ? 'screen / tab' : '', st.info.audio.microphone ? 'microphone' : ''].filter(Boolean).join(' + ') || 'none'], ['Type', mime], ['SHA-256', st.sha]];
    $('info').replaceChildren(...rows.map(r => { const tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td'); th.textContent = r[0]; td.textContent = r[1]; if (r[0] === 'SHA-256') td.className = 'mono'; tr.append(th, td); return tr; }));
  }

  $('start').addEventListener('click', begin);
  $('pause').addEventListener('click', togglePause);
  $('stop').addEventListener('click', stop);
  $('save').addEventListener('click', () => { download(st.blob, st.fileName); st.saved = true; setStatus('Saved to your Downloads folder.', 'ok'); });
  $('again').addEventListener('click', () => { if (st.url) URL.revokeObjectURL(st.url); st.url = ''; st.blob = null; $('player').removeAttribute('src'); show('idle'); setStatus(''); });
  $('discard').addEventListener('click', () => { if (confirm('Throw this recording away?')) $('again').click(); });
  window.addEventListener('beforeunload', e => { if (st.rec && st.rec.state !== 'inactive') { e.preventDefault(); e.returnValue = ''; } else if (st.blob && st.blob.size && !st.saved) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- seal ----------
  async function initSeal() {
    const s = await chrome.storage.sync.get({ capBy: '', capSign: false, capTimestamp: false, tsaUrl: 'https://freetsa.org/tsr' });
    $('by').value = s.capBy; $('sign').checked = !!s.capSign; $('stamp').checked = !!s.capTimestamp;
    const sel = $('tsa');
    for (const t of KOTrust.TSA_PRESETS) { const o = document.createElement('option'); o.value = t.url; o.textContent = t.name; sel.append(o); }
    const other = document.createElement('option'); other.value = ''; other.textContent = 'Another server…'; sel.append(other);
    const known = KOTrust.TSA_PRESETS.some(t => t.url === s.tsaUrl);
    sel.value = known ? s.tsaUrl : ''; $('tsaCustom').value = known ? '' : s.tsaUrl;
    const sync = () => { $('tsaRow').hidden = !$('stamp').checked; $('tsaCustom').hidden = sel.value !== ''; };
    $('stamp').addEventListener('change', sync); sel.addEventListener('change', sync); sync();
    try {
      const idx = (await chrome.storage.local.get('kn:idx'))['kn:idx'] || {};
      $('cases').replaceChildren(...[...new Set(Object.values(idx).map(e => e.case).filter(Boolean))].map(c => { const o = document.createElement('option'); o.value = c; return o; }));
      const trail = (await chrome.storage.local.get('ko:trail'))['ko:trail'];
      if (trail && trail.case) $('case').value = trail.case;
    } catch (_) {}
  }

  $('seal').addEventListener('click', async () => {
    const out = $('sealStatus'), say = (t, k) => { out.textContent = t; out.className = 'status' + (k ? ' ' + k : ''); };
    $('seal').disabled = true;
    try {
      let tsa = null;
      if ($('stamp').checked) {
        tsa = $('tsa').value || $('tsaCustom').value.trim();
        if (!/^https?:\/\//i.test(tsa)) throw new Error('Enter the timestamp server’s address.');
        if (!(await KNSeal.ensureOriginAccess(tsa))) throw new Error('Access to the timestamp server was not allowed.');
      }
      const by = $('by').value.trim().slice(0, 120), caseName = $('case').value.trim().slice(0, 120), note = $('note').value.trim().slice(0, 4000);
      chrome.storage.sync.set({ capBy: by, capSign: $('sign').checked, capTimestamp: $('stamp').checked, ...(tsa ? { tsaUrl: tsa } : {}) }).catch(() => {});
      say('Preparing…');
      const files = [
        { name: st.fileName, data: st.blob, description: 'The recording exactly as the browser produced it' },
        { name: 'recording-info.json', data: JSON.stringify({ ...st.info, sha256_of_recording: st.sha }, null, 2) + '\n', description: 'When it started and stopped, how long, what was shared, whether sound was on' }
      ];
      const key = $('sign').checked ? await KNSeal.getSigningKey(true) : null;
      const info = { toolVersion: chrome.runtime.getManifest().version, case: caseName, capturedBy: by, capturedAt: st.startedAt, url: st.source.url, title: st.source.title || st.fileName, userAgent: navigator.userAgent, highlights: 0, examinerNote: note, extra: { kind: st.meta && st.meta.audioOnly ? 'audio recording' : st.meta && st.meta.camera && !st.meta.overlay ? 'camera recording' : 'screen recording', recorded_seconds: st.info.recorded_seconds } };
      const res = await KNSeal.build({ files, info, signing: key, tsaUrl: tsa, onStatus: say });
      const base = R.fileBase(st.source.title, st.startedAt).replace(/^Recording/, 'Evidence recording');
      say('Packing the .zip…');
      const zip = await KNSeal.zipEntries(base, res.entries, st.startedAt);
      download(zip, base + '.zip');
      st.saved = true;
      const log = (await chrome.storage.local.get('kn:seals'))['kn:seals'] || [];
      log.push(KNEvidence.logRow(info, res.manifestHash, base + '.zip'));
      await chrome.storage.local.set({ 'kn:seals': log.slice(-500) });
      say('Sealed and saved to Downloads. Manifest fingerprint: ' + res.manifestHash + (res.warnings.length ? ' — ' + res.warnings.join(' ') : ''), res.warnings.length ? 'err' : 'ok');
    } catch (e) { say('Couldn’t seal: ' + (e && e.message || e), 'err'); }
    finally { $('seal').disabled = false; }
  });

  (async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { $('start').disabled = true; $('startHint').textContent = 'This browser can’t record the screen.'; }
    if (tabId) { try { const t = await chrome.tabs.get(tabId); st.source = { url: t.url || '', title: t.title || '' }; } catch (_) {} }
    await initOptions();
    await initSeal();
  })();
})();
