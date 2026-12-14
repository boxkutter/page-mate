// Entry point for the vendored converter (extension/vendor/ts2mp4.min.js).
// Rebuild with scripts/build-vendor.sh. Uses the Mediabunny library (MPL-2.0).
import { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, MPEG_TS, MP4, EncodedPacketSink, EncodedVideoPacketSource, EncodedAudioPacketSource } from 'mediabunny';

const DEFAULT_MAX_BYTES = 1.5 * 1024 * 1024 * 1024; // the finished MP4 is assembled in memory

// Re-wraps an MPEG-TS (or fragmented MP4) video as a standard MP4 WITHOUT re-encoding, so quality is untouched.
// Throws rather than silently dropping a video/audio track.
// audioOnly: drop the picture and keep just the sound (saved as .m4a), still without re-encoding.
async function toMp4(blob, { onProgress, maxBytes = DEFAULT_MAX_BYTES, audioOnly = false } = {}) {
  if (blob.size > maxBytes) {
    const e = new Error('This file is too large to convert inside the browser.');
    e.code = 'too-big';
    throw e;
  }
  const input = new Input({ source: new BlobSource(blob), formats: [MPEG_TS, MP4] });
  try {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const conversion = await Conversion.init(audioOnly ? { input, output, video: { discard: true } } : { input, output });
    const lost = conversion.discardedTracks.filter(t => (t.track.type === 'video' || t.track.type === 'audio') && t.reason !== 'discarded_by_user');
    if (audioOnly && !conversion.utilizedTracks.some(t => t.type === 'audio')) {
      const e = new Error('This video has no sound track to extract.');
      e.code = 'no-audio';
      throw e;
    }
    if (!conversion.isValid || lost.length) {
      const e = new Error('The video uses a format that can’t be re-wrapped as MP4 without re-encoding (' +
        (lost.map(t => t.track.type + ': ' + t.reason).join(', ') || 'no usable tracks') + ').');
      e.code = 'unsupported';
      throw e;
    }
    if (onProgress) conversion.onProgress = p => onProgress(p);
    await conversion.execute();
    return { blob: new Blob([output.target.buffer], { type: audioOnly ? 'audio/mp4' : 'video/mp4' }) };
  } finally {
    try { input.dispose(); } catch (_) {}
  }
}

// Combines a video-only download and a separate audio-only download (HLS streams that keep the sound apart, as Vimeo's do)
// into ONE standard MP4, still without re-encoding: the encoded pictures and sound are copied across as they are.
async function mergeToMp4(videoBlob, audioBlob, { onProgress, maxBytes = DEFAULT_MAX_BYTES } = {}) {
  if (videoBlob.size + audioBlob.size > maxBytes) {
    const e = new Error('This file is too large to combine inside the browser.');
    e.code = 'too-big';
    throw e;
  }
  const vin = new Input({ source: new BlobSource(videoBlob), formats: [MPEG_TS, MP4] });
  const ain = new Input({ source: new BlobSource(audioBlob), formats: [MPEG_TS, MP4] });
  const unsupported = why => { const e = new Error('The video and sound can’t be combined without re-encoding (' + why + ').'); e.code = 'unsupported'; return e; };
  try {
    const vt = await vin.getPrimaryVideoTrack();
    const at = await ain.getPrimaryAudioTrack();
    if (!vt) throw unsupported('no picture found');
    if (!at) throw unsupported('no sound found');
    const vcodec = await vt.getCodec(), acodec = await at.getCodec();
    const format = new Mp4OutputFormat({ fastStart: 'in-memory' });
    const ok = format.getSupportedCodecs();
    if (!vcodec || !ok.includes(vcodec)) throw unsupported('picture format ' + vcodec);
    if (!acodec || !ok.includes(acodec)) throw unsupported('sound format ' + acodec);
    const vconf = await vt.getDecoderConfig(), aconf = await at.getDecoderConfig();
    const vfirst = await vt.getFirstTimestamp(), afirst = await at.getFirstTimestamp();
    const base = Math.min(vfirst, afirst);          // both tracks start together, as they were one stream
    const total = Math.max(await vt.computeDuration(), 1e-3);
    const output = new Output({ format, target: new BufferTarget() });
    const vsrc = new EncodedVideoPacketSource(vcodec), asrc = new EncodedAudioPacketSource(acodec);
    output.addVideoTrack(vsrc);
    output.addAudioTrack(asrc);
    await output.start();
    // Each track is copied one packet at a time (never both in memory as packets), picture first, then sound.
    let first = true;
    for await (const pkt of new EncodedPacketSink(vt).packets()) {
      await vsrc.add(pkt.clone({ timestamp: pkt.timestamp - base }), first ? { decoderConfig: vconf } : undefined);
      first = false;
      if (onProgress) onProgress(Math.min(0.9, 0.9 * (pkt.timestamp - vfirst) / total));
    }
    first = true;
    for await (const pkt of new EncodedPacketSink(at).packets()) {
      await asrc.add(pkt.clone({ timestamp: pkt.timestamp - base }), first ? { decoderConfig: aconf } : undefined);
      first = false;
    }
    await output.finalize();
    if (onProgress) onProgress(1);
    return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }) };
  } finally {
    try { vin.dispose(); } catch (_) {}
    try { ain.dispose(); } catch (_) {}
  }
}

globalThis.KRMux = { toMp4, mergeToMp4 };
