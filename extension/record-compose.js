// Draws the shared screen with the camera in a corner onto a canvas, and gives back a video track to record.
// Used by the Recorder window and the toolbox recorder. Needs record-core.js (KORecord) loaded first.
// makeWorker: optional () => Worker that posts a message every time it is told { ms }; background pages get their own timers slowed to about
// once a second, which would make the recording jerky once you switch to the window you are teaching from, and a worker's timer isn't slowed.
// If it is missing or fails, a normal timer is used.
(function (root) {
  async function make(screenTrack, camTrack, opt, fps, makeWorker) {
    const R = root.KORecord;
    const vid = track => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([track]); return v; };
    const sv = vid(screenTrack), cv = vid(camTrack);
    await Promise.all([sv, cv].map(v => new Promise(res => { v.addEventListener('loadedmetadata', () => res(), { once: true }); setTimeout(res, 4000); v.play().catch(() => {}); })));
    const ss = screenTrack.getSettings();
    const canvas = document.createElement('canvas');
    canvas.width = (sv.videoWidth || ss.width || 1280) & ~1; canvas.height = (sv.videoHeight || ss.height || 720) & ~1;
    const ctx = canvas.getContext('2d', { alpha: false });
    const shape = L => { ctx.beginPath(); if (L.shape === 'circle') ctx.arc(L.x + L.d / 2, L.y + L.d / 2, L.d / 2, 0, Math.PI * 2); else if (ctx.roundRect) ctx.roundRect(L.x, L.y, L.d, L.d, L.d * 0.1); else ctx.rect(L.x, L.y, L.d, L.d); };
    const draw = () => {
      const cw = canvas.width, ch = canvas.height;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
      if (sv.videoWidth) { const f = R.fitInside(cw, ch, sv.videoWidth, sv.videoHeight); ctx.drawImage(sv, f.x, f.y, f.w, f.h); }
      if (cv.videoWidth && camTrack.readyState === 'live') {
        const L = R.overlayLayout(cw, ch, { w: cv.videoWidth, h: cv.videoHeight }, opt);
        ctx.save(); shape(L); ctx.clip();
        ctx.drawImage(cv, L.sx, L.sy, L.side, L.side, L.x, L.y, L.d, L.d);
        ctx.restore();
        shape(L);   // a thin white ring so the picture stands out from whatever is behind it
        ctx.lineWidth = Math.max(2, Math.round(L.d * 0.02)); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
      }
    };
    draw();
    const ms = Math.round(1000 / fps);
    let worker = null, timer = null;
    const useTimer = () => { if (worker) { try { worker.terminate(); } catch (_) {} worker = null; } if (!timer) timer = setInterval(draw, ms); };
    try { worker = makeWorker ? makeWorker() : null; } catch (_) { worker = null; }
    if (worker) { worker.onmessage = draw; worker.onerror = useTimer; worker.postMessage({ ms }); } else useTimer();
    const stream = canvas.captureStream(fps);
    return { track: stream.getVideoTracks()[0], width: canvas.width, height: canvas.height, stop() { if (worker) { try { worker.terminate(); } catch (_) {} } clearInterval(timer); worker = null; timer = null; for (const t of stream.getTracks()) t.stop(); sv.srcObject = cv.srcObject = null; } };
  }
  // A level meter for the microphone in a stream: calls onLevel(0..1) about ten times a second. Returns { stop() }.
  // It only listens (nothing is recorded or played back), so there is no echo.
  function meter(stream, onLevel) {
    const tracks = stream ? stream.getAudioTracks() : [];
    let ctx = null;
    try { if (tracks.length) ctx = new (root.AudioContext || root.webkitAudioContext)(); } catch (_) { ctx = null; }
    if (!ctx) return { stop() {} };
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    ctx.createMediaStreamSource(new MediaStream(tracks)).connect(an);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const buf = new Float32Array(an.fftSize);
    const timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      onLevel(root.KORecord.levelOf(Math.sqrt(sum / buf.length)));
    }, 100);
    return { stop() { clearInterval(timer); ctx.close().catch(() => {}); } };
  }
  root.KOCompose = { make, meter };
})(typeof self !== 'undefined' ? self : globalThis);
